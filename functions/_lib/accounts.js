/**
 * Cuentas públicas: una fila de auth_users con el papel «user», que no abre nada de /admin/. Se entra con passkey.
 *
 * Quién envía algo se guarda en la columna «cid» de cada aportación:
 *   - sin cuenta, la huella del identificador del navegador (hexadecimal);
 *   - con la sesión abierta, «u:<id de la cuenta>», sea cual sea el dispositivo.
 * Al unir un navegador a la cuenta, sus filas pasan de lo primero a lo segundo.
 */
import { sha as shaB64, whoami } from './auth.js';
import { repetida } from './escudo.js';
import { giftsOnDelete } from './gifts.js';
import { ducksOnDelete } from './ducks.js';
import { meetsOnDelete } from './quedadas.js';
import { referencesOnDelete } from './references.js';
import { calFotosOnDelete } from './cal-fotos.js';
import { favoritesOnDelete } from './favorites.js';
import { activityOnDelete } from './activity.js';
import { linksOnDelete } from './links.js';
import { askOnDelete } from './fotos-pedir.js';
import { tuyasOnDelete } from './fotos-tuyas.js';
import { newsOnDelete } from './companeros-avisos.js';
import { fotosOnDelete } from './fotos.js';
import { savedOnDelete } from './guardado.js';
import { rioOnDelete } from './rio.js';
import { dropPending, photoOnDelete } from './cuenta-foto.js';

export const validCid = (v) => /^[\w-]{16,64}$/.test(String(v || ''));
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const browserId = async (cid) => (validCid(cid) ? hex(`rg-cid:${cid}`) : null);
export const accountId = (uid) => `u:${uid}`;
/** Quién envía algo: la cuenta, el navegador o nadie (null). */
export async function identity(request, env, cid) {
  const again = repetida(request);
  if (again) return again.cid || null;
  const who = await whoami(request, env);
  return who?.id ? accountId(who.id) : browserId(cid);
}

/** Las cuentas se abren al público con la variable ACCOUNTS=on. En las vistas previas y en local, siempre. */
export const signupOpen = (request, env) => env.ACCOUNTS === 'on' || !new URL(request.url).hostname.endsWith('packrafting.cat');

/** Altas por conexión: en un encuentro mucha gente comparte la misma wifi, así que el límite es amplio. */
const SIGNUPS_PER_HOUR = 20;
export async function signupAllowed(db, request, t) {
  const raw = request.headers.get('cf-connecting-ip');
  if (!raw) return true;
  const ip = (await shaB64(`rg-signup:${raw}`)).slice(0, 24);
  await db.prepare('CREATE TABLE IF NOT EXISTS auth_signups (ip TEXT NOT NULL, created INTEGER NOT NULL)').run();
  await db.prepare('DELETE FROM auth_signups WHERE created < ?').bind(t - 3600).run();
  if ((await db.prepare('SELECT COUNT(*) AS n FROM auth_signups WHERE ip = ?').bind(ip).first()).n >= SIGNUPS_PER_HOUR) return false;
  await db.prepare('INSERT INTO auth_signups (ip, created) VALUES (?, ?)').bind(ip, t).run();
  return true;
}

/** Aportaciones con «cid». only: una por tramo y persona, así que al unir puede haber dos. */
const TABLES = { ratings: { only: true }, votes: { only: true }, rio_paladas: { only: true, quiet: true }, corrections: {}, descents: {}, hazards: {}, comments: {}, companion_proposals: {}, cover_proposals: {}, proposals: {}, preguntas: { quiet: true }, community_notice_subs: { only: true, quiet: true }, avisos: { only: true, quiet: true } };
export async function proposalOwner(db) {
  for (const c of ['cid', 'assigned']) try { await db.prepare(`ALTER TABLE proposals ADD COLUMN ${c} TEXT`).run(); } catch { /* ya existe, o todavía no hay tabla */ }
}
/** Las tablas se crean con la primera aportación de cada tipo: solo se tocan las que hay. */
async function present(db) {
  await proposalOwner(db);
  const { results } = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  const names = new Set(results.map((x) => x.name));
  return Object.entries(TABLES).filter(([t]) => names.has(t));
}

/** Cuántas aportaciones tiene un identificador. */
export async function countOf(db, id) {
  if (!id) return 0;
  const list = (await present(db)).filter(([, o]) => !o.quiet);
  const n = await Promise.all(list.map(([t]) => db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE cid = ?`).bind(id).first()));
  const f = await hayFotos(db) ? (await db.prepare("SELECT COUNT(*) AS n FROM fotos WHERE quien = ? AND estado <> 'subiendo'").bind(id).first()).n : 0;
  return n.reduce((s, x) => s + x.n, f);
}
const hayFotos = async (db) => !!await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fotos'").first();

/** Une a la cuenta lo enviado desde un navegador. proposals: [{ id, key }], las rutas que guarda ese navegador con su clave. */
export async function linkBrowser(db, uid, cid, proposals = []) {
  const from = await browserId(cid), to = accountId(uid), list = await present(db), run = [];
  if (from) {
    for (const [t, o] of list) {
      if (t === 'ratings') run.push(db.prepare('DELETE FROM ratings WHERE cid = ?1 AND EXISTS (SELECT 1 FROM ratings o WHERE o.cid = ?2 AND o.sid = ratings.sid AND COALESCE(o.updated, o.created) > COALESCE(ratings.updated, ratings.created))').bind(to, from)); // vale la última
      run.push(db.prepare(`UPDATE ${o.only ? 'OR IGNORE ' : ''}${t} SET cid = ? WHERE cid = ?`).bind(to, from));
      if (o.only) run.push(db.prepare(`DELETE FROM ${t} WHERE cid = ?`).bind(from));
    }
  }
  if (from && await hayFotos(db)) run.push(db.prepare('UPDATE fotos SET quien = ? WHERE quien = ?').bind(to, from));
  if (list.some(([t]) => t === 'proposals')) {
    for (const p of (Array.isArray(proposals) ? proposals : []).slice(0, 50)) {
      const id = Number(p?.id);
      if (Number.isInteger(id) && typeof p.key === 'string' && p.key.length <= 200) run.push(db.prepare('UPDATE proposals SET cid = ? WHERE id = ? AND keyhash = ? AND cid IS NULL').bind(to, id, await hex(`rg-prop:${p.key}`)));
    }
  }
  if (run.length) await db.batch(run);
}

/** Lo mismo con la huella ya guardada en una fila (el recordatorio de «Yo también estuve»): solo sus descensos y avisos. */
export async function linkedRows(db, from, uid) {
  for (const [t, o] of (await present(db)).filter(([x]) => ['descents', 'avisos', 'community_notice_subs'].includes(x))) await db.prepare(`UPDATE ${o.only ? 'OR IGNORE ' : ''}${t} SET cid = ? WHERE cid = ?`).bind(accountId(uid), from).run();
}

/**
 * Lo que puede tener una cuenta, para verlo antes de borrarla. sql: columnas de título, texto, estado y fecha; award: su tipo en «awards».
 * keep: lo que no se borra. Una ruta ya aceptada está en la guía y su ficha usa el GPX, así que solo se le quita el autor.
 */
const CONTRIB = {
  ratings: { label: 'Valoraciones', sql: "sid AS title, stars || ' ★ ' || COALESCE(text, '') AS text, status, created" },
  votes: { label: 'Votos', sql: "sid AS title, '' AS text, '' AS status, created" },
  corrections: { label: 'Correcciones', award: 'correction', sql: 'sid AS title, text, status, created' },
  comments: { label: 'Comentarios', sql: 'sid AS title, text, status, created' },
  descents: { label: 'Descensos', award: 'descent', sql: 'sid AS title, date AS text, status, created' },
  hazards: { label: 'Avisos de peligro', award: 'hazard', sql: 'sid AS title, COALESCE(text, place) AS text, status, created' },
  companion_proposals: { label: 'Cambios en fichas de compañeros', sql: 'label AS title, kind AS text, status, created' },
  cover_proposals: { label: 'Fotos de portada', award: 'cover', sql: "label AS title, COALESCE(title, '') AS text, status, created" },
  proposals: { label: 'Rutas y mejoras', award: 'proposal', keep: "status IN ('approved', 'imported')", sql: "COALESCE(sid, 'Ruta nueva') AS title, 'n.º ' || id AS text, status, created" },
};
const tableNames = async (db) => new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).results.map((x) => x.name));

/** Aportaciones de cada cuenta: Map «u:<id>» → n. */
export async function contributionCounts(db) {
  const n = new Map();
  for (const [t] of (await present(db)).filter(([x]) => CONTRIB[x])) {
    for (const r of (await db.prepare(`SELECT cid, COUNT(*) AS n FROM ${t} WHERE cid LIKE 'u:%' GROUP BY cid`).all()).results) n.set(r.cid, (n.get(r.cid) || 0) + r.n);
  }
  return n;
}

/** Cuentas públicas que alguien ha estrenado, con cuántas aportaciones tiene cada una. */
export async function publicAccounts(db) {
  const { results } = await db.prepare("SELECT id, name, created FROM auth_users WHERE role = 'user' AND status = 'active' ORDER BY created DESC").all(), n = await contributionCounts(db);
  return results.map((u) => ({ ...u, n: n.get(accountId(u.id)) || 0 }));
}

/** Todo lo de una cuenta pública: groups se borra; kept se queda sin autor. → null si no es una cuenta pública. */
export async function accountContents(db, uid) {
  const user = await db.prepare("SELECT id, name, created FROM auth_users WHERE id = ? AND role = 'user' AND status = 'active'").bind(uid).first();
  if (!user) return null;
  const id = accountId(uid), names = await tableNames(db), groups = [], kept = [];
  await proposalOwner(db);
  for (const [t, o] of Object.entries(CONTRIB)) {
    if (!names.has(t)) continue;
    const read = async (extra) => {
      const { results } = await db.prepare(`SELECT ${o.sql} FROM ${t} WHERE cid = ?${extra} ORDER BY created DESC`).bind(id).all();
      return results.length ? [{ label: o.label, n: results.length, items: results.slice(0, 50).map((x) => ({ ...x, text: String(x.text || '').slice(0, 200) })) }] : [];
    };
    groups.push(...await read(o.keep ? ` AND COALESCE(status, '') NOT IN ('approved', 'imported')` : ''));
    if (o.keep) kept.push(...await read(` AND ${o.keep}`));
  }
  const count = async (t, sql) => (names.has(t) ? (await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${sql}`).bind(uid).first()).n : 0);
  const add = (list, label, n) => { if (n) list.push({ label, n, items: [] }); };
  add(groups, 'Preferidos', await count('top_picks', 'uid = ?'));
  add(groups, 'Favoritos, tramos seguidos y ajustes guardados', await count('guardado', 'uid = ?'));
  add(groups, 'Foto de perfil', await count('account_photos', 'uid = ?'));
  add(groups, 'Paladas en el Remanso', await count('rio_paladas', "cid = 'u:' || ?"));
  add(groups, 'Salidas relanzadas en el Remanso', await count('rio_relanzar', 'uid = ?'));
  add(groups, 'Votos del calendario', await count('cal_votos', 'uid = ?'));
  add(groups, 'Calendario personalizado', await count('cal_mio', 'uid = ?'));
  add(kept, 'Fotos propuestas para el calendario y ya aceptadas', await count('cal_fotos', "uid = ? AND estado = 'si'"));
  add(groups, 'Fila en la lista de socios', await count('socios', 'uid = ?'));
  add(groups, 'Enlace con su ficha de compañero (la ficha se queda)', await count('account_fichas', 'uid = ? AND companion IS NOT NULL'));
  add(kept, 'Regalos pedidos (los pendientes se cancelan)', await count('gift_orders', 'uid = ?'));
  add(kept, 'Salidas de Mamá Pato aprobadas', await count('duck_outings', "uid = ? AND status <> 'open'"));
  if (names.has('buy_members') && (await db.prepare('PRAGMA table_info(buy_members)').all()).results.some((c) => c.name === 'uid')) add(kept, 'Pedidos en compras conjuntas (siguen con el nombre que puso)', await count('buy_members', 'uid = ?'));
  return { user, groups, kept };
}

/** Borra las aportaciones, con sus gotas y sus GPX. Van delante de borrar la cuenta, en la misma operación. */
function purge(db, id, names) {
  const run = [];
  for (const [t, o] of Object.entries(CONTRIB)) {
    if (!names.has(t)) continue;
    const mine = `cid = ?${o.keep ? " AND COALESCE(status, '') NOT IN ('approved', 'imported')" : ''}`;
    if (o.award && names.has('awards')) run.push(db.prepare(`DELETE FROM awards WHERE kind = '${o.award}' AND ref IN (SELECT id FROM ${t} WHERE ${mine})`).bind(id));
    if (t === 'proposals') {
      if (names.has('gpx')) run.push(db.prepare(`DELETE FROM gpx WHERE wid IN (SELECT 'p' || id FROM proposals WHERE ${mine})`).bind(id));
      if (names.has('proposal_subs')) run.push(db.prepare(`DELETE FROM proposal_subs WHERE proposal_id IN (SELECT id FROM proposals WHERE ${mine})`).bind(id));
    }
    run.push(db.prepare(`DELETE FROM ${t} WHERE ${mine}`).bind(id));
  }
  return run;
}

/**
 * Borra la cuenta. Lo que aportó se queda en la guía, sin nombre, email ni nada que lo una a la persona.
 * all: borra también lo que aportó (solo desde administración).
 */
export async function deleteAccount(db, uid, { all = false } = {}) {
  const id = accountId(uid), names = new Set((await present(db)).map(([t]) => t)), run = [];
  const tables = await tableNames(db);
  if (tables.has('account_photos')) { await dropPending(db, id); run.push(...photoOnDelete.map((q) => db.prepare(q).bind(uid))); }
  if (all) run.push(...purge(db, id, tables));
  const set = (t, sql) => { if (names.has(t)) run.push(db.prepare(`UPDATE ${t} SET ${sql}, cid = NULL WHERE cid = ?`).bind(id)); };
  set('ratings', "name = '', ip = ''");
  set('corrections', "email = '', credit = '', ip = ''");
  set('descents', "credit = '', ip = ''");
  set('hazards', "credit = '', ip = ''");
  set('comments', "name = '', ip = ''");
  set('proposals', "name = NULL, email = NULL, credit = NULL, iph = NULL, assigned = NULL");
  for (const t of ['companion_proposals', 'cover_proposals', 'votes', 'community_notice_subs']) if (names.has(t)) run.push(db.prepare(`DELETE FROM ${t} WHERE cid = ?${t === 'companion_proposals' || t === 'cover_proposals' ? " AND status IN ('open', 'pending')" : ''}`).bind(id));
  if (names.has('companion_proposals')) run.push(db.prepare('UPDATE companion_proposals SET name = NULL, email = NULL, cid = NULL WHERE cid = ?').bind(id));
  if (names.has('cover_proposals')) run.push(db.prepare('UPDATE cover_proposals SET email = NULL, cid = NULL WHERE cid = ?').bind(id));
  for (const q of ducksOnDelete) if (tables.has('duck_outings')) run.push(db.prepare(q).bind(uid));
  for (const q of meetsOnDelete) if (tables.has(q.includes('meet_blocks') ? 'meet_blocks' : 'meet_wants')) run.push(db.prepare(q).bind(uid));
  for (const q of referencesOnDelete) if (tables.has('ref_people')) run.push(db.prepare(q).bind(uid));
  if (tables.has('ref_home')) run.push(db.prepare('DELETE FROM ref_home WHERE uid = ?').bind(uid));
  if (tables.has('preguntas')) run.push(db.prepare('DELETE FROM preguntas WHERE cid = ?').bind(id));
  for (const q of favoritesOnDelete) if (tables.has('top_picks')) run.push(db.prepare(q).bind(uid));
  for (const q of giftsOnDelete) if (tables.has('gift_orders')) run.push(db.prepare(q).bind(uid));
  for (const q of activityOnDelete) if (tables.has('push_gotas')) run.push(db.prepare(q).bind(uid));
  for (const q of calFotosOnDelete) if (tables.has('cal_fotos')) run.push(db.prepare(q).bind(uid));
  if (tables.has('rio_paladas')) run.push(db.prepare('DELETE FROM rio_paladas WHERE cid = ?').bind(id));
  for (const q of rioOnDelete) if (tables.has('rio_relanzar')) run.push(db.prepare(q).bind(uid));
  if (tables.has('fotos_socios')) run.push(db.prepare('DELETE FROM fotos_socios WHERE quien = ?').bind(id));
  for (const q of fotosOnDelete) if (tables.has('fotos')) run.push(db.prepare(q).bind(id));
  for (const q of savedOnDelete) if (tables.has('guardado')) run.push(db.prepare(q).bind(uid));
  for (const q of linksOnDelete) if (tables.has('account_fichas')) run.push(db.prepare(q).bind(uid));
  for (const q of newsOnDelete) if (tables.has('comp_news')) run.push(db.prepare(q).bind(uid));
  for (const x of [...askOnDelete, ...tuyasOnDelete]) if (tables.has(x)) run.push(db.prepare(`DELETE FROM ${x} WHERE uid = ?`).bind(uid));
  if (tables.has('socios')) run.push(db.prepare('DELETE FROM socios WHERE uid = ?').bind(uid));
  if (tables.has('avisos')) run.push(db.prepare('DELETE FROM avisos WHERE cid = ?').bind(id));
  if (tables.has('subs') && names.has('avisos')) run.push(db.prepare('UPDATE subs SET uid = NULL WHERE uid = ?').bind(uid));
  if (tables.has('buy_notices')) run.push(db.prepare('UPDATE buy_members SET uid = NULL WHERE uid = ?').bind(uid));
  if (tables.has('buy_joins')) run.push(db.prepare("UPDATE buy_joins SET body = REPLACE(body, ?, '')").bind(uid)); // la copia para deshacer una unión
  if (tables.has('mensajes_leidos')) run.push(db.prepare('DELETE FROM mensajes_leidos WHERE uid = ?').bind(uid));
  for (const t of ['auth_sessions', 'auth_credentials', 'auth_invites', 'auth_emails', 'auth_email_codes']) run.push(db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(uid));
  run.push(db.prepare("DELETE FROM auth_users WHERE id = ? AND role = 'user'").bind(uid));
  await db.batch(run);
}
