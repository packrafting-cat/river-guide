/**
 * «Juega en casa» y reconocimientos de la asociación (_lib/references.js).
 *
 *   GET  /api/referencias/tramo/<id>   → { people: [{ name, contact, more?, phone? }] } a quién preguntar (público, con las cuentas abiertas); contact '' = a través de Packrafting.cat; more: otros enlaces; phone: tiene WhatsApp o teléfono
 *   GET  /api/referencias/telefono/<id> → { people: [{ name, wa, tel }] } sus teléfonos, solo para quien ha entrado en su cuenta
 *   GET  /api/referencias              → { on, how, sids, home, river } mi permiso y mi contacto, los tramos que bajo a menudo y aquellos en los que salgo por haber aportado la ruta (home) o porque me lo pidieron, por río (river)
 *   PUT  /api/referencias              { on, contacts | via } da o retira el permiso, o cambia el contacto; { home: <id> } o { river: <id> } deja de salir ahí y, con contacts | via, lo cambia. contacts: { instagram, web, wa, tel }
 *   GET|PUT /api/referencias/invitacion/<código> → la invitación recibida por email; { choice: 'yes' | 'no', contacts | via } responde (sin cuenta)
 *   GET  /api/referencias/admin/invitar → { invites } invitaciones enviadas y su respuesta             (zona «regalos»)
 *   POST /api/referencias/admin/invitar { name, river, sids, live?, share? } le envía la invitación por email; con share, no la envía y devuelve { subject, text, url } (zona «regalos»)
 *   GET  /api/referencias/admin        → { people, max } todas las cuentas activas                     (zona «regalos»)
 *   POST /api/referencias/admin        { uid, kind: 'pionero' | 'honor' | 'socio', on }                (zona «regalos»; { kind: 'confianza' }, zona «accesos»)
 */
import { allowed, deny, whoami } from '../../_lib/auth.js';
import { signupOpen } from '../../_lib/accounts.js';
import { contributors } from '../../_lib/awards.js';
import { openContact, packContact, publicContact } from '../../_lib/contactos.js';
import { answerInvite, inviteHome, invitesOf, listInvites, ownInvite, readInvite } from '../../_lib/home-invites.js';
import { sectionFile } from '../../_lib/section-file.js';
import { HONORS, ensureReferences, homeOf, knownBy, setHonor, whoKnows } from '../../_lib/references.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const fail = (error, status = 400) => json({ error }, status);

export async function onRequest({ request, env, params }) {
  const db = env.DB, [area = '', id] = params.path || [], m = request.method, t = new Date().toISOString();
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  try {
    await ensureReferences(db);
    if (area === 'tramo' && m === 'GET') {
      if (!/^[a-z0-9-]{1,140}$/.test(id || '')) return fail('tramo no válido');
      return json({ people: signupOpen(request, env) ? (await whoKnows(db, id, t)).map((p) => ({ name: p.name, ...publicContact(p.contact) })) : [] }, 200, { 'cache-control': 'public, max-age=300' });
    }
    if (area === 'telefono' && m === 'GET') {
      if (!/^[a-z0-9-]{1,140}$/.test(id || '')) return fail('tramo no válido');
      if (!(await whoami(request, env))?.id) return fail('Entra en tu cuenta para ver su teléfono.', 401);
      const list = (await whoKnows(db, id, t)).filter((p) => publicContact(p.contact).phone);
      return json({ people: await Promise.all(list.map(async (p) => { const { wa, tel } = await openContact(env, p.contact); return { name: p.name, wa, tel }; })) });
    }
    const body = ['POST', 'PUT'].includes(m) ? await request.json().catch(() => ({})) || {} : {};
    if (area === 'invitacion') {
      const inv = await readInvite(db, env, id);
      if (!inv) return fail('Este enlace no es válido.', 404);
      if (m === 'GET') return json(inv.view);
      if (m !== 'PUT') return fail('método no permitido', 405);
      const r = await answerInvite(db, env, inv, body, t);
      return r.error ? fail(r.error, r.status) : json(r);
    }
    if (area === 'admin') {
      const no = await deny(request, env, 'regalos');
      if (no) return no;
      if (id === 'invitar') {
        if (m === 'GET') return json({ invites: await listInvites(db) });
        if (m !== 'POST') return fail('método no permitido', 405);
        const name = String(body.name || '').trim(), river = String(body.river || '').trim(), sids = Array.isArray(body.sids) ? [...new Set(body.sids)].slice(0, 20) : [];
        if (!name || name.length > 80 || !sids.length) return fail('Datos no válidos.');
        for (const s of sids) if ((await sectionFile(env, request, s))?.river !== river) return fail(`Ese tramo no es del río ${river}.`);
        const r = await inviteHome(db, env, { name, river, sids, live: body.live === true, share: body.share === true, origin: new URL(request.url).origin });
        return r.error ? fail(r.error, r.status) : json(r, 201);
      }
      if (m === 'POST') {
        if (!Object.hasOwn(HONORS, body.kind) || typeof body.uid !== 'string' || typeof body.on !== 'boolean') return fail('Datos no válidos.');
        // Quien es de confianza publica sin revisión: lo decide solo quien es responsable.
        const stop = body.kind === 'confianza' && await deny(request, env, 'accesos');
        if (stop) return stop;
        const r = await setHonor(db, body.uid, body.kind, body.on, t);
        return r.error ? fail(r.error, 409) : json(r);
      }
      const [list, users, honors] = await Promise.all([contributors(db), db.prepare("SELECT id, name FROM auth_users WHERE status = 'active'").all(), db.prepare('SELECT uid, kind FROM ref_honors').all()]);
      const has = (uid, k) => honors.results.some((x) => x.uid === uid && x.kind === k), first = new Map(list.map((x) => [x.uid, x]));
      return json({ max: HONORS.pionero.max, trust: !!await allowed(request, env, 'accesos'), people: users.results.map((u) => ({ uid: u.id, name: u.name, first: first.get(u.id)?.first || null, n: first.get(u.id)?.n || 0, pionero: has(u.id, 'pionero'), honor: has(u.id, 'honor'), socio: has(u.id, 'socio'), confianza: has(u.id, 'confianza') })).sort((a, b) => String(a.first || '9').localeCompare(String(b.first || '9')) || a.name.localeCompare(b.name, 'es')) });
    }
    const who = await whoami(request, env);
    if (!who?.id) return fail('Entra en tu cuenta.', 401);
    if (area) return fail('no encontrado', 404);
    if (m === 'PUT') {
      const change = body.via === true || body.contacts, own = typeof body.river === 'string' && await ownInvite(db, who.id, body.river);
      if (typeof body.river === 'string') {
        if (!own) return fail('no encontrado', 404);
        const r = await answerInvite(db, env, own, { ...body, choice: change ? 'yes' : 'no' }, t);
        return r.error ? fail(r.error, r.status) : json(r);
      }
      if (typeof body.home === 'string' && change) {
        const { contact, error } = await packContact(env, body);
        if (error) return fail(error);
        await db.prepare('UPDATE ref_home SET contact = ? WHERE uid = ? AND sid = ?').bind(contact, who.id, body.home).run();
        return json({ ok: true });
      }
      if (typeof body.home === 'string') { await db.prepare('DELETE FROM ref_home WHERE uid = ? AND sid = ?').bind(who.id, body.home).run(); return json({ ok: true }); }
      if (!body.on) { await db.prepare('DELETE FROM ref_people WHERE uid = ?').bind(who.id).run(); return json({ ok: true }); }
      const { contact, error } = await packContact(env, body);
      if (error) return fail(error);
      await db.prepare('INSERT INTO ref_people (uid, contact, created) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET contact = excluded.contact').bind(who.id, contact, t).run();
      return json({ ok: true });
    }
    const mine = await db.prepare('SELECT contact FROM ref_people WHERE uid = ?').bind(who.id).first();
    const home = await Promise.all((await homeOf(db, who.id)).map(async (h) => ({ sid: h.sid, how: await openContact(env, h.contact) })));
    return json({ on: !!mine, how: await openContact(env, mine?.contact), sids: await knownBy(db, who.id, t), home, river: await invitesOf(db, env, who.id) });
  } catch (e) { console.error('referencias:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
