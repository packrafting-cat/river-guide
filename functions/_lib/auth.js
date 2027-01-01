/**
 * Quién hace la petición y qué puede hacer. ÚNICO sitio donde se comprueba el acceso: ninguna otra función
 * debe leer ADMIN_TOKEN ni la cookie de sesión (lo vigila scripts/auth.test.mjs).
 *
 * Tres formas de entrar:
 *   1. Authorization: Bearer ADMIN_TOKEN → procesos automáticos (Apps Script…). Puede todo.
 *   2. Cookie de sesión → personas. Se abre con una passkey o, en una emergencia, con ADMIN_TOKEN (una hora).
 *   3. El conector de Claude (/mcp): actúa por la persona responsable que le dio permiso (_lib/conector.js), sin la zona «accesos».
 * Los workflows de GitHub no pasan por aquí: usan OIDC (_lib/ingest-oidc.js y /api/push).
 *
 * Uso en una función:
 *   const no = await deny(request, env, 'hoja'); if (no) return no;     // corta con 401 o 403
 *   const who = await allowed(request, env, 'propuestas');              // null si no puede
 *
 * Pensado también para usuarios públicos: serían filas de auth_users con el papel «user», que no abre
 * ninguna zona de AREAS.
 */
const enc = new TextEncoder();
export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const random = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
export const sha = async (s) => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
export const now = () => Math.floor(Date.now() / 1000);

/** De menos a más. Cada papel incluye lo de los anteriores. */
export const ROLES = ['user', 'moderator', 'editor', 'owner'];
/** Papel mínimo de cada zona. Una zona que no esté aquí no se abre a nadie. */
export const AREAS = {
  comunidad: 'moderator', propuestas: 'moderator', backlog: 'moderator', avisos: 'moderator',
  fotos: 'editor', gpx: 'editor', trazados: 'editor', hoja: 'editor', companeros: 'editor', regalos: 'editor', estadisticas: 'editor', calendario: 'editor', sincronizar: 'editor', mensajes: 'editor',
  accesos: 'owner', push: 'owner', redes: 'owner', compras: 'owner', // quien organiza una compra gestiona solo la suya, en /compras/
};
export const canRole = (role, area) => Object.hasOwn(AREAS, area) && ROLES.indexOf(role) >= ROLES.indexOf(AREAS[area]);

export const COOKIE = '__Host-rg_session';
export const SESSION_DAYS = 30;
/** Cuentas públicas: un año, que se renueva al usar la guía. Así casi nunca hay que volver a entrar. */
export const USER_SESSION_DAYS = 365;
const sessionLife = (role) => (role === 'user' ? USER_SESSION_DAYS : SESSION_DAYS) * 86400;
const EMERGENCY_HOURS = 1;
/** Para dar, cambiar o quitar accesos hay que haber usado la passkey hace menos de esto. */
export const FRESH_SECONDS = 10 * 60;

const json = (data, status) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

/** El nombre se ve en la guía: sin la palabra «passkey» que a veces se añade al crear el acceso. */
export const personName = (s) => s.replace(/(?:[\s·(–-]+pass-?key\)?)+$/i, '').trim();

const ready = new WeakSet();
export async function ensureAuth(db) {
  if (ready.has(db)) return;
  await db.batch([
    // id: aleatorio; es también el «user handle» de la passkey. Sin email ni otros datos personales.
    db.prepare("CREATE TABLE IF NOT EXISTS auth_users (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, revoked INTEGER)"),
    db.prepare('CREATE TABLE IF NOT EXISTS auth_credentials (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, rp_id TEXT NOT NULL, public_key TEXT NOT NULL, alg INTEGER NOT NULL, counter INTEGER NOT NULL DEFAULT 0, transports TEXT, synced INTEGER NOT NULL DEFAULT 0, label TEXT, created INTEGER NOT NULL, used INTEGER)'),
    db.prepare('CREATE INDEX IF NOT EXISTS auth_credentials_user ON auth_credentials(user_id)'),
    // De invitaciones, sesiones y retos solo se guarda la huella: con la base de datos no se puede entrar.
    db.prepare('CREATE TABLE IF NOT EXISTS auth_invites (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS auth_sessions (hash TEXT PRIMARY KEY, user_id TEXT, credential_id TEXT, created INTEGER NOT NULL, verified INTEGER NOT NULL, expires INTEGER NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id)'),
    db.prepare('CREATE TABLE IF NOT EXISTS auth_challenges (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, subject TEXT, expires INTEGER NOT NULL)'),
    // Nombres guardados antes de personName().
    db.prepare("UPDATE auth_users SET name = TRIM(SUBSTR(name, 1, LENGTH(name) - 8)) WHERE LOWER(name) LIKE '_% passkey'"),
  ]);
  ready.add(db);
}

const bearer = (request) => (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
/** Compara con ADMIN_TOKEN sin revelar por el tiempo cuánto coincide. */
export function isAdminToken(value, env) {
  const a = enc.encode(String(value || '').trim()), b = enc.encode(String(env.ADMIN_TOKEN || '').trim());
  if (!a.length || !b.length || a.length !== b.length) return false;
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

function cookie(request) {
  for (const p of (request.headers.get('cookie') || '').split(';')) {
    const i = p.indexOf('=');
    if (i > 0 && p.slice(0, i).trim() === COOKIE) return p.slice(i + 1).trim();
  }
  return '';
}
/**
 * La cookie viaja sola, así que un cambio solo vale si sale de una página de la propia guía. SameSite no basta:
 * blog.packrafting.cat y los demás subdominios cuentan como el «mismo sitio».
 */
export function sameOrigin(request) {
  if (request.method === 'GET' || request.method === 'HEAD') return true;
  return request.headers.get('origin') === new URL(request.url).origin;
}

async function resolve(request, env) {
  // Con cabecera Authorization solo cuenta la cabecera (la clave o un OIDC, que se comprueba en su función).
  if (request.headers.has('authorization')) return isAdminToken(bearer(request), env) ? { via: 'token', role: 'owner', id: null, name: '', verified: now() } : null;
  const c = cookie(request);
  if (!/^[\w-]{43}$/.test(c) || !env.DB || !sameOrigin(request)) return null;
  const hash = await sha(c);
  const s = await env.DB.prepare(`SELECT s.user_id, s.credential_id, s.verified, s.expires, u.name, u.role, u.status, c.id AS cred
    FROM auth_sessions s LEFT JOIN auth_users u ON u.id = s.user_id LEFT JOIN auth_credentials c ON c.id = s.credential_id AND c.user_id = s.user_id
    WHERE s.hash = ?`).bind(hash).first().catch(() => null);
  if (!s || s.expires <= now()) return null;
  if (!s.user_id) return env.ADMIN_TOKEN ? { via: 'emergency', role: 'owner', id: null, name: '', verified: s.verified, session: hash } : null;
  // Ha entrado con un código por email (_lib/codigo.js): sin passkey. Solo para cuentas públicas; si pasa a ser del equipo, deja de valer.
  if (!s.credential_id) return s.status === 'active' && s.role === 'user' ? { via: 'codigo', role: s.role, id: s.user_id, name: s.name, verified: s.verified, credential: null, session: hash } : null;
  // Retirar a la persona o su dispositivo corta la sesión en la siguiente petición.
  if (s.status !== 'active' || !s.cred || !ROLES.includes(s.role)) return null;
  return { via: 'passkey', role: s.role, id: s.user_id, name: s.name, verified: s.verified, credential: s.credential_id, session: hash };
}
const seen = new WeakMap();
/** Quién hace la petición, o null. Se consulta una sola vez por petición. */
export function whoami(request, env) {
  if (!seen.has(request)) seen.set(request, resolve(request, env));
  return seen.get(request);
}
/** Da por identificada una petición interna del conector. Solo la llama functions/mcp.js, tras comprobar su permiso. */
export function actAs(request, who) { seen.set(request, Promise.resolve(who)); return request; }
/** El conector no entra en «accesos» ni aunque lo haya conectado la persona responsable: no puede dar ni quitar permisos. */
const may = (who, area) => canRole(who.role, area) && !(who.via === 'conector' && area === 'accesos');
export async function allowed(request, env, area) {
  const who = await whoami(request, env);
  return who && may(who, area) ? who : null;
}
/** null si puede; si no, la respuesta de error que hay que devolver. */
export async function deny(request, env, area) {
  const who = await whoami(request, env);
  if (who) return may(who, area) ? null : json({ error: 'Tu acceso no incluye esta parte.' }, 403);
  if (!env.ADMIN_TOKEN) return json({ error: 'Entra con tu passkey. (Falta la variable ADMIN_TOKEN en Cloudflare para los procesos automáticos.)' }, 503);
  return json({ error: 'no autorizado' }, 401);
}

export const sessionCookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
/** Abre una sesión y devuelve la cabecera set-cookie. Sin userId es el acceso de emergencia. */
export async function openSession(db, { userId = null, credentialId = null, role = null } = {}) {
  const value = random(), t = now(), life = userId ? sessionLife(role) : EMERGENCY_HOURS * 3600;
  await db.batch([
    db.prepare('DELETE FROM auth_sessions WHERE expires <= ?').bind(t),
    db.prepare('INSERT INTO auth_sessions (hash, user_id, credential_id, created, verified, expires) VALUES (?, ?, ?, ?, ?, ?)').bind(await sha(value), userId, credentialId, t, t, t + life),
  ]);
  return sessionCookie(value, life);
}
/**
 * Alarga la sesión de una cuenta pública, como mucho una vez al día. Las del equipo no se alargan. No cuenta como
 * haber usado la passkey: lo delicado la sigue pidiendo. → cabecera set-cookie, o null.
 */
export async function renewSession(request, db, who) {
  if (!['passkey', 'codigo'].includes(who?.via) || who.role !== 'user') return null;
  const t = now(), life = sessionLife('user');
  const r = await db.prepare('UPDATE auth_sessions SET expires = ? WHERE hash = ? AND expires < ? RETURNING hash').bind(t + life, who.session, t + life - 86400).first().catch(() => null); // si la base de datos no deja escribir, la sesión sigue valiendo
  return r ? sessionCookie(cookie(request), life) : null;
}
