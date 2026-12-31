/**
 * Distancia y tiempo de la lanzadera (del desembarque al embarque) con OpenStreetMap: servidor de rutas de FOSSGIS (OSRM).
 * Cada ruta se pide una sola vez y se guarda en data-cache/lanzadera.json; solo se repite si cambian los puntos.
 * Su política pide como mucho una petición por segundo, identificarse y nada de uso intensivo: van pocas por ejecución.
 * https://routing.openstreetmap.de/about.html
 *
 *   node scripts/lanzadera.mjs [--max=40]   (calcula las que falten y enseña el resultado; no toca las fichas)
 */
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shuttleModes, straightKm, TIMED } from '../public/js/lanzadera.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data-cache', 'lanzadera.json');
const UA = 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)';
const BASE = { car: 'routed-car', bike: 'routed-bike', foot: 'routed-foot' };
const PROFILE = { car: 'driving', bike: 'bike', foot: 'foot' };
const PATH_NEAR = 200; // y a esta distancia o menos de un sendero: el punto está bien y el último trozo es andando
const MAX_OFF = 400; // metros del punto al camino más cercano: más lejos, el tiempo engañaría
const r5 = (p) => p.map((x) => Number(x).toFixed(5)).join(',');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export const routeKey = (s, mode) => `${mode}|${r5(s.end)}|${r5(s.start)}`;

/** Respuesta de OSRM → { km, min } o { no: motivo } si no se puede enseñar. null: respuesta rara, se reintenta otro día. */
export function readRoute(j, s) {
  if (['NoRoute', 'NoSegment'].includes(j?.code)) return { no: 'sin ruta' };
  const r = j?.routes?.[0];
  if (j?.code !== 'Ok' || !Number.isFinite(r?.distance) || !Number.isFinite(r?.duration) || j.waypoints?.length !== 2) return null;
  const off = Math.round(Math.max(...j.waypoints.map((w) => w.distance)));
  if (!Number.isFinite(off)) return null;
  const km = Math.round(r.distance / 100) / 10, line = straightKm(s.end, s.start);
  if (off > MAX_OFF) return { no: `punto a ${off} m del camino` };
  if (km < 0.1 || km > 15 * line + 30) return { no: `ruta de ${km} km para ${line.toFixed(1)} km en línea recta` };
  return { km, min: Math.round(r.duration / 60) };
}

/**
 * Puntos lejos de la carretera pero junto a un sendero → { start?: metros, end?: metros }. `far` lleva, por punto, los metros
 * en línea recta a la carretera y al sendero. Sin sendero cerca no se dice nada: puede ser una coordenada equivocada.
 */
export function walkIn(far) {
  const out = {};
  for (const k of ['start', 'end']) if (far?.[k]?.[0] > MAX_OFF && far[k][1] != null && far[k][1] <= PATH_NEAR) out[k] = far[k][0];
  return Object.keys(out).length ? out : null;
}

/** Pone s.shuttle = { car: { km, min } } en los tramos ya calculados. */
export function applyShuttle(sections, routes) {
  for (const s of sections) {
    delete s.shuttle; delete s.walkIn;
    // En una travesía de varios días el punto es un campamento: no se dice.
    const w = /MultiDay/.test(s.transport || '') || !shuttleModes(s).includes('car') ? null : walkIn(routes[routeKey(s, 'car')]?.far);
    if (w) s.walkIn = w;
    const found = shuttleModes(s).filter((m) => TIMED.includes(m)).map((m) => [m, routes[routeKey(s, m)]]).filter(([, x]) => x?.km);
    if (found.length) s.shuttle = Object.fromEntries(found.map(([m, x]) => [m, { km: x.km, min: x.min }]));
  }
}

/** Calcula como mucho `max` rutas nuevas. Si el servidor falla tres veces seguidas, lo deja para la próxima. */
export async function updateShuttle(sections, { max = 40, get = fetch, pause = 1500, file = FILE } = {}) {
  let routes = {};
  try { routes = JSON.parse(await readFile(file, 'utf8')); } catch { /* primera vez */ }
  const need = new Map();
  for (const s of sections) if (s.verified) for (const m of shuttleModes(s)) if (TIMED.includes(m)) need.set(routeKey(s, m), [s, m]);
  const todo = [...need].filter(([k]) => !routes[k]);
  let done = 0, fails = 0;
  for (const [k, [s, m]] of todo.slice(0, max)) {
    if (done + fails) await wait(pause);
    const at = (p) => `${p[1]},${p[0]}`;
    try {
      const r = await get(`https://routing.openstreetmap.de/${BASE[m]}/route/v1/${PROFILE[m]}/${at(s.end)};${at(s.start)}?overview=false`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
      const x = r.ok || r.status === 400 ? readRoute(await r.json(), s) : null;
      if (!x) throw new Error(`respuesta ${r.status}`);
      if (x.no && m === 'car') {
        x.far = {};
        for (const p of ['start', 'end']) {
          x.far[p] = [];
          for (const f of ['car', 'foot']) {
            await wait(pause);
            const n = await get(`https://routing.openstreetmap.de/${BASE[f]}/nearest/v1/${PROFILE[f]}/${at(s[p])}?number=1`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
            const d = n.ok ? (await n.json()).waypoints?.[0]?.distance : null;
            x.far[p].push(Number.isFinite(d) ? Math.round(d) : null);
          }
        }
      }
      routes[k] = x; done++; fails = 0;
    } catch (e) {
      console.log(`Lanzadera: ${s.id} (${m}): ${e.message}`);
      if (++fails === 3) break;
    }
  }
  // Fuera las rutas de puntos que ya no existen.
  const keep = Object.fromEntries(Object.entries(routes).filter(([k]) => need.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)));
  await writeFile(file, `{\n${Object.entries(keep).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  applyShuttle(sections, keep);
  console.log(`Lanzadera: ${done} rutas nuevas, ${Object.keys(keep).length} de ${need.size} calculadas.`);
  return keep;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.join(ROOT, 'public', 'data', 'sections');
  const sections = await Promise.all((await readdir(dir)).sort().map(async (f) => JSON.parse(await readFile(path.join(dir, f), 'utf8'))));
  const routes = await updateShuttle(sections, { max: Number(process.argv.find((a) => a.startsWith('--max='))?.slice(6)) || 40 });
  for (const s of sections) for (const m of shuttleModes(s)) { const x = routes[routeKey(s, m)]; if (x) console.log([s.id, m, x.no || `${x.km} km`, x.no ? '' : `${x.min} min`].join(' | ')); }
}
