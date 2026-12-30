/**
 * Trazado de cada tramo siguiendo el cauce, a partir de OpenStreetMap.
 *
 * Para cada tramo con inicio y fin:
 *   1. Descarga de Overpass los cursos de agua (river, stream, canal) del rectángulo que
 *      envuelve inicio y fin, con un margen.
 *   2. Construye un grafo con sus nodos y busca el camino más corto (Dijkstra) entre el nodo
 *      más cercano al embarque y el más cercano al desembarque. Los tramos del río con el
 *      mismo nombre que el de la hoja «pesan» menos, así se prefiere el río correcto.
 *   3. Simplifica la línea (Douglas-Peucker) y la guarda en public/data/tracks/<id>.json.
 *
 * Resultado en caché (data-cache/tracks.json): solo se recalcula si cambian inicio/fin/río.
 * Los fallos se reintentan más tarde con espera creciente. Cada ejecución procesa como
 * máximo `max` tramos para no abusar de la API pública de Overpass.
 */
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
// Overpass pide identificarse; el contacto opcional se pasa por la variable OVERPASS_CONTACT.
const UA = `TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat${process.env.OVERPASS_CONTACT ? '; ' + process.env.OVERPASS_CONTACT : ''})`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
export function dist(a, b) {
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\b(rio|riu|river|riviere|fiume|reka|the|el|la|le|l|de|del)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

function nameMatches(tags, river) {
  const r = norm(river);
  if (!r) return false;
  for (const [k, v] of Object.entries(tags || {})) {
    if (!(k === 'name' || k.startsWith('name:') || k === 'alt_name' || k === 'official_name')) continue;
    for (const part of String(v).split(/[;/]/)) {
      const n = norm(part);
      if (n && (n === r || n.includes(r) || r.includes(n) || n.replace(/ /g, '') === r.replace(/ /g, ''))) return true;
    }
  }
  return false;
}

/** Cola de prioridad mínima (montículo binario). */
class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a; const top = a[0]; const last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

/**
 * Busca el camino por el cauce. `osm` es la respuesta JSON de Overpass (ways con nodes + nodes).
 * Devuelve { coords, km, matched, snap, named, down } o null: `snap` son los km de cada extremo al cauce, `named` la
 * parte del recorrido por el río con ese nombre y `down` la parte aguas abajo (en OSM el cauce se dibuja en ese sentido).
 */
export function routeAlongRiver(osm, start, end, river) {
  const nodes = new Map();
  for (const e of osm.elements) if (e.type === 'node') nodes.set(e.id, [e.lat, e.lon]);
  const adj = new Map();
  const named = new Set();
  const edge = new Map(); // «a>b» → { match, down }
  const add = (a, b, w) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push([b, w]); };
  for (const e of osm.elements) {
    if (e.type !== 'way' || !e.nodes) continue;
    const match = nameMatches(e.tags, river);
    const factor = match ? 1 : (e.tags?.waterway === 'river' ? 2.5 : 4);
    for (let i = 1; i < e.nodes.length; i++) {
      const a = nodes.get(e.nodes[i - 1]), b = nodes.get(e.nodes[i]);
      if (!a || !b) continue;
      const w = dist(a, b);
      add(e.nodes[i - 1], e.nodes[i], w * factor);
      add(e.nodes[i], e.nodes[i - 1], w * factor);
      edge.set(`${e.nodes[i - 1]}>${e.nodes[i]}`, { match, down: true });
      if (!edge.get(`${e.nodes[i]}>${e.nodes[i - 1]}`)?.down) edge.set(`${e.nodes[i]}>${e.nodes[i - 1]}`, { match, down: false });
      if (match) { named.add(e.nodes[i - 1]); named.add(e.nodes[i]); }
    }
  }
  if (!adj.size) return null;

  const nearest = (p, pool) => {
    let best = null, bd = Infinity;
    for (const id of pool) { const d = dist(p, nodes.get(id)); if (d < bd) { bd = d; best = id; } }
    return [best, bd];
  };
  const MAXSNAP = 1.5; // km
  let [s, ds] = nearest(start, named.size ? named : adj.keys());
  let [t, dt] = nearest(end, named.size ? named : adj.keys());
  let matched = named.size > 0;
  if (ds > MAXSNAP || dt > MAXSNAP) {
    [s, ds] = nearest(start, adj.keys());
    [t, dt] = nearest(end, adj.keys());
    matched = false;
    if (ds > MAXSNAP || dt > MAXSNAP) return null;
  }
  if (s === t) return null;

  const d = new Map([[s, 0]]), prev = new Map();
  const h = new Heap(); h.push(0, s);
  while (h.size) {
    const [du, u] = h.pop();
    if (u === t) break;
    if (du > (d.get(u) ?? Infinity)) continue;
    for (const [v, w] of adj.get(u) || []) {
      const nd = du + w;
      if (nd < (d.get(v) ?? Infinity)) { d.set(v, nd); prev.set(v, u); h.push(nd, v); }
    }
  }
  if (!d.has(t)) return null;
  const ids = [t];
  while (ids[ids.length - 1] !== s) ids.push(prev.get(ids[ids.length - 1]));
  ids.reverse();
  const coords = [start, ...ids.map((id) => nodes.get(id)), end];
  let km = 0;
  for (let i = 1; i < coords.length; i++) km += dist(coords[i - 1], coords[i]);
  let all = 0, byName = 0, down = 0;
  for (let i = 1; i < ids.length; i++) {
    const w = dist(nodes.get(ids[i - 1]), nodes.get(ids[i])), e = edge.get(`${ids[i - 1]}>${ids[i]}`);
    all += w; if (e?.match) byName += w; if (e?.down) down += w;
  }
  return { coords, km, matched, snap: [ds, dt], named: all ? byName / all : 0, down: all ? down / all : 0 };
}

/**
 * Motivo para no fiarse de un cauce calculado (o null si es fiable). Se usa con los tramos que nadie de la guía ha
 * comprobado (RiverMap, desembarque sacado de un sitio de Google Maps): los que no pasan quedan en una lista para revisar.
 */
export function trackDoubt(res, start, end) {
  if (!res) return 'sin camino por el cauce';
  if (!res.matched || res.named < 0.7) return 'el cauce no lleva el nombre de ese río en OpenStreetMap';
  const far = Math.max(...res.snap);
  if (far > 0.5) return `el ${res.snap[0] === far ? 'embarque' : 'desembarque'} está a ${far.toFixed(1)} km del río`;
  if (res.down < 0.8) return 'el recorrido va aguas arriba: embarque y desembarque pueden estar cambiados';
  const span = dist(start, end);
  if (res.km > span * 3 + 1) return `longitud no plausible (${res.km.toFixed(1)} km para ${span.toFixed(1)} km en línea recta)`;
  return null;
}

/**
 * Lo mismo para los tramos importados de otra guía («Fuente de datos»). El nombre del río no se exige: en México y
 * Centroamérica muchos cauces no lo tienen en OpenStreetMap. A cambio, la longitud tiene que cuadrar con la de su guía.
 */
export function importDoubt(res, start, end, km = null) {
  if (!res) return 'sin camino por el cauce';
  const far = Math.max(...res.snap);
  if (far > 0.5) return `el ${res.snap[0] === far ? 'embarque' : 'desembarque'} está a ${far.toFixed(1)} km del río`;
  if (res.down < 0.8) return 'el recorrido va aguas arriba: embarque y desembarque pueden estar cambiados';
  const span = dist(start, end);
  if (res.km > span * 3 + 1) return `longitud no plausible (${res.km.toFixed(1)} km para ${span.toFixed(1)} km en línea recta)`;
  if (km && (res.km > km * 1.5 + 1 || res.km < km * 0.6 - 1)) return `longitud distinta de la de su guía (${res.km.toFixed(1)} km y ${km})`;
  return null;
}

/** Douglas-Peucker en metros (aproximación plana local). */
export function simplify(coords, tolM = 12) {
  if (coords.length < 3) return coords;
  const lat0 = rad(coords[0][0]);
  const xy = coords.map(([la, lo]) => [rad(lo) * Math.cos(lat0) * R * 1000, rad(la) * R * 1000]);
  const keep = new Uint8Array(coords.length); keep[0] = keep[coords.length - 1] = 1;
  const stack = [[0, coords.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [x1, y1] = xy[a], [x2, y2] = xy[b];
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((xy[i][0] - x1) * dx + (xy[i][1] - y1) * dy) / L2));
      const ex = x1 + t * dx - xy[i][0], ey = y1 + t * dy - xy[i][1];
      const dd = ex * ex + ey * ey;
      if (dd > md) { md = dd; mi = i; }
    }
    if (md > tolM * tolM) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return coords.filter((_, i) => keep[i]).map(([a, b]) => [+a.toFixed(5), +b.toFixed(5)]);
}

/** Convierte una respuesta XML de Overpass al mismo formato que la JSON (nodos y vías). */
function xmlToJson(xml) {
  const elements = [];
  for (const m of xml.matchAll(/<node\s+([^>]*?)\/?>/g)) {
    const a = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
    if (a.id && a.lat && a.lon) elements.push({ type: 'node', id: Number(a.id), lat: Number(a.lat), lon: Number(a.lon) });
  }
  for (const m of xml.matchAll(/<way\s+id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
    const nodes = [...m[2].matchAll(/<nd\s+ref="(\d+)"/g)].map((x) => Number(x[1]));
    const tags = Object.fromEntries([...m[2].matchAll(/<tag\s+k="([^"]*)"\s+v="([^"]*)"/g)].map((x) => [x[1], x[2].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')]));
    elements.push({ type: 'way', id: Number(m[1]), nodes, tags });
  }
  return { elements };
}

async function overpass(bbox) {
  const [s, w, n, e] = bbox.map((x) => x.toFixed(5));
  const q = `[out:json][timeout:60];way["waterway"~"^(river|stream|canal)$"](${s},${w},${n},${e});out body;>;out skel qt;`;
  const errs = [];
  for (const url of ENDPOINTS) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA, accept: 'application/json' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(75000) });
      const t = await r.text();
      if (r.ok && t.trimStart().startsWith('{')) {
        const j = JSON.parse(t);
        if (j.remark && /runtime error|timed out|rate_limited/i.test(j.remark)) { errs.push(`${new URL(url).host}: ${j.remark.slice(0, 60)}`); await sleep(15000); continue; }
        return j;
      }
      // Algunos servidores espejo responden en XML aunque se pida JSON: se convierte.
      if (r.ok && /<osm[\s>]/.test(t)) {
        const remark = (t.match(/<remark>([\s\S]*?)<\/remark>/) || [])[1];
        if (remark && /runtime error|timed out|rate_limited/i.test(remark)) { errs.push(`${new URL(url).host}: ${remark.trim().slice(0, 60)}`); await sleep(15000); continue; }
        return xmlToJson(t);
      }
      // Página de error de Overpass (HTML «OSM3S Response» con estado 200): se extrae el motivo.
      const why = (t.match(/<strong[^>]*>\s*Error\s*<\/strong>:?\s*([^<]+)/i) || [])[1]
        || t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/^.*?openstreetmap\.org[^.]*\.?/i, '').trim();
      errs.push(`${new URL(url).host}: ${r.status} ${why.slice(0, 110)}`);
      if (/rate_limited|Too many|timed out|timeout/i.test(why)) { await sleep(20000); continue; }
      await sleep(r.status === 429 || r.status === 504 ? 20000 : 3000);
    } catch (err) { errs.push(`${new URL(url).host}: ${err.name === 'TimeoutError' ? 'timeout' : err.message}`); }
  }
  const err = new Error(errs.join(' | '));
  err.unavailable = true;
  throw err;
}

const ownGpx = (s) => !!(s.publicGpx || s.gpxId || s.wlGpx);
const keyOf = (s) => createHash('sha256').update(JSON.stringify(s.publicGpx ? ['public-gpx', s.publicGpx, s.gpxId] : s.gpxId ? ['gpx', s.gpxId] : s.wlGpx ? ['wl', s.wikilocGpxKey || s.wikilocId, s.wlGpx] : [s.start, s.end, s.river])).digest('hex').slice(0, 12);

/** Descarga un GPX público de Google Drive y devuelve sus puntos [lat, lon, ele]. */
export async function driveGpx(id) {
  const r = await fetch(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download`, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`GPX: Drive respondió ${r.status}`);
  return parseGpx(await r.text());
}

function parseGpx(t) {
  if (!/<gpx[\s>]/.test(t)) throw new Error('GPX: el enlace no devuelve un GPX (¿no es público?)');
  const pts = [];
  for (const m of t.matchAll(/<(?:trkpt|rtept)\s+([^>]*?)\/?>([\s\S]*?)(?:<\/(?:trkpt|rtept)>|(?=<(?:trkpt|rtept)\s)|$)/g)) {
    const lat = Number((m[1].match(/lat="([^"]+)"/) || [])[1]);
    const lon = Number((m[1].match(/lon="([^"]+)"/) || [])[1]);
    const ele = Number((m[2].match(/<ele>([^<]+)<\/ele>/) || [])[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) pts.push([lat, lon, Number.isFinite(ele) ? ele : null]);
  }
  if (pts.length < 2) throw new Error('GPX sin puntos');
  return pts;
}

/** Puntos de un GPX de Wikiloc guardado en la propia web (/api/gpx). */
export async function storedGpx(base, wid) {
  const r = await fetch(`${base}/api/gpx/${wid}.json`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`GPX Wikiloc: ${r.status}`);
  const { pts } = await r.json();
  if (!Array.isArray(pts) || pts.length < 2) throw new Error('GPX sin puntos');
  return pts;
}

/** Simplifica un track con altitud: Douglas-Peucker sobre la posición conservando la altitud. */
function simplifyWithEle(pts, tolM = 8) {
  const kept = simplify(pts.map((p) => [p[0], p[1]]), tolM);
  // Reasigna la altitud del punto original más cercano de cada punto conservado.
  let j = 0;
  return kept.map(([la, lo]) => {
    let best = j, bd = Infinity;
    for (let k = j; k < Math.min(pts.length, j + 2000); k++) {
      const d = Math.abs(pts[k][0] - la) + Math.abs(pts[k][1] - lo);
      if (d < bd) { bd = d; best = k; if (d < 1e-6) break; }
    }
    j = best;
    return [la, lo, pts[best][2] == null ? null : Math.round(pts[best][2])];
  });
}

/**
 * Actualiza los trazados. Devuelve Map id -> { km, matched } de los tramos con trazado.
 */
export async function updateTracks(sections, { outDir, cacheFile, max = 60, delayMs = 5000, budgetMin = 12, maxWaitH = 30, gpxBase = '', log = console.log } = {}) {
  await mkdir(outDir, { recursive: true });
  await mkdir(path.dirname(cacheFile), { recursive: true });
  const cache = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, 'utf8')) : {};
  const now = Date.now();
  // Con GPX propio: cualquier tramo (también lagos y mar). Sin GPX: río con inicio y fin razonables.
  const eligible = sections.filter((s) => s.start && (ownGpx(s) || (s.end && s.kind === 'river' && dist(s.start, s.end) <= 60)));
  const ids = new Set(eligible.map((s) => s.id));

  // Pendientes: sin caché, con caché obsoleta o fallidos cuyo tiempo de espera ya pasó.
  const pending = eligible.filter((s) => {
    const c = cache[s.id];
    if (!c || c.key !== keyOf(s)) return true;
    if (c.status === 'ok') return !existsSync(path.join(outDir, `${s.id}.json`));
    const wait = Math.min(maxWaitH, 2 ** (c.tries || 1)) * 3600e3; // 2h, 4h, 8h… máximo 30 h
    return now - Date.parse(c.at) > wait;
  });
  let done = 0, ok = 0, fail = 0, down = 0;
  const t0 = Date.now();
  const saveCache = async () => {
    const sorted = Object.fromEntries(Object.keys(cache).sort().map((k) => [k, cache[k]]));
    await writeFile(cacheFile, JSON.stringify(sorted, null, 1) + '\n');
  };
  // Primero los GPX propios (Google Drive, sin límites de Overpass), luego el cauce de OpenStreetMap.
  pending.sort((a, b) => (ownGpx(b) ? 1 : 0) - (ownGpx(a) ? 1 : 0));
  let osmDone = 0;
  for (const s of pending) {
    if (!ownGpx(s) && osmDone >= max) break;
    if (Date.now() - t0 > budgetMin * 60e3) { log(`Límite de tiempo (${budgetMin} min) alcanzado; el resto queda para la próxima ejecución.`); break; }
    if (down >= 4) { log('Overpass no responde; se reintentará en la próxima ejecución.'); break; }
    const k = keyOf(s);
    if (ownGpx(s)) {
      try {
        const pts = s.publicGpx && /^[a-z0-9-]+$/.test(s.id) ? parseGpx(await readFile(path.join(path.dirname(outDir), 'gpx', `${s.id}.gpx`), 'utf8')) : s.gpxId ? await driveGpx(s.gpxId) : await storedGpx(gpxBase, s.wikilocGpxKey || s.wikilocId);
        let km = 0;
        for (let i = 1; i < pts.length; i++) km += dist(pts[i - 1], pts[i]);
        const coords = simplifyWithEle(pts);
        const hasEle = coords.some((p) => p[2] != null);
        await writeFile(path.join(outDir, `${s.id}.json`), JSON.stringify({ id: s.id, km: +km.toFixed(2), matched: true, source: 'GPX', coords: coords.map((p) => [p[0], p[1]]), ...(hasEle ? { ele: coords.map((p) => p[2]) } : {}) }) + '\n');
        cache[s.id] = { key: k, status: 'ok', km: +km.toFixed(2), matched: true, source: (s.publicGpx || s.gpxId) ? 'gpx' : 'wikiloc', at: new Date().toISOString() };
        ok++;
        log(`  ${s.id}: GPX ${km.toFixed(1)} km${hasEle ? ' con altitud' : ''}`);
      } catch (e) {
        const prev = cache[s.id];
        cache[s.id] = { key: k, status: 'fail', error: String(e.message || e).slice(0, 120), tries: (prev && prev.key === k && prev.status === 'fail' ? prev.tries : 0) + 1, at: new Date().toISOString() };
        fail++;
        log(`  ${s.id}: GPX no válido (${cache[s.id].error})`);
      }
      done++;
      if (done % 10 === 0) await saveCache();
      await sleep(400);
      continue;
    }
    osmDone++;
    const span = dist(s.start, s.end);
    const pad = Math.max(0.02, Math.min(0.12, (span / 111) * 0.35)); // grados
    const bbox = [Math.min(s.start[0], s.end[0]) - pad, Math.min(s.start[1], s.end[1]) - pad,
      Math.max(s.start[0], s.end[0]) + pad, Math.max(s.start[1], s.end[1]) + pad];
    let osm;
    try {
      osm = await overpass(bbox);
      down = 0;
    } catch (e) {
      down++;
      log(`  ${s.id}: Overpass no disponible (${e.message || e})`);
      await sleep(30000 * down);
      continue; // no cuenta como fallo del tramo: se reintenta tal cual
    }
    try {
      const res = routeAlongRiver(osm, s.start, s.end, s.river);
      const doubt = s.strictTrack ? trackDoubt(res, s.start, s.end) : s.dataSource && importDoubt(res, s.start, s.end, s.km);
      if (doubt) throw new Error(doubt);
      const limit = Math.max(span * 4, (s.km || 0) * 1.8 + 3);
      if (!res || res.km > limit || res.km < span * 0.9) throw new Error(res ? `longitud no plausible (${res.km.toFixed(1)} km)` : 'sin camino por el cauce');
      const coords = simplify(res.coords);
      await writeFile(path.join(outDir, `${s.id}.json`), JSON.stringify({ id: s.id, km: +res.km.toFixed(2), matched: res.matched, source: 'OpenStreetMap', coords }) + '\n');
      cache[s.id] = { key: k, status: 'ok', km: +res.km.toFixed(2), matched: res.matched, at: new Date().toISOString() };
      ok++;
      log(`  ${s.id}: ${res.km.toFixed(1)} km${res.matched ? '' : ' (sin coincidencia de nombre)'}`);
    } catch (e) {
      const prev = cache[s.id];
      cache[s.id] = { key: k, status: 'fail', error: String(e.message || e).slice(0, 120), tries: (prev && prev.key === k && prev.status === 'fail' ? prev.tries : 0) + 1, at: new Date().toISOString() };
      fail++;
      log(`  ${s.id}: sin trazado (${cache[s.id].error})`);
    }
    done++;
    if (done % 5 === 0) await saveCache();
    await sleep(delayMs);
  }

  // Limpieza: trazados de tramos que ya no existen o ya no son elegibles.
  for (const f of await readdir(outDir)) {
    const id = f.replace(/\.json$/, '');
    if (!ids.has(id)) { await unlink(path.join(outDir, f)); delete cache[id]; }
  }
  for (const id of Object.keys(cache)) if (!ids.has(id)) delete cache[id];

  await saveCache();
  const left = pending.length - done;
  log(`Trazados: ${done} calculados (${ok} ok, ${fail} sin trazado); pendientes ${left}; total con trazado ${Object.values(cache).filter((c) => c.status === 'ok').length}/${eligible.length}.`);

  const out = new Map();
  for (const [id, c] of Object.entries(cache)) if (c.status === 'ok' && ids.has(id) && existsSync(path.join(outDir, `${id}.json`))) out.set(id, { km: c.km, matched: c.matched, ...(c.source ? { source: 'gpx' } : {}) });
  return out;
}
