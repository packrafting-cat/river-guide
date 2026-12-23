/**
 * Salidas acompañadas (_lib/ducks.js). Todo con cuenta, salvo ver a quién hay que confirmar.
 *
 *   GET    /api/patos                 → { led, joined } mis salidas
 *   POST   /api/patos                 { sid, day } → { code } el enlace para el grupo es /mi/#pato=<code>
 *   DELETE /api/patos/<id>            borra una salida mía sin aprobar
 *   GET    /api/patos/ver/<code>      → { leader, sid, day } de un enlace vivo
 *   POST   /api/patos/confirmar       { code }
 *   GET    /api/patos/admin           → { outings } por revisar                 (zona «comunidad»)
 *   POST   /api/patos/admin/<id>      { status: 'ok' | 'rejected', note? }      (zona «comunidad»)
 */
import { deny, whoami } from '../../_lib/auth.js';
import { accountId, signupOpen } from '../../_lib/accounts.js';
import { confirm, createOuting, ensureDucks, myOutings, openOutings, outingByCode, validDay } from '../../_lib/ducks.js';
import { notifyAdmins } from '../../_lib/push.js';
import { notifyCommunityAccepted } from '../../_lib/community-notices.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ error }, status);
const GONE = 'Este enlace ya no vale. Pide uno nuevo a quien te acompañó.';

export async function onRequest({ request, env, params }) {
  const db = env.DB, [area = '', id] = params.path || [], m = request.method, t = new Date().toISOString();
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  try {
    await ensureDucks(db);
    const body = m === 'POST' ? await request.json().catch(() => ({})) || {} : {};
    if (area === 'admin') {
      const no = await deny(request, env, 'comunidad');
      if (no) return no;
      if (m === 'GET' && !id) return json({ outings: await openOutings(db) });
      if (m !== 'POST' || !/^\d{1,9}$/.test(id || '')) return fail('no encontrado', 404);
      if (!['ok', 'rejected'].includes(body.status)) return fail('Estado no válido.');
      const note = body.status === 'rejected' ? String(body.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || null : null;
      const o = await db.prepare("UPDATE duck_outings SET status = ?, note = ?, updated = ? WHERE id = ? AND status = 'open' RETURNING uid").bind(body.status, note, t, Number(id)).first();
      if (!o) return fail('Esta salida ya se ha revisado o no existe.', 409);
      if (body.status === 'ok') await notifyCommunityAccepted(db, accountId(o.uid), 'outing', { title: 'Salida aprobada 🦆', body: 'Gracias por acompañar a otras personas. Mira tus insignias en Mi guía.' });
      return json({ ok: true });
    }
    const who = await whoami(request, env);
    if (!who && !signupOpen(request, env)) return fail('no encontrado', 404);
    if (area === 'ver' && m === 'GET') {
      const o = await outingByCode(db, id);
      return o ? json({ leader: o.leader, sid: o.sid, day: o.day }) : fail(GONE, 410);
    }
    if (!who?.id) return fail('Entra en tu cuenta.', 401);
    if (!area && m === 'GET') return json(await myOutings(db, who.id));
    if (!area && m === 'POST') {
      const bad = validDay(body.day);
      if (bad) return fail(bad);
      if (!/^[a-z0-9-]{1,140}$/.test(body.sid || '') || !(await env.ASSETS.fetch(new URL(`/data/sections/${body.sid}.json`, request.url))).ok) return fail('Elige un tramo de la lista.');
      const r = await createOuting(db, who.id, body.sid, body.day, t);
      return r.error ? fail(r.error, r.status) : json(r, 201);
    }
    if (area === 'confirmar' && m === 'POST') {
      const o = await outingByCode(db, body.code);
      if (!o) return fail(GONE, 410);
      const r = await confirm(db, o, who.id, t);
      if (r.error) return fail(r.error, r.status);
      const { n } = await db.prepare('SELECT COUNT(*) AS n FROM duck_people WHERE outing = ?').bind(o.id).first();
      if (n === 1) await notifyAdmins(db, { title: '🦆 Salida acompañada por revisar', body: `${o.leader} · ${o.day}`, url: '/admin/revision/' }).catch(() => {});
      return json({ ok: true });
    }
    if (m === 'DELETE' && /^\d{1,9}$/.test(area)) {
      const r = await db.prepare("DELETE FROM duck_outings WHERE id = ? AND uid = ? AND status = 'open'").bind(Number(area), who.id).run();
      if (!r.meta.changes) return fail('Esta salida ya no se puede borrar.', 409);
      await db.prepare('DELETE FROM duck_people WHERE outing = ?').bind(Number(area)).run();
      return json({ ok: true });
    }
    return fail('no encontrado', 404);
  } catch (e) { console.error('patos:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
