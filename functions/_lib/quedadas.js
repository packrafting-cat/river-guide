/**
 * Quedadas «Hoy vamos a remar» (/quedadas/). Los socios convocan al momento; cualquiera con cuenta propone, y sale cuando el equipo lo
 * revisa (Sergi, 1/1/2027): «pending» hasta entonces y «rejected» si se descarta o se retira. Ninguna de las dos sale en las listas. Se apunta quien diga quien convoca (socios o cualquiera con
 * cuenta). Sin cuenta solo se ven río, día y nivel.
 *
 * meets: la quedada · meet_people: quién va, y sus coches y material (quien convoca también es una fila) · meet_wants: «Tengo ganas de remar».
 * El punto de encuentro, las notas, los coches y el material se borran 30 días después (tidyMeets); /privacidad/ dice ese plazo.
 * Las gotas se calculan al leer (meetRows), como las de los push: solo quedadas con la asistencia confirmada y dos personas o más.
 */
import { nameKey } from './descents.js';
import { ensureLinks, roster } from './links.js';
import { schema } from './push.js';
import { GOTAS, RULES, coincide, plusDays, todayIn } from '../../public/js/quedadas-modelo.js';

const ready = new WeakSet();
export async function ensureMeets(db) {
  if (ready.has(db)) return;
  await db.batch([
    // push_*: por dónde va el envío a los móviles · asked: ya se ha preguntado quién fue · reminded: recordatorio de la víspera.
    db.prepare(`CREATE TABLE IF NOT EXISTS meets (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, sid TEXT NOT NULL, river TEXT NOT NULL, section TEXT NOT NULL, region TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT '', grade TEXT NOT NULL DEFAULT '',
      day TEXT NOT NULL, time TEXT NOT NULL DEFAULT '', place TEXT NOT NULL DEFAULT '', map TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', who TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 0, gear TEXT NOT NULL DEFAULT '', cars INTEGER NOT NULL DEFAULT 0, lending INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open', created TEXT NOT NULL, updated TEXT, confirmed TEXT, asked INTEGER NOT NULL DEFAULT 0, reminded INTEGER NOT NULL DEFAULT 0, push_mid INTEGER, push_cursor TEXT, push_done TEXT)`),
    db.prepare('CREATE INDEX IF NOT EXISTS meets_day ON meets(day)'),
    // out = 1: quien convoca ha dicho que no · came: 1 fue, 0 no fue, NULL sin confirmar.
    db.prepare(`CREATE TABLE IF NOT EXISTS meet_people (meet INTEGER NOT NULL, uid TEXT NOT NULL, answer TEXT NOT NULL, car INTEGER NOT NULL DEFAULT 0, seats INTEGER NOT NULL DEFAULT 0, ride INTEGER NOT NULL DEFAULT 0, lend TEXT NOT NULL DEFAULT '', need TEXT NOT NULL DEFAULT '',
      out INTEGER NOT NULL DEFAULT 0, came INTEGER, created TEXT NOT NULL, PRIMARY KEY (meet, uid))`),
    db.prepare('CREATE INDEX IF NOT EXISTS meet_people_uid ON meet_people(uid)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meet_wants (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, zone TEXT NOT NULL, note TEXT NOT NULL DEFAULT \'\', created TEXT NOT NULL)'),
    // uid ha bloqueado a other: ninguna de las dos ve lo que convoca o dice la otra.
    db.prepare('CREATE TABLE IF NOT EXISTS meet_blocks (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, other TEXT NOT NULL, created TEXT NOT NULL, UNIQUE (uid, other))'),
  ]);
  ready.add(db);
}
/** Al borrar una cuenta: sus quedadas por venir se cancelan y las pasadas se quedan sin su nombre. */
export const meetsOnDelete = [
  "UPDATE meets SET status = 'rejected' WHERE uid = ?1 AND status = 'pending'",
  "UPDATE meets SET status = 'cancelled' WHERE uid = ?1 AND status IN ('open', 'sure') AND day >= date('now')",
  "UPDATE meets SET uid = '', place = '', map = '', note = '' WHERE uid = ?1",
  'DELETE FROM meet_people WHERE uid = ?1',
  'DELETE FROM meet_wants WHERE uid = ?1',
  'DELETE FROM meet_blocks WHERE uid = ?1 OR other = ?1',
];

/** { away: cuentas que no debe ver (en los dos sentidos), mine: las que ha bloqueado, con su número } */
export async function blocksOf(db, uid) {
  const { results } = await db.prepare('SELECT b.id, b.uid, b.other, u.name FROM meet_blocks b LEFT JOIN auth_users u ON u.id = b.other WHERE b.uid = ?1 OR b.other = ?1 ORDER BY b.id').bind(uid).all();
  return { away: new Set(results.map((r) => (r.uid === uid ? r.other : r.uid))), mine: results.filter((r) => r.uid === uid).map((r) => ({ id: r.id, name: r.name || '' })) };
}
/** Además, las saca de las quedadas por venir de la otra. */
export const blockPerson = (db, uid, other, now, today = todayIn()) => db.batch([
  db.prepare('INSERT OR IGNORE INTO meet_blocks (uid, other, created) VALUES (?, ?, ?)').bind(uid, other, now),
  db.prepare('UPDATE meet_people SET out = 1 WHERE uid = ?1 AND meet IN (SELECT id FROM meets WHERE uid = ?2 AND day >= ?3)').bind(other, uid, today),
  db.prepare('DELETE FROM meet_people WHERE uid = ?1 AND out = 0 AND meet IN (SELECT id FROM meets WHERE uid = ?2 AND day >= ?3)').bind(uid, other, today),
]);

const ASKED = "('open', 'sure', 'pending')";
/** Por venir (y las canceladas de los próximos días), de la más cercana a la más lejana. */
export const upcoming = async (db, today = todayIn()) => (await db.prepare(`SELECT * FROM meets WHERE day >= ? AND status IN ('open', 'sure', 'cancelled') ORDER BY status = 'cancelled', day, time, id LIMIT 100`).bind(today).all()).results;
/** Mías ya pasadas: para confirmar quién fue y apuntar el descenso. */
export const recentOf = async (db, uid, today = todayIn()) => (await db.prepare("SELECT * FROM meets WHERE (day < ?1 OR (day = ?1 AND status = 'done')) AND day >= ?2 AND status NOT IN ('cancelled', 'pending', 'rejected') AND id IN (SELECT meet FROM meet_people WHERE uid = ?3 AND out = 0) ORDER BY day DESC, id DESC LIMIT 20").bind(today, plusDays(today, -RULES.confirmDays), uid).all()).results;
/** En revisión: todas para el equipo (uid null) o las de una cuenta. */
export const pendingMeets = async (db, uid = null, today = todayIn()) => (await db.prepare("SELECT * FROM meets WHERE status = 'pending' AND day >= ?1 AND (?2 IS NULL OR uid = ?2) ORDER BY day, id LIMIT 50").bind(today, uid).all()).results;
/** Invitación al grupo de WhatsApp de las quedadas. Está en la base de datos y no en el código, que es público: solo la recibe quien ha entrado (Sergi, 1/1/2027). */
const GROUP = 'quedadas:grupo';
export const groupLink = async (db) => (await db.prepare('SELECT v FROM config WHERE k = ?').bind(GROUP).first().catch(() => null))?.v || '';
/** '' la quita. → el enlace limpio, o null si no es una invitación de WhatsApp */
export async function setGroupLink(db, v) {
  const code = String(v ?? '').trim().match(/^https:\/\/chat\.whatsapp\.com\/([A-Za-z0-9]{16,40})(?:[/?#].*)?$/)?.[1];
  if (!code && String(v ?? '').trim()) return null;
  const url = code ? `https://chat.whatsapp.com/${code}` : '';
  await schema(db);
  await db.prepare('INSERT INTO config (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(GROUP, url).run();
  return url;
}
export const meetById = (db, id) => db.prepare('SELECT * FROM meets WHERE id = ?').bind(id).first();

/** { [quedada]: personas }, en el orden en que se apuntaron. */
export async function peopleOf(db, ids) {
  const out = Object.fromEntries(ids.map((x) => [x, []]));
  for (let i = 0; i < ids.length; i += 90) {
    const some = ids.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT p.rowid AS k, p.*, u.name FROM meet_people p JOIN auth_users u ON u.id = p.uid WHERE p.meet IN (${some.map(() => '?')}) ORDER BY p.created, p.rowid`).bind(...some).all();
    for (const r of results) out[r.meet].push(r);
  }
  return out;
}

const COLS = ['sid', 'river', 'section', 'region', 'kind', 'grade', 'day', 'time', 'place', 'map', 'note', 'who', 'level', 'gear', 'cars', 'lending'];
export async function createMeet(db, uid, m, now, today = todayIn(), status = 'open') {
  const n = await db.prepare(`SELECT COALESCE(SUM(status IN ${ASKED} AND day >= ?2), 0) AS open, COALESCE(SUM(created > ?3), 0) AS recent, COALESCE(SUM(status IN ${ASKED} AND sid = ?4 AND day = ?5), 0) AS same FROM meets WHERE uid = ?1`)
    .bind(uid, today, new Date(Date.parse(now) - 864e5).toISOString(), m.sid, m.day).first();
  if (n.same) return { error: 'Ya has convocado este tramo ese día.', status: 409 };
  if (n.open >= RULES.open) return { error: `Ya tienes ${RULES.open} quedadas por delante. Espera a que pase alguna.`, status: 429 };
  // Cada quedada avisa a todo el mundo: cancelar y volver a convocar también cuenta.
  if (n.recent >= RULES.day) return { error: 'Has convocado varias quedadas hoy. Prueba mañana.', status: 429 };
  const { id } = await db.prepare(`INSERT INTO meets (uid, created, status, ${COLS}) VALUES (?, ?, ?, ${COLS.map(() => '?')}) RETURNING id`).bind(uid, now, status, ...COLS.map((k) => m[k])).first();
  await db.prepare("INSERT INTO meet_people (meet, uid, answer, created) VALUES (?, ?, 'yes', ?)").bind(id, uid, now).run();
  return { id };
}
export const EDIT = ['day', 'time', 'place', 'map', 'note', 'who', 'level', 'gear', 'cars', 'lending'];
export const editMeet = (db, id, m, now) => db.prepare(`UPDATE meets SET ${EDIT.map((k) => `${k} = ?`)}, updated = ?, reminded = CASE WHEN day = ? THEN reminded ELSE 0 END WHERE id = ?`).bind(...EDIT.map((k) => m[k]), now, m.day, id).run();

/** → { ok, fresh } fresh: es nuevo, y hay que decírselo a quien convoca. */
export async function answer(db, m, uid, a, now) {
  const had = await db.prepare('SELECT answer, out FROM meet_people WHERE meet = ? AND uid = ?').bind(m.id, uid).first();
  if (had?.out) return { error: 'Quien convoca ha dicho que no puedes ir a esta quedada. Si crees que es un error, escríbele.', status: 403 };
  const r = await db.prepare(`INSERT INTO meet_people (meet, uid, answer, car, seats, ride, lend, need, created) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
    WHERE EXISTS (SELECT 1 FROM meet_people WHERE meet = ?1 AND uid = ?2) OR (SELECT COUNT(*) FROM meet_people WHERE meet = ?1 AND out = 0) < ?10
    ON CONFLICT(meet, uid) DO UPDATE SET answer = ?3, car = ?4, seats = ?5, ride = ?6, lend = ?7, need = ?8 WHERE out = 0`).bind(m.id, uid, a.answer, a.car, a.seats, a.ride, a.lend, a.need, now, RULES.people).run();
  if (!r.meta.changes) return { error: 'Esta quedada ya está completa.', status: 409 };
  return { ok: true, fresh: had?.answer !== a.answer };
}
/**
 * Añadir a alguien: lo hace quien convoca o el equipo (Sergi, 2/1/2027). Solo personas con cuenta, para poder avisarlas.
 * Fuera: quien ya va, quien se ha bloqueado con quien convoca o con quien añade y, si añade el equipo, a quien ha dicho que no quien convoca.
 * → [{ k, uid, name, ficha }] k: número de la cuenta para esta búsqueda; el id no sale. ficha: su nombre en la guía, si es público o mira el equipo.
 */
async function addable(db, m, by, mod) {
  await ensureLinks(db);
  const [rows, { list }, people, a, b] = await Promise.all([db.prepare("SELECT u.rowid AS k, u.id AS uid, u.name, f.companion FROM auth_users u LEFT JOIN account_fichas f ON f.uid = u.id WHERE u.status = 'active' ORDER BY u.name COLLATE NOCASE").all(),
    roster(db), peopleOf(db, [m.id]), blocksOf(db, m.uid), blocksOf(db, by)]);
  const no = new Set([m.uid, by, ...a.away, ...b.away, ...people[m.id].filter((p) => !p.out || by !== m.uid).map((p) => p.uid)]), names = new Map(list.filter((c) => c.public || mod).map((c) => [c.id, c.name]));
  return rows.results.filter((r) => r.name && !no.has(r.uid)).map((r) => ({ k: r.k, uid: r.uid, name: r.name, ficha: names.get(r.companion) || '' }));
}
/** Por su alias o por el nombre de su ficha. */
export async function findPeople(db, m, q, by, mod) {
  const words = nameKey(q).split(/\s+/).filter(Boolean);
  if (words.join('').length < 2) return [];
  return (await addable(db, m, by, mod)).filter((r) => { const t = nameKey(`${r.name} ${r.ficha}`); return words.every((w) => t.includes(w)); }).slice(0, 8)
    .map(({ k, name, ficha }) => ({ k, name, ficha: nameKey(ficha) === nameKey(name) ? '' : ficha }));
}
/** Entra como «va». El nombre tiene que ser el que se ha visto: así un número viejo no añade a otra persona. */
export async function addPerson(db, m, { k, name }, by, mod, now) {
  const p = (await addable(db, m, by, mod)).find((r) => r.k === k && r.name === name);
  if (!p) return { error: 'No se ha podido completar. Recarga la página.', status: 409 };
  const r = await db.prepare(`INSERT INTO meet_people (meet, uid, answer, created) SELECT ?1, ?2, 'yes', ?3 WHERE (SELECT COUNT(*) FROM meet_people WHERE meet = ?1 AND out = 0) < ?4
    ON CONFLICT(meet, uid) DO UPDATE SET answer = 'yes', out = 0 WHERE out = 1`).bind(m.id, p.uid, now, RULES.people).run();
  return r.meta.changes ? { uid: p.uid, name: p.name } : { error: 'Esta quedada ya está completa.', status: 409 };
}
/** Quien convoca dice quién fue. Se puede corregir durante un mes. */
export async function attendance(db, m, uids, now) {
  await db.batch([
    db.prepare('UPDATE meet_people SET came = CASE WHEN out = 0 AND uid IN (SELECT value FROM json_each(?2)) THEN 1 ELSE 0 END WHERE meet = ?1').bind(m.id, JSON.stringify(uids)),
    db.prepare("UPDATE meets SET status = 'done', confirmed = COALESCE(confirmed, ?2), asked = 1 WHERE id = ?1").bind(m.id, now),
  ]);
}
/** Filas como las de «awards» (_lib/awards.js): { uid, … }. Una quedada al día por persona, para que partir la salida en dos no dé más. */
export async function meetRows(db, uids) {
  if (!uids.length) return [];
  const { results } = await db.prepare(`SELECT p.uid, m.id, m.uid AS lead, m.sid, m.river, m.day, m.confirmed FROM meet_people p JOIN meets m ON m.id = p.meet
    WHERE p.uid IN (${uids.map(() => '?')}) AND p.came = 1 AND m.status = 'done' AND (SELECT COUNT(*) FROM meet_people x WHERE x.meet = m.id AND x.came = 1) >= 2 ORDER BY p.uid, m.day, m.uid <> p.uid, m.id`).bind(...uids).all().catch(() => ({ results: [] })); // sin tablas todavía
  const seen = new Set();
  return results.filter((r) => { const k = `${r.uid}|${r.day}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((r) => ({ uid: r.uid, kind: 'meet', ref: r.id, cat: r.lead === r.uid ? 'meetlead' : 'meet', points: r.lead === r.uid ? GOTAS.lead : GOTAS.go, sid: r.sid, day: r.day, at: r.confirmed, sent: r.confirmed, full: false }));
}

// ------------------------------------------------------------------ «Tengo ganas de remar»
export const wantsOf = async (db, today = todayIn()) => (await db.prepare('SELECT w.*, u.name FROM meet_wants w JOIN auth_users u ON u.id = w.uid WHERE w.end >= ? ORDER BY w.start, w.id LIMIT 200').bind(today).all()).results;
/** → { id, match: cuentas que coinciden, sin la propia } */
export async function addWant(db, uid, w, now, today = todayIn()) {
  const all = await wantsOf(db, today);
  if (all.filter((x) => x.uid === uid).length >= RULES.wants) return { error: `Ya tienes ${RULES.wants} apuntados. Quita alguno.`, status: 429 };
  const { id } = await db.prepare('INSERT INTO meet_wants (uid, start, end, zone, note, created) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').bind(uid, w.start, w.end, w.zone, w.note, now).first();
  const { away } = await blocksOf(db, uid);
  return { id, match: [...new Set(all.filter((x) => x.uid !== uid && !away.has(x.uid) && coincide(x, w)).map((x) => x.uid))] };
}

/** Lo que ya no hace falta: detalles a los 30 días y «ganas» pasadas. Lo llama la limpieza (_lib/limpieza.js). */
export async function tidyMeets(db, today = todayIn()) {
  await ensureMeets(db);
  const old = plusDays(today, -RULES.confirmDays);
  await db.batch([
    db.prepare("UPDATE meets SET place = '', map = '', note = '', gear = '' WHERE day < ? AND (place <> '' OR map <> '' OR note <> '' OR gear <> '')").bind(old),
    db.prepare("UPDATE meet_people SET car = 0, seats = 0, ride = 0, lend = '', need = '' WHERE (car OR ride OR lend <> '' OR need <> '') AND meet IN (SELECT id FROM meets WHERE day < ?)").bind(old),
    db.prepare('DELETE FROM meet_wants WHERE end < ?').bind(today),
  ]);
}
