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
 *   POST   /api/auth/register/info           { invite } → { name, member, email } de quién es, sin gastarla
 *   POST   /api/auth/register/join           { invite } une una invitación de socio a la cuenta con la que he entrado
 *   POST   /api/auth/signup/options          { name } → reto para abrir una cuenta pública (papel «user»)
 *   POST   /api/auth/signup/verify           { credential, label } → crea la cuenta y entra
 *   POST   /api/auth/code                    { email, lang } → { ticket, sent } manda un código para entrar. Responde igual exista o no la cuenta
 *   POST   /api/auth/code/verify             { ticket, code, lang } → { como: 'entra' | 'socio' | 'nueva', name, passkey } entra, o crea la cuenta. passkey: se puede guardar una aquí
 *   POST   /api/auth/code/own                { lang } → { ticket, sent } a mi email, para confirmar que soy yo; se gasta también en code/verify
 *   POST   /api/auth/passkey/options · verify { credential, label } guarda en este dispositivo una passkey de mi cuenta (cuenta pública)
 *   POST   /api/auth/logout/otros            cierra mi sesión en los demás dispositivos           (cuenta pública)
 *   PUT    /api/auth/account                 { name } cambia mi nombre                           (cuenta pública)
 *   DELETE /api/auth/account                 borra mi cuenta                                     (cuenta pública)
 *   GET    /api/auth/foto?v=<huella>         mi foto de perfil; solo la ve su dueño
 *   PUT    /api/auth/foto                    cambia mi foto (JPEG ya recortado) → { photo }
 *   DELETE /api/auth/foto                    quita mi foto
 *   PUT    /api/auth/email                   { email, lang } manda un enlace para confirmar mi email de recuperación (cuenta pública)
 *   DELETE /api/auth/email                   quita mi email
 *   PUT    /api/auth/avisos                  { companion | photos | tuyas: true | false, lang } email cuando me apuntan en un descenso, cuando faltan sus fotos o cuando hay fotos nuevas mías
 *   POST   /api/auth/email/confirm           { code } confirma la dirección
 *   POST   /api/auth/recover                 { email, lang } manda un enlace para volver a entrar. Responde igual exista o no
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
 *   GET    /api/auth/cuentas                 cuentas públicas y cuántas aportaciones tienen      (responsable)
 *   GET    /api/auth/cuentas/<id>            todo lo de una cuenta: qué se borra y qué se queda  (responsable)
 *   POST   /api/auth/cuentas/<id>/borrar     { name } borra la cuenta y sus aportaciones         (responsable)
 *   GET    /api/auth/socios                  socios invitados                                    (responsable)
 *   POST   /api/auth/socios                  { people: [{ name, email, number, paid, lang, phone }] }   (responsable)
 *   PUT    /api/auth/socios/<id>             { name?, email?, number?, paid?, lang?, phone? }            (responsable)
 *   DELETE /api/auth/socios/<id>             lo quita de la lista                                (responsable)
 *   GET    /api/auth/socios/<id>/preview     el email que recibiría, sin enviar nada             (responsable)
 *   POST   /api/auth/socios/<id>/send        le envía la invitación                              (responsable)
 *   PUT    /api/auth/socios/enlace/<cuenta>  { companion } su ficha de compañero; null, ninguna  (responsable)
 *   PUT    /api/auth/socios/google          { accounts: [{ id, google }] } su cuenta de @packrafting.cat; vacía, se quita (responsable)
 *   POST   /api/auth/socios/<id>/welcome    { via? } → { subject, text, mail }. Con via (wa, copy, mail), la da por enviada o la envía (responsable)
 *   DELETE /api/auth/socios/<id>/help       ya puede entrar en su cuenta                         (responsable)
 *   POST   /api/auth/google                  { email?, lang } no puedo entrar en mi cuenta de @packrafting.cat. Sin sesión, responde igual sea socio o no
 *   POST   /api/auth/socios/<id>/link        { text, expires } mensaje con su enlace, para copiar (responsable)
 */
import {
  AREAS, FRESH_SECONDS, ROLES, canRole, deny, ensureAuth, isAdminToken, now, openSession, personName, random, renewSession, sameOrigin, sessionCookie, sha, whoami,
} from '../../_lib/auth.js';
import { ALGS, RP_NAME, mainOrigin, readClientData, relyingParty, verifyAssertion, verifyRegistration } from '../../_lib/webauthn.js';
import { cleanCredit } from '../../_lib/credits.js';
import { accountContents, deleteAccount, linkBrowser, publicAccounts, signupAllowed, signupOpen } from '../../_lib/accounts.js';
import { askPref, setAskPref } from '../../_lib/fotos-pedir.js';
import { setTuyasPref, tuyasPref } from '../../_lib/fotos-tuyas.js';
import { mailPref, setMailPref, startMailPref } from '../../_lib/companeros-avisos.js';
import { EMAIL_TABLES, indexes, mask, normalizeEmail, open as openEmail, seal } from '../../_lib/emails.js';
import { CAPS, MAIL_TABLES, mailLang, mailReady, roomFor, sendMail, tryAllowed } from '../../_lib/mail.js';
import { accountPhoto, dropPhoto, ownPhoto } from '../../_lib/cuenta-foto.js';
import { publicFichaOf } from '../../_lib/links.js';
import { askByEmail, askMine, googleOf } from '../../_lib/cuentas-google.js';
import { ensureMembers, memberConfirmed, memberInvite, memberJoined, memberLink, members } from '../../_lib/members.js';
import { CODE_TABLE, entrarCon, gastar, pedir, provisional } from '../../_lib/codigo.js';
import { pasar } from '../../_lib/escudo.js';
import { notifyAdmins, schema as pushSchema } from '../../_lib/push.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});
const fail = (error, status = 400, code) => json({ error, ...(code ? { code } : {}) }, status);
const MAX_DEVICES = 2;
const CHALLENGE_SECONDS = 5 * 60;
const INVITE_SECONDS = { person: 3 * 86400, device: 3600, recover: 1800 };
const CONFIRM_SECONDS = 86400;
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

const readyMail = new WeakSet();
async function ensureMail(db) {
  if (readyMail.has(db)) return;
  await db.batch([...EMAIL_TABLES, ...MAIL_TABLES, CODE_TABLE].map((q) => db.prepare(q)));
  // recover = 1: al usar el enlace se quitan los dispositivos anteriores.
  try { await db.prepare('ALTER TABLE auth_invites ADD COLUMN recover INTEGER NOT NULL DEFAULT 0').run(); } catch { /* ya existe */ }
  // shared = 1: enlace de socio para enviar por WhatsApp. No demuestra que el email de la lista sea suyo.
  try { await db.prepare('ALTER TABLE auth_invites ADD COLUMN shared INTEGER NOT NULL DEFAULT 0').run(); } catch { /* ya existe */ }
  readyMail.add(db);
}

/** Enlace de un solo uso. El secreto va detrás de «#»: no llega al servidor ni a los registros al abrirlo. */
async function invite(db, request, userId, kind, role) {
  const code = random(), t = now(), expires = t + INVITE_SECONDS[kind];
  await db.batch([
    db.prepare('DELETE FROM auth_invites WHERE user_id = ? OR expires <= ?').bind(userId, t), // el nuevo sustituye al anterior
    db.prepare('INSERT INTO auth_invites (hash, user_id, created, expires, recover) VALUES (?, ?, ?, ?, ?)').bind(await sha(code), userId, t, expires, kind === 'recover' ? 1 : 0),
  ]);
  return { url: `${new URL(request.url).origin}${role === 'user' ? (kind === 'recover' ? '/mi/#recuperar=' : '/mi/#alta=') : '/admin/accesos/alta/#'}${code}`, expires };
}
const openInvite = async (db, code) => (typeof code === 'string' && /^[\w-]{43}$/.test(code)
  ? db.prepare("SELECT i.hash, i.recover, i.shared, u.id, u.name, u.role, u.status FROM auth_invites i JOIN auth_users u ON u.id = i.user_id WHERE i.hash = ? AND i.used IS NULL AND i.expires > ? AND u.status != 'revoked'").bind(await sha(code), now()).first()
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
    const saved = await db.prepare("SELECT c.*, u.id AS uid, u.role FROM auth_credentials c JOIN auth_users u ON u.id = c.user_id WHERE c.id = ? AND c.rp_id = ? AND u.status = 'active'").bind(String(c.id), rp.id).first();
    if (saved && (!c.response.userHandle || c.response.userHandle === saved.uid)) {
      const v = await verifyAssertion(c, saved, rp);
      ok = { saved, v };
    }
  } catch (e) { console.warn('passkey rechazada:', e?.message); }
  if (!ok) return fail('Esta passkey no tiene acceso. Si te lo han retirado o has borrado el dispositivo, pide un enlace nuevo.', 401, 'unknown');
  const { saved, v } = ok;
  await db.prepare('UPDATE auth_credentials SET counter = ?, synced = ?, used = ? WHERE id = ?').bind(v.counter, v.synced ? 1 : 0, now(), saved.id).run();
  return json({ ok: true }, 200, { 'set-cookie': await openSession(db, { userId: saved.uid, credentialId: saved.id, role: saved.role }) });
}

async function register(request, env, db, step, body, who) {
  const rp = relyingParty(request, env);
  if (!rp) return fail(`Abre el enlace en ${mainOrigin}`, 400, 'site');
  const inv = await openInvite(db, body.invite);
  if (!inv) return fail(BAD_INVITE, 410, 'invite');
  // Solo las cuentas preparadas para un socio están sin estrenar y con el papel «user».
  const member = inv.role === 'user' && inv.status === 'invited' ? await memberInvite(db, env, inv.id) : null;
  if (step === 'info') return json({ name: inv.name, member: !!member, email: (!inv.shared && member?.email) || null });
  if (step === 'join') {
    if (!member) return fail(BAD_INVITE, 410, 'invite');
    if (!who?.id) return fail('Entra con tu passkey.', 401);
    // Le pone un email de recuperación a la cuenta: hay que haber usado la passkey hace poco.
    if (now() - who.verified > FRESH_SECONDS) return fail('Confirma que eres tú para hacer este cambio.', 403, 'verify');
    const t = now();
    if (!await db.prepare('UPDATE auth_invites SET used = ? WHERE hash = ? AND used IS NULL AND expires > ? RETURNING hash').bind(t, inv.hash, t).first()) return fail(BAD_INVITE, 410, 'invite');
    await memberLink(db, env, member.row, who, t, !inv.shared);
    return json({ ok: true });
  }
  const mine = await devicesOf(db, inv.id);
  if (!inv.recover && mine.length >= MAX_DEVICES) return fail(`Ya hay ${MAX_DEVICES} dispositivos. Quita uno antes de añadir otro.`, 409, 'full');
  if (step === 'options') {
    if (member && 'name' in body) {
      const name = personName(cleanCredit(body.name));
      if (!name) return fail('Pon un nombre o alias, sin enlaces ni teléfonos.');
      await db.prepare("UPDATE auth_users SET name = ? WHERE id = ? AND status = 'invited'").bind(name, inv.id).run();
      inv.name = name;
    }
    return json({
      user: { name: inv.name, role: inv.role, first: !mine.length, recover: !!inv.recover },
      publicKey: creationOptions(rp, await newChallenge(db, 'register', inv.hash), inv, (inv.recover ? [] : mine).filter((d) => d.rp_id === rp.id).map((d) => d.id)),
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
    ...(inv.recover ? ['auth_sessions', 'auth_credentials'].map((x) => db.prepare(`DELETE FROM ${x} WHERE user_id = ?`).bind(inv.id)) : []),
    insertCredential(db, cred, inv.id, rp, body.label, t),
    db.prepare("UPDATE auth_users SET status = 'active' WHERE id = ? AND status = 'invited'").bind(inv.id),
    // Un socio puede tener dos enlaces, el del email y el de WhatsApp: al usar uno, el otro ya no abre su cuenta.
    ...(member ? [db.prepare('DELETE FROM auth_invites WHERE user_id = ? AND hash <> ?').bind(inv.id, inv.hash)] : []),
  ]);
  // La cuenta ya vale aunque esto falle.
  if (member) await memberJoined(db, env, inv.id, t, !inv.shared).catch((e) => console.error('socio:', e?.message));
  return json({ ok: true, devices: inv.recover ? 1 : mine.length + 1 }, 201, { 'set-cookie': await openSession(db, { userId: inv.id, credentialId: cred.id, role: inv.role }) });
}

/** Cómo sale la llave en el móvil (Sergi, 2/1/2027): de quién es y de dónde. Solo con el nombre, «Palista 1234» no dice nada en la lista de claves. */
const keyName = (name) => `${name} · The River Guide`;
const creationOptions = (rp, challenge, user, exclude = []) => ({
  challenge, rp: { id: rp.id, name: RP_NAME }, user: { id: user.id, name: keyName(user.name), displayName: keyName(user.name) },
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
    // La guía de inicio no pide nombre: propone como alias lo que va antes de la @ del email. Si no hay email o no vale
    // como nombre (un teléfono, solo cifras…), se pone uno provisional. Se cambia en «Mi guía».
    const name = personName(cleanCredit(body.name ?? body.alias)) || (body.name === undefined ? provisional() : '');
    if (!name) return fail('Pon un nombre o alias, sin enlaces ni teléfonos.');
    if (!await signupAllowed(db, request, now())) return fail('Se han creado muchas cuentas desde esta conexión. Prueba dentro de un rato.', 429);
    const stop = await pasar(request, env, db, 'alta');
    if (stop) return stop;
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
  return json({ ok: true, synced: cred.synced }, 201, { 'set-cookie': await openSession(db, { userId: user.id, credentialId: cred.id, role: 'user' }) });
}

const NO_MAIL = 'Hoy no podemos enviar más emails. Prueba mañana.';
const NO_ADDRESS = 'Ya hemos enviado varios emails a esta dirección en las últimas 24 horas. Usa el enlace del último, prueba con otra dirección o espera a mañana.';
/** Email de recuperación. No se usa para nada más. */
async function email(request, env, db, who, step, body) {
  if (!mailReady(env)) return fail('El email todavía no está disponible.', 503, 'mail');
  const m = request.method, t = now();
  if (m === 'POST' && step === 'confirm') {
    // Sin sesión: el email se puede abrir en otro navegador. Hay que pulsar un botón, para que un antivirus que visite el enlace no lo gaste.
    // Con la sesión de esa misma cuenta abierta, la página confirma sola («auto»): un antivirus no la tiene.
    if (body.auto && typeof body.code === 'string') {
      const own = await db.prepare('SELECT user_id FROM auth_email_codes WHERE hash = ? AND expires > ?').bind(await sha(body.code), t).first();
      if (own && own.user_id !== who?.id) return fail('Pulsa el botón para confirmar tu email.', 409, 'press');
    }
    const c = typeof body.code === 'string' && /^[\w-]{43}$/.test(body.code)
      ? await db.prepare('DELETE FROM auth_email_codes WHERE hash = ? AND expires > ? RETURNING user_id, enc, idx').bind(await sha(body.code), t).first() : null;
    if (!c || !await db.prepare("SELECT 1 AS x FROM auth_users WHERE id = ? AND role = 'user' AND status = 'active'").bind(c.user_id).first()) return fail('Este enlace ya se ha usado o ha caducado. Pide otro desde Mi guía.', 410, 'invite');
    const all = await indexes(env, await openEmail(env, c.enc, c.user_id));
    if (await db.prepare(`SELECT 1 AS x FROM auth_emails WHERE idx IN (${all.map(() => '?')}) AND user_id <> ?`).bind(...all, c.user_id).first()) return fail('Este email ya está en otra cuenta. Sal de esta y escribe ese email en «Entrar».', 409);
    await db.prepare('INSERT INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET enc = excluded.enc, idx = excluded.idx, created = excluded.created').bind(c.user_id, c.enc, c.idx, t).run();
    await startMailPref(db, c.user_id, body.lang);
    await memberConfirmed(db, env, c.user_id, all, t).catch((e) => console.error('socio:', e?.message));
    return json({ ok: true });
  }
  if (!who?.id) return fail('Entra con tu passkey.', 401);
  if (who.role !== 'user') return fail('Las cuentas de administración no se recuperan por email: otra persona responsable te da un enlace nuevo.', 409);
  if (t - who.verified > FRESH_SECONDS) return fail('Confirma que eres tú para hacer este cambio.', 403, 'verify');
  if (m === 'DELETE' && !step) {
    await db.batch(['auth_emails', 'auth_email_codes'].map((x) => db.prepare(`DELETE FROM ${x} WHERE user_id = ?`).bind(who.id)));
    await db.prepare('DELETE FROM mail_avisos WHERE uid = ?').bind(who.id).run().catch(() => {}); // sin tabla todavía
    return json({ ok: true });
  }
  if (m !== 'PUT' || step) return fail('no encontrado', 404);
  const to = normalizeEmail(body.email);
  if (!to) return fail('Revisa el email: parece que no está bien escrito.');
  if (!await tryAllowed(db, await mailIp(request), t)) return fail('Demasiados intentos. Prueba dentro de una hora.', 429);
  const code = random(), hash = await sha(code), [idx] = await indexes(env, to);
  await db.batch([
    db.prepare('DELETE FROM auth_email_codes WHERE expires <= ?').bind(t),
    db.prepare('INSERT INTO auth_email_codes (hash, user_id, enc, idx, expires) VALUES (?, ?, ?, ?, ?)').bind(hash, who.id, await seal(env, to, who.id), idx, t + CONFIRM_SECONDS),
  ]);
  const r = await sendMail(db, env, { kind: 'verify', to, who: idx, lang: mailLang(body.lang), url: `${new URL(request.url).origin}/mi/#correo=${code}`, t, notify: (x) => notifyAdmins(db, x) });
  // El enlace anterior solo deja de valer cuando sale el nuevo.
  if (r === 'full' || r === 'address') {
    await db.prepare('DELETE FROM auth_email_codes WHERE hash = ?').bind(hash).run();
    return r === 'full' ? fail(NO_MAIL, 429, 'full') : fail(NO_ADDRESS, 429, 'address');
  }
  if (r === 'sent') await db.prepare('DELETE FROM auth_email_codes WHERE user_id = ? AND hash <> ?').bind(who.id, hash).run();
  if (r === 'failed') return fail('No se ha podido enviar el email. Prueba dentro de un rato.', 502);
  return json({ ok: true, sent: mask(to) });
}
/** Entrar con un código por email. Ver _lib/codigo.js. */
async function code(request, env, db, who, step, body) {
  if (!mailReady(env)) return fail('El email todavía no está disponible.', 503, 'mail');
  const t = now();
  if (step === 'verify') {
    const r = await gastar(db, env, body.ticket, body.code, t);
    if (r.error) return fail(r.error, r.status, r.code);
    if (r.uid) { // ya había entrado: solo confirma que sigue siendo la misma persona
      if (who?.id !== r.uid) return fail('Este código ha caducado o ya se ha usado. Pide otro.', 410, 'old');
      await db.prepare('UPDATE auth_sessions SET verified = ? WHERE hash = ?').bind(t, who.session).run();
      return json({ ok: true });
    }
    if (who?.id) return fail('Ya has entrado con una cuenta.', 409);
    const x = await entrarCon(request, env, db, r.to, body.lang, t);
    if (x.error) return fail(x.error, x.status, x.code);
    return json({ ok: true, como: x.como, name: x.name, passkey: !!relyingParty(request, env) && (await devicesOf(db, x.uid)).length < MAX_DEVICES }, 200, { 'set-cookie': x.cookie });
  }
  let to;
  if (step === 'own') {
    if (!who?.id || who.role !== 'user') return fail('Entra en tu cuenta.', 401);
    const saved = await db.prepare('SELECT enc FROM auth_emails WHERE user_id = ?').bind(who.id).first();
    if (!saved) return fail('Tu cuenta no tiene email.', 409, 'noemail');
    to = await openEmail(env, saved.enc, who.id);
  } else {
    if (who?.id) return fail('Ya has entrado con una cuenta.', 409);
    to = normalizeEmail(body.email);
    if (!to) return fail('Revisa el email: parece que no está bien escrito.');
  }
  const ip = await mailIp(request);
  if (!await tryAllowed(db, ip && `c${ip}`, t, CAPS.ipCodes)) return fail('Demasiados intentos. Prueba dentro de una hora.', 429);
  const stop = await pasar(request, env, db, 'codigo');
  if (stop) return stop;
  const c = await pedir(db, env, to, { uid: step === 'own' ? who.id : null, t }), [idx] = await indexes(env, to);
  const r = await sendMail(db, env, { kind: 'code', to, who: idx, lang: mailLang(body.lang), data: { code: c.code }, t, notify: (x) => notifyAdmins(db, x) });
  if (r === 'sent') return json({ ok: true, ticket: c.ticket, sent: mask(to) });
  await c.olvidar();
  return r === 'full' ? fail(NO_MAIL, 429, 'full') : r === 'address' ? fail('Ya hemos enviado varios códigos a esta dirección hoy. Usa el último o espera a mañana.', 429, 'address') : fail('No se ha podido enviar el email. Prueba dentro de un rato.', 502);
}
/** Guarda una passkey en este dispositivo para una cuenta en la que ya se ha entrado. */
async function addPasskey(request, env, db, who, step, body) {
  const rp = relyingParty(request, env), t = now();
  if (!rp) return fail(`Abre la guía en ${mainOrigin}`, 400, 'site');
  if (!who?.id) return fail('Entra en tu cuenta.', 401);
  if (who.role !== 'user') return fail('Tu acceso también es de administración: se gestiona en /admin/accesos/.', 409);
  if (t - who.verified > FRESH_SECONDS) return fail('Confirma que eres tú para hacer este cambio.', 403, 'verify');
  const mine = await devicesOf(db, who.id);
  if (mine.length >= MAX_DEVICES) return fail(`Ya hay ${MAX_DEVICES} dispositivos. Quita uno antes de añadir otro.`, 409, 'full');
  if (step === 'options') return json({ publicKey: creationOptions(rp, await newChallenge(db, 'add', who.id), who, mine.filter((d) => d.rp_id === rp.id).map((d) => d.id)) });
  let cred;
  try {
    const spent = await spend(db, readClientData(body.credential.response.clientDataJSON, 'webauthn.create', rp), 'add');
    if (spent?.subject !== who.id) return fail('La petición ha caducado. Vuelve a intentarlo.', 400, 'expired');
    cred = await verifyRegistration(body.credential, rp);
  } catch (e) { console.warn('alta rechazada:', e?.message); return fail(BAD_PASSKEY); }
  if (await db.prepare('SELECT 1 AS x FROM auth_credentials WHERE id = ?').bind(cred.id).first()) return fail('Esta passkey ya está dada de alta.', 409);
  await db.batch([
    insertCredential(db, cred, who.id, rp, body.label, t),
    db.prepare('UPDATE auth_sessions SET credential_id = ?, verified = ? WHERE hash = ? AND credential_id IS NULL').bind(cred.id, t, who.session), // quitar este dispositivo cerrará también esta sesión
  ]);
  return json({ ok: true }, 201);
}

async function mailIp(request) {
  const ip = request.headers.get('cf-connecting-ip');
  return ip ? (await sha(`rg-mail:${ip}`)).slice(0, 24) : '';
}
/** Enlace para volver a entrar. La respuesta es la misma, y tarda lo mismo, haya o no una cuenta con ese email. */
async function recover(request, env, db, body, waitUntil) {
  if (!mailReady(env)) return fail('El email todavía no está disponible.', 503, 'mail');
  const to = normalizeEmail(body.email), t = now();
  if (!to) return fail('Revisa el email: parece que no está bien escrito.');
  if (!await tryAllowed(db, await mailIp(request), t)) return fail('Demasiados intentos. Prueba dentro de una hora.', 429);
  if (!await roomFor(db, 'recover', t)) return fail(NO_MAIL, 429, 'full');
  const stop = await pasar(request, env, db, 'correo');
  if (stop) return stop;
  waitUntil((async () => {
    const all = await indexes(env, to);
    const u = await db.prepare(`SELECT u.id, u.role FROM auth_emails e JOIN auth_users u ON u.id = e.user_id WHERE e.idx IN (${all.map(() => '?')}) AND u.role = 'user' AND u.status = 'active'`).bind(...all).first();
    if (!u) return;
    const { url } = await invite(db, request, u.id, 'recover', u.role);
    await sendMail(db, env, { kind: 'recover', to, who: all[0], lang: mailLang(body.lang), url, t, notify: (x) => notifyAdmins(db, x) });
  })().catch((e) => console.error('recuperar:', e?.message)));
  return json({ ok: true });
}

/** «No puedo entrar en mi cuenta de @packrafting.cat». Con sesión, sin escribir nada; sin ella, con el email que dio a la asociación. */
async function googleHelp(request, env, db, who, body, waitUntil) {
  if (!mailReady(env)) return fail('El email todavía no está disponible.', 503, 'mail');
  const t = now(), notify = (x) => notifyAdmins(db, x);
  await ensureMembers(db);
  if (who?.id) return await askMine(db, who.id, t, notify) ? json({ ok: true }) : fail('Tu cuenta de la guía no tiene ninguna cuenta de @packrafting.cat. Escríbenos y lo miramos.', 404);
  const to = normalizeEmail(body.email);
  if (!to) return fail('Revisa el email: parece que no está bien escrito.');
  if (!await tryAllowed(db, await mailIp(request), t)) return fail('Demasiados intentos. Prueba dentro de una hora.', 429);
  if (!await roomFor(db, 'gremind', t)) return fail(NO_MAIL, 429, 'full');
  const stop = await pasar(request, env, db, 'correo');
  if (stop) return stop;
  waitUntil(askByEmail(db, env, { to, lang: mailLang(body.lang), url: `${new URL(request.url).origin}/mi/`, t, notify }).catch((e) => console.error('cuenta de socio:', e?.message)));
  return json({ ok: true });
}

/** Lo que cada persona gestiona de su cuenta. Las del equipo se gestionan en /admin/accesos/. */
async function account(request, db, who, body) {
  if (who.role !== 'user') return fail('Tu acceso también es de administración: se gestiona en /admin/accesos/.', 409);
  if (request.method === 'PUT') {
    const name = personName(cleanCredit(body.name));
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
    const name = personName(clean(body.name, 60));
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
    const role = body.role ?? u.role, name = 'name' in body ? personName(clean(body.name, 60)) : u.name;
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
    await dropPhoto(db, id);
    return json({ ok: true });
  }
  return fail('no encontrado', 404);
}

/** Cuentas públicas, para la persona responsable. Las del equipo no salen ni se borran aquí. */
async function publicOnes(request, db, [id, action], body) {
  const m = request.method;
  if (m === 'GET' && !id) return json({ accounts: await publicAccounts(db) });
  const it = id && await accountContents(db, id);
  if (!it) return fail('Esa cuenta ya no está, o es del equipo.', 404);
  if (m === 'GET' && !action) return json(it);
  if (m === 'POST' && action === 'borrar') {
    if (body.name !== it.user.name) return fail('El nombre no coincide con el de la cuenta.');
    await pushSchema(db);
    await deleteAccount(db, id, { all: true });
    return json({ ok: true });
  }
  return fail('no encontrado', 404);
}

export async function onRequest({ request, env, params, waitUntil }) {
  const db = env.DB;
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  const [area = '', ...rest] = params.path || [];
  const m = request.method;
  // También sin sesión: nadie puede abrir o cerrar una sesión desde otra web.
  if (!request.headers.has('authorization') && !sameOrigin(request)) return fail('origen no permitido', 403);
  await ensureAuth(db);
  await ensureMail(db);
  if (area === 'foto') { // no es JSON; también para las cuentas del equipo
    const who = await whoami(request, env);
    return who?.id ? ownPhoto(db, who.id, request) : fail('Entra con tu passkey.', 401);
  }
  let body = {};
  if (m === 'POST' || m === 'PUT') {
    const text = await request.text();
    if (text.length > 60000) return fail('demasiado grande', 413);
    try { body = JSON.parse(text || '{}'); } catch { return fail('JSON no válido'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('JSON no válido');
  }

  if (area === 'login' && m === 'POST' && ['options', 'verify'].includes(rest[0])) return login(request, env, db, rest[0], body);
  if (area === 'register' && m === 'POST' && ['options', 'verify', 'info', 'join'].includes(rest[0])) return register(request, env, db, rest[0], body, rest[0] === 'join' ? await whoami(request, env) : null);
  if (area === 'emergency' && m === 'POST') {
    if (!env.ADMIN_TOKEN) return fail('Falta la variable ADMIN_TOKEN en Cloudflare', 503);
    if (!isAdminToken(body.token, env)) return fail('La clave no es correcta.', 401);
    return json({ ok: true }, 200, { 'set-cookie': await openSession(db) });
  }

  const who = await whoami(request, env);
  if (area === 'me' && m === 'GET') {
    const count = who?.id ? (await devicesOf(db, who.id)).length : 0, mail = mailReady(env), renewed = await renewSession(request, db, who);
    const saved = mail && who?.role === 'user' ? await db.prepare('SELECT enc FROM auth_emails WHERE user_id = ?').bind(who.id).first() : null;
    const address = saved ? await openEmail(env, saved.enc, who.id).then(mask, () => '•••') : null; // sin su clave, al menos se puede quitar
    return json({
      user: who && who.role !== 'user' ? { id: who.id, name: who.name, role: who.role, via: who.via, devices: count, max: MAX_DEVICES } : null,
      account: who?.id ? { name: who.name, staff: who.role !== 'user', devices: count, max: MAX_DEVICES, email: address, mailCompanion: address ? await mailPref(db, who.id) : null, mailPhotos: address ? await askPref(db, who.id) : null, mailTuyas: address ? await tuyasPref(db, who.id) : null, ficha: await publicFichaOf(db, who.id), photo: await accountPhoto(db, who.id), google: mail ? await googleOf(db, env, who.id) : null } : null, mail, signup: signupOpen(request, env) && !!relyingParty(request, env),
      areas: who ? Object.keys(AREAS).filter((a) => canRole(who.role, a)) : [],
      passkeys: !!relyingParty(request, env), site: `${mainOrigin}/admin/`,
    }, 200, renewed ? { 'set-cookie': renewed } : {});
  }
  if (area === 'logout' && rest[0] === 'otros' && m === 'POST') {
    if (!who?.id || who.role !== 'user') return fail('Entra en tu cuenta.', 401);
    await db.prepare('DELETE FROM auth_sessions WHERE user_id = ? AND hash <> ?').bind(who.id, who.session).run();
    return json({ ok: true });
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
  if (area === 'avisos' && m === 'PUT') {
    if (!who?.id) return fail('Entra con tu passkey.', 401);
    if (typeof body.photos === 'boolean') { await setAskPref(db, who.id, body.photos); return json({ ok: true }); }
    if (typeof body.tuyas === 'boolean') { await setTuyasPref(db, who.id, body.tuyas); return json({ ok: true }); }
    if (typeof body.companion !== 'boolean') return fail('datos no válidos');
    await setMailPref(db, who.id, body.companion, body.lang);
    return json({ ok: true });
  }
  if (area === 'code' && m === 'POST' && [undefined, 'verify', 'own'].includes(rest[0])) return code(request, env, db, who, rest[0], body);
  if (area === 'passkey' && m === 'POST' && ['options', 'verify'].includes(rest[0])) return addPasskey(request, env, db, who, rest[0], body);
  if (area === 'email') return email(request, env, db, who, rest[0], body);
  if (area === 'recover' && m === 'POST') return recover(request, env, db, body, waitUntil);
  if (area === 'google' && m === 'POST') return googleHelp(request, env, db, who, body, waitUntil);
  if (area === 'account') {
    if (!who?.id) return fail('Entra con tu passkey.', 401);
    if (m === 'DELETE' && now() - who.verified > FRESH_SECONDS) return fail('Confirma que eres tú para hacer este cambio.', 403, 'verify');
    return account(request, db, who, body);
  }
  if (area === 'devices' || area === 'users' || area === 'socios' || area === 'cuentas') {
    if (area !== 'devices') { const no = await deny(request, env, 'accesos'); if (no) return no; }
    else if (!who?.id) return fail('Entra con tu passkey.', 401);
    // Un móvil olvidado con la sesión abierta no basta para dar ni quitar accesos.
    if (m !== 'GET' && now() - who.verified > FRESH_SECONDS) return fail('Confirma que eres tú para hacer este cambio.', 403, 'verify');
    if (area === 'cuentas') return publicOnes(request, db, rest, body);
    if (area === 'socios') {
      if (!mailReady(env)) return fail('El email todavía no está disponible.', 503, 'mail');
      const r = await members({ request, env, db, path: rest, body, notify: (x) => notifyAdmins(db, x) });
      return r.error ? fail(r.error, r.status, r.code) : json(r.data, r.status || 200);
    }
    return area === 'users' ? users(request, db, who, rest, body) : devices(request, db, who, rest, body);
  }
  return fail('no encontrado', 404);
}
