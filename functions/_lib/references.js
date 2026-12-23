/**
 * Reconocimientos que no se ganan con gotas:
 *   - «Conoce este tramo»: quien lo ha bajado 3 días distintos en 24 meses (descensos aprobados) y quiere que le pregunten.
 *     Se calcula al leer: quien deja de bajarlo deja de salir. Nunca se dice cuántas veces.
 *   - Pionero y Socio de honor: los concede la asociación en /admin/reconocimientos/. Ahí se marca también quién es socio,
 *     que no es una insignia: solo baja el precio de los regalos.
 */
import { accountId } from './accounts.js';
import { duckCounts } from './ducks.js';
import { juryOf } from './favorites.js';
import { activityOf } from './activity.js';

export const KNOWS = { days: 3, months: 24 };
export const HONORS = { pionero: { max: 50 }, honor: { max: null }, socio: { max: null } };

const ready = new WeakSet();
export async function ensureReferences(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS ref_people (uid TEXT PRIMARY KEY, contact TEXT NOT NULL, created TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS ref_honors (uid TEXT NOT NULL, kind TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (uid, kind))'),
  ]);
  ready.add(db);
}
export const referencesOnDelete = ['DELETE FROM ref_people WHERE uid = ?', 'DELETE FROM ref_honors WHERE uid = ?'];

/** Contacto que se publica: @usuario de Instagram o una web. Ni emails ni teléfonos. → URL o '' */
export function cleanContact(v) {
  const s = String(v ?? '').trim();
  if (/^@?[A-Za-z0-9_](?:[A-Za-z0-9_.]{0,28}[A-Za-z0-9_])?$/.test(s) && (s.startsWith('@') || !s.includes('.'))) return `https://www.instagram.com/${s.replace('@', '')}/`;
  let u;
  try { u = new URL(/^https?:/i.test(s) ? s : `https://${s}`); } catch { return ''; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(u.hostname) || u.href.length > 200 || /(^|\.)(wa\.me|whatsapp\.com|t\.me)$/.test(u.hostname)) return '';
  return u.href;
}

const since = (now) => { const d = new Date(now); d.setUTCMonth(d.getUTCMonth() - KNOWS.months); return d.toISOString().slice(0, 10); };
const ENOUGH = `status = 'ok' AND length(date) = 10 AND date >= ? GROUP BY cid, sid HAVING COUNT(DISTINCT date) >= ${KNOWS.days}`;
/** Tramos que conoce una cuenta. */
export const knownBy = async (db, uid, now) => (await db.prepare(`SELECT sid FROM descents WHERE cid = ? AND ${ENOUGH} ORDER BY sid`).bind(accountId(uid), since(now)).all().catch(() => ({ results: [] }))).results.map((x) => x.sid);
/** A quién preguntar por un tramo: solo quien ha dado permiso. */
export async function whoKnows(db, sid, now) {
  const { results } = await db.prepare(`SELECT u.name, r.contact FROM (SELECT cid FROM descents WHERE sid = ? AND cid LIKE 'u:%' AND ${ENOUGH}) k
    JOIN ref_people r ON 'u:' || r.uid = k.cid JOIN auth_users u ON u.id = r.uid AND u.status = 'active' ORDER BY r.created LIMIT 10`).bind(sid, since(now)).all().catch(() => ({ results: [] }));
  return results;
}

/** Lo que cuenta para insignias y no son gotas: { [cid]: { led, followed, pionero, honor, jury, rios, tramos, dias } }. */
export async function badgeExtras(db, ids) {
  const out = await duckCounts(db, ids), uids = ids.filter((x) => x.startsWith('u:')).map((x) => x.slice(2));
  if (uids.length) for (const r of (await db.prepare(`SELECT uid, kind FROM ref_honors WHERE uid IN (${uids.map(() => '?')})`).bind(...uids).all().catch(() => ({ results: [] }))).results) out[accountId(r.uid)][r.kind] = 1;
  for (const x of await juryOf(db, ids)) out[x].jury = 1;
  for (const [uid, n] of Object.entries(await activityOf(db, uids))) Object.assign(out[accountId(uid)], n);
  return out;
}

/** ¿Paga precio de socio? También los de honor. */
export const isMember = async (db, uid) => !!await db.prepare("SELECT 1 AS x FROM ref_honors WHERE uid = ? AND kind IN ('socio', 'honor') LIMIT 1").bind(uid).first().catch(() => null);

/** Concede o retira. → { ok } o { error } */
export async function setHonor(db, uid, kind, on, now) {
  if (!on) { await db.prepare('DELETE FROM ref_honors WHERE uid = ? AND kind = ?').bind(uid, kind).run(); return { ok: true }; }
  const r = await db.prepare("INSERT OR IGNORE INTO ref_honors (uid, kind, created) SELECT id, ?2, ?3 FROM auth_users WHERE id = ?1 AND status = 'active' AND (SELECT COUNT(*) FROM ref_honors WHERE kind = ?2) < ?4").bind(uid, kind, now, HONORS[kind].max ?? 1e9).run();
  if (r.meta.changes || await db.prepare('SELECT 1 AS x FROM ref_honors WHERE uid = ? AND kind = ?').bind(uid, kind).first()) return { ok: true };
  return { error: HONORS[kind].max ? `No se puede: ya hay ${HONORS[kind].max}, o la cuenta no existe.` : 'La cuenta no existe.' };
}
