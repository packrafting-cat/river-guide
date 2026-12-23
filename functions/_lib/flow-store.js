/**
 * Lecturas de caudal guardadas en la D1. Cada fila escrita gasta del tope diario del plan gratuito, así que las
 * lecturas van agrupadas:
 *   - flow_stations.buf: las de ayer y hoy (días UTC), en la misma fila que ya se escribe en cada consulta.
 *   - flow_daily.pts: las de cada día anterior, en la fila de su resumen. Se escribe una vez por estación y día.
 *   - flow_readings: una fila por lectura. Solo quedan las anteriores a este formato; ya no se añade ninguna.
 * buf y pts son JSON: [[segundos UTC, q, h], …].
 */
const DAY = 864e5, BUCKET = 30 * 60e3; // una lectura guardada cada 30 min
export const round = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);
export const dayOf = (t) => Math.floor(t / DAY) * DAY;
const pack = (pts) => JSON.stringify(pts.map((p) => [Math.round(p.t / 1000), p.q, p.h]));
export function unpack(s) {
  try { return (JSON.parse(s || '[]') || []).map(([t, q, h]) => ({ t: t * 1000, q, h })); } catch { return []; }
}

/** Une lecturas por instante. En una repetida manda la última lista, pero un hueco no borra lo que había. */
export function merge(...lists) {
  const m = new Map();
  for (const p of lists.flat()) {
    const t = Math.round(p.t / 1000) * 1000, had = m.get(t);
    m.set(t, { t, q: round(p.q) ?? had?.q ?? null, h: round(p.h) ?? had?.h ?? null });
  }
  return [...m.values()].sort((a, b) => a.t - b.t);
}
/** La última de cada 30 min. Si a la última le falta el caudal o el nivel, se queda también la anterior que lo trae. */
export function thin(pts) {
  const out = [];
  for (const p of pts) {
    while (out.length) {
      const a = out.at(-1);
      if (Math.floor(a.t / BUCKET) !== Math.floor(p.t / BUCKET) || (a.q != null && p.q == null) || (a.h != null && p.h == null)) break;
      out.pop();
    }
    out.push(p);
  }
  return out;
}

const ready = new WeakSet();
export async function ensureFlow(db) {
  if (ready.has(db)) return;
  await db.batch([
    // last_q y last_h: último valor de cada magnitud; tq y th, su hora (la de last_t en las filas antiguas).
    db.prepare(`CREATE TABLE IF NOT EXISTS flow_stations (key TEXT PRIMARY KEY, src TEXT, sid TEXT, fetched INTEGER,
      last_t INTEGER, last_q REAL, last_h REAL, error TEXT, meta TEXT, n_ok INTEGER DEFAULT 0, n_err INTEGER DEFAULT 0)`),
    db.prepare('CREATE TABLE IF NOT EXISTS flow_readings (key TEXT, t INTEGER, q REAL, h REAL, PRIMARY KEY (key, t)) WITHOUT ROWID'),
    db.prepare('CREATE TABLE IF NOT EXISTS flow_meta (k TEXT PRIMARY KEY, v TEXT)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS flow_daily (key TEXT, d INTEGER, q REAL, h REAL, qmin REAL, qmax REAL,
      hmin REAL, hmax REAL, n INTEGER, PRIMARY KEY (key, d)) WITHOUT ROWID`),
  ]);
  for (const c of ['flow_stations ADD COLUMN buf TEXT', 'flow_stations ADD COLUMN tq INTEGER', 'flow_stations ADD COLUMN th INTEGER', 'flow_daily ADD COLUMN pts TEXT']) {
    try { await db.prepare(`ALTER TABLE ${c}`).run(); } catch (e) { if (!/duplicate column/i.test(String(e?.message))) throw e; }
  }
  ready.add(db);
}

/** Último valor de cada magnitud, de la fila de la estación: { key, t, q, tq, h, th } o null. */
export function lastFrom(row) {
  if (!row) return null;
  const tq = row.last_q == null ? null : row.tq ?? row.last_t, th = row.last_h == null ? null : row.th ?? row.last_t;
  return tq == null && th == null ? null : { key: row.key, t: Math.max(tq || 0, th || 0), q: row.last_q ?? null, tq, h: row.last_h ?? null, th };
}
export const stationRow = (db, key) => db.prepare('SELECT * FROM flow_stations WHERE key = ?1').bind(key).first();

/** Lecturas de una estación en [from, to), por orden. row: su fila de flow_stations, si ya se tiene. */
export async function readPoints(db, key, from, to = Infinity, row) {
  row ??= await stationRow(db, key);
  const end = Number.isFinite(to) ? to : Date.now() + DAY;
  const { results } = await db.prepare(`SELECT t, q, h, NULL AS pts FROM flow_readings WHERE key = ?1 AND t >= ?2 AND t < ?3
    UNION ALL SELECT d, NULL, NULL, pts FROM flow_daily WHERE key = ?1 AND d >= ?4 AND d < ?3 AND pts IS NOT NULL`).bind(key, from, end, dayOf(from)).all();
  const old = [], days = [];
  for (const r of results || []) {
    if (r.pts) days.push(...unpack(r.pts)); else old.push({ t: r.t, q: r.q, h: r.h });
  }
  return merge(old, days, unpack(row?.buf)).filter((p) => p.t >= from && p.t < end);
}

/** Resumen de un día, como lo guarda flow_daily: q, h, qmin, qmax, hmin, hmax, n. */
function summary(pts) {
  const of = (k) => {
    const v = pts.map((p) => p[k]).filter((x) => x != null);
    return v.length ? [round(v.reduce((a, b) => a + b, 0) / v.length), Math.min(...v), Math.max(...v)] : [null, null, null];
  };
  const [q, qmin, qmax] = of('q'), [h, hmin, hmax] = of('h');
  return [q, h, qmin, qmax, hmin, hmax, pts.length];
}

/**
 * Guarda las lecturas de una consulta (`points`, ya sin fechas imposibles) y el estado de la estación. Los días
 * terminados pasan de buf a flow_daily en la misma transacción: si algo falla, no se pierde nada.
 */
export async function savePoints(db, { key, src, sid, points, meta, row, now = Date.now() }) {
  const pts = thin(merge(unpack(row?.buf), points)), cut = dayOf(now) - DAY;
  const old = new Map();
  for (const p of pts) {
    if (p.t >= cut) continue;
    const d = dayOf(p.t);
    if (!old.has(d)) old.set(d, []);
    old.get(d).push(p);
  }
  const run = [];
  if (old.size) {
    const ds = [...old.keys()], saved = new Map(), before = new Map();
    const { results } = await db.prepare(`SELECT d AS t, NULL AS q, NULL AS h, pts, 1 AS day FROM flow_daily WHERE key = ?1 AND d >= ?2 AND d <= ?3
      UNION ALL SELECT t, q, h, NULL, 0 FROM flow_readings WHERE key = ?1 AND t >= ?2 AND t < ?3 + ${DAY}`).bind(key, Math.min(...ds), Math.max(...ds)).all();
    for (const r of results || []) {
      if (r.day) { saved.set(r.t, r.pts); continue; }
      const d = dayOf(r.t);
      if (!before.has(d)) before.set(d, []);
      before.get(d).push({ t: r.t, q: r.q, h: r.h });
    }
    const values = [];
    for (const [d, list] of old) {
      const day = thin(merge(before.get(d) || [], unpack(saved.get(d)), list)), text = pack(day);
      if (text !== saved.get(d)) values.push([key, d, ...summary(day), text]);
    }
    // D1 admite 100 valores por consulta.
    for (let i = 0; i < values.length; i += 9) {
      const part = values.slice(i, i + 9);
      run.push(db.prepare(`INSERT INTO flow_daily (key, d, q, h, qmin, qmax, hmin, hmax, n, pts) VALUES ${part.map((v) => `(${v.map(() => '?').join(', ')})`).join(', ')}
        ON CONFLICT(key, d) DO UPDATE SET q = excluded.q, h = excluded.h, qmin = excluded.qmin, qmax = excluded.qmax, hmin = excluded.hmin, hmax = excluded.hmax, n = excluded.n, pts = excluded.pts`).bind(...part.flat()));
    }
  }
  let { q = null, tq = null, h = null, th = null } = lastFrom(row) || {};
  for (const p of merge(points)) {
    if (p.q != null && p.t >= (tq || 0)) { q = p.q; tq = p.t; }
    if (p.h != null && p.t >= (th || 0)) { h = p.h; th = p.t; }
  }
  const last = Math.max(tq || 0, th || 0, row?.last_t || 0) || null;
  run.push(db.prepare(`INSERT INTO flow_stations (key, src, sid, fetched, last_t, last_q, last_h, tq, th, error, meta, buf, n_ok) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, ?10, ?11, 1)
    ON CONFLICT(key) DO UPDATE SET fetched = ?4, last_t = ?5, last_q = ?6, last_h = ?7, tq = ?8, th = ?9, error = NULL, meta = ?10, buf = ?11, n_ok = n_ok + 1`)
    .bind(key, src, sid, now, last, q, h, tq, th, meta, pack(pts.filter((p) => p.t >= cut))));
  return db.batch(run);
}
