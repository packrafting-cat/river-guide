/**
 * Regalos que se consiguen con gotas (_lib/gifts.js).
 *
 *   GET  /api/regalos                    → { gotas, gifts, orders, physicalFrom } de mi cuenta, con mi precio
 *   POST /api/regalos/canjear            { gift } → aparta las gotas y da un código
 *   POST /api/regalos/cancelar/<id>      cancela un canje mío que todavía no está preparado; las gotas vuelven
 *   GET  /api/regalos/rio                → { total, n, goals } las gotas de todos (público, cuando las cuentas están abiertas)
 * Administración (zona «regalos»):
 *   GET  /api/regalos/admin              → { gifts, orders }
 *   POST /api/regalos/admin/regalo       { name, about, price, physical, units, active } regalo nuevo
 *   PUT  /api/regalos/admin/regalo/<id>  lo mismo, para cambiarlo. Los canjes ya hechos conservan su precio
 *   POST /api/regalos/admin/canje/<id>   { status, note? } la nota la ve quien lo pidió
 */
import { deny, whoami } from '../../_lib/auth.js';
import { accountId, signupOpen } from '../../_lib/accounts.js';
import { ORDER_STATUSES, commonRiver, ensureGifts, giftList, gotasOf, normalizeGift, ordersOf, physicalFrom, redeem } from '../../_lib/gifts.js';
import { ensureReferences, isMember } from '../../_lib/references.js';
import { notifyAdmins } from '../../_lib/push.js';
import { notifyCommunityAccepted } from '../../_lib/community-notices.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const fail = (error, status = 400) => json({ error }, status);
const ID = /^\d{1,9}$/;

async function admin(request, db, [kind, id], body) {
  const m = request.method, t = new Date().toISOString();
  if (m === 'GET' && !kind) {
    const { results } = await db.prepare("SELECT o.id, o.name, o.price, o.physical, o.code, o.status, o.note, o.created, u.name AS person FROM gift_orders o LEFT JOIN auth_users u ON u.id = o.uid ORDER BY o.status = 'open' DESC, o.status = 'ready' DESC, o.id DESC LIMIT 300").all();
    return json({ gifts: await giftList(db, true), orders: results.map((x) => ({ ...x, physical: !!x.physical })) });
  }
  if (kind === 'regalo') {
    const g = normalizeGift(body);
    if (g.error) return fail(g.error);
    const v = [g.name, g.about, g.price, g.physical, g.units, g.active, t];
    if (m === 'POST' && !id) return json({ id: (await db.prepare('INSERT INTO gifts (name, about, price, physical, units, active, updated) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id').bind(...v).first()).id }, 201);
    if (m === 'PUT' && ID.test(id || '')) {
      const r = await db.prepare('UPDATE gifts SET name = ?, about = ?, price = ?, physical = ?, units = ?, active = ?, updated = ? WHERE id = ?').bind(...v, Number(id)).run();
      return r.meta.changes ? json({ ok: true }) : fail('No encontrado', 404);
    }
  }
  if (kind === 'canje' && m === 'POST' && ID.test(id || '')) {
    if (!ORDER_STATUSES.includes(body.status)) return fail('Estado no válido.');
    const o = await db.prepare('SELECT uid, status, name FROM gift_orders WHERE id = ?').bind(Number(id)).first();
    if (!o) return fail('No encontrado', 404);
    // Las gotas devueltas se pueden haber gastado ya: un canje cancelado no se reabre.
    if (o.status === 'cancelled' && body.status !== 'cancelled') return fail('Este canje se canceló y sus gotas ya se devolvieron. Hay que pedirlo otra vez.', 409);
    const note = String(body.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || null;
    const r = await db.prepare('UPDATE gift_orders SET status = ?, note = ?, updated = ? WHERE id = ? AND status = ?').bind(body.status, note, t, Number(id), o.status).run();
    if (!r.meta.changes) return fail('El estado ha cambiado. Recarga la página.', 409);
    const text = { ready: ['Tu regalo está preparado 🎁', `${o.name}: mira en Mi guía cómo recogerlo.`], cancelled: ['Se ha cancelado un canje', `${o.name}: tus gotas han vuelto.`] }[body.status];
    if (text && o.uid && o.status !== body.status) await notifyCommunityAccepted(db, accountId(o.uid), 'gift', { title: text[0], body: text[1] });
    return json({ ok: true });
  }
  return fail('no encontrado', 404);
}

export async function onRequest({ request, env, params }) {
  const db = env.DB, [area = '', id, ...rest] = params.path || [], m = request.method;
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  try {
    await ensureGifts(db);
    await ensureReferences(db);
    if (area === 'rio' && m === 'GET') {
      const who = await whoami(request, env);
      if (!signupOpen(request, env) && !who) return fail('no encontrado', 404);
      return json(await commonRiver(db), 200, who ? {} : { 'cache-control': 'public, max-age=300' });
    }
    const body = ['POST', 'PUT'].includes(m) ? await request.json().catch(() => ({})) || {} : {};
    if (area === 'admin') return await deny(request, env, 'regalos') || await admin(request, db, [id, ...rest], body);

    const who = await whoami(request, env), t = new Date().toISOString();
    if (!who?.id) return fail('Entra en tu cuenta para ver los regalos.', 401);
    if (!area && m === 'GET') return json({ gotas: await gotasOf(db, who.id, t), gifts: await giftList(db, false, await isMember(db, who.id)), orders: await ordersOf(db, who.id), physicalFrom: await physicalFrom(db, who.id, t) });
    if (area === 'canjear' && m === 'POST') {
      if (!Number.isInteger(body.gift)) return fail('Regalo no válido.');
      const r = await redeem(db, who.id, body.gift, t);
      if (r.error) return fail(r.error, r.status);
      await notifyAdmins(db, { title: `🎁 Canje nuevo: ${r.order.name}`, body: `${who.name} · ${r.order.code}`, url: '/admin/regalos/' }).catch(() => {});
      return json({ ok: true, order: r.order }, 201);
    }
    if (area === 'cancelar' && m === 'POST' && ID.test(id || '')) {
      const r = await db.prepare("UPDATE gift_orders SET status = 'cancelled', updated = ? WHERE id = ? AND uid = ? AND status = 'open'").bind(t, Number(id), who.id).run();
      return r.meta.changes ? json({ ok: true }) : fail('Este canje ya no se puede cancelar desde aquí. Escríbenos a info@packrafting.cat.', 409);
    }
    return fail('no encontrado', 404);
  } catch (e) { console.error('regalos:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
