/**
 * Cuentas públicas: una fila de auth_users con el papel «user», que no abre nada de /admin/. Se entra con passkey.
 *
 * Quién envía algo se guarda en la columna «cid» de cada aportación:
 *   - sin cuenta, la huella del identificador del navegador (hexadecimal);
 *   - con la sesión abierta, «u:<id de la cuenta>», sea cual sea el dispositivo.
 * Al unir un navegador a la cuenta, sus filas pasan de lo primero a lo segundo.
 */
import { sha as shaB64, whoami } from './auth.js';
import { giftsOnDelete } from './gifts.js';
import { ducksOnDelete } from './ducks.js';
import { referencesOnDelete } from './references.js';
import { favoritesOnDelete } from './favorites.js';
import { activityOnDelete } from './activity.js';

export const validCid = (v) => /^[\w-]{16,64}$/.test(String(v || ''));
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const browserId = async (cid) => (validCid(cid) ? hex(`rg-cid:${cid}`) : null);
export const accountId = (uid) => `u:${uid}`;
/** Quién envía algo: la cuenta, el navegador o nadie (null). */
export async function identity(request, env, cid) {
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
const TABLES = { ratings: { only: true }, votes: { only: true }, corrections: {}, descents: {}, hazards: {}, companion_proposals: {}, cover_proposals: {}, proposals: {}, community_notice_subs: { only: true, quiet: true }, avisos: { only: true, quiet: true } };
export async function proposalOwner(db) {
  try { await db.prepare('ALTER TABLE proposals ADD COLUMN cid TEXT').run(); } catch { /* ya existe, o todavía no hay tabla */ }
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
  return n.reduce((s, x) => s + x.n, 0);
}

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
  if (list.some(([t]) => t === 'proposals')) {
    for (const p of (Array.isArray(proposals) ? proposals : []).slice(0, 50)) {
      const id = Number(p?.id);
      if (Number.isInteger(id) && typeof p.key === 'string' && p.key.length <= 200) run.push(db.prepare('UPDATE proposals SET cid = ? WHERE id = ? AND keyhash = ? AND cid IS NULL').bind(to, id, await hex(`rg-prop:${p.key}`)));
    }
  }
  if (run.length) await db.batch(run);
}

/** Borra la cuenta. Lo que aportó se queda en la guía, sin nombre, email ni nada que lo una a la persona. */
export async function deleteAccount(db, uid) {
  const id = accountId(uid), names = new Set((await present(db)).map(([t]) => t)), run = [];
  const tables = new Set((await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).results.map((x) => x.name));
  const set = (t, sql) => { if (names.has(t)) run.push(db.prepare(`UPDATE ${t} SET ${sql}, cid = NULL WHERE cid = ?`).bind(id)); };
  set('ratings', "name = '', ip = ''");
  set('corrections', "email = '', credit = '', ip = ''");
  set('descents', "credit = '', ip = ''");
  set('hazards', "credit = '', ip = ''");
  set('proposals', "name = NULL, email = NULL, credit = NULL, iph = NULL");
  for (const t of ['companion_proposals', 'cover_proposals', 'votes', 'community_notice_subs']) if (names.has(t)) run.push(db.prepare(`DELETE FROM ${t} WHERE cid = ?${t === 'companion_proposals' || t === 'cover_proposals' ? " AND status IN ('open', 'pending')" : ''}`).bind(id));
  if (names.has('companion_proposals')) run.push(db.prepare('UPDATE companion_proposals SET name = NULL, email = NULL, cid = NULL WHERE cid = ?').bind(id));
  if (names.has('cover_proposals')) run.push(db.prepare('UPDATE cover_proposals SET email = NULL, cid = NULL WHERE cid = ?').bind(id));
  for (const q of ducksOnDelete) if (tables.has('duck_outings')) run.push(db.prepare(q).bind(uid));
  for (const q of referencesOnDelete) if (tables.has('ref_people')) run.push(db.prepare(q).bind(uid));
  for (const q of favoritesOnDelete) if (tables.has('top_picks')) run.push(db.prepare(q).bind(uid));
  for (const q of giftsOnDelete) if (tables.has('gift_orders')) run.push(db.prepare(q).bind(uid));
  for (const q of activityOnDelete) if (tables.has('push_gotas')) run.push(db.prepare(q).bind(uid));
  if (tables.has('socios')) run.push(db.prepare('DELETE FROM socios WHERE uid = ?').bind(uid));
  if (tables.has('avisos')) run.push(db.prepare('DELETE FROM avisos WHERE cid = ?').bind(id));
  if (tables.has('subs') && names.has('avisos')) run.push(db.prepare('UPDATE subs SET uid = NULL WHERE uid = ?').bind(uid));
  if (tables.has('buy_notices')) run.push(db.prepare('UPDATE buy_members SET uid = NULL WHERE uid = ?').bind(uid));
  if (tables.has('mensajes_leidos')) run.push(db.prepare('DELETE FROM mensajes_leidos WHERE uid = ?').bind(uid));
  for (const t of ['auth_sessions', 'auth_credentials', 'auth_invites', 'auth_emails', 'auth_email_codes']) run.push(db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(uid));
  run.push(db.prepare("DELETE FROM auth_users WHERE id = ? AND role = 'user'").bind(uid));
  await db.batch(run);
}
