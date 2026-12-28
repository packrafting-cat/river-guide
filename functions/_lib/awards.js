/**
 * Gotas e insignias. Solo cuenta lo aprobado, salvo las gotas por activar los push (_lib/activity.js) y las de las quedadas (_lib/quedadas.js).
 *
 * Tabla «awards»: una fila por aportación aprobada y categoría, con las gotas que valía ese día (cambiar POINTS no toca
 * lo ya ganado). No guarda de quién es: se sabe por el «cid» de la aportación, así que unir o borrar una cuenta no
 * obliga a tocarla. Al retirar una aportación se borran sus filas.
 * Los topes, la caducidad y las insignias se calculan al leer.
 */
import { during } from '../../public/js/reto-datos.js';
import { pushRows } from './activity.js';
import { meetRows } from './quedadas.js';

export const POINTS = { hazard: 50, range: 40, section: 40, correction: 20, gpx: 20, photo: 5 };
/** Datos de un descenso: 25 como mucho. */
export const DESCENT = { day: 5, flow: 3, feel: 2, hazards: 5, albums: 5, notes: 2, portage: 1, minutes: 1, craft: 1 };
const DESCENT_MAX = 25;
/** A partir de aquí un descenso cuenta como completo (Cronista). */
const COMPLETE = 15;
const OLD_DAYS = 365;
export const MONTH_CAP = 100;
/** Lo que entra en ese tope. meetlead y meet: convocar una quedada e ir (_lib/quedadas.js). */
const CAPPED = ['descent', 'photo', 'meetlead', 'meet'];
export const EXPIRY_MONTHS = 24;
/** Categorías que elige quien revisa una corrección. */
export const CORRECTION_CATS = ['correction', 'range', 'gpx'];

/** Insignias y aportaciones para 1, 2 y 3 palas; con un solo escalón, no tienen niveles. x: lo que no son gotas (badgeExtras en _lib/references.js). */
export const BADGES = [
  { id: 'vigia', steps: [1, 5, 15], count: (r) => r.filter((x) => x.cat === 'hazard').length },
  { id: 'aforador', steps: [1, 5, 20], count: (r) => r.filter((x) => x.cat === 'range').length },
  { id: 'cartografo', steps: [1, 10, 30], count: (r) => r.filter((x) => x.cat === 'gpx' || x.cat === 'section').length },
  { id: 'editor', steps: [3, 15, 50], count: (r) => r.filter((x) => x.cat === 'correction').length },
  { id: 'cronista', steps: [5, 25, 100], count: (r) => r.filter((x) => x.cat === 'descent' && x.full).length },
  { id: 'fotografo', steps: [3, 15, 50], count: (r) => r.filter((x) => x.cat === 'photo').length },
  { id: 'explorador', steps: [5, 25, 75], count: (r) => new Set(r.filter((x) => x.cat === 'descent' && x.river).map((x) => x.river)).size },
  { id: 'mamapato', steps: [3, 10, 30], count: (r, x) => x.led },
  { id: 'patito', steps: [1], count: (r, x) => x.followed },
  { id: 'niveles', steps: [1], count: (r) => r.filter((a) => a.cat === 'range' && during(a.sent || a.at)).length },
  { id: 'jurado', steps: [1], count: (r, x) => x.jury || 0 },
  { id: 'rastreador', steps: [10, 50, 150], count: (r, x) => x.rios || 0 },
  { id: 'lector', steps: [25, 100, 300], count: (r, x) => x.tramos || 0 },
  { id: 'habitual', steps: [10, 50, 150], count: (r, x) => x.dias || 0 },
  { id: 'pionero', steps: [1], count: (r, x) => x.pionero || 0 },
  { id: 'honor', steps: [1], count: (r, x) => x.honor || 0 },
  { id: 'confianza', steps: [1], count: (r, x) => x.confianza || 0 },
];

/** ref: columna con la que se une a la aportación; ok: estados aprobados. */
const SOURCES = {
  hazard: { table: 'hazards', ok: ['ok', 'gone'] },
  correction: { table: 'corrections', ok: ['done'] },
  descent: { table: 'descents', ok: ['ok'] },
  proposal: { table: 'proposals', ok: ['imported'] },
  cover: { table: 'cover_proposals', ok: ['ok', 'superseded'] },
};
export const isApproved = (kind, status) => SOURCES[kind].ok.includes(status);

export async function ensureAwards(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS awards (kind TEXT NOT NULL, ref INTEGER NOT NULL, cat TEXT NOT NULL, points INTEGER NOT NULL, sid TEXT, river TEXT, day TEXT, complete INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, PRIMARY KEY (kind, ref, cat))').run();
}

/** Gotas de un descenso. ranged: el tramo ya tiene rango de caudal; si no, saber el caudal vale el doble. */
export function descentPoints(date, albums, extra, { ranged = true, sent = new Date().toISOString() } = {}) {
  const x = extra || {}, k = ranged ? 1 : 2;
  const raw = Math.min(DESCENT_MAX, (date?.length === 10 ? DESCENT.day : 0) + k * ((x.flow ? DESCENT.flow : 0) + (x.feel ? DESCENT.feel : 0))
    + (x.hazards ? DESCENT.hazards : 0) + (albums?.length ? DESCENT.albums : 0) + (x.notes ? DESCENT.notes : 0)
    + (x.portage ? DESCENT.portage : 0) + (x.minutes ? DESCENT.minutes : 0) + (x.craft?.length ? DESCENT.craft : 0));
  // Sin día exacto se toma el final del periodo; sin fecha, es antiguo.
  const end = !date ? 0 : Date.parse(date.length === 10 ? date : date.length === 7 ? `${date}-28` : `${date}-12-31`);
  const old = Date.parse(sent) - end > OLD_DAYS * 864e5;
  return { points: old ? Math.ceil(raw / 2) : raw, complete: raw >= COMPLETE };
}

/** Categorías de una ruta propuesta. En una mejora se suma cada tipo de dato una vez; un tramo nuevo vale por el conjunto. */
export function proposalCats(kind, fields, hasGpx) {
  if (kind !== 'edit') return ['section'];
  const keys = Object.keys(fields || {}).filter((k) => fields[k] && fields[k] !== '(vacío)' && !['story', 'privateNotes', 'descent', 'date', 'companions', 'flowSource'].includes(k));
  const flow = (k) => /^flow/.test(k), point = (k) => /^(start|end)(Lat|Lon)$/.test(k);
  return [keys.some(flow) && 'range', (hasGpx || keys.some(point)) && 'gpx', keys.some((k) => !flow(k) && !point(k)) && 'correction'].filter(Boolean);
}

const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
/**
 * ctx: { section(sid) → { river, ranged } | null }. Filas que merece una aportación.
 * live: false antes de abrir las cuentas: cuenta para insignias, pero no da gotas.
 */
async function rowsFor(db, kind, id, ctx, { live, cat, at }) {
  const row = await db.prepare(`SELECT * FROM ${SOURCES[kind].table} WHERE id = ?`).bind(id).first();
  if (!row) return [];
  const s = row.sid ? await ctx.section(row.sid) : null;
  const base = { kind, ref: id, sid: row.sid || null, river: s?.river || null, day: null, complete: 0, at };
  const one = (c, points = POINTS[c], more = {}) => ({ ...base, cat: c, points: live ? points : 0, ...more });
  if (kind === 'hazard') return [one('hazard', undefined, { day: row.day })];
  if (kind === 'cover') return [one('photo')];
  if (kind === 'correction') return [one(CORRECTION_CATS.includes(cat) ? cat : 'correction')];
  if (kind === 'descent') {
    const p = descentPoints(row.date, parse(row.albums, []), parse(row.data, {}), { ranged: s ? s.ranged : true, sent: row.created });
    return [one('descent', p.points, { day: row.date || null, complete: p.complete ? 1 : 0 })];
  }
  const gpx = await db.prepare('SELECT 1 AS x FROM gpx WHERE wid = ?').bind(`p${id}`).first().catch(() => null);
  return proposalCats(row.kind, parse(row.fields, {}), !!gpx).map((c) => one(c));
}
const insert = (db, r) => db.prepare('INSERT OR IGNORE INTO awards (kind, ref, cat, points, sid, river, day, complete, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(r.kind, r.ref, r.cat, r.points, r.sid, r.river, r.day, r.complete, r.at);

/** Al cambiar el estado de una aportación: da o quita sus gotas. → gotas dadas (0 si no da). */
export async function settle(db, kind, id, status, ctx, { live = false, cat, at = new Date().toISOString() } = {}) {
  await ensureAwards(db);
  if (!isApproved(kind, status)) { await db.prepare('DELETE FROM awards WHERE kind = ? AND ref = ?').bind(kind, id).run(); return 0; }
  if (await db.prepare('SELECT 1 AS x FROM awards WHERE kind = ? AND ref = ?').bind(kind, id).first()) return 0; // p. ej. un peligro confirmado que ya no está
  const rows = await rowsFor(db, kind, id, ctx, { live, cat, at });
  if (rows.length) await db.batch(rows.map((r) => insert(db, r)));
  return rows.reduce((n, r) => n + r.points, 0);
}

/** Filas de una o varias identidades: { [cid]: filas }. sent: cuándo se envió, que es lo que cuenta para el reto. */
export async function awardsOf(db, ids) {
  const out = Object.fromEntries(ids.map((x) => [x, []]));
  if (!ids.length) return out;
  await ensureAwards(db);
  for (const [kind, s] of Object.entries(SOURCES)) {
    const { results } = await db.prepare(`SELECT s.cid, s.created AS sent, a.* FROM awards a JOIN ${s.table} s ON s.id = a.ref WHERE a.kind = ? AND s.cid IN (${ids.map(() => '?')})`).bind(kind, ...ids).all().catch(() => ({ results: [] }));
    for (const { cid, complete, ...r } of results) out[cid].push({ ...r, full: !!complete });
  }
  for (const { uid, ...r } of await pushRows(db, ids.filter((x) => x.startsWith('u:')).map((x) => x.slice(2)))) out[`u:${uid}`].push(r);
  for (const { uid, ...r } of await meetRows(db, ids.filter((x) => x.startsWith('u:')).map((x) => x.slice(2)))) out[`u:${uid}`].push(r);
  return out;
}

/** Aprobado antes de que hubiera gotas: se apunta sin gotas, solo para las insignias. */
export async function catchUp(db, id, ctx) {
  await ensureAwards(db);
  for (const [kind, s] of Object.entries(SOURCES)) {
    const { results } = await db.prepare(`SELECT s.id, s.created FROM ${s.table} s WHERE s.cid = ? AND s.status IN (${s.ok.map(() => '?')}) AND NOT EXISTS (SELECT 1 FROM awards a WHERE a.kind = ? AND a.ref = s.id) LIMIT 100`).bind(id, ...s.ok, kind).all().catch(() => ({ results: [] }));
    for (const x of results) {
      const rows = await rowsFor(db, kind, x.id, ctx, { live: false, at: x.created });
      if (rows.length) await db.batch(rows.map((r) => insert(db, r)));
    }
  }
}

const addMonths = (iso, n) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString(); };
/**
 * Saldo a partir de las filas. Descensos, fotos y quedadas: MONTH_CAP al mes entre todos, y el mismo tramo una vez al día.
 * Tras EXPIRY_MONTHS sin aportar nada, el saldo vuelve a cero; una aportación lo renueva entero.
 * Los push (bonus) no renuevan: solo abren el plazo si no había nada antes.
 * spent: canjes sin cancelar, [{ price, at, name }]. Canjear no renueva el saldo.
 */
export function balance(rows, now = new Date().toISOString(), spent = []) {
  const month = {}, seen = new Set(), history = [];
  let total = 0, last = '';
  const events = [...rows, ...spent.map((x) => ({ ...x, kind: 'zz', ref: 0, spend: true }))].sort((a, b) => a.at.localeCompare(b.at) || a.kind.localeCompare(b.kind) || a.ref - b.ref);
  for (const r of events) {
    if (last && addMonths(last, EXPIRY_MONTHS) <= r.at) { total = 0; last = ''; }
    if (r.spend) { total -= r.price; history.push({ cat: 'gift', name: r.name, at: r.at, points: -r.price }); continue; }
    if (!r.bonus || !last) last = r.at;
    let p = r.points, why = '';
    if (r.cat === 'descent') {
      const k = `${r.sid}|${r.day}`;
      if (p && r.day?.length === 10 && seen.has(k)) { p = 0; why = 'repeated'; }
      seen.add(k);
    }
    if (p && CAPPED.includes(r.cat)) {
      const m = r.at.slice(0, 7), left = MONTH_CAP - (month[m] || 0);
      if (p > left) { p = Math.max(0, left); why = 'cap'; }
      month[m] = (month[m] || 0) + p;
    }
    total += p;
    history.push({ cat: r.cat, sid: r.sid, at: r.at, points: p, ...(why ? { why } : {}) });
  }
  const expires = last ? addMonths(last, EXPIRY_MONTHS) : null;
  if (expires && expires <= now) total = 0;
  // Si se retira una aportación ya gastada, se debe la diferencia; en pantalla nunca sale un saldo negativo.
  total = Math.max(0, total);
  return { total, expires: total ? expires : null, month: month[now.slice(0, 7)] || 0, history: history.reverse() };
}

/** → [{ id, level: 0-3, n, next }] · next: lo que hace falta para la pala siguiente (null con las tres). */
export const badgesOf = (rows, extras = {}) => BADGES.map((b) => {
  const n = b.count(rows, { led: 0, followed: 0, ...extras }), level = b.steps.filter((x) => n >= x).length;
  return { id: b.id, level, n, next: b.steps[level] ?? null };
});

/** Río y si tiene rango de caudal, de los datos publicados de la ficha. */
export function sectionReader(env, request) {
  const seen = new Map();
  const read = async (sid) => {
    const r = await env.ASSETS.fetch(new URL(`/data/sections/${sid}.json`, request.url)).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    return d?.river ? { river: `${d.river}|${d.country || ''}`, ranged: !!d.flow?.ranges?.length } : null;
  };
  return { section: (sid) => { if (!seen.has(sid)) seen.set(sid, read(sid)); return seen.get(sid); } };
}

/** Cuentas con algo aprobado: [{ uid, first, n }]. first: cuándo se aprobó lo primero. */
export async function contributors(db) {
  await ensureAwards(db);
  const out = new Map();
  for (const [kind, s] of Object.entries(SOURCES)) {
    const { results } = await db.prepare(`SELECT s.cid, MIN(a.at) AS first, COUNT(DISTINCT a.ref) AS n FROM awards a JOIN ${s.table} s ON s.id = a.ref WHERE a.kind = ? AND s.cid LIKE 'u:%' GROUP BY s.cid`).bind(kind).all().catch(() => ({ results: [] }));
    for (const { cid, first, n } of results) { const p = out.get(cid) || { uid: cid.slice(2), first, n: 0 }; p.n += n; if (first < p.first) p.first = first; out.set(cid, p); }
  }
  return [...out.values()];
}
