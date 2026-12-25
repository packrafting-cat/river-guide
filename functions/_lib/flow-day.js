// Caudal de un tramo en un día concreto (para los descensos): primero nuestras lecturas y, si no hay, el
// histórico de la fuente (Hub'Eau y USGS, las dos con caudales diarios de hace décadas).
import { SOURCES } from './flow-sources.js';
import { readPoints } from './flow-store.js';
import { savedDays } from './flow-ebro.js';

const DAY = 864e5, MIN = 6e4;
const UA = { accept: 'application/json', 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat; info@packrafting.cat)' };
const r3 = (v) => Math.round(v * 1000) / 1000;
const num = (v) => { const n = Number(v); return v == null || v === '' || !Number.isFinite(n) ? null : n; };

const TZ = { Portugal: 'Europe/Lisbon', 'Reino Unido': 'Europe/London', Escocia: 'Europe/London', Finlandia: 'Europe/Helsinki', Grecia: 'Europe/Athens', Bulgaria: 'Europe/Sofia',
  Georgia: 'Asia/Tbilisi', India: 'Asia/Kolkata', 'Estados Unidos': 'America/Denver', México: 'America/Mexico_City', Marruecos: 'Africa/Casablanca', Egipto: 'Africa/Cairo', Omán: 'Asia/Muscat', 'Nueva Zelanda': 'Pacific/Auckland' };
export const tzOf = (country) => TZ[country] || 'Europe/Madrid';

/** «2026-05-03» y «10:30» en la hora del río → milisegundos UTC. */
export function localMs(day, time, tz) {
  const guess = Date.parse(`${day}T${time}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  return guess - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess);
}

/** Media, mínimo y máximo de las lecturas del día o, con hora, la lectura más cercana (a menos de 90 min). */
export function summarize(rows, at = null) {
  const out = {};
  for (const k of ['q', 'h']) {
    const list = rows.filter((r) => r[k] != null);
    if (!list.length) continue;
    const vals = list.map((r) => r[k]);
    const near = at == null ? null : list.reduce((a, b) => (Math.abs(b.t - at) < Math.abs(a.t - at) ? b : a));
    const hit = near && Math.abs(near.t - at) <= 90 * MIN ? near : null;
    out[k] = { v: r3(hit ? hit[k] : vals.reduce((a, b) => a + b, 0) / vals.length), min: r3(Math.min(...vals)), max: r3(Math.max(...vals)), ...(hit ? { at: hit.t } : {}) };
  }
  return out.q || out.h ? out : null;
}

async function getJson(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(12000) });
  if (!r.ok && r.status !== 206) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
/** Día del histórico guardado en la guía (SAIH Ebro y Júcar). */
const saved = (src) => async (id, day, env) => {
  const n = Number(day.replaceAll('-', '')), r = (await savedDays(env, src, id)).find((x) => x[0] === n);
  if (!r) return null;
  const part = (v, min, max) => (v == null ? null : { v: r3(v), min: r3(min ?? v), max: r3(max ?? v), mean: true });
  const q = part(r[1], r[2], r[3]), h = part(r[4], r[5], r[6]);
  return q || h ? { ...(q ? { q } : {}), ...(h ? { h } : {}) } : null;
};
const one = (v) => (v == null ? null : { q: { v: r3(v), min: r3(v), max: r3(v), mean: true } });
/** Caudal medio de ese día publicado por la fuente. */
const REMOTE = {
  async hubeau(id, day) {
    const j = await getJson(`https://hubeau.eaufrance.fr/api/v2/hydrometrie/obs_elab?code_entite=${encodeURIComponent(id)}&grandeur_hydro_elab=QmnJ&date_debut_obs_elab=${day}&date_fin_obs_elab=${day}&size=5&fields=date_obs_elab,resultat_obs_elab`);
    const v = num((j.data || []).find((x) => String(x.date_obs_elab).startsWith(day))?.resultat_obs_elab);
    return one(v == null ? null : v / 1000);
  },
  async usgs(id, day, env) {
    const key = env.USGS_API_KEY ? `&api_key=${encodeURIComponent(env.USGS_API_KEY)}` : '';
    const j = await getJson(`https://api.waterdata.usgs.gov/ogcapi/v1/collections/daily/items?f=json&monitoring_location_id=USGS-${encodeURIComponent(id)}&parameter_code=00060&statistic_id=00003&datetime=${day}&limit=5${key}`);
    const v = num((j.features || []).find((x) => String(x.properties?.time).startsWith(day))?.properties?.value);
    return one(v == null || v < -999 ? null : v * 0.0283168);
  },
  'augas-galicia': saved('augas-galicia'),
  'saih-ebro': saved('saih-ebro'),
  'saih-jucar': saved('saih-jucar'),
  'saih-cantabrico': saved('saih-cantabrico'),
  'saih-tajo': saved('saih-tajo'),
};
async function remote(src, id, day, t0, t1, at, env) {
  if (!Object.hasOwn(REMOTE, src)) return null;
  const c = typeof caches !== 'undefined' ? caches.default : null;
  const key = `https://flow-day.invalid/${src}/${encodeURIComponent(id)}/${day}/${at ?? ''}`;
  const hit = c && await c.match(key);
  if (hit) return hit.json();
  let out = null, failed = false;
  // El último mes: lecturas con hora. Más atrás (o si no hay), la media del día.
  if (Date.now() - t0 < 28 * DAY && !SOURCES[src].pushed) {
    try { out = summarize((await SOURCES[src].fetch(id, t0, env)).points.filter((p) => p.t >= t0 && p.t < t1), at); } catch { failed = true; }
  }
  // Las lecturas detalladas recuperadas para descensos concretos se consultan solo si se indica hora.
  // Sin hora, mantenemos el resumen diario oficial (no una estimación a partir de lecturas parciales).
  if (!out && src === 'augas-galicia' && at != null && /^\d{5,6}$/.test(id)) {
    try {
      const r = await env.ASSETS.fetch(new URL(`https://assets.local/data/caudal-historico/augas-galicia/${id}-observations.json`));
      if (r.ok && /json/.test(r.headers.get('content-type') || '')) {
        const j = await r.json();
        const pts = (j.points || []).filter(([t]) => t >= t0 && t < t1).map(([t,q,h]) => ({t,q,h}));
        const detail = summarize(pts, at);
        if (detail?.q?.at != null || detail?.h?.at != null) out = detail;
      }
    } catch { /* el resumen diario sigue disponible */ }
  }
  if (!out) { try { out = await REMOTE[src](id, day, env); } catch { failed = true; } }
  if (c && (out || !failed)) await c.put(key, new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${Date.now() - t1 > 60 * DAY ? 2592000 : 3600}` } }));
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** → [{ key, name, reference, credit, q?: { v, min, max, at? }, h?: {…} }], primero los medidores del propio tramo. */
export async function dayFlow({ db, env, request, sid, day, time = '' }) {
  if (!DATE.test(day || '') || !Number.isFinite(Date.parse(`${day}T00:00Z`)) || day < '1950-01-01') return { stations: 0, readings: [] };
  const asset = (p) => env.ASSETS.fetch(new URL(p, request.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [list, sec] = await Promise.all([asset('/data/flow-stations.json'), asset(`/data/sections/${sid}.json`)]);
  const own = sec?.flow?.stations || [], refs = sec?.flow?.references || [];
  const find = (l, s) => l.find((x) => x.src === s.src && String(x.id) === String(s.id));
  const mine = (Array.isArray(list) ? list : []).filter((s) => (s.tramos || []).includes(sid) || find(own, s) || (s.referenceTramos || []).includes(sid) || find(refs, s))
    .map((s) => { const o = find(own, s), f = find(refs, s); return { s, reference: !!(o?.reference || (!o && (f || (s.referenceTramos || []).includes(sid)))), label: (o || f)?.label, i: o ? own.indexOf(o) : 99 }; })
    .sort((a, b) => a.reference - b.reference || a.i - b.i).slice(0, 4);
  if (!mine.length) return { stations: 0, readings: [] };
  const tz = tzOf(sec?.country);
  const next = new Date(Date.parse(`${day}T00:00Z`) + DAY).toISOString().slice(0, 10);
  const t0 = localMs(day, '00:00', tz), t1 = localMs(next, '00:00', tz);
  const at = TIME.test(time) ? localMs(day, time, tz) : null;
  if (t0 > Date.now()) return { stations: mine.length, readings: [] };
  const readings = (await Promise.all(mine.map(async ({ s, reference, label }) => {
    const key = `${s.src}:${s.id}`;
    let r = null;
    try {
      const results = await readPoints(db, key, t0, t1);
      // Con pocas lecturas (el día en que se dio de alta la estación) es mejor la media de la fuente, si la tiene.
      if (results.length >= (Object.hasOwn(REMOTE, s.src) ? 12 : 1)) r = summarize(results, at);
      if (!r) {
        const d = await db.prepare('SELECT q, h, qmin, qmax, hmin, hmax FROM flow_daily WHERE key = ?1 AND d = ?2').bind(key, Date.parse(`${day}T00:00Z`)).first();
        if (d && (d.q != null || d.h != null)) r = { ...(d.q != null ? { q: { v: d.q, min: d.qmin, max: d.qmax } } : {}), ...(d.h != null ? { h: { v: d.h, min: d.hmin, max: d.hmax } } : {}) };
      }
    } catch { /* sin tablas de caudal todavía */ }
    r ||= await remote(s.src, s.id, day, t0, t1, at, env).catch(() => null);
    return r ? { key, name: label || s.name || SOURCES[s.src]?.name || s.src, reference, credit: SOURCES[s.src]?.name || s.src, ...r } : null;
  }))).filter(Boolean);
  return { stations: mine.length, readings };
}

/** ¿Cuadra lo que dice la persona con el histórico? null si no se puede comparar. */
export function compareFlow(flow, readings) {
  const r = readings.find((x) => !x.reference && x[flow.on]);
  if (!r) return null;
  const { min, max } = r[flow.on];
  const ok = flow.on === 'q' ? flow.v >= min * 0.7 && flow.v <= max * 1.3 : flow.v >= min - 0.2 && flow.v <= max + 0.2;
  return { ok, min, max, name: r.name };
}
