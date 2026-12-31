/**
 * Uso de la guía con cuenta: insignias Rastreador, Lector y Habitual, el top de los más activos y las gotas por activar los push.
 *
 * act_views: cada tramo abierto, una vez al año por cuenta (repetir la ficha no suma). act_days: días en que se ha entrado.
 * act_people: preferencias de quien las ha cambiado. Sin fila: se cuenta y se sale en el top (decisión de Sergi, 31/12/2026). off = 1: no se cuenta nada; public = 0: no sale en el top.
 * Desactivarlo borra lo contado.
 * La lista de tramos de una persona no la devuelve ninguna ruta; administración solo ve cifras agregadas. Sin cuenta no se guarda nada aquí.
 * La actividad no da gotas.
 */
import { sectionFile } from './section-file.js';
import { riverId } from '../../public/js/preferidos-modelo.js';

/** Gotas por activar los push, una vez por cuenta. */
export const PUSH_GOTAS = 20;
/** Tramos nuevos que cuentan en un día: abrir fichas sin leerlas no sirve para subir en el top. */
export const DAY_CAP = 60;
/** Personas que tienen que participar para que el top se vea, y puestos que enseña. */
export const MIN_PEOPLE = 3, TOP = 5;

const ready = new WeakSet();
export async function ensureActivity(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS act_views (uid TEXT NOT NULL, year INTEGER NOT NULL, sid TEXT NOT NULL, river TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (uid, year, sid))'),
    db.prepare('CREATE INDEX IF NOT EXISTS act_views_day ON act_views(uid, day)'),
    db.prepare('CREATE TABLE IF NOT EXISTS act_days (uid TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (uid, day))'),
    db.prepare('CREATE TABLE IF NOT EXISTS act_people (uid TEXT PRIMARY KEY, off INTEGER NOT NULL DEFAULT 0, public INTEGER NOT NULL DEFAULT 0)'),
    // device: huella de la dirección de avisos. Un mismo dispositivo no da gotas a dos cuentas.
    db.prepare('CREATE TABLE IF NOT EXISTS push_gotas (uid TEXT PRIMARY KEY, device TEXT NOT NULL UNIQUE, points INTEGER NOT NULL, at TEXT NOT NULL)'),
  ]);
  ready.add(db);
}
export const activityOnDelete = ['act_views', 'act_days', 'act_people', 'push_gotas'].map((t) => `DELETE FROM ${t} WHERE uid = ?`);

/** Día en España, AAAA-MM-DD. */
export const today = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const ON = 'NOT EXISTS (SELECT 1 FROM act_people WHERE uid = ?1 AND off = 1)';

export async function seenDay(db, uid, day = today()) {
  await ensureActivity(db);
  await db.prepare(`INSERT OR IGNORE INTO act_days (uid, day) SELECT ?1, ?2 WHERE ${ON}`).bind(uid, day).run();
}
/** river(sid) → nombre del río, o null si el tramo no está en la guía. */
export async function seenSection(db, uid, sid, river, day = today()) {
  await ensureActivity(db);
  const year = Number(day.slice(0, 4));
  if (await db.prepare('SELECT 1 AS x FROM act_views WHERE uid = ? AND year = ? AND sid = ?').bind(uid, year, sid).first()) return;
  const name = await river(sid);
  if (name) await db.prepare(`INSERT OR IGNORE INTO act_views (uid, year, sid, river, day) SELECT ?1, ?2, ?3, ?4, ?5 WHERE ${ON} AND (SELECT COUNT(*) FROM act_views WHERE uid = ?1 AND day = ?5) < ${DAY_CAP}`)
    .bind(uid, year, sid, riverId(name), day).run();
}
/** Río de un tramo, de los datos publicados. */
export const riverReader = (env, request) => async (sid) => {
  return (await sectionFile(env, request, sid))?.river || null;
};

/** Para las insignias, desde siempre: { [uid]: { rios, tramos, dias } }. */
export async function activityOf(db, uids) {
  const out = Object.fromEntries(uids.map((x) => [x, { rios: 0, tramos: 0, dias: 0 }]));
  if (!uids.length) return out;
  await ensureActivity(db);
  const q = uids.map(() => '?').join(', ');
  const [v, d] = await Promise.all([
    db.prepare(`SELECT uid, COUNT(DISTINCT river) AS rios, COUNT(DISTINCT sid) AS tramos FROM act_views WHERE uid IN (${q}) GROUP BY uid`).bind(...uids).all(),
    db.prepare(`SELECT uid, COUNT(*) AS dias FROM act_days WHERE uid IN (${q}) GROUP BY uid`).bind(...uids).all(),
  ]);
  for (const { uid, ...n } of [...v.results, ...d.results]) Object.assign(out[uid], n);
  return out;
}

export async function settingsOf(db, uid) {
  await ensureActivity(db);
  const r = await db.prepare('SELECT off, public FROM act_people WHERE uid = ?').bind(uid).first();
  const on = r?.off !== 1, show = r ? !!r.public : true;
  return { on, public: on && show, show };
}
/** Dejar de contar borra lo contado y quita del top. */
export async function saveSettings(db, uid, { on, show }) {
  await ensureActivity(db);
  const pub = show ? 1 : 0;
  await db.batch([
    db.prepare('INSERT INTO act_people (uid, off, public) VALUES (?1, ?2, ?3) ON CONFLICT(uid) DO UPDATE SET off = ?2, public = ?3').bind(uid, on ? 0 : 1, pub),
    ...(on ? [] : ['act_views', 'act_days'].map((t) => db.prepare(`DELETE FROM ${t} WHERE uid = ?`).bind(uid))),
  ]);
  return { on, public: on && !!pub, show: !!pub };
}

/** Top del año, sin quien se ha ocultado o no quiere que se cuente. Quien administra la guía no compite. → { year, people, min, lists } · lists: null si faltan personas. */
export async function activityTop(db, year = Number(today().slice(0, 4))) {
  await ensureActivity(db);
  const IN = "u.status = 'active' AND u.role <> 'owner' AND NOT EXISTS (SELECT 1 FROM act_people p WHERE p.uid = u.id AND (p.off = 1 OR p.public = 0))";
  const WHO = `JOIN auth_users u ON u.id = a.uid AND ${IN}`;
  const [n, v, d] = await Promise.all([
    db.prepare(`SELECT COUNT(*) AS n FROM auth_users u WHERE ${IN}`).all(),
    db.prepare(`SELECT u.name, COUNT(DISTINCT a.river) AS rios, COUNT(*) AS tramos FROM act_views a ${WHO} WHERE a.year = ? GROUP BY a.uid`).bind(year).all(),
    db.prepare(`SELECT u.name, COUNT(*) AS dias FROM act_days a ${WHO} WHERE a.day LIKE ? GROUP BY a.uid`).bind(`${year}-%`).all(),
  ]);
  const people = n.results[0].n;
  const rank = (rows, k) => rows.map((x) => ({ name: x.name, n: x[k], place: 1 + rows.filter((y) => y[k] > x[k]).length })).sort((a, b) => a.place - b.place || a.name.localeCompare(b.name, 'es')).slice(0, TOP);
  return { year, people, min: MIN_PEOPLE, lists: people < MIN_PEOPLE ? null : { rios: rank(v.results, 'rios'), tramos: rank(v.results, 'tramos'), dias: rank(d.results, 'dias') } };
}

/** Solo para el responsable: totales para la portada y cifras anuales por cuenta que no ha desactivado el conteo, incluidas las ocultas del top. Sin historial de navegación ni identificadores. */
export async function activityAdmin(db, year = Number(today().slice(0, 4)), now = Date.now()) {
  await ensureActivity(db);
  const WEEK = 7 * 24 * 3600e3, day = today(new Date(now)), from = today(new Date(now - WEEK + 24 * 3600e3)), OTHERS = "u.status = 'active' AND u.role <> 'owner'";
  const totals = await db.prepare(`SELECT (SELECT COUNT(*) FROM act_days a JOIN auth_users u ON u.id = a.uid AND ${OTHERS} WHERE a.day = ?1) AS today,
    (SELECT COUNT(DISTINCT a.uid) FROM act_days a JOIN auth_users u ON u.id = a.uid AND ${OTHERS} WHERE a.day BETWEEN ?2 AND ?1) AS week,
    (SELECT COUNT(*) FROM auth_users u WHERE ${OTHERS} AND u.created >= ?3) AS joined`).bind(day, from, now - WEEK).first();
  const { results } = await db.prepare(`SELECT u.name, u.role, p.off, p.public,
    CASE WHEN COALESCE(p.off, 0) = 0 THEN COALESCE(v.rios, 0) END AS rios,
    CASE WHEN COALESCE(p.off, 0) = 0 THEN COALESCE(v.tramos, 0) END AS tramos,
    CASE WHEN COALESCE(p.off, 0) = 0 THEN COALESCE(d.dias, 0) END AS dias
    FROM auth_users u LEFT JOIN act_people p ON p.uid = u.id
    LEFT JOIN (SELECT uid, COUNT(DISTINCT river) AS rios, COUNT(*) AS tramos FROM act_views WHERE year = ? GROUP BY uid) v ON v.uid = u.id
    LEFT JOIN (SELECT uid, COUNT(*) AS dias FROM act_days WHERE day LIKE ? GROUP BY uid) d ON d.uid = u.id
    WHERE u.status = 'active' ORDER BY COALESCE(d.dias,0) DESC, COALESCE(v.tramos,0) DESC, u.name`).bind(year, `${year}-%`).all();
  return { year, totals, people: results.map(({ name, role, off, public: pub, rios, tramos, dias }) => ({
    name, counting: off !== 1, public: off !== 1 && pub !== 0 && role !== 'owner', rios, tramos, dias,
  })) };
}

// ------------------------------------------------------------------ gotas por activar los push
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rg-push:${s}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** who: la cuenta (whoami). Solo si ese dispositivo tiene los push activados. Quien administra no gana gotas. → gotas dadas */
export async function rewardPush(db, who, endpoint, at = new Date().toISOString()) {
  if (!who?.id || who.role === 'owner' || !endpoint) return 0;
  await ensureActivity(db);
  const r = await db.prepare('INSERT OR IGNORE INTO push_gotas (uid, device, points, at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM subs WHERE endpoint = ?5)').bind(who.id, await hash(endpoint), PUSH_GOTAS, at, endpoint).run();
  return r.meta.changes ? PUSH_GOTAS : 0;
}
/** Como filas de «awards» (_lib/awards.js). bonus: no es una aportación, así que no renueva la caducidad. */
export async function pushRows(db, uids) {
  if (!uids.length) return [];
  await ensureActivity(db);
  const { results } = await db.prepare(`SELECT uid, points, at FROM push_gotas WHERE uid IN (${uids.map(() => '?').join(', ')})`).bind(...uids).all();
  return results.map((x) => ({ uid: x.uid, kind: 'push', ref: 0, cat: 'push', points: x.points, at: x.at, sent: x.at, sid: null, river: null, day: null, full: false, bonus: true }));
}
