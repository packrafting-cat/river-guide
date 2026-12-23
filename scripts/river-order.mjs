// Orden de los tramos de cada río: de la fuente a la desembocadura.
//
// Manda la posición sobre un trazado del mismo río; si no lo hay, la altitud del embarque (un río solo baja).
// Las altitudes salen de Terrain Tiles (AWS Open Data) y se guardan en data-cache/altitudes.json: cada punto se
// pide una vez. Lo que no se pueda calcular solo se fija a mano en scripts/orden-rios.json.
// El resultado queda en public/data/orden-rios.json ({ río: [ids] }, solo ríos con dos o más tramos).
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import path from 'node:path';
import { km, splitCoords } from '../public/js/split-coords.js';

const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

// ------------------------------------------------------------------ altitudes
const Z = 13, NEAR = 2; // unos 15 m por píxel; se toma el punto más bajo de alrededor, que es el río
const TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
export const pointKey = (p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
const pixel = ([la, lo]) => {
  const n = 2 ** Z * 256;
  return [((lo + 180) / 360) * n, ((1 - Math.asinh(Math.tan((la * Math.PI) / 180)) / Math.PI) / 2) * n].map(Math.floor);
};

/** PNG de 8 bits RGB sin entrelazar (el de Terrain Tiles) → { w, h, at(x, y) → metros }. */
export function decodeTerrarium(buf) {
  let i = 8, w = 0, h = 0;
  const idat = [];
  while (i < buf.length) {
    const len = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8), d = buf.subarray(i + 8, i + 8 + len);
    if (type === 'IHDR') {
      w = d.readUInt32BE(0); h = d.readUInt32BE(4);
      if (d[8] !== 8 || d[9] !== 2 || d[12] !== 0) throw new Error('formato de PNG no previsto');
    } else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    i += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), row = w * 3, out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= 3 ? out[y * row + x - 3] : 0, b = y ? out[(y - 1) * row + x] : 0, c = x >= 3 && y ? out[(y - 1) * row + x - 3] : 0;
      let p = 0;
      if (f === 1) p = a;
      else if (f === 2) p = b;
      else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + p;
    }
  }
  return { w, h, at: (x, y) => { const o = y * row + x * 3; return out[o] * 256 + out[o + 1] + out[o + 2] / 256 - 32768; } };
}

/** Completa `known` ({ "lat,lon": metros }) con los puntos que faltan. Si un mosaico falla, se intentará la próxima vez. */
export async function fetchAltitudes(points, known, { get = fetch, parallel = 16, budgetMs = 120000 } = {}) {
  const tiles = new Map();
  for (const p of points) {
    if (known[pointKey(p)] != null) continue;
    const [x, y] = pixel(p), k = `${x >> 8}/${y >> 8}`;
    if (!tiles.has(k)) tiles.set(k, []);
    tiles.get(k).push({ key: pointKey(p), x: x & 255, y: y & 255 });
  }
  const queue = [...tiles], until = Date.now() + budgetMs;
  let added = 0, failed = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (queue.length && Date.now() < until) {
      const [k, list] = queue.pop();
      try {
        const r = await get(`${TILES}/${Z}/${k}.png`, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(r.status);
        const t = decodeTerrarium(Buffer.from(await r.arrayBuffer()));
        for (const p of list) {
          let low = Infinity;
          for (let y = Math.max(0, p.y - NEAR); y <= Math.min(t.h - 1, p.y + NEAR); y++) for (let x = Math.max(0, p.x - NEAR); x <= Math.min(t.w - 1, p.x + NEAR); x++) low = Math.min(low, t.at(x, y));
          known[p.key] = Math.round(low); added++;
        }
      } catch { failed++; }
    }
  }));
  return { added, failed: failed + queue.length };
}

// ------------------------------------------------------------------ comparar dos tramos
/** Punto del trazado más cercano a `p`: { off: km hasta él, at: km recorridos }. */
function project(p, line) {
  const kx = Math.cos((p[0] * Math.PI) / 180) * 111.2, ky = 111.2;
  let off = Infinity, at = 0, sum = 0;
  for (let i = 1; i < line.length; i++) {
    const ax = (line[i - 1][1] - p[1]) * kx, ay = (line[i - 1][0] - p[0]) * ky;
    const dx = (line[i][1] - p[1]) * kx - ax, dy = (line[i][0] - p[0]) * ky - ay, len = Math.hypot(dx, dy);
    const u = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (len * len))) : 0, o = Math.hypot(ax + u * dx, ay + u * dy);
    if (o < off) { off = o; at = sum + u * len; }
    sum += len;
  }
  return { off, at };
}
const STEP = 8;    // m de diferencia de altitud que se consideran seguros
const SAME = 0.25; // km: el mismo embarque

/** x = { start, end, line, alt, altEnd }. < 0 si `a` está aguas arriba, > 0 si lo está `b`, 0 si empiezan juntos, null si no se sabe. */
export function upstream(a, b) {
  if (km(a.start, b.start) < SAME) return 0;
  for (const [x, y, sign] of [[a, b, -1], [b, a, 1]]) {
    if (!(x.line?.length > 1)) continue;
    const own = project(x.start, x.line), other = project(y.start, x.line), end = x.end && project(x.end, x.line);
    // Un GPX grabado aguas arriba, o que vuelve al embarque, no dice hacia dónde baja el río.
    if (km(x.line[0], x.line.at(-1)) < SAME || (end && end.at < own.at)) continue;
    if (own.off < 0.3 && other.off < 0.2 && Math.abs(other.at - own.at) > SAME) return other.at > own.at ? sign : -sign;
  }
  const climbs = (x) => x.alt != null && x.altEnd != null && x.altEnd - x.alt > 12; // embarque o desembarque mal puesto
  if (a.end && km(a.end, b.start) < 0.4 && !climbs(a)) return -1;
  if (b.end && km(b.end, a.start) < 0.4 && !climbs(b)) return 1;
  if (a.alt == null || b.alt == null || Math.abs(a.alt - b.alt) < STEP) return null;
  return b.alt - a.alt;
}

/** Ordena los tramos de un río: gana puestos el que está aguas arriba de más tramos. Con el mismo embarque, primero el más corto. */
export function sortRiver(list) {
  const wins = new Map(list.map((x) => [x, 0]));
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
    const r = upstream(a, b);
    if (r === 0) { wins.set(a, wins.get(a) + 0.5); wins.set(b, wins.get(b) + 0.5); } else if (r != null) { const w = r < 0 ? a : b; wins.set(w, wins.get(w) + 1); }
  }));
  const len = (x) => x.km || (x.end ? km(x.start, x.end) : 1e6); // sin distancia ni desembarque suele ser un integral
  return [...list].sort((a, b) => wins.get(b) - wins.get(a) || (b.alt ?? -1e4) - (a.alt ?? -1e4) || len(a) - len(b) || coll.compare(a.section || '', b.section || ''));
}

/** Ríos distintos que se llaman igual: grupos de tramos a menos de `max` km unos de otros. Primero, el que tiene tramos nuestros. */
export function splitHomonyms(list, max) {
  let groups = [];
  for (const x of list) {
    const pts = [x.start, x.end].filter(Boolean);
    const near = groups.filter((g) => g.some((y) => [y.start, y.end].filter(Boolean).some((q) => pts.some((p) => km(p, q) < max))));
    groups = [...groups.filter((g) => !near.includes(g)), [...near.flat(), x]];
  }
  const own = (g) => g.filter((x) => !x.rivermap).length;
  return groups.sort((a, b) => own(b) - own(a) || b.length - a.length || coll.compare(a[0].id, b[0].id));
}

// ------------------------------------------------------------------ orden de toda la guía
let ORDER = new Map(); // id → puesto dentro de su río
/** Para las listas de tramos de un mismo río. Sin orden conocido, por nombre. */
export const compareSections = (a, b) => (ORDER.has(a.id) && ORDER.has(b.id) ? ORDER.get(a.id) - ORDER.get(b.id) : 0) || coll.compare(a.section || '', b.section || '');
export const setOrder = (rivers) => { ORDER = new Map(Object.values(rivers).flatMap((ids) => ids.map((id, i) => [id, i]))); };

/** rules = scripts/orden-rios.json. alts = { "lat,lon": m }. lineOf(s) → coordenadas del trazado o null. */
export function orderRivers(sections, { keyOf, rules = {}, alts = {}, lineOf = () => null }) {
  const rivers = new Map(), out = {};
  for (const s of sections) {
    if (s.kind !== 'river' || !s.start) continue; // el mar y los lagos no tienen fuente ni desembocadura
    const k = keyOf(s);
    if (!rivers.has(k)) rivers.set(k, []);
    rivers.get(k).push(s);
  }
  for (const [k, list] of [...rivers].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (list.length < 2) continue;
    const xs = list.map((s) => {
      const line = lineOf(s), end = s.end || (line && !s.split ? line.at(-1) : null);
      return { id: s.id, section: s.section, rivermap: !!s.rivermap, km: s.km, start: s.start, end, line, alt: alts[pointKey(s.start)], altEnd: end ? alts[pointKey(end)] : null };
    });
    const max = rules.distintos?.[k];
    const ids = (max ? splitHomonyms(xs, max) : [xs]).flatMap(sortRiver).map((x) => x.id);
    // A mano: los ids citados ocupan, en ese orden, los puestos que ya tenían entre todos.
    const fixed = (rules.orden?.[k] || []).filter((id) => ids.includes(id)), places = ids.map((id, i) => (fixed.includes(id) ? i : -1)).filter((i) => i >= 0);
    places.forEach((at, i) => { ids[at] = fixed[i]; });
    out[k] = ids;
  }
  return out;
}

/** Calcula y guarda el orden, y lo deja puesto para `compareSections`. */
export async function buildRiverOrder(sections, { root, keyOf }) {
  const data = path.join(root, 'public', 'data'), cache = path.join(root, 'data-cache', 'altitudes.json');
  const read = async (f, or) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return or; } };
  const count = new Map();
  for (const s of sections) if (s.kind === 'river' && s.start) count.set(keyOf(s), (count.get(keyOf(s)) || 0) + 1);
  const multi = sections.filter((s) => count.get(keyOf(s)) > 1);
  const lines = new Map();
  await Promise.all(multi.filter((s) => s.track).map(async (s) => {
    const t = await read(path.join(data, s.rivermap ? 'rivermap/tracks' : 'tracks', `${s.id}.json`), null);
    if (t?.coords?.length > 1) lines.set(s.id, splitCoords(t.coords, s.split).river);
  }));
  const known = await read(cache, {}), used = {};
  const points = multi.flatMap((s) => [s.start, s.end || (s.split ? null : lines.get(s.id)?.at(-1))]).filter(Boolean);
  const { added, failed } = await fetchAltitudes(points, known);
  for (const k of [...new Set(points.map(pointKey))].sort()) if (known[k] != null) used[k] = known[k];
  const save = async (file, text) => { if (!existsSync(file) || await readFile(file, 'utf8') !== text) await writeFile(file, text); };
  await save(cache, `${JSON.stringify(used, null, 0).replace(/,"/g, ',\n"')}\n`);
  const rivers = orderRivers(multi, { keyOf, rules: await read(path.join(root, 'scripts', 'orden-rios.json'), {}), alts: used, lineOf: (s) => lines.get(s.id) || null });
  await save(path.join(data, 'orden-rios.json'), `{\n${Object.entries(rivers).map(([k, ids]) => `${JSON.stringify(k)}:${JSON.stringify(ids)}`).join(',\n')}\n}\n`);
  setOrder(rivers);
  console.log(`Orden de los tramos: ${Object.keys(rivers).length} ríos; ${added} altitudes nuevas${failed ? `, ${failed} mosaicos sin leer (se reintentará)` : ''}.`);
  return rivers;
}
