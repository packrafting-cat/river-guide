/**
 * Reconocimientos que no se ganan con gotas:
 *   - «Juega en casa»: a quién preguntar por un tramo. Siempre con su permiso, y se entra por tres caminos:
 *       · ref_people: lo ha bajado 3 días distintos en 24 meses (descensos aprobados). Se calcula al leer: quien deja de bajarlo
 *         deja de salir. Nunca se dice cuántas veces.
 *       · ref_home: aportó la ruta, dijo que es su río de casa y el equipo lo aceptó (_lib/preguntas.js). No caduca.
 *       · home_invites: el equipo se lo pidió por email y dijo que sí (_lib/home-invites.js). No necesita cuenta.
 *     contact '' = a través de Packrafting.cat. No es un título ni dice nada de la capacidad de nadie.
 *     Los que se ponen a mano, por río, salen de la hoja (applyExperts en scripts/sync-sheet.mjs).
 *   - Pionero y Socio de honor: los concede la asociación en /admin/reconocimientos/. Ahí se marca también quién es socio,
 *     que no es una insignia: solo baja el precio de los regalos. Y «confianza», que da su insignia y publica sin revisión (_lib/confianza.js).
 */
import { accountId } from './accounts.js';
import { duckCounts } from './ducks.js';
import { juryOf } from './favorites.js';
import { activityOf } from './activity.js';

export const KNOWS = { days: 3, months: 24 };
export const HONORS = { pionero: { max: 50 }, honor: { max: null }, socio: { max: null }, confianza: { max: null } };

const ready = new WeakSet();
export async function ensureReferences(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS ref_people (uid TEXT PRIMARY KEY, contact TEXT NOT NULL, created TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS ref_home (uid TEXT NOT NULL, sid TEXT NOT NULL, contact TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (uid, sid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS home_invites (hash TEXT PRIMARY KEY, uid TEXT, name TEXT NOT NULL, river TEXT NOT NULL, sids TEXT NOT NULL, choice TEXT, contact TEXT, created TEXT NOT NULL, answered TEXT, socio TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS ref_honors (uid TEXT NOT NULL, kind TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (uid, kind))'),
  ]);
  try { await db.prepare('ALTER TABLE home_invites ADD COLUMN socio TEXT').run(); } catch { /* ya existe */ }
  ready.add(db);
}
export const referencesOnDelete = ['DELETE FROM ref_people WHERE uid = ?', 'DELETE FROM ref_honors WHERE uid = ?', 'DELETE FROM home_invites WHERE uid = ?'];

/** Enlace que se publica: @usuario de Instagram, otra red o una web. Ni emails ni teléfonos, que van aparte y cifrados (_lib/contactos.js). → URL o '' */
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
/** Tramos en los que sale por invitación. */
export const homeOf = async (db, uid) => (await db.prepare('SELECT sid, contact FROM ref_home WHERE uid = ? ORDER BY sid').bind(uid).all()).results;
/** Lo pone el equipo cuando la persona ha dicho que sí. → false si la cuenta ya no está. */
export const setHome = async (db, uid, sid, contact, now) => !!(await db.prepare("INSERT INTO ref_home (uid, sid, contact, created) SELECT id, ?2, ?3, ?4 FROM auth_users WHERE id = ?1 AND status = 'active' ON CONFLICT(uid, sid) DO UPDATE SET contact = excluded.contact").bind(uid, sid, contact, now).run()).meta.changes;
/** A quién preguntar por un tramo: solo quien ha dado permiso. Quien está por los dos caminos sale una vez. contact, tal como se guarda: no enviarlo así (_lib/contactos.js). */
export async function whoKnows(db, sid, now) {
  const { results } = await db.prepare(`SELECT u.id AS uid, u.name, x.contact FROM (
      SELECT uid, contact, created, 0 AS o FROM ref_home WHERE sid = ?1
      UNION ALL SELECT r.uid, r.contact, r.created, 1 FROM ref_people r WHERE NOT EXISTS (SELECT 1 FROM ref_home h WHERE h.uid = r.uid AND h.sid = ?1)
        AND 'u:' || r.uid IN (SELECT cid FROM descents WHERE sid = ?1 AND cid LIKE 'u:%' AND ${ENOUGH.replace('?', '?2')})
    ) x JOIN auth_users u ON u.id = x.uid AND u.status = 'active' ORDER BY x.o, x.created LIMIT 10`).bind(sid, since(now)).all().catch((e) => { console.error('juega en casa:', e?.message); return { results: [] }; });
  const asked = (await db.prepare("SELECT uid, name, contact FROM home_invites WHERE choice = 'yes' AND EXISTS (SELECT 1 FROM json_each(sids) WHERE value = ?) ORDER BY answered").bind(sid).all()).results.filter((x) => !x.uid || !results.some((y) => y.uid === x.uid));
  return [...results, ...asked].slice(0, 10).map(({ name, contact }) => ({ name, contact }));
}

/** Lo que cuenta para insignias y no son gotas: { [cid]: { led, followed, pionero, honor, confianza, jury, rios, tramos, dias } }. */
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
