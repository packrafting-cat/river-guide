/**
 * Caudal en tiempo real (backlog 72).
 *
 *   GET /api/flow/<fuente>/<estación>?days=1|7|30|90|365  → { station, last, trend, series, daily, … }  (público)
 *   GET /api/flow/refresh?max=20                    → pone al día las estaciones más atrasadas  (público, con freno)
 *   GET /api/flow/status                            → estado de cada estación (última lectura, error)
 *   GET /api/flow/sources                           → fuentes con API, licencias y créditos
 *
 * Solo se sirven las estaciones que salen en /data/flow-stations.json (las de la hoja, columna medidorUrl),
 * así nadie puede usar esto para pedir datos de estaciones ajenas. Cada estación se consulta en su fuente
 * como mucho cada 20 minutos; las lecturas se guardan en la D1 (binding DB) a intervalos de 30 minutos, así
 * el histórico crece aunque la fuente solo dé el último dato (ARSO). El recolector horario
 * (.github/workflows/flow-collect.yml) llama a /refresh para que el histórico no dependa de las visitas.
 *
 * Tablas: flow_stations (una fila por estación) y flow_readings (key = «fuente:estación», t, q m³/s, h m).
 */
import { SOURCES } from '../../_lib/flow-sources.js';

const DAY = 864e5, HOUR = 36e5;
const TTL = 20 * 60e3;            // como mucho una consulta a la fuente cada 20 min por estación
const BUCKET = 30 * 60e3;         // una lectura guardada cada 30 min
const BACKFILL = 7 * DAY;         // la primera vez se piden los últimos 7 días (si la fuente los tiene)
const KEEP = 400 * DAY;           // histórico guardado

const json = (data, status = 200, cache = 'no-store') => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'access-control-allow-origin': '*' },
});

async function ensure(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS flow_stations (key TEXT PRIMARY KEY, src TEXT, sid TEXT, fetched INTEGER,
      last_t INTEGER, last_q REAL, last_h REAL, error TEXT, meta TEXT, n_ok INTEGER DEFAULT 0, n_err INTEGER DEFAULT 0)`),
    db.prepare('CREATE TABLE IF NOT EXISTS flow_readings (key TEXT, t INTEGER, q REAL, h REAL, PRIMARY KEY (key, t)) WITHOUT ROWID'),
    db.prepare('CREATE TABLE IF NOT EXISTS flow_meta (k TEXT PRIMARY KEY, v TEXT)'),
  ]);
}

// Estaciones permitidas (las de la hoja), leídas de los estáticos y guardadas 5 min en memoria.
let allowed = null, allowedAt = 0;
async function stationList(env, request) {
  if (allowed && Date.now() - allowedAt < 5 * 60e3) return allowed;
  const r = await env.ASSETS.fetch(new URL('/data/flow-stations.json', request.url));
  const list = r.ok ? await r.json() : [];
  allowed = new Map(list.map((s) => [`${s.src}:${s.id}`, s]));
  allowedAt = Date.now();
  return allowed;
}

/** Pide a la fuente las lecturas nuevas y las guarda. Nunca lanza: los errores quedan en la estación. */
async function refresh(db, env, src, sid, row) {
  const key = `${src}:${sid}`;
  const now = Date.now();
  const since = row?.last_t ? Math.max(row.last_t - 2 * HOUR, now - BACKFILL) : now - BACKFILL;
  let res;
  const t0 = Date.now();
  try {
    res = await SOURCES[src].fetch(sid, since, env, row?.meta ? JSON.parse(row.meta) : null);
  } catch (e) {
    const msg = `${String(e?.name === 'TimeoutError' ? 'La fuente no responde (20 s)' : e?.message || e).slice(0, 280)} [${Date.now() - t0} ms]`;
    await db.prepare('INSERT INTO flow_stations (key, src, sid, fetched, error, n_err) VALUES (?1, ?2, ?3, ?4, ?5, 1) ON CONFLICT(key) DO UPDATE SET fetched = ?4, error = ?5, n_err = n_err + 1')
      .bind(key, src, sid, now, msg).run();
    return { ok: false, error: msg };
  }
  return { ...(await store(db, src, sid, res.points, res.meta, row)), fetchMs: Date.now() - t0 };
}

/** Guarda lecturas de una estación (de su adaptador o de un recolector externo) y pone al día su resumen. */
async function store(db, src, sid, points, resMeta, row) {
  const key = `${src}:${sid}`;
  const now = Date.now();
  const t0 = now;
  // Una lectura por tramo de 30 min (la última de cada tramo), sin fechas imposibles.
  const byBucket = new Map();
  for (const p of points || []) {
    if (!Number.isFinite(p.t) || p.t > now + HOUR || p.t < now - KEEP) continue;
    if (p.q == null && p.h == null) continue;
    byBucket.set(Math.floor(p.t / BUCKET), p);
  }
  const pts = [...byBucket.values()].sort((a, b) => a.t - b.t);
  const stmt = db.prepare('INSERT OR REPLACE INTO flow_readings (key, t, q, h) VALUES (?1, ?2, ?3, ?4)');
  for (let i = 0; i < pts.length; i += 100) {
    await db.batch(pts.slice(i, i + 100).map((p) => stmt.bind(key, p.t, round(p.q), round(p.h))));
  }
  const last = pts.at(-1);
  const meta = resMeta ? JSON.stringify(resMeta) : row?.meta || null;
  await db.prepare(`INSERT INTO flow_stations (key, src, sid, fetched, last_t, last_q, last_h, error, meta, n_ok) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, ?8, 1)
    ON CONFLICT(key) DO UPDATE SET fetched = ?4, error = NULL, meta = ?8, n_ok = n_ok + 1,
      last_t = CASE WHEN ?5 IS NOT NULL AND (last_t IS NULL OR ?5 >= last_t) THEN ?5 ELSE last_t END,
      last_q = CASE WHEN ?5 IS NOT NULL AND (last_t IS NULL OR ?5 >= last_t) THEN ?6 ELSE last_q END,
      last_h = CASE WHEN ?5 IS NOT NULL AND (last_t IS NULL OR ?5 >= last_t) THEN ?7 ELSE last_h END`)
    .bind(key, src, sid, now, last?.t ?? null, round(last?.q), round(last?.h), meta).run();
  return { ok: true, n: pts.length, raw: (points || []).length, dbMs: Date.now() - t0 };
}
const round = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000);

const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r({ ok: false, error: 'La fuente tarda demasiado en responder' }), ms))]);

/**
 * Tendencia: compara la última lectura con la de unas 3 h antes (entre 1,5 y 6 h).
 * Caudal: cambio de más del 5 % (y más de 0,05 m³/s). Nivel: más de 2 cm.
 */
function trend(series, metric) {
  const last = [...series].reverse().find((p) => p[metric] != null);
  if (!last) return null;
  let prev = null;
  for (const p of series) {
    const dt = last[0] - p[0];
    if (p[metric] == null || dt < HOUR || dt > 6 * HOUR) continue;
    if (!prev || Math.abs(dt - 3 * HOUR) < Math.abs(last[0] - prev[0] - 3 * HOUR)) prev = p;
  }
  if (!prev) return null;
  const a = prev[metric], b = last[metric];
  const d = b - a;
  const moving = metric === 1 ? Math.abs(d) > 0.05 && Math.abs(d) / Math.max(Math.abs(a), 0.01) > 0.05 : Math.abs(d) > 0.02;
  return {
    dir: !moving ? 'flat' : d > 0 ? 'up' : 'down', on: metric === 1 ? 'q' : 'h',
    delta: round(d), pct: metric === 1 && a ? Math.round((d / a) * 100) : null, hours: Math.round(((last[0] - prev[0]) / HOUR) * 10) / 10,
  };
}

/**
 * Serie para el gráfico: todas las lecturas hasta 7 días; con más, la media por intervalo
 * (1 h hasta 30 días, 3 h hasta 90 y 12 h hasta un año), para no mandar miles de puntos.
 */
function seriesFor(rows, days) {
  const s = rows.map((r) => [r.t, r.q, r.h]);
  if (days <= 7) return s;
  const step = days <= 30 ? HOUR : days <= 90 ? 3 * HOUR : 12 * HOUR;
  const m = new Map();
  for (const [t, q, h] of s) {
    const k = Math.floor(t / step);
    const b = m.get(k) || { t: 0, n: 0, q: 0, nq: 0, h: 0, nh: 0 };
    b.t += t; b.n++;
    if (q != null) { b.q += q; b.nq++; }
    if (h != null) { b.h += h; b.nh++; }
    m.set(k, b);
  }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return [...m.values()].map((b) => [Math.round(b.t / b.n), b.nq ? r3(b.q / b.nq) : null, b.nh ? r3(b.h / b.nh) : null]);
}

/**
 * 49 · Histórico largo: fuentes que dan caudal medio diario de años atrás. Con ellas se completa el
 * principio del gráfico mientras la guía no tenga guardadas sus propias lecturas de todo el periodo.
 */
const fnum = (v) => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : n; };
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const DAILY = {
  // Hub'Eau obs_elab: QmnJ = caudal medio diario en l/s.
  hubeau: { credit: "Hub'Eau (medias diarias)", async get(sid, from) {
    const r = await fetch(`https://hubeau.eaufrance.fr/api/v2/hydrometrie/obs_elab?code_entite=${encodeURIComponent(sid)}&grandeur_hydro_elab=QmnJ&date_debut_obs_elab=${ymd(from)}&size=2000&fields=date_obs_elab,resultat_obs_elab`, { headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(`Hub'Eau ${r.status}`);
    return ((await r.json()).data || []).map((x) => [Date.parse(x.date_obs_elab) + 12 * HOUR, fnum(x.resultat_obs_elab) == null ? null : fnum(x.resultat_obs_elab) / 1000, null]);
  } },
  // USGS: colección «daily», 00060 (ft³/s) con estadístico 00003 (media).
  usgs: { credit: 'USGS (medias diarias)', async get(sid, from, env) {
    const key = env.USGS_API_KEY ? `&api_key=${encodeURIComponent(env.USGS_API_KEY)}` : '';
    const r = await fetch(`https://api.waterdata.usgs.gov/ogcapi/v1/collections/daily/items?f=json&monitoring_location_id=USGS-${encodeURIComponent(sid)}&parameter_code=00060&statistic_id=00003&datetime=${ymd(from)}/..&limit=2000${key}`, { headers: { accept: 'application/geo+json' } });
    if (!r.ok) throw new Error(`USGS ${r.status}`);
    return ((await r.json()).features || []).map((f) => {
      const v = fnum(f.properties?.value);
      return [Date.parse(f.properties?.time) + 12 * HOUR, v == null || v < -999 ? null : Math.round(v * 0.0283168 * 1000) / 1000, null];
    });
  } },
};
async function dailyBefore(src, sid, from, to, env) {
  const D = DAILY[src];
  if (!D || to - from < 2 * DAY) return [];
  const c = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = `https://flow-daily.invalid/${src}/${encodeURIComponent(sid)}/${ymd(from)}`;
  try {
    const hit = c && await c.match(cacheKey);
    let pts = hit ? await hit.json() : null;
    if (!pts) {
      pts = await withTimeout(D.get(sid, from, env), 15000);
      if (!Array.isArray(pts)) pts = [];
      if (c && pts.length) await c.put(cacheKey, new Response(JSON.stringify(pts), { headers: { 'cache-control': 'public, max-age=43200', 'content-type': 'application/json' } }));
    }
    return pts.filter((p) => p[0] >= from && p[0] < to - 6 * HOUR && p[1] != null);
  } catch { return []; }
}

async function station(db, env, request, src, sid) {
  const list = await stationList(env, request);
  const info = list.get(`${src}:${sid}`);
  if (!SOURCES[src] || !info) return json({ error: 'Estación desconocida: no está en la hoja de Packrafting.cat' }, 404);
  const days = Math.min(Math.max(Number(new URL(request.url).searchParams.get('days')) || 7, 1), 365);
  const key = `${src}:${sid}`;
  let row = await db.prepare('SELECT * FROM flow_stations WHERE key = ?1').bind(key).first();
  let note = null;
  if (!SOURCES[src].pushed && (!row || Date.now() - (row.fetched || 0) > TTL)) {
    const r = await withTimeout(refresh(db, env, src, sid, row), 25000);
    if (!r.ok) note = r.error;
    row = await db.prepare('SELECT * FROM flow_stations WHERE key = ?1').bind(key).first();
  }
  const { results } = await db.prepare('SELECT t, q, h FROM flow_readings WHERE key = ?1 AND t >= ?2 ORDER BY t').bind(key, Date.now() - days * DAY).all();
  let series = seriesFor(results || [], days);
  const first = await db.prepare('SELECT MIN(t) AS t FROM flow_readings WHERE key = ?1').bind(key).first();
  let daily = null;
  if (days > 30) {
    const to = series.length ? series[0][0] : Date.now();
    const d = await dailyBefore(src, sid, Date.now() - days * DAY, to, env);
    if (d.length) { series = [...d, ...series]; daily = { until: to, n: d.length, credit: DAILY[src].credit }; }
  }
  const S = SOURCES[src];
  // Último valor de cada magnitud por separado: hay fuentes que publican el caudal con retraso respecto al
  // nivel (SEPA, unos 45 min), así que la lectura más reciente puede traer solo uno de los dos.
  const lq = await db.prepare('SELECT t, q FROM flow_readings WHERE key = ?1 AND q IS NOT NULL ORDER BY t DESC LIMIT 1').bind(key).first();
  const lh = await db.prepare('SELECT t, h FROM flow_readings WHERE key = ?1 AND h IS NOT NULL ORDER BY t DESC LIMIT 1').bind(key).first();
  const last = lq || lh ? { t: Math.max(lq?.t || 0, lh?.t || 0), q: lq?.q ?? null, tq: lq?.t ?? null, h: lh?.h ?? null, th: lh?.t ?? null } : null;
  return json({
    station: { src, id: sid, name: info.name, url: info.url || S.page(sid), tramos: info.tramos?.length || 0 },
    source: { name: S.name, country: S.country, license: S.license, credit: S.credit, home: S.home },
    last, trend: { q: trend(series, 1), h: trend(series, 2) }, stale: last ? Date.now() - last.t > 6 * HOUR : null,
    series, days, since: first?.t || null, daily,
    fetched: row?.fetched || null, error: row?.error || note || null,
  }, 200, 'public, max-age=300');
}

/** Pone al día las estaciones más atrasadas (recolector horario). Como mucho una vez cada 5 min. */
async function refreshAll(db, env, request) {
  const max = Math.min(Number(new URL(request.url).searchParams.get('max')) || 20, 40);
  const lastRun = await db.prepare("SELECT v FROM flow_meta WHERE k = 'refresh'").first();
  if (lastRun && Date.now() - Number(lastRun.v) < 5 * 60e3) return json({ skipped: 'Se ha puesto al día hace menos de 5 minutos' });
  await db.prepare("INSERT OR REPLACE INTO flow_meta (k, v) VALUES ('refresh', ?1)").bind(String(Date.now())).run();
  const list = [...(await stationList(env, request)).values()].filter((s) => SOURCES[s.src] && !SOURCES[s.src].pushed);
  const { results } = await db.prepare('SELECT * FROM flow_stations').all();
  const rows = new Map((results || []).map((r) => [r.key, r]));
  const todo = list.map((s) => ({ s, row: rows.get(`${s.src}:${s.id}`) }))
    .filter(({ row }) => !row || Date.now() - (row.fetched || 0) > TTL)
    .sort((a, b) => (a.row?.fetched || 0) - (b.row?.fetched || 0))
    .slice(0, max);
  const start = Date.now();
  const done = [];
  // De 4 en 4 en paralelo, con un tope de tiempo total para no pasar del límite de una petición.
  for (let i = 0; i < todo.length && Date.now() - start < 60e3; i += 4) {
    const part = await Promise.all(todo.slice(i, i + 4).map(async ({ s, row }) => ({ station: `${s.src}:${s.id}`, ...(await withTimeout(refresh(db, env, s.src, s.id, row), 25000)) })));
    done.push(...part);
  }
  // Limpieza de lecturas viejas, una vez al día.
  const pruned = await db.prepare("SELECT v FROM flow_meta WHERE k = 'prune'").first();
  if (!pruned || Date.now() - Number(pruned.v) > DAY) {
    await db.prepare('DELETE FROM flow_readings WHERE t < ?1').bind(Date.now() - KEEP).run();
    await db.prepare("INSERT OR REPLACE INTO flow_meta (k, v) VALUES ('prune', ?1)").bind(String(Date.now())).run();
  }
  return json({ stations: list.length, refreshed: done.length, pending: Math.max(todo.length - done.length, 0), done });
}

/**
 * Lecturas que trae un recolector externo (fuentes con `pushed`, p. ej. el SAIH Ebro, que no acepta
 * peticiones desde Cloudflare y se lee desde GitHub Actions con scripts/saih-ebro.mjs).
 *   POST /api/flow/ingest   Authorization: Bearer FLOW_INGEST_TOKEN
 *   { src: 'saih-ebro', stations: { A017: [{ t, q, h }, …], … } }
 */
async function ingest(db, env, request) {
  const tok = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!env.FLOW_INGEST_TOKEN || tok !== env.FLOW_INGEST_TOKEN) return json({ error: 'No autorizado' }, 401);
  const body = await request.json().catch(() => null);
  const src = body?.src;
  if (!SOURCES[src]?.pushed || !body.stations || typeof body.stations !== 'object') return json({ error: 'Datos no válidos' }, 400);
  const list = await stationList(env, request);
  const out = {};
  for (const [sid, points] of Object.entries(body.stations)) {
    if (!list.has(`${src}:${sid}`) || !Array.isArray(points)) { out[sid] = { ok: false, error: 'Estación que no está en la hoja' }; continue; }
    const row = await db.prepare('SELECT * FROM flow_stations WHERE key = ?1').bind(`${src}:${sid}`).first();
    out[sid] = await store(db, src, sid, points.slice(0, 2000).map((p) => ({ t: Number(p.t), q: p.q == null ? null : Number(p.q), h: p.h == null ? null : Number(p.h) })), null, row);
  }
  // Estaciones de la hoja sin datos en este envío: se apunta el motivo (si lo trae) para verlo en /status.
  for (const [sid, msg] of Object.entries(body.errors || {})) {
    if (!list.has(`${src}:${sid}`)) continue;
    await db.prepare('INSERT INTO flow_stations (key, src, sid, fetched, error, n_err) VALUES (?1, ?2, ?3, ?4, ?5, 1) ON CONFLICT(key) DO UPDATE SET fetched = ?4, error = ?5, n_err = n_err + 1')
      .bind(`${src}:${sid}`, src, sid, Date.now(), String(msg).slice(0, 280)).run();
  }
  return json({ ok: true, stations: Object.keys(out).length, out });
}

async function status(db, env, request) {
  const list = [...(await stationList(env, request)).values()];
  const { results } = await db.prepare('SELECT key, fetched, last_t, last_q, last_h, error, n_ok, n_err, (SELECT COUNT(*) FROM flow_readings r WHERE r.key = s.key) AS n FROM flow_stations s').all();
  const rows = new Map((results || []).map((r) => [r.key, r]));
  return json({
    now: Date.now(),
    stations: list.map((s) => {
      const r = rows.get(`${s.src}:${s.id}`) || {};
      return { key: `${s.src}:${s.id}`, name: s.name, adapter: !!SOURCES[s.src], tramos: s.tramos?.length || 0, fetched: r.fetched || null, last: r.last_t ? { t: r.last_t, q: r.last_q, h: r.last_h } : null, readings: r.n || 0, ok: r.n_ok || 0, errors: r.n_err || 0, error: r.error || null };
    }),
  });
}

export async function onRequest({ request, env, params }) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET' } });
  const parts = (params.path || []).map((p) => decodeURIComponent(p));
  const isIngest = request.method === 'POST' && parts[0] === 'ingest' && parts.length === 1;
  if (request.method !== 'GET' && !isIngest) return json({ error: 'Método no permitido' }, 405);
  if (!env.DB) return json({ error: 'Falta la base de datos (binding DB)' }, 500);
  try {
    await ensure(env.DB);
    if (isIngest) return await ingest(env.DB, env, request);
    if (parts[0] === 'sources') return json(Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, { name: s.name, country: s.country, license: s.license, credit: s.credit, home: s.home }])), 200, 'public, max-age=3600');
    if (parts[0] === 'refresh') return await refreshAll(env.DB, env, request);
    if (parts[0] === 'status') return await status(env.DB, env, request);
    // El código puede llevar «/» (ACA: «<provider>/<sensor>»), venga codificado o no.
    const sid = parts.slice(1).join('/');
    if (parts.length >= 2 && /^[a-z0-9-]{2,30}$/.test(parts[0]) && /^[A-Za-z0-9_.#:-]+(?:\/[A-Za-z0-9_.-]+)?$/.test(sid) && sid.length <= 60) return await station(env.DB, env, request, parts[0], sid);
    return json({ error: 'Ruta desconocida' }, 404);
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
}
