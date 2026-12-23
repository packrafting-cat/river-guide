/**
 * Salidas acompañadas: «Mamá Pato» (quien acompaña) y «Patito» (quien va acompañado).
 * Quien acompañó crea la salida y pasa un enlace al grupo; cada persona confirma la suya con su cuenta y el equipo aprueba
 * la salida. No dan gotas ni dicen nada de la capacidad de nadie: es un reconocimiento entre compañeros.
 */
import { random } from './auth.js';
import { accountId } from './accounts.js';

export const OUTING = { maxOpen: 5, maxPeople: 30, backDays: 60, confirmDays: 30 };

const ready = new WeakSet();
export async function ensureDucks(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS duck_outings (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, sid TEXT NOT NULL, day TEXT NOT NULL, code TEXT NOT NULL UNIQUE, status TEXT NOT NULL, note TEXT, created TEXT NOT NULL, updated TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS duck_people (outing INTEGER NOT NULL, uid TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (outing, uid))'),
    db.prepare('CREATE INDEX IF NOT EXISTS duck_people_uid ON duck_people(uid)'),
  ]);
  ready.add(db);
}
/** Al borrar una cuenta: su sitio queda ocupado por alguien sin identificar, para que nadie pierda su insignia. */
export const ducksOnDelete = [
  "DELETE FROM duck_people WHERE outing IN (SELECT id FROM duck_outings WHERE uid = ?1 AND status = 'open')",
  "DELETE FROM duck_outings WHERE uid = ?1 AND status = 'open'",
  "UPDATE duck_outings SET uid = '' WHERE uid = ?1",
  "UPDATE duck_people SET uid = 'x:' || lower(hex(randomblob(8))) WHERE uid = ?1",
];

const DAY = 864e5;
export function validDay(day, now = Date.now()) {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? Date.parse(day) : NaN;
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== day) return 'Pon el día de la salida.';
  if (t > now + DAY / 2) return 'La fecha no puede ser futura.';
  if (t < now - OUTING.backDays * DAY) return `Solo se pueden apuntar salidas de los últimos ${OUTING.backDays} días.`;
  return '';
}

export async function createOuting(db, uid, sid, day, now) {
  const n = await db.prepare("SELECT COUNT(*) AS open, SUM(sid = ?2 AND day = ?3) AS same FROM duck_outings WHERE uid = ?1 AND status <> 'rejected' AND (status = 'open' OR (sid = ?2 AND day = ?3))").bind(uid, sid, day).first();
  if (n.same) return { error: 'Ya has apuntado esta salida.', status: 409 };
  if (n.open >= OUTING.maxOpen) return { error: 'Tienes varias salidas por revisar. Espera a que las aprobemos para apuntar otra.', status: 429 };
  const code = random(12);
  await db.prepare("INSERT INTO duck_outings (uid, sid, day, code, status, created) VALUES (?, ?, ?, ?, 'open', ?)").bind(uid, sid, day, code, now).run();
  return { code };
}
/** La salida de un enlace, mientras se puede confirmar. */
export const outingByCode = async (db, code, now = Date.now()) => (/^[\w-]{16}$/.test(code || '')
  ? db.prepare("SELECT o.id, o.uid, o.sid, o.day, u.name AS leader FROM duck_outings o JOIN auth_users u ON u.id = o.uid WHERE o.code = ? AND o.status = 'open' AND o.created > ?").bind(code, new Date(now - OUTING.confirmDays * DAY).toISOString()).first() : null);

export async function confirm(db, o, uid, now) {
  if (o.uid === uid) return { error: 'Es tu propia salida: la confirman las personas a las que acompañaste.', status: 409 };
  const r = await db.prepare("INSERT OR IGNORE INTO duck_people (outing, uid, created) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM duck_people WHERE outing = ?1) < ?4 AND EXISTS (SELECT 1 FROM duck_outings WHERE id = ?1 AND status = 'open')").bind(o.id, uid, now, OUTING.maxPeople).run();
  if (r.meta.changes || await db.prepare('SELECT 1 AS x FROM duck_people WHERE outing = ? AND uid = ?').bind(o.id, uid).first()) return { ok: true };
  return { error: 'Esta salida ya no admite más personas.', status: 409 };
}

const people = async (db, ids) => {
  const out = Object.fromEntries(ids.map((x) => [x, []]));
  if (ids.length) for (const r of (await db.prepare(`SELECT p.outing, u.name FROM duck_people p LEFT JOIN auth_users u ON u.id = p.uid WHERE p.outing IN (${ids.map(() => '?')}) ORDER BY p.created`).bind(...ids).all()).results) out[r.outing].push(r.name || '—');
  return out;
};
export async function myOutings(db, uid) {
  const led = (await db.prepare('SELECT id, sid, day, code, status, note FROM duck_outings WHERE uid = ? ORDER BY day DESC, id DESC LIMIT 50').bind(uid).all()).results, who = await people(db, led.map((x) => x.id));
  const joined = (await db.prepare("SELECT o.sid, o.day, o.status, u.name AS leader FROM duck_people p JOIN duck_outings o ON o.id = p.outing LEFT JOIN auth_users u ON u.id = o.uid WHERE p.uid = ? AND o.status <> 'rejected' ORDER BY o.day DESC LIMIT 50").bind(uid).all()).results;
  return { led: led.map(({ code, ...x }) => ({ ...x, people: who[x.id], ...(x.status === 'open' ? { code } : {}) })), joined };
}
export async function openOutings(db) {
  const { results } = await db.prepare("SELECT o.id, o.sid, o.day, o.created AS date, u.name AS leader FROM duck_outings o LEFT JOIN auth_users u ON u.id = o.uid WHERE o.status = 'open' ORDER BY o.id LIMIT 200").all(), who = await people(db, results.map((x) => x.id));
  return results.map((x) => ({ ...x, people: who[x.id] }));
}

/** Para las insignias, solo salidas aprobadas: { 'u:<cuenta>': { led: personas distintas, followed: salidas } }. */
export async function duckCounts(db, ids) {
  const out = Object.fromEntries(ids.map((x) => [x, { led: 0, followed: 0 }])), uids = ids.filter((x) => x.startsWith('u:')).map((x) => x.slice(2));
  if (!uids.length) return out;
  const marks = uids.map(() => '?'), run = (q) => db.prepare(q).bind(...uids).all().then((r) => r.results, () => []); // sin tablas todavía: cero
  for (const r of await run(`SELECT o.uid, COUNT(DISTINCT p.uid) AS n FROM duck_outings o JOIN duck_people p ON p.outing = o.id WHERE o.status = 'ok' AND o.uid IN (${marks}) GROUP BY o.uid`)) out[accountId(r.uid)].led = r.n;
  for (const r of await run(`SELECT p.uid, COUNT(*) AS n FROM duck_people p JOIN duck_outings o ON o.id = p.outing WHERE o.status = 'ok' AND p.uid IN (${marks}) GROUP BY p.uid`)) out[accountId(r.uid)].followed = r.n;
  return out;
}
