/**
 * Acceso con passkeys. Permisos y sesiones en _lib/auth.js; criptografía en _lib/webauthn.js.
 *
 *   GET    /api/auth/me                      → { user | null, areas, passkeys, site }
 *   POST   /api/auth/login/options           → reto para entrar
 *   POST   /api/auth/login/verify            { credential } → abre la sesión
 *   POST   /api/auth/emergency               { token } → sesión de una hora con ADMIN_TOKEN
 *   POST   /api/auth/logout                  cierra la sesión de este navegador
 *   POST   /api/auth/register/options        { invite } → de quién es la invitación y reto para el alta
 *   POST   /api/auth/register/verify         { invite, credential, label } → gasta la invitación, guarda la passkey y entra
 *   POST   /api/auth/signup/options          { name } → reto para abrir una cuenta pública (papel «user»)
 *   POST   /api/auth/signup/verify           { credential, label } → crea la cuenta y entra
 *   PUT    /api/auth/account                 { name } cambia mi nombre                           (cuenta pública)
 *   DELETE /api/auth/account                 borra mi cuenta                                     (cuenta pública)
 *   POST   /api/auth/link                    { cid, proposals? } une a mi cuenta lo enviado desde este navegador
 *   GET    /api/auth/devices                 mis dispositivos
 *   POST   /api/auth/devices/invite          enlace para mi segundo dispositivo
 *   DELETE /api/auth/devices/<id>            quita uno de mis dispositivos (nunca el último)
 *   GET    /api/auth/users                   personas y dispositivos                             (responsable)
 *   POST   /api/auth/users                   { name, role } → persona nueva con su invitación    (responsable)
 *   PUT    /api/auth/users/<id>              { name?, role? }                                    (responsable)
 *   POST   /api/auth/users/<id>/invite       enlace nuevo                                        (responsable)
 *   POST   /api/auth/users/<id>/revoke       retira el acceso al momento                         (responsable)
 *   DELETE /api/auth/users/<id>              borra a alguien sin acceso                          (responsable)
 *   DELETE /api/auth/users/<id>/devices/<id> quita un dispositivo perdido                        (responsable)
 */
import {
  AREAS, FRESH_SECONDS, ROLES, canRole, deny, ensureAuth, isAdminToken, now, openSession, random, sameOrigin, sessionCookie, sha, whoami,
} from '../../_lib/auth.js';
import { ALGS, RP_NAME, mainOrigin, readClientData, relyingParty, verifyAssertion, verifyRegistration } from '../../_lib/webauthn.js';
import { cleanCredit } from '../../_lib/credits.js';
import { deleteAccount, linkBrowser, signupAllowed, signupOpen } from '../../_lib/accounts.js';
import { schema as pushSchema } from '../../_lib/push.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});
const fail = (error, status = 400, code) => json({ error, ...(code ? { code } : {}) }, status);
const MAX_DEVICES = 2;
const CHALLENGE_SECONDS = 5 * 60;
const INVITE_SECONDS = { person: 3 * 86400, device: 3600 };
const STAFF = ROLES.filter((r) => r !== 'user');
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const BAD_INVITE = 'Este enlace ya se ha usado, ha caducado o se ha sustituido por otro. Pide uno nuevo.';

async function newChallenge(db, kind, subject = null) {
  const c = random(), t = now();
  await db.batch([
    db.prepare('DELETE FROM auth_challenges WHERE expires <= ?').bind(t),
    db.prepare('INSERT INTO auth_challenges (hash, kind, subject, expires) VALUES (?, ?, ?, ?)').bind(await sha(c), kind, subject, t + CHALLENGE_SECONDS),
  ]);
  return c;
}
/** Gasta el reto: solo vale una vez. */
const spend = async (db, c, kind) => db.prepare('DELETE FROM auth_challenges WHERE hash = ? AND kind = ? AND expires > ? RETURNING subject').bind(await sha(c), kind, now()).first();

const devicesOf = async (db, id) => (await db.prepare('SELECT id, rp_id, label, synced, created, used FROM auth_credentials WHERE user_id = ? ORDER BY created').bind(id).all()).results;
const device = (d) => ({ id: d.id, label: d.label || 'Dispositivo', synced: !!d.synced, created: d.created, used: d.used });

/** Enlace de un solo uso. El secreto va detrás de «#»: no llega al servidor ni a los registros al abrirlo. */
async function invite(db, request, userId, kind, role) {
  const code = random(), t = now(), expires = t + INVITE_SECONDS[kind];
  await db.batch([
    db.prepare('DELETE FROM auth_invites WHERE user_id = ? OR expires <= ?').bind(userId, t), // el nuevo sustituye al anterior
    db.prepare('INSERT INTO auth_invites (hash, user_id, created, expires) VALUES (?, ?, ?, ?)').bind(await sha(code), userId, t, expires),
  ]);
  return { url: `${new URL(request.url).origin}${role === 'user' ? '/mi/#alta=' : '/admin/accesos/alta/#'}${code}`, expires };
}
const openInvite = async (db, code) => (typeof code === 'string' && /^[\w-]{43}$/.test(code)
  ? db.prepare("SELECT i.hash, u.id, u.name, u.role FROM auth_invites i JOIN auth_users u ON u.id = i.user_id WHERE i.hash = ? AND i.used IS NULL AND i.expires > ? AND u.status != 'revoked'").bind(await sha(code), now()).first()
  : null);

/** Otro responsable en activo, para no quedarse sin ninguno. */
const otherOwner = (db, id) => db.prepare("SELECT 1 AS ok FROM auth_users u WHERE u.role = 'owner' AND u.status = 'active' AND u.id != ? AND EXISTS (SELECT 1 FROM auth_credentials c WHERE c.user_id = u.id) LIMIT 1").bind(id).first();

const removeDevice = (db, userId, id) => db.batch([
  db.prepare('DELETE FROM auth_sessions WHERE credential_id = ? AND user_id = ?').bind(id, userId),
  db.prepare('DELETE FROM auth_credentials WHERE id = ? AND user_id = ?').bind(id, userId),
]);

async function login(request, env, db, step, body) {
  const rp = relyingParty(request, env);
  if (!rp) return fail(`Las passkeys solo funcionan en ${mainOrigin}/admin/`, 400, 'site');
  if (step === 'options') {
    return json({ publicKey: { challenge: await newChallenge(db, 'login'), rpId: rp.id, userVerification: 'required', timeout: 120000, allowCredentials: [] } });
  }
  const c = body.credential;
  let ok = null;
  try {
    const challenge = readClientData(c.response.clientDataJSON, 'webauthn.get', rp);
    if (!await spend(db, challenge, 'login')) return fail('La petición ha caducado. Vuelve a intentarlo.', 400, 'expired');
    const saved = await db.prepare("SELECT c.*, u.id AS uid FROM auth_credentials c JOIN auth_users u ON u.id = c.user_id WHERE c.id = ? AND c.rp_id = ? AND u.status = 'active'").bind(String(c.id), rp.id).first();
    if (saved && (!c.response.userHandle || c.response.userHandle === saved.uid)) {
      const v = await verifyAssertion(c, saved, rp);
      ok = { saved, v };
    }
  } catch (e) { console.warn('passkey rechazada:', e?.message); }
  if (!ok) return fail('Esta passkey no tiene acceso. Si te lo han retirado o has borrado el dispositivo, pide un enlace nuevo.', 401, 'unknown');
  const { saved, v } = ok;
  await db.prepare('UPDATE auth_credentials SET counter = ?, synced = ?, used = ? WHERE id = ?').bind(v.counter, v.synced ? 1 : 0, now(), saved.id).run();
  return json({ ok: true }, 200, { 'set-cookie': await openSession(db, { userId: saved.uid, credentialId: saved.id }) });
}

async function register(request, env, db, step, body) {
  const rp = relyingParty(request, env);
  if (!rp) return fail(`Abre el enlace en ${mainOrigin}`, 400, 'site');
  const inv = await openInvite(db, body.invite);
  if (!inv) return fail(BAD_INVITE, 410, 'invite');
  const mine = await devicesOf(db, inv.id);
  if (mine.length >= MAX_DEVICES) return fail(`Ya hay ${MAX_DEVICES} dispositivos. Quita uno antes de añadir otro.`, 409, 'full');
  if (step === 'options') {
    return json({
      user: { name: inv.name, role: inv.role, first: !mine.length },
      publicKey: creationOptions(rp, await newChallenge(db, 'register', inv.hash), inv, mine.filter((d) => d.rp_id === rp.id).map((d) => d.id)),
    });
  }
  let cred;
  try {
    const challenge = readClientData(body.credential.response.clientDataJSON, 'webauthn.create', rp);
    if ((await spend(db, challenge, 'register'))?.subject !== inv.hash) return fail('La petición ha caducado. Vuelve a intentarlo.', 400, 'expired');
    cred = await verifyRegistration(body.credential, rp);
  } catch (e) { console.warn('alta rechazada:', e?.message); return fail(BAD_PASSKEY); }
  if (await db.prepare('SELECT 1 AS x FROM auth_credentials WHERE id = ?').bind(cred.id).first()) return fail('Esta passkey ya está dada de alta.', 409);
  // Gastar la invitación decide quién gana si el enlace se abre dos veces a la vez.
  const t = now();
  if (!await db.prepare('UPDATE auth_invites SET used = ? WHERE hash = ? AND used IS NULL AND expires > ? RETURNING hash').bind(t, inv.hash, t).first()) return fail(BAD_INVITE, 410, 'invite');
  await db.batch([
    insertCredential(db, cred, inv.id, rp, body.label, t),
    db.prepare("UPDATE auth_users SET status = 'active' WHERE id = ? AND status = 'invited'").bind(inv.id),
  ]);
  return json({ ok: true, devices: mine.length + 1 }, 201, { 'set-cookie': await openSession(db, { userId: inv.id, credentialId: cred.id }) });
}

const creationOptions = (rp, challenge, user, exclude = []) => ({
  challenge, rp: { id: rp.id, name: RP_NAME }, user: { id: user.id, name: user.name, displayName: user.name },
  pubKeyCredParams: ALGS.map((alg) => ({ type: 'public-key', alg })), timeout: 300000, attestation: 'none',
  authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
  excludeCredentials: exclude.map((id) => ({ type: 'public-key', id })),
});
const BAD_PASSKEY = 'El dispositivo no ha dado una passkey válida. Prueba otra vez o con otro dispositivo.';
const insertCredential = (db, cred, userId, rp, label, t) => db.prepare('INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, counter, transports, synced, label, created, used) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .bind(cred.id, userId, rp.id, cred.publicKey, cred.alg, cred.counter, JSON.stringify(cred.transports), cred.synced ? 1 : 0, clean(label, 60) || 'Dispositivo', t, t);

/** Cuenta pública: la persona no existe hasta que su passkey se ha comprobado. El papel es siempre «user». */
async function signup(request, env, db, step, body, who) {
  const rp = relyingParty(request, env);
  if (!rp) return fail(`Abre la guía en ${mainOrigin}`, 400, 'site');
  if (!signupOpen(request, env)) return fail('Las cuentas todavía no están abiertas.', 403, 'closed');
  if (who?.id) return fail('Ya has entrado con una cuenta.', 409);
  if (step === 'options') {
    const name = cleanCredit(body.name);
    if (!name) return fail('Pon un nombre o alias, sin enlaces ni teléfonos.');
    if (!await signupAllowed(db, request, now())) return fail('Se han creado muchas cuentas desde esta conexión. Prueba dentro de un rato.', 429);
    const user = { id: random(16), name };
    return json({ publicKey: creationOptions(rp, await newChallenge(db, 'signup', JSON.stringify(user)), user) });
  }
  let cred, user;
  try {
    const spent = await spend(db, readClientData(body.credential.response.clientDataJSON, 'webauthn.create', rp), 'signup');
    if (!spent) return fail('La petición ha caducado. Vuelve a intentarlo.', 400, 'expired');
    user = JSON.parse(spent.subject);
    cred = await verifyRegistration(body.credential, rp);
  } catch (e) { console.warn('alta rechazada:', e?.message); return fail(BAD_PASSKEY); }
  if (await db.prepare('SELECT 1 AS x FROM auth_credentials WHERE id = ?').bind(cred.id).first()) return fail('Esta passkey ya está dada de alta.', 409);
  const t = now();
  await db.batch([
    db.prepare("INSERT INTO auth_users (id, name, role, status, created) VALUES (?, ?, 'user', 'active', ?)").bind(user.id, user.name, t),
    insertCredential(db, cred, user.id, rp, body.label, t),
  ]);
  return json({ ok: true, synced: cred.synced }, 201, { 'set-cookie': await openSession(db, { userId: user.id, credentialId: cred.id }) });
}

/** Lo que cada persona gestiona de su cuenta. Las del equipo se gestionan en /admin/accesos/. */
async function account(request, db, who, body) {
  if (who.role !== 'user') return fail('Tu acceso también es de administración: se gestiona en /admin/accesos/.', 409);
  if (request.method === 'PUT') {
    const name = cleanCredit(body.name);
    if (!name) return fail('Pon un nombre o alias, sin enlaces ni teléfonos.');
    await db.prepare('UPDATE auth_users SET name = ? WHERE id = ?').bind(name, who.id).run();
    return json({ ok: true, name });
  }
  if (request.method === 'DELETE') {
    await pushSchema(db);
    await deleteAccount(db, who.id);
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  }
  return fail('método no permitido', 405);
}

async function devices(request, db, who, [id], body) {
  const m = request.method;
  if (!who?.id) return fail('Entra con tu passkey.', 401);
  const mine = await devicesOf(db, who.id);
  if (m === 'GET' && !id) return json({ devices: mine.map((d) => ({ ...device(d), current: d.id === who.credential })), max: MAX_DEVICES });
  if (m === 'POST' && id === 'invite') {
    if (mine.length >= MAX_DEVICES) return fail(`Ya tienes ${MAX_DEVICES} dispositivos. Quita uno antes de añadir otro.`, 409, 'full');
    return json(await invite(db, request, who.id, 'device', who.role), 201);
  }
  if (m === 'DELETE' && id) {
    if (!mine.some((d) => d.id === id)) return fail('Ese dispositivo ya no está.', 404);
    if (mine.length < 2) return fail('Es tu único dispositivo: añade otro antes de quitarlo.', 409);
    await removeDevice(db, who.id, id);
    return json({ ok: true, out: id === who.credential });
  }
  return fail('no encontrado', 404);
}

async function users(request, db, who, [id, action, sub], body) {
  const m = request.method;
  if (!id) {
    if (m === 'GET') {
      const [people, creds, invites] = await Promise.all([
        db.prepare("SELECT id, name, role, status, created, revoked FROM auth_users WHERE role != 'user' ORDER BY created").all(),
        db.prepare("SELECT c.* FROM auth_credentials c JOIN auth_users u ON u.id = c.user_id WHERE u.role != 'user' ORDER BY c.created").all(),
        db.prepare('SELECT user_id, expires FROM auth_invites WHERE used IS NULL AND expires > ?').bind(now()).all(),
      ]);
      return json({
        users: people.results.map((u) => ({
          ...u, me: u.id === who.id, devices: creds.results.filter((c) => c.user_id === u.id).map(device),
          invite: invites.results.find((i) => i.user_id === u.id)?.expires || null,
        })),
      });
    }
    if (m !== 'POST') return fail('método no permitido', 405);
    const name = clean(body.name, 60);
    if (!name) return fail('Falta el nombre.');
    if (!STAFF.includes(body.role)) return fail('Papel no válido.');
    const uid = random(16);
    await db.prepare("INSERT INTO auth_users (id, name, role, status, created) VALUES (?, ?, ?, 'invited', ?)").bind(uid, name, body.role, now()).run();
    return json({ id: uid, name, ...await invite(db, request, uid, 'person') }, 201);
  }
  const u = await db.prepare("SELECT * FROM auth_users WHERE id = ? AND role != 'user'").bind(id).first();
  if (!u) return fail('Esa persona ya no está.', 404);
  const last = async () => u.role === 'owner' && u.status === 'active' && !await otherOwner(db, u.id);
  const LAST = 'Es la única persona responsable: antes da ese papel a otra.';

  if (m === 'PUT' && !action) {
    const role = body.role ?? u.role, name = 'name' in body ? clean(body.name, 60) : u.name;
    if (!STAFF.includes(role)) return fail('Papel no válido.');
    if (!name) return fail('Falta el nombre.');
    if (role !== 'owner' && await last()) return fail(LAST, 409);
    await db.prepare('UPDATE auth_users SET name = ?, role = ? WHERE id = ?').bind(name, role, id).run();
    return json({ ok: true });
  }
  if (m === 'POST' && action === 'invite') {
    if ((await devicesOf(db, id)).length >= MAX_DEVICES) return fail(`Ya tiene ${MAX_DEVICES} dispositivos. Quita el que haya perdido y crea el enlace.`, 409, 'full');
    if (u.status === 'revoked') await db.prepare("UPDATE auth_users SET status = 'invited', revoked = NULL WHERE id = ?").bind(id).run();
    return json({ id, name: u.name, ...await invite(db, request, id, 'person') }, 201);
  }
  if (m === 'POST' && action === 'revoke') {
    if (await last()) return fail(LAST, 409);
    await pushSchema(db);
    await db.batch([
      db.prepare("UPDATE auth_users SET status = 'revoked', revoked = ? WHERE id = ?").bind(now(), id),
      ...['auth_sessions', 'auth_credentials', 'auth_invites'].map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(id)),
      // Su móvil deja de recibir los avisos de moderación.
      db.prepare('UPDATE subs SET admin = 0, admin_user = NULL WHERE admin_user = ?').bind(id),
    ]);
    return json({ ok: true });
  }
  if (m === 'DELETE' && action === 'devices' && sub) {
    await removeDevice(db, id, sub);
    return json({ ok: true });
  }
  if (m === 'DELETE' && !action) {
    if (u.status === 'active') return fail('Retira primero su acceso.', 409);
    await db.batch(['auth_sessions', 'auth_credentials', 'auth_invites'].map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(id))
      .concat(db.prepare('DELETE FROM auth_users WHERE id = ?').bind(id)));
    return json({ ok: true });
  }
  return fail('no encontrado', 404);
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  const [area = '', ...rest] = params.path || [];
  const m = request.method;
  // También sin sesión: nadie puede abrir o cerrar una sesión desde otra web.
  if (!request.headers.has('authorization') && !sameOrigin(request)) return fail('origen no permitido', 403);
  await ensureAuth(db);
  let body = {};
  if (m === 'POST' || m === 'PUT') {
    const text = await request.text();
    if (text.length > 60000) return fail('demasiado grande', 413);
    try { body = JSON.parse(text || '{}'); } catch { return fail('JSON no válido'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('JSON no válido');
  }

  if (area === 'login' && m === 'POST' && ['options', 'verify'].includes(rest[0])) return login(request, env, db, rest[0], body);
  if (area === 'register' && m === 'POST' && ['options', 'verify'].includes(rest[0])) return register(request, env, db, rest[0], body);
  if (area === 'emergency' && m === 'POST') {
    if (!env.ADMIN_TOKEN) return fail('Falta la variable ADMIN_TOKEN en Cloudflare', 503);
    if (!isAdminToken(body.token, env)) return fail('La clave no es correcta.', 401);
    return json({ ok: true }, 200, { 'set-cookie': await openSession(db) });
  }

  const who = await whoami(request, env);
  if (area === 'me' && m === 'GET') {
    const count = who?.id ? (await devicesOf(db, who.id)).length : 0;
    return json({
      user: who && who.role !== 'user' ? { id: who.id, name: who.name, role: who.role, via: who.via, devices: count, max: MAX_DEVICES } : null,
      account: who?.id ? { name: who.name, staff: who.role !== 'user', devices: count, max: MAX_DEVICES } : null, signup: signupOpen(request, env) && !!relyingParty(request, env),
      areas: who ? Object.keys(AREAS).filter((a) => canRole(who.role, a)) : [],
      passkeys: !!relyingParty(request, env), site: `${mainOrigin}/admin/`,
    });
  }
  if (area === 'logout' && m === 'POST') {
    if (who?.session) await db.prepare('DELETE FROM auth_sessions WHERE hash = ?').bind(who.session).run();
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  }
  if (area === 'signup' && m === 'POST' && ['options', 'verify'].includes(rest[0])) return signup(request, env, db, rest[0], body, who);
  if (area === 'link' && m === 'POST') {
    if (!who?.id) return fail('Entra con tu passkey.', 401);
    await linkBrowser(db, who.id, body.cid, body.proposals);
    return json({ ok: true });
  }
  if (area === 'account') {
    if (!who?.id) return fail('Entra con tu passkey.', 401);
    if (m === 'DELETE' && now() - who.verified > FRESH_SECONDS) return fail('Confirma que eres tú para hacer este cambio.', 403, 'verify');
    return account(request, db, who, body);
  }
  if (area === 'devices' || area === 'users') {
    if (area === 'users') { const no = await deny(request, env, 'accesos'); if (no) return no; }
    else if (!who?.id) return fail('Entra con tu passkey.', 401);
    // Un móvil olvidado con la sesión abierta no basta para dar ni quitar accesos.
    if (m !== 'GET' && now() - who.verified > FRESH_SECONDS) return fail('Confirma que eres tú para hacer este cambio.', 403, 'verify');
    return area === 'users' ? users(request, db, who, rest, body) : devices(request, db, who, rest, body);
  }
  return fail('no encontrado', 404);
}
