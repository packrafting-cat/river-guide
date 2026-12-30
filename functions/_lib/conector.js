/**
 * Conector de Claude: permisos OAuth para usar la API de la guía desde Claude (functions/mcp.js).
 *
 *  - Lo aprueba una persona responsable en /admin/conectar/, con su passkey. Claude nunca ve la passkey ni ADMIN_TOKEN.
 *  - Actúa por esa persona, con el papel que tenga en cada momento: si pierde el acceso, el conector también.
 *  - Solo sirve en /mcp: su token no abre /api/ ni /admin/.
 *  - En la D1 solo queda la huella de los tokens. El de uso dura una hora; el de renovación cambia cada vez y caduca a los 90 días sin usarse.
 *  - Darse de alta como cliente no escribe nada: solo se admiten las direcciones de vuelta de Claude.
 */
import { now, random, sha } from './auth.js';

/** Únicas direcciones a las que vuelve el permiso. https://claude.com/docs/connectors/building/authentication */
export const CALLBACKS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'];
export const CLIENT = 'claude';
/** Cómo se presenta Claude: dado de alta aquí, o con su identidad publicada (CIMD), que es la opción recomendada al añadir el conector. */
const CLIENTS = [CLIENT, 'https://claude.ai/oauth/mcp-oauth-client-metadata'];
export const ACCESS_SECONDS = 3600, REFRESH_SECONDS = 90 * 86400, CODE_SECONDS = 120;
const GRACE_SECONDS = 600; // la renovación anterior sigue valiendo un rato, por si la respuesta se pierde o se piden dos a la vez
const LOG_DAYS = 90;
const TOKEN = /^[\w-]{43}$/;

const ready = new WeakSet();
export async function ensureConector(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS conector_permisos (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER NOT NULL, used INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS conector_tokens (hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL, kind TEXT NOT NULL, expires INTEGER NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS conector_tokens_grant ON conector_tokens(grant_id)'),
    db.prepare('CREATE TABLE IF NOT EXISTS conector_registro (n INTEGER PRIMARY KEY, grant_id TEXT NOT NULL, at INTEGER NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, status INTEGER NOT NULL)'),
  ]);
  ready.add(db);
}

/** Qué pide Claude, comprobado. → { error } o los datos que se guardan con el código. */
export function readRequest(q, origin) {
  if (!CLIENTS.includes(q.client_id) || !CALLBACKS.includes(q.redirect_uri)) return { error: 'Esta petición no viene de Claude.' };
  if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !TOKEN.test(q.code_challenge || '')) return { error: 'Petición incompleta. Vuelve a empezar desde Claude.' };
  if (q.resource && q.resource.replace(/\/$/, '') !== `${origin}/mcp`) return { error: 'Esta petición es para otra web.' };
  return { redirect: q.redirect_uri, challenge: q.code_challenge };
}
/** Permiso dado → dirección de vuelta a Claude con un código de un solo uso. */
export async function approve(db, userId, ask, state) {
  const code = random(), t = now();
  await db.batch([
    db.prepare('DELETE FROM auth_challenges WHERE expires <= ?').bind(t),
    db.prepare('INSERT INTO auth_challenges (hash, kind, subject, expires) VALUES (?, ?, ?, ?)').bind(await sha(code), 'conector', JSON.stringify({ ...ask, uid: userId }), t + CODE_SECONDS),
  ]);
  const u = new URL(ask.redirect);
  u.searchParams.set('code', code);
  if (state) u.searchParams.set('state', state);
  return u.href;
}

async function issue(db, grant) {
  const access = random(), refresh = random(), t = now();
  const put = 'INSERT INTO conector_tokens (hash, grant_id, kind, expires) VALUES (?, ?, ?, ?)';
  await db.batch([
    db.prepare('DELETE FROM conector_tokens WHERE expires <= ?').bind(t),
    db.prepare(put).bind(await sha(access), grant, 'access', t + ACCESS_SECONDS),
    db.prepare(put).bind(await sha(refresh), grant, 'refresh', t + REFRESH_SECONDS),
  ]);
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_SECONDS, refresh_token: refresh };
}
const BAD = { error: 'invalid_grant' };
/** Cambia el código, o una renovación, por tokens. f: lo que manda Claude. */
export async function exchange(db, f) {
  const t = now();
  if (f.client_id && !CLIENTS.includes(f.client_id)) return { error: 'invalid_client' };
  if (f.grant_type === 'authorization_code') {
    if (!TOKEN.test(f.code || '') || !f.code_verifier) return BAD;
    const row = await db.prepare("DELETE FROM auth_challenges WHERE hash = ? AND kind = 'conector' AND expires > ? RETURNING subject").bind(await sha(f.code), t).first();
    const ask = row && JSON.parse(row.subject);
    if (!ask || ask.redirect !== f.redirect_uri || await sha(f.code_verifier) !== ask.challenge) return BAD;
    const id = random(16);
    await db.prepare('INSERT INTO conector_permisos (id, user_id, created) VALUES (?, ?, ?)').bind(id, ask.uid, t).run();
    return issue(db, id);
  }
  if (f.grant_type === 'refresh_token') {
    if (!TOKEN.test(f.refresh_token || '')) return BAD;
    const hash = await sha(f.refresh_token);
    const r = await db.prepare("SELECT t.grant_id FROM conector_tokens t JOIN conector_permisos p ON p.id = t.grant_id WHERE t.hash = ? AND t.kind = 'refresh' AND t.expires > ?").bind(hash, t).first();
    if (!r) return BAD;
    const fresh = await issue(db, r.grant_id);
    await db.prepare('UPDATE conector_tokens SET expires = MIN(expires, ?) WHERE hash = ?').bind(t + GRACE_SECONDS, hash).run();
    return fresh;
  }
  return { error: 'unsupported_grant_type' };
}

/** Por quién actúa el token de esta petición, o null. verified: 0 → lo que pide la passkey reciente sigue sin poder hacerse. */
export async function connectorUser(request, db) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim(), t = now();
  if (!TOKEN.test(token)) return null;
  await ensureConector(db);
  const r = await db.prepare(`SELECT p.id AS grant_id, p.used, u.id, u.name, u.role FROM conector_tokens t JOIN conector_permisos p ON p.id = t.grant_id JOIN auth_users u ON u.id = p.user_id
    WHERE t.hash = ? AND t.kind = 'access' AND t.expires > ? AND u.status = 'active' AND u.role = 'owner'`).bind(await sha(token), t).first();
  if (!r) return null;
  if (!r.used || t - r.used > 3600) await db.prepare('UPDATE conector_permisos SET used = ? WHERE id = ?').bind(t, r.grant_id).run();
  return { via: 'conector', role: r.role, id: r.id, name: r.name, verified: 0, grant: r.grant_id };
}

/** Lo que Claude ha cambiado: qué y cuándo, sin el contenido. */
export const record = async (db, grant, method, path, status) => db.batch([
  db.prepare('DELETE FROM conector_registro WHERE at <= ?').bind(now() - LOG_DAYS * 86400),
  db.prepare('INSERT INTO conector_registro (grant_id, at, method, path, status) VALUES (?, ?, ?, ?, ?)').bind(grant, now(), method, path.slice(0, 200), status),
]);

export async function connections(db) {
  await ensureConector(db);
  const [a, b] = await Promise.all([
    db.prepare("SELECT p.id, p.created, p.used, u.name FROM conector_permisos p JOIN auth_users u ON u.id = p.user_id WHERE EXISTS (SELECT 1 FROM conector_tokens t WHERE t.grant_id = p.id AND t.kind = 'refresh' AND t.expires > ?) ORDER BY p.created DESC").bind(now()).all(),
    db.prepare('SELECT at, method, path, status FROM conector_registro ORDER BY n DESC LIMIT 30').all(),
  ]);
  return { connections: a.results, log: b.results };
}
export const disconnect = (db, id) => db.batch([
  db.prepare('DELETE FROM conector_tokens WHERE grant_id = ?').bind(id),
  db.prepare('DELETE FROM conector_permisos WHERE id = ?').bind(id),
]);
