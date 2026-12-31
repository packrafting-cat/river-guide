/**
 * Caudal en tiempo real (backlog 72).
 *
 *   GET /api/flow/<fuente>/<estación>?days=1|7|30|90|365|1095|all  → { station, last, trend, series, stats, daily, … }  (público)
 *   GET /api/flow/refresh?max=8                     → pone al día las estaciones más atrasadas  (público, con freno)
 *   GET /api/flow/refresh?max=8&importados=1        → lo mismo y, después, las de los tramos de RiverMap (las pide el recolector)
 *   GET /api/flow/day?t=<tramo>&d=AAAA-MM-DD[&h=HH:MM] → caudal de ese día en los medidores del tramo (descensos)
 *   GET /api/flow/levels                            → nivel actual de cada tramo, para el filtro y la capa del mapa
 *   GET /api/flow/rivermap[?fuentes=1]              → pone al día los medidores de los tramos de RiverMap (o enseña sus fuentes y condiciones)
 *   GET /api/flow/status                            → estado de cada estación (última lectura, error)
 *   GET /api/flow/sources                           → fuentes con API, licencias y créditos
 *
 * Solo se sirven las estaciones que salen en /data/flow-stations.json (las de la hoja, columna medidorUrl),
 * así nadie puede usar esto para pedir datos de estaciones ajenas. Cada estación se consulta en su fuente
 * como mucho cada 20 minutos; las lecturas se guardan en la D1 (binding DB) a intervalos de 30 minutos, así
 * el histórico crece aunque la fuente solo dé el último dato (ARSO). El recolector horario
 * (.github/workflows/flow-collect.yml) llama a /refresh para que el histórico no dependa de las visitas.
 *
 * Tablas (functions/_lib/flow-store.js): flow_stations (una fila por estación, con sus lecturas de ayer y hoy), flow_daily
 * (una fila por estación y día: media, mín. y máx., para siempre, y las lecturas de los últimos 400 días; alimenta
 * «3 años» y «Todo») y flow_readings (lecturas sueltas del formato anterior).
 *
 * El plan gratuito de D1 deja escribir 100.000 filas al día en toda la cuenta; al pasarse no se puede guardar nada
 * (cuentas, propuestas, avisos). Por eso las lecturas se guardan agrupadas y, al llegar a DAY_ROWS filas en el día,
 * se deja de guardar hasta las 00:00 UTC. Sin poder guardar, la ficha enseña igualmente lo que responde la fuente.
 */
import { SOURCES as BASE_SOURCES } from '../../_lib/flow-sources.js';
import { ehyd } from '../../_lib/flow-ehyd.js';
import { arpaPiemonte } from '../../_lib/flow-arpa.js';
import { cfrToscana } from '../../_lib/flow-toscana.js';
import { inspectIngestOIDC } from '../../_lib/ingest-oidc.js';
import { dayFlow } from '../../_lib/flow-day.js';
import { ebroDays, ebroTime, savedDays } from '../../_lib/flow-ebro.js';
import { gotaStation } from '../../_lib/flow-gota.js';
import { RED_TTL, isUuid, redGauges, redNow, redReady, redSource, redSources, redStation, refreshRed } from '../../_lib/flow-rivermap-red.js';
import { due } from '../../_lib/invitaciones-programadas.js';
import { redesDue, redesTick } from '../../_lib/redes.js';
import { sendDue } from '../../_lib/members.js';
import { notifyAdmins } from '../../_lib/push.js';
import { judge } from '../../_lib/flow-alerts.js';
import { bySource } from '../../../public/js/rango-modelo.js';
import { ensureFlow, lastFrom, merge, readPoints, round, savePoints, stationRow, thin, unpack } from '../../_lib/flow-store.js';

const SOURCES = { ...BASE_SOURCES, ehyd, 'arpa-piemonte': arpaPiemonte, 'cfr-toscana': cfrToscana, rivermap: redSource };
const DAY = 864e5, HOUR = 36e5;
const TTL = 20 * 60e3;            // como mucho una consulta a la fuente cada 20 min por estación
/** ¿La lee este servidor? Las fuentes `pushed` no, salvo las estaciones que su `ready` dé por buenas (SAIH Ebro con la API de RiverMap). */
const reads = (src, sid, env) => !!SOURCES[src] && (!SOURCES[src].pushed || !!SOURCES[src].ready?.(sid, env));
const ttlOf = (src) => SOURCES[src]?.ttl || TTL;
const LAZY_TTL = 2.5 * HOUR;       // las `lazy` (tramos de RiverMap): con el recolector horario, una lectura cada 3 h
const BACKFILL = 7 * DAY;         // la primera vez se piden los últimos 7 días (si la fuente los tiene)
const DAY_ROWS = 40000;           // filas que el caudal puede escribir al día (UTC); el resto queda para las cuentas y lo demás
const QUEUE_TTL = 15 * 60e3;       // cuánto vale la cola de estaciones por leer antes de volver a repasar la tabla entera
const KEEP = 400 * DAY;           // lecturas guardadas (lo anterior queda en flow_daily, por días)

const json = (data, status = 200, cache = 'no-store') => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'access-control-allow-origin': '*' },
});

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

// Filas escritas hoy por el caudal: una fila por día en flow_meta («filas:AAAA-MM-DD»).
const rowsKey = () => `filas:${ymd(Date.now())}`;
const written = (results) => [].concat(results).reduce((n, r) => n + (r?.meta?.rows_written || 0), 0);
async function hasRoom(db) {
  const r = await db.prepare('SELECT v FROM flow_meta WHERE k = ?1').bind(rowsKey()).first();
  return Number(r?.v || 0) < DAY_ROWS;
}
async function countRows(db, n) {
  if (n > 0) await db.prepare('INSERT INTO flow_meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = CAST(v AS INTEGER) + ?2').bind(rowsKey(), Math.round(n) + 1).run();
}
const setMeta = (db, k) => db.prepare('INSERT INTO flow_meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, String(Date.now())).run();
const saveError = (db, src, sid, now, msg) => db.prepare('INSERT INTO flow_stations (key, src, sid, fetched, error, n_err) VALUES (?1, ?2, ?3, ?4, ?5, 1) ON CONFLICT(key) DO UPDATE SET fetched = ?4, error = ?5, n_err = n_err + 1')
  .bind(`${src}:${sid}`, src, sid, now, msg).run();

/**
 * Pide a la fuente las lecturas nuevas y las guarda (con `save`). Nunca lanza: los errores de la fuente quedan en la
 * estación. `points` trae lo leído aunque no se haya podido guardar; `rows`, las filas escritas.
 */
async function refresh(db, env, src, sid, row, { save = true } = {}) {
  const now = Date.now();
  const since = row?.last_t ? Math.max(row.last_t - 2 * HOUR, now - BACKFILL) : now - BACKFILL;
  let res;
  const t0 = Date.now();
  try {
    res = await SOURCES[src].fetch(sid, since, env, row?.meta ? JSON.parse(row.meta) : null);
  } catch (e) {
    const msg = `${String(e?.name === 'TimeoutError' ? 'La fuente no responde (20 s)' : e?.message || e).slice(0, 280)} [${Date.now() - t0} ms]`;
    const r = save ? await saveError(db, src, sid, now, msg).catch(() => null) : null;
    return { ok: false, error: msg, rows: written(r) };
  }
  const fetchMs = Date.now() - t0;
  const points = valid(res.points);
  if (!save) return { ok: true, saved: false, n: 0, points, fetchMs };
  try {
    return { ...(await store(db, src, sid, points, res.meta, row)), points, fetchMs };
  } catch (e) {
    console.error('caudal sin guardar:', `${src}:${sid}`, e?.message);
    return { ok: false, error: 'No se ha podido guardar la lectura', points, fetchMs };
  }
}

/** Sin fechas imposibles ni lecturas vacías, una cada 30 min y por orden. */
function valid(points) {
  const now = Date.now();
  return thin(merge((points || []).filter((p) => Number.isFinite(p.t) && p.t <= now + HOUR && p.t >= now - KEEP && (p.q != null || p.h != null))));
}

/** Guarda lecturas de una estación (de su adaptador o de un recolector externo) y pone al día su resumen. */
async function store(db, src, sid, points, resMeta, row) {
  const t0 = Date.now(), pts = valid(points);
  const rows = written(await savePoints(db, { key: `${src}:${sid}`, src, sid, points: pts, meta: resMeta ? JSON.stringify(resMeta) : row?.meta || null, row }));
  return { ok: true, n: pts.length, rows, dbMs: Date.now() - t0 };
}

const withTimeout = (p, ms) => {
  let timer;
  return Promise.race([p, new Promise((r) => { timer = setTimeout(() => r({ ok: false, error: 'La fuente tarda demasiado en responder' }), ms); })]).finally(() => clearTimeout(timer));
};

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
const MAX_DAILY = 40000;          // unos 110 años de medias diarias, como mucho
const ALL_FROM = Date.UTC(1900, 0, 1);
const DAILY = {
  // Hub'Eau obs_elab: QmnJ = caudal medio diario en l/s.
  // Hay estaciones con datos desde 1900: se siguen las páginas («next») hasta MAX_DAILY puntos.
  hubeau: { credit: "Hub'Eau", async get(sid, from) {
    let url = `https://hubeau.eaufrance.fr/api/v2/hydrometrie/obs_elab?code_entite=${encodeURIComponent(sid)}&grandeur_hydro_elab=QmnJ&date_debut_obs_elab=${ymd(from)}&size=5000&fields=date_obs_elab,resultat_obs_elab`;
    const out = [];
    for (let page = 0; url && page < MAX_DAILY / 5000; page++) {
      const r = await fetch(url, { headers: { accept: 'application/json' } });
      if (!r.ok && r.status !== 206) throw new Error(`Hub'Eau ${r.status}`);
      const j = await r.json();
      for (const x of j.data || []) out.push([Date.parse(x.date_obs_elab) + 12 * HOUR, fnum(x.resultat_obs_elab) == null ? null : fnum(x.resultat_obs_elab) / 1000, null]);
      url = j.next || null;
    }
    return out;
  } },
  // USGS: colección «daily», 00060 (ft³/s) con estadístico 00003 (media).
  usgs: { credit: 'USGS', async get(sid, from, env) {
    const key = env.USGS_API_KEY ? `&api_key=${encodeURIComponent(env.USGS_API_KEY)}` : '';
    let url = `https://api.waterdata.usgs.gov/ogcapi/v1/collections/daily/items?f=json&monitoring_location_id=USGS-${encodeURIComponent(sid)}&parameter_code=00060&statistic_id=00003&datetime=${ymd(from)}/..&limit=10000&sortby=time${key}`;
    const out = [];
    for (let page = 0; url && page < MAX_DAILY / 10000; page++) {
      const r = await fetch(url, { headers: { accept: 'application/geo+json' } });
      if (!r.ok) throw new Error(`USGS ${r.status}`);
      const j = await r.json();
      for (const f of j.features || []) {
        const v = fnum(f.properties?.value);
        out.push([Date.parse(f.properties?.time) + 12 * HOUR, v == null || v < -999 ? null : Math.round(v * 0.0283168 * 1000) / 1000, null]);
      }
      const next = (j.links || []).find((l) => l.rel === 'next')?.href;
      url = next ? next + (key && !next.includes('api_key=') ? key : '') : null;
    }
    return out.sort((a, b) => a[0] - b[0]);
  } },
  // SAIH Ebro: resumen diario desde 1997, descargado a mano (scripts/saih-ebro-historico.mjs). Su servidor no nos contesta.
  // Puntos [t, q, h, qmin, hmin, qmax, hmax]: trae los extremos reales de cada día.
  'saih-ebro': { credit: 'SAIH Ebro', extremes: true, async get(sid, from, env) {
    return (await ebroDays(env, sid)).map(([d, q, qmin, qmax, h, hmin, hmax]) => [ebroTime(d) + 12 * HOUR, q, h, qmin, hmin, qmax, hmax]).filter((p) => p[0] >= from);
  } },
  // Augas de Galicia: resúmenes históricos UTC descargados del portal oficial.
  // Caudal medio, mínimo y máximo; nivel medio en metros, sin extremos de nivel cuando no constan.
  'augas-galicia': { credit: 'Augas de Galicia · MeteoGalicia (Xunta de Galicia)', v: 1, extremes: true, extremesBy: { q: true, h: false }, async get(sid, from, env) {
    return (await savedDays(env, 'augas-galicia', sid)).map(([d, q, qmin, qmax, h, hmin, hmax]) => [ebroTime(d) + 12 * HOUR, q, h, qmin, hmin, qmax, hmax]).filter((p) => p[0] >= from);
  } },
  // Medias diarias guardadas en la guía. Júcar y Tajo: Anuario de Aforos, hasta septiembre de 2022 (scripts/anuario-aforos-historico.mjs).
  // Cantábrico: lo mismo y, desde entonces, la descarga de su SAI (scripts/sai-cantabrico-historico.mjs); donde no hay caudal, nivel.
  // `v` cambia cuando se añaden días, para no servir la copia guardada en la caché.
  ...Object.fromEntries([['saih-jucar', () => 'Anuario de Aforos, MITECO', 1], ['saih-tajo', () => 'Anuario de Aforos, MITECO', 1], ['saih-cantabrico', (sid) => (gotaStation('saih-cantabrico', sid)?.roea ? 'Anuario de Aforos, MITECO, y SAI Cantábrico' : 'SAI Cantábrico'), 2]].map(([src, credit, v]) => [src, { credit, v, async get(sid, from, env) {
    return (await savedDays(env, src, sid)).map(([d, q, , , h]) => [ebroTime(d) + 12 * HOUR, q, h ?? null]).filter((p) => p[0] >= from);
  } }])),
};
async function dailyBefore(src, sid, from, to, env) {
  const D = DAILY[src];
  if (!D || to - from < 2 * DAY) return [];
  const c = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = `https://flow-daily.invalid/${src}/${encodeURIComponent(sid)}/${ymd(from)}${D.v ? `/${D.v}` : ''}`;
  try {
    const hit = c && await c.match(cacheKey);
    let pts = hit ? await hit.json() : null;
    if (!pts) {
      pts = await withTimeout(D.get(sid, from, env), to - from > 400 * DAY ? 25000 : 15000);
      if (!Array.isArray(pts)) pts = [];
      if (c && pts.length) await c.put(cacheKey, new Response(JSON.stringify(pts), { headers: { 'cache-control': 'public, max-age=43200', 'content-type': 'application/json' } }));
    }
    return pts.filter((p) => p[0] >= from && p[0] < to - 6 * HOUR && (p[1] != null || p[2] != null));
  } catch { return []; }
}

/**
 * Estadísticas del periodo (49): mínimo y máximo (con su fecha) y media de caudal y de nivel.
 * La media se pondera por días (media de las medias diarias), para que los tramos con lecturas cada 30 min
 * no pesen más que los que solo tienen la media del día. Los puntos pueden traer mín./máx. del día (flow_daily).
 */
function statsFor(points, t0) {
  const out = {};
  for (const [i, k] of [[1, 'q'], [2, 'h']]) {
    const days = new Map();
    let mn = null, mx = null;
    for (const p of points) {
      if (p[0] < t0 || p[i] == null) continue;
      const lo = p[i + 2] ?? p[i], hi = p[i + 4] ?? p[i];
      if (!mn || lo < mn[1]) mn = [p[0], lo];
      if (!mx || hi > mx[1]) mx = [p[0], hi];
      const d = Math.floor(p[0] / DAY);
      const b = days.get(d) || [0, 0];
      b[0] += p[i]; b[1]++;
      days.set(d, b);
    }
    if (!days.size) continue;
    let sum = 0;
    for (const [v, n] of days.values()) sum += v / n;
    out[k] = { min: round(mn[1]), tmin: mn[0], max: round(mx[1]), tmax: mx[0], mean: round(sum / days.size), days: days.size };
  }
  return Object.keys(out).length ? out : null;
}

/** Medias por intervalo de una serie ya diaria (para «Todo»: semanas o meses, según lo largo que sea). */
function coarsen(series, step) {
  const m = new Map();
  for (const [t, q, h] of series) {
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
 * Resumen diario (flow_daily): media, mín. y máx. de cada día completo, desde el último día resumido
 * (repasando los 2 anteriores por si llegaron lecturas tarde). Así el histórico propio no se pierde
 * cuando se borran las lecturas de más de 400 días. Solo hace falta para las lecturas sueltas del formato anterior:
 * los días nuevos los resume savePoints().
 */
async function rollup(db) {
  const today = Math.floor(Date.now() / DAY) * DAY;
  const last = await db.prepare("SELECT v FROM flow_meta WHERE k = 'rollup'").first();
  const from = last ? Number(last.v) - 2 * DAY : 0;
  const r = await db.prepare(`INSERT INTO flow_daily (key, d, q, h, qmin, qmax, hmin, hmax, n)
    SELECT key, (t / ${DAY}) * ${DAY}, ROUND(AVG(q), 3), ROUND(AVG(h), 3), MIN(q), MAX(q), MIN(h), MAX(h), COUNT(*)
    FROM flow_readings WHERE t >= ?1 AND t < ?2 GROUP BY key, t / ${DAY}
    ON CONFLICT(key, d) DO UPDATE SET q = excluded.q, h = excluded.h, qmin = excluded.qmin, qmax = excluded.qmax, hmin = excluded.hmin, hmax = excluded.hmax, n = excluded.n
    WHERE flow_daily.pts IS NULL AND (n IS NOT excluded.n OR q IS NOT excluded.q OR h IS NOT excluded.h OR qmin IS NOT excluded.qmin OR qmax IS NOT excluded.qmax OR hmin IS NOT excluded.hmin OR hmax IS NOT excluded.hmax)`).bind(from, today).run();
  await db.prepare("INSERT OR REPLACE INTO flow_meta (k, v) VALUES ('rollup', ?1)").bind(String(today)).run();
  return written(r);
}

/**
 * ¿GOTA ha dejado de recibir la cuenca entera? Contesta sin error (alguna consulta buena en las últimas 3 h), pero ninguna estación de la fuente
 * tiene lecturas de las últimas 6 h. Una sola estación parada no cuenta: puede ser suya. Se mira solo con una lectura ya antigua.
 */
async function basinOut(db, src, last) {
  if (SOURCES[src].via !== 'gota' || !last || Date.now() - last.t <= FRESH) return false;
  const r = await db.prepare('SELECT COUNT(last_t) AS n, MAX(last_t) AS t, MAX(CASE WHEN error IS NULL THEN fetched END) AS ok FROM flow_stations WHERE key >= ?1 AND key < ?2')
    .bind(`${src}:`, `${src};`).first(); // «;» va justo detrás de «:»: solo las claves de esta fuente
  return r?.n > 1 && Date.now() - r.t > FRESH && Date.now() - (r.ok || 0) < 3 * HOUR;
}

async function station(db, env, request, src, sid) {
  const list = await stationList(env, request);
  // Medidores de RiverMap: solo los de sus tramos y si se sabe de qué organismo son los datos.
  const mine = src === 'rivermap' && isUuid(sid) && redReady(env) ? (await redGauges(env, request))[sid] : null;
  const red = mine && await redStation(db, sid);
  const info = red ? { name: red.name, url: red.url, tramos: Object.keys(mine) } : list.get(`${src}:${sid}`);
  if (!SOURCES[src] || !info) return json({ error: 'Estación desconocida: no está en la hoja de Packrafting.cat' }, 404);
  const q = new URL(request.url).searchParams.get('days');
  const all = q === 'all';
  const days = all ? null : Math.min(Math.max(Number(q) || 7, 1), 1095);
  const long = all || days > 365;            // «3 años» y «Todo»: por días, desde flow_daily
  const t0 = all ? 0 : Date.now() - days * DAY;
  const key = `${src}:${sid}`;
  let row = await stationRow(db, key);
  let note = null;
  let fresh = [];
  if (reads(src, sid, env) && (!row || Date.now() - (row.fetched || 0) > ttlOf(src))) {
    const r = await withTimeout(refresh(db, env, src, sid, row, { save: await hasRoom(db) }), 25000);
    if (!r.ok) note = r.error;
    fresh = r.points || []; // por si no se han podido guardar
    await countRows(db, r.rows).catch(() => {});
    row = await stationRow(db, key);
  }
  const read = async (from) => merge(await readPoints(db, key, from, Infinity, row || {}), fresh).filter((p) => p.t >= from);
  const saved = await db.prepare('SELECT MIN(t) AS t FROM flow_readings WHERE key = ?1').bind(key).first();
  const firstDay = await db.prepare('SELECT MIN(d) AS d FROM flow_daily WHERE key = ?1').bind(key).first();
  let series, statPts;
  if (!long) {
    const pts = await read(t0);
    statPts = pts.map((r) => [r.t, r.q, r.h]);
    series = seriesFor(pts, days);
  } else {
    // Días ya resumidos + lecturas de los días que aún no lo están (hoy y, como mucho, algún día atrasado).
    const { results: dd } = await db.prepare('SELECT d, q, h, qmin, qmax, hmin, hmax FROM flow_daily WHERE key = ?1 AND d >= ?2 ORDER BY d').bind(key, Math.floor(t0 / DAY) * DAY).all();
    const lastD = dd?.length ? dd.at(-1).d + DAY : t0;
    const byDay = new Map();
    for (const r of await read(Math.max(lastD, t0))) {
      const d = Math.floor(r.t / DAY) * DAY;
      const b = byDay.get(d) || { q: [], h: [] };
      if (r.q != null) b.q.push(r.q);
      if (r.h != null) b.h.push(r.h);
      byDay.set(d, b);
    }
    const avg = (a) => (a.length ? round(a.reduce((x, y) => x + y, 0) / a.length) : null);
    // Punto = [t, q, h, qmin, hmin, qmax, hmax] (los cuatro últimos solo para las estadísticas).
    statPts = [
      ...(dd || []).map((r) => [r.d + 12 * HOUR, r.q, r.h, r.qmin, r.hmin, r.qmax, r.hmax]),
      ...[...byDay].map(([d, b]) => [d + 12 * HOUR, avg(b.q), avg(b.h), b.q.length ? Math.min(...b.q) : null, b.h.length ? Math.min(...b.h) : null, b.q.length ? Math.max(...b.q) : null, b.h.length ? Math.max(...b.h) : null]),
    ];
    series = statPts.map((p) => [p[0], p[1], p[2]]);
  }
  let daily = null;
  if (all || days > 30 || (src === 'augas-galicia' && days >= 7)) {
    const to = series.length ? (src === 'augas-galicia' ? Math.floor(series[0][0] / DAY) * DAY : series[0][0] - (long ? 12 * HOUR : 0)) : Date.now();
    const d = await dailyBefore(src, sid, all ? ALL_FROM : t0, to, env);
    if (d.length) {
      // Sin lecturas propias, el histórico acaba el último día de la fuente, no hoy.
      const end = d.at(-1)[0], until = series.length ? to : end;
      // Meses o años sin nada entre el histórico y nuestras lecturas (Júcar): la ficha lo dice y corta la línea.
      const gap = series.length && to - end > 60 * DAY;
      series = [...d.map((p) => p.slice(0, 3)), ...series];
      statPts = [...d, ...statPts];
      daily = { from: d[0][0], until: gap ? end : until, ...(gap ? { gapTo: to } : {}), n: d.length, credit: typeof DAILY[src].credit === 'function' ? DAILY[src].credit(sid) : DAILY[src].credit, ...(DAILY[src].extremes ? { extremes: true } : {}), ...(DAILY[src].extremesBy ? { extremesBy: DAILY[src].extremesBy } : {}) };
    }
  }
  const stats = statsFor(statPts, all ? ALL_FROM : t0);
  // La tendencia sale siempre de las lecturas de las últimas horas (en los rangos largos la serie es diaria).
  let recent = series;
  if (long || (days || 0) > 7) {
    recent = (await read(Date.now() - 8 * HOUR)).map((r) => [r.t, r.q, r.h]);
  }
  // «Todo» puede abarcar décadas: semanas hasta 12 años y meses a partir de ahí.
  let step = null;
  if (all && series.length > 1) {
    const span = series.at(-1)[0] - series[0][0];
    step = span > 12 * 365 * DAY ? 30 * DAY : span > 3 * 365 * DAY ? 7 * DAY : null;
    if (step) series = coarsen(series, step);
  }
  const first = Math.min(saved?.t ?? Infinity, firstDay?.d ?? Infinity, daily?.from ?? Infinity, unpack(row?.buf)[0]?.t ?? Infinity, fresh[0]?.t ?? Infinity);
  const S = red ? { ...SOURCES[src], ...red.source } : SOURCES[src];
  // Último valor de cada magnitud por separado: hay fuentes que publican el caudal con retraso respecto al
  // nivel (SEPA, unos 45 min), así que la lectura más reciente puede traer solo uno de los dos.
  let { q: vq = null, tq = null, h: vh = null, th = null } = lastFrom(row) || {};
  for (const p of fresh) {
    if (p.q != null && p.t >= (tq || 0)) { vq = p.q; tq = p.t; }
    if (p.h != null && p.t >= (th || 0)) { vh = p.h; th = p.t; }
  }
  const last = tq || th ? { t: Math.max(tq || 0, th || 0), q: vq, tq, h: vh, th } : null;
  const out = await basinOut(db, src, last).catch(() => false);
  return json({
    station: { src, id: sid, name: info.name, url: src === 'augas-galicia' ? S.page(sid) : info.url || S.page(sid), tramos: info.tramos?.length || 0 },
    source: { name: S.name, country: S.country, license: S.license, ...(S.licenseUrl ? { licenseUrl: S.licenseUrl, changes: S.changes } : {}), credit: S.credit, ...(S.short ? { short: S.short } : {}), home: S.home, ...(S.step ? { step: S.step } : {}), ...(S.staleHours ? { staleHours: S.staleHours } : {}) },
    last, trend: { q: trend(recent, 1), h: trend(recent, 2) }, stale: last ? Date.now() - last.t > freshMs(src) : null, ...(out ? { basinOut: true } : {}),
    series, days: all ? 'all' : days, stats, step: step ? step / DAY : long ? 1 : null,
    since: Number.isFinite(first) ? first : null,
    daily,
    fetched: row?.fetched || null, error: row?.error || note || null,
  }, 200, 'public, max-age=300');
}

/** Cuándo le toca a una estación: al pasar su plazo desde la última consulta. Sin consultar nunca, ya. */
const dueAt = (s, row) => (row ? (row.fetched || 0) + (s.lazy ? LAZY_TTL : ttlOf(s.src)) : 0);
/**
 * Estaciones que tocan ahora o en los próximos QUEUE_TTL, por orden, guardadas en flow_meta: repasar la tabla entera gasta
 * una fila por estación, y se hacía en cada tanda (unas 1.000 al día). Una cola para el mapa y otra para el recolector,
 * que pide también las `lazy`. Devuelve { keys: [[clave, cuándo]], stations, save }.
 */
async function dueQueue(db, list, imported) {
  const k = imported ? 'cola:importados' : 'cola', now = Date.now(), stations = new Map(list.map((s) => [`${s.src}:${s.id}`, s]));
  const write = (t) => (keys) => db.prepare('INSERT INTO flow_meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, JSON.stringify({ t, keys })).run();
  const saved = await db.prepare('SELECT v FROM flow_meta WHERE k = ?1').bind(k).first();
  let q = null;
  try { q = JSON.parse(saved?.v || 'null'); } catch { /* se rehace */ }
  if (q && Array.isArray(q.keys) && now - q.t >= 0 && now - q.t < QUEUE_TTL) return { keys: q.keys.filter(([key]) => stations.has(key)), stations, save: write(q.t) };
  const { results } = await db.prepare('SELECT key, fetched FROM flow_stations').all();
  const byKey = new Map((results || []).map((r) => [r.key, r]));
  const keys = [...stations].map(([key, s]) => ({ key, s, due: dueAt(s, byKey.get(key)), fetched: byKey.get(key)?.fetched || 0 }))
    .filter((x) => x.due <= now + QUEUE_TTL)
    .sort((a, b) => !!a.s.lazy - !!b.s.lazy || a.fetched - b.fetched)
    .map((x) => [x.key, x.due]);
  const save = write(now);
  await save(keys);
  return { keys, stations, save };
}

/**
 * Pone al día una tanda de las estaciones más atrasadas. El recolector horario la llama varias veces seguidas,
 * hasta que `pending` llega a 0. Tandas pequeñas porque Cloudflare limita las consultas externas de cada petición
 * (con 40 estaciones fallaban muchas con «Too many subrequests»). Freno: 3 s entre tandas y, sobre todo, una
 * consulta por estación cada 20 min (TTL).
 */
async function refreshAll(db, env, request) {
  const q = new URL(request.url).searchParams, max = Math.min(Number(q.get('max')) || 8, 8);
  const imported = q.get('importados') === '1'; // sin esto, quien abre el mapa no espera a las `lazy`
  const lastRun = await db.prepare("SELECT v FROM flow_meta WHERE k = 'refresh'").first();
  if (lastRun && Date.now() - Number(lastRun.v) < 3e3) return json({ skipped: 'Acaba de empezar otra tanda; espera unos segundos' });
  const list = [...(await stationList(env, request)).values()].filter((s) => reads(s.src, s.id, env) && (imported || !s.lazy));
  // `pending: 0` para que quien llama por tandas (el mapa, el recolector) no siga insistiendo.
  if (!await hasRoom(db)) return json({ stations: list.length, refreshed: 0, pending: 0, done: [], paused: `El caudal ya ha escrito hoy ${DAY_ROWS} filas: sigue a las 00:00 UTC` });
  let rows = written(await setMeta(db, 'refresh'));
  const queue = await dueQueue(db, list, imported), now = Date.now();
  const late = queue.keys.filter(([, due]) => due <= now).map(([key]) => ({ s: queue.stations.get(key), row: null }));
  const todo = late.slice(0, max), taken = new Set(todo.map(({ s }) => `${s.src}:${s.id}`));
  if (todo.length) {
    // Se apunta antes de leer: si llega otra tanda mientras tanto, sigue con las siguientes.
    rows += written(await queue.save(queue.keys.filter(([key]) => !taken.has(key))));
    const { results: full } = await db.prepare(`SELECT * FROM flow_stations WHERE key IN (${todo.map(() => '?').join(', ')})`).bind(...taken).all();
    for (const x of todo) x.row = (full || []).find((r) => r.key === `${x.s.src}:${x.s.id}`);
  }
  // Las que alguien ha leído después de hacer la cola (al abrir su ficha) ya están al día.
  const ready = todo.filter(({ s, row }) => dueAt(s, row) <= now);
  const start = Date.now();
  const done = [];
  // De 4 en 4 en paralelo, con un tope de tiempo total para no pasar del límite de una petición.
  for (let i = 0; i < ready.length && Date.now() - start < 60e3; i += 4) {
    const part = await Promise.all(ready.slice(i, i + 4).map(async ({ s, row }) => {
      const { points, ...r } = await withTimeout(refresh(db, env, s.src, s.id, row), 25000);
      return { station: `${s.src}:${s.id}`, ...r };
    }));
    done.push(...part);
  }
  // Limpieza de lecturas viejas, una vez al día.
  const pruned = await db.prepare("SELECT v FROM flow_meta WHERE k = 'prune'").first();
  if (!pruned || Date.now() - Number(pruned.v) > DAY) {
    rows += await rollup(db); // antes de borrar: lo viejo queda resumido por días
    rows += written(await db.prepare('DELETE FROM flow_readings WHERE t < ?1').bind(Math.floor((Date.now() - KEEP) / DAY) * DAY).run());
    rows += written(await db.prepare('UPDATE flow_daily SET pts = NULL WHERE d < ?1 AND pts IS NOT NULL').bind(Math.floor((Date.now() - KEEP) / DAY) * DAY).run());
    await db.prepare("DELETE FROM flow_meta WHERE k LIKE 'filas:%' AND k < ?1").bind(`filas:${ymd(Date.now() - 30 * DAY)}`).run();
    await setMeta(db, 'prune');
  }
  rows += done.reduce((n, r) => n + (r.rows || 0), 0);
  await countRows(db, rows);
  return json({ stations: list.length, refreshed: done.length, pending: late.length - todo.length + ready.length - done.length, rows, done });
}

/**
 * Lecturas que trae un recolector externo (fuentes con `pushed`, p. ej. el SAIH Ebro, que no acepta
 * peticiones desde Cloudflare y se lee desde GitHub Actions con scripts/saih-ebro.mjs).
 *   POST /api/flow/ingest   Authorization: Bearer OIDC del workflow flow-collect.yml
 *   { src: 'saih-ebro', stations: { A017: [{ t, q, h }, …], … } }
 */
async function ingest(db, env, request) {
  const reason = await inspectIngestOIDC(request, 'saih', { env });
  if (reason) return json({ error: 'No autorizado', reason }, 401);
  const body = await request.json().catch(() => null);
  if (body?.probe === true) return json({ ok: true, auth: 'oidc' });
  const src = body?.src;
  if (src !== 'saih-ebro' || !SOURCES[src]?.pushed || !body.stations || typeof body.stations !== 'object') return json({ error: 'Datos no válidos' }, 400);
  if (Object.keys(body.stations).length + Object.keys(body.errors || {}).length > 6) return json({ error: 'Máximo 6 estaciones por lote' }, 400);
  await ensureFlow(db);
  const list = await stationList(env, request);
  const out = {};
  for (const [sid, points] of Object.entries(body.stations)) {
    if (!list.has(`${src}:${sid}`) || !Array.isArray(points)) { out[sid] = { ok: false, error: 'Estación que no está en la hoja' }; continue; }
    const row = await stationRow(db, `${src}:${sid}`);
    out[sid] = await store(db, src, sid, points.slice(0, 2000).map((p) => ({ t: Number(p.t), q: p.q == null ? null : Number(p.q), h: p.h == null ? null : Number(p.h) })), null, row);
  }
  // Estaciones de la hoja sin datos en este envío: se apunta el motivo (si lo trae) para verlo en /status.
  for (const [sid, msg] of Object.entries(body.errors || {})) {
    // Si ya la leemos por otra vía, el fallo de este recolector no tapa sus lecturas.
    if (!list.has(`${src}:${sid}`) || reads(src, sid, env)) continue;
    await saveError(db, src, sid, Date.now(), String(msg).slice(0, 280));
  }
  return json({ ok: true, auth: 'oidc', stations: Object.keys(out).length, out });
}

async function status(db, env, request) {
  const list = [...(await stationList(env, request)).values()].filter((s) => !s.lazy);
  const { results } = await db.prepare('SELECT key, fetched, last_t, last_q, last_h, error, n_ok, n_err FROM flow_stations').all();
  const rows = new Map((results || []).map((r) => [r.key, r]));
  const rowsToday = await db.prepare('SELECT v FROM flow_meta WHERE k = ?1').bind(rowsKey()).first();
  return json({
    now: Date.now(), rowsToday: Number(rowsToday?.v || 0), rowsMax: DAY_ROWS,
    stations: list.map((s) => {
      const r = rows.get(`${s.src}:${s.id}`) || {};
      return { key: `${s.src}:${s.id}`, name: s.name, adapter: !!SOURCES[s.src], tramos: s.tramos?.length || 0, fetched: r.fetched || null, last: r.last_t ? { t: r.last_t, q: r.last_q, h: r.last_h } : null, ok: r.n_ok || 0, errors: r.n_err || 0, error: r.error || null };
    }),
  });
}

/**
 * Nivel actual de todos los tramos con estación: { now, late, tramos: { <id>: { l, on, v, t } } }.
 * l = vlow | low | good | high | vhigh (mismo criterio que la ficha), «norange» (hay lectura, pero no rango) o
 * «stale» (lectura de hace más de 6 h, o de lo que diga la fuente en `staleHours`). Los tramos sin ninguna lectura no salen. `late`: estaciones atrasadas.
 */
const FRESH = 6 * HOUR;
/** Cuánto vale una lectura como «actual»: 6 h, o las que diga la fuente (`staleHours`; SYKE solo da la media diaria). */
const freshMs = (src) => (SOURCES[src]?.staleHours ? SOURCES[src].staleHours * HOUR : FRESH);
/**
 * El mapa pide esto en cada visita y leer todas las estaciones gasta una fila de la D1 por cada una (el plan gratuito da
 * 5 millones al día): la respuesta se guarda LEVELS_TTL segundos en la caché de Cloudflare, para todas las visitas.
 * Con ?rm=… (el navegador acaba de poner al día los medidores de RiverMap) se vuelve a leer y se guarda lo nuevo.
 */
const LEVELS_TTL = 120, LEVELS_KEY = 'https://flow-levels.invalid/v1';
async function levels(db, env, request) {
  const c = typeof caches !== 'undefined' ? caches.default : null;
  if (c && !new URL(request.url).searchParams.has('rm')) {
    const hit = await c.match(LEVELS_KEY).catch(() => null);
    if (hit) return json(await hit.json(), 200, 'public, max-age=30');
  }
  await ensureFlow(db);
  const r = await readLevels(db, env, request);
  if (c) await c.put(LEVELS_KEY, new Response(r.clone().body, { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${LEVELS_TTL}` } })).catch(() => {});
  return r;
}
async function readLevels(db, env, request) {
  const allowedList = await stationList(env, request);
  const ar = await env.ASSETS.fetch(new URL('/data/flow-alerts.json', request.url));
  const alerts = new Map((ar.ok ? await ar.json() : []).map((a) => [a.id, a]));
  // Última lectura de caudal y de nivel de cada estación: pueden ser de horas distintas (SEPA).
  const { results } = await db.prepare('SELECT key, fetched, last_t, last_q, last_h, tq, th FROM flow_stations').all();
  const rows = new Map((results || []).map((r) => {
    const l = lastFrom(r), near = (t) => t != null && t >= r.last_t - FRESH;
    return [r.key, { key: r.key, fetched: r.fetched, last_t: r.last_t, ...(near(l?.tq) ? { q: l.q, tq: l.tq } : { q: null, tq: null }), ...(near(l?.th) ? { h: l.h, th: l.th } : { h: null, th: null }) }];
  }));
  const now = Date.now(), red = await redNow(db, env);
  // SAIH Ebro que solo nos llega por RiverMap: cuenta como una lectura más de esa estación.
  for (const [sid, uuid] of Object.entries(red.eb || {})) {
    const l = red.r.get(uuid), key = `saih-ebro:${sid}`;
    if (l && l.t > (rows.get(key)?.last_t || 0)) rows.set(key, { key, fetched: now, last_t: l.t, q: l.q, tq: l.tq, h: l.h, th: l.th });
  }
  // Estaciones de cada tramo: primero en el orden de la ficha (flow-alerts.json) y después el resto.
  const of = new Map([...alerts.values()].map((a) => [a.id, [...a.stations]]));
  const references = new Map();
  let late = 0;
  for (const [key, s] of allowedList) {
    if (!s.lazy && reads(s.src, s.id, env) && now - (rows.get(key)?.fetched || 0) > ttlOf(s.src)) late++;
    for (const id of s.referenceTramos || []) {
      if (!references.has(id)) references.set(id, []);
      references.get(id).push({ key, station: s.name || s.id });
    }
    for (const id of s.tramos || []) {
      if (!of.has(id)) of.set(id, []);
      if (!of.get(id).includes(key)) of.get(id).push(key);
    }
  }
  const tramos = {};
  for (const [id, keys] of of) {
    // El rango es de la estación principal (la de flow-alerts.json): con otra, el tramo sale «sin rango».
    const a = alerts.get(id);
    const js = keys.map((k) => rows.get(k)).filter((r) => r?.last_t)
      .map((r) => {
        const last = { t: r.last_t, q: r.q, tq: r.tq, h: r.h, th: r.th }, ranges = a?.stations.includes(r.key) ? a.ranges : [];
        const x = judge(last, ranges);
        return x && { ...x, by: bySource(last, ranges, x), fresh: now - x.t <= freshMs(r.key.split(':')[0]) };
      }).filter(Boolean);
    if (!js.length) continue;
    const j = js.find((x) => x.fresh) || js[0];
    const l = !j.fresh ? 'stale' : !j.level ? 'norange' : j.level === 'in' ? 'good' : j.level;
    tramos[id] = { l, on: j.on, v: j.v, t: j.t, ...j.by }; // s, a, m y d: qué fuente manda y qué dicen las demás
  }
  // Tramos con el medidor de RiverMap. En los nuestros, solo si los de la hoja no dan una lectura reciente. En los importados, si no tiene una lectura reciente, vale antes la de referencia.
  const gauges = red.r.size ? await redGauges(env, request) : {}, old = new Map();
  for (const [uuid, last] of red.r) {
    for (const [id, r] of Object.entries(gauges[uuid] || {})) {
      const j = judge(last, r ? [{ src: 'Rivermap', on: r[0], min: r[1], gmin: r[2], gmax: r[3], max: r[4] }] : []);
      if (!j) continue;
      const x = { l: !j.level ? 'norange' : j.level === 'in' ? 'good' : j.level, on: j.on, v: j.v, t: j.t, ...(j.r ? { s: 'Rivermap' } : {}) };
      // Su medidor manda si es el único con rango: el nuestro solo daría «sin rango».
      if (tramos[id] && tramos[id].l !== 'stale' && !(tramos[id].l === 'norange' && j.level && now - j.t <= FRESH)) continue;
      if (now - j.t <= FRESH) tramos[id] = x; else old.set(id, { ...x, l: 'stale' });
    }
  }
  // Una referencia nunca entra en judge con rangos ni sustituye una lectura directa disponible.
  for (const [id, refs] of references) {
    if (tramos[id]) continue;
    const values = refs.map(ref => {
      const r = rows.get(ref.key);
      const j = judge(r?.last_t ? { t: r.last_t, q: r.q, tq: r.tq, h: r.h, th: r.th } : null, []);
      return j ? { l: 'reference', on: j.on, v: j.v, t: j.t, reference: ref.station, stale: now - j.t > freshMs(ref.key.split(':')[0]) } : null;
    }).filter(Boolean);
    tramos[id] = values.find(x => !x.stale) || values[0] || { l: 'reference', reference: refs[0].station };
  }
  for (const [id, x] of old) if (!tramos[id] || tramos[id].v == null || tramos[id].stale) tramos[id] = x;
  return json({ now, late, ...(red.late ? { lateRm: true } : {}), tramos }, 200, 'public, max-age=30');
}

export async function onRequest({ request, env, params }) {
  if (request.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET' } });
  const parts = (params.path || []).map((p) => decodeURIComponent(p));
  const isIngest = request.method === 'POST' && parts[0] === 'ingest' && parts.length === 1;
  if (request.method !== 'GET' && !isIngest) return json({ error: 'Método no permitido' }, 405);
  // Las vistas previas de las ramas no tienen base de datos: leen los caudales públicos de la web, solo para mirar.
  if (!env.DB && request.method === 'GET' && parts[0] !== 'refresh' && new URL(request.url).hostname.endsWith('.river-guide.pages.dev')) {
    const u = new URL(request.url); u.hostname = 'kayak-whitewater-river-guide.packrafting.cat';
    return fetch(u, { headers: { accept: 'application/json' } });
  }
  if (!env.DB) return json({ error: 'Falta la base de datos (binding DB)' }, 500);
  try {
    if (isIngest) return await ingest(env.DB, env, request);
    // El Worker flow-cron llama aquí cada 3 minutos: si hay invitaciones a socios programadas para ahora, van primero.
    if (parts[0] === 'refresh' && await due(env.DB)) return json({ skipped: 'invitaciones', sent: await sendDue(env.DB, env, (x) => notifyAdmins(env.DB, x)) });
    // Igual con las publicaciones de Instagram y Facebook que ya tocan: unos pasos por llamada, y los caudales, en la siguiente.
    if (parts[0] === 'refresh' && await redesDue(env.DB, env)) {
      try { for (let i = 0; i < 4 && await redesTick(env.DB, env); i++) await new Promise((ok) => setTimeout(ok, 2100)); return json({ skipped: 'redes' }); } catch (e) { console.error('redes:', e?.message); }
    }
    if (parts[0] === 'levels') return await levels(env.DB, env, request);
    await ensureFlow(env.DB);
    if (parts[0] === 'sources') return json(Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, { name: s.name, country: s.country, license: s.license, ...(s.licenseUrl ? { licenseUrl: s.licenseUrl, changes: s.changes } : {}), credit: s.credit, home: s.home }])), 200, 'public, max-age=3600');
    if (parts[0] === 'refresh') return await refreshAll(env.DB, env, request);
    if (parts[0] === 'rivermap' && parts.length === 1) {
      return new URL(request.url).searchParams.get('fuentes') ? json(await redSources(env.DB, env, request), 200, 'public, max-age=300') : json({ ...(await refreshRed(env.DB, env, request)), ttl: RED_TTL });
    }
    if (parts[0] === 'day') {
      const q = new URL(request.url).searchParams, sid = q.get('t') || '';
      if (!/^[a-z0-9-]{1,140}$/.test(sid)) return json({ error: 'tramo no válido' }, 400);
      return json(await dayFlow({ db: env.DB, env, request, sid, day: q.get('d'), time: q.get('h') || '' }), 200, 'public, max-age=300');
    }
    if (parts[0] === 'status') return await status(env.DB, env, request);
    // El código puede llevar «/» (ACA: «<provider>/<sensor>»), venga codificado o no.
    const sid = parts.slice(1).join('/');
    if (parts.length >= 2 && /^[a-z0-9-]{2,30}$/.test(parts[0]) && /^[A-Za-z0-9_.#:-]+(?:\/[A-Za-z0-9_.-]+)?$/.test(sid) && sid.length <= 60) return await station(env.DB, env, request, parts[0], sid);
    return json({ error: 'Ruta desconocida' }, 404);
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
}

