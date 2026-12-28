/**
 * «Juega en casa» y reconocimientos de la asociación (_lib/references.js).
 *
 *   GET  /api/referencias/tramo/<id>   → { people: [{ name, contact }] } a quién preguntar (público, con las cuentas abiertas); contact '' = a través de Packrafting.cat
 *   GET  /api/referencias              → { on, contact, sids, home } mi permiso, los tramos que bajo a menudo y aquellos en los que salgo por invitación
 *   PUT  /api/referencias              { on, contact | via } da o retira el permiso; { home: <id> } deja de salir en ese tramo
 *   GET  /api/referencias/admin        → { people, max } todas las cuentas activas                     (zona «regalos»)
 *   POST /api/referencias/admin        { uid, kind: 'pionero' | 'honor' | 'socio', on }                (zona «regalos»; { kind: 'confianza' }, zona «accesos»)
 */
import { allowed, deny, whoami } from '../../_lib/auth.js';
import { signupOpen } from '../../_lib/accounts.js';
import { contributors } from '../../_lib/awards.js';
import { HONORS, cleanContact, ensureReferences, homeOf, knownBy, setHonor, whoKnows } from '../../_lib/references.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const fail = (error, status = 400) => json({ error }, status);

export async function onRequest({ request, env, params }) {
  const db = env.DB, [area = '', id] = params.path || [], m = request.method, t = new Date().toISOString();
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  try {
    await ensureReferences(db);
    if (area === 'tramo' && m === 'GET') {
      if (!/^[a-z0-9-]{1,140}$/.test(id || '')) return fail('tramo no válido');
      return json({ people: signupOpen(request, env) ? await whoKnows(db, id, t) : [] }, 200, { 'cache-control': 'public, max-age=300' });
    }
    const body = ['POST', 'PUT'].includes(m) ? await request.json().catch(() => ({})) || {} : {};
    if (area === 'admin') {
      const no = await deny(request, env, 'regalos');
      if (no) return no;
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
      if (typeof body.home === 'string') { await db.prepare('DELETE FROM ref_home WHERE uid = ? AND sid = ?').bind(who.id, body.home).run(); return json({ ok: true }); }
      if (!body.on) { await db.prepare('DELETE FROM ref_people WHERE uid = ?').bind(who.id).run(); return json({ ok: true }); }
      const via = body.via === true, contact = via ? '' : cleanContact(body.contact);
      if (!contact && !via) return fail('Pon tu usuario de Instagram o la dirección de tu web. No publicamos emails ni teléfonos.');
      await db.prepare('INSERT INTO ref_people (uid, contact, created) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET contact = excluded.contact').bind(who.id, contact, t).run();
      return json({ ok: true, contact });
    }
    const mine = await db.prepare('SELECT contact FROM ref_people WHERE uid = ?').bind(who.id).first();
    return json({ on: !!mine, contact: mine?.contact || '', sids: await knownBy(db, who.id, t), home: await homeOf(db, who.id) });
  } catch (e) { console.error('referencias:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
