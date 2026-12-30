#!/usr/bin/env node
/**
 * Auditoría de trazados y coordenadas → public/data/auditoria.json (la usa /admin/trazados/).
 *  - Tramos sin trazado y el motivo (sin coordenada de fin, pendiente de OpenStreetMap, fallo…).
 *  - Tramos con track GPS cuyo embarque o desembarque de la hoja no cuadra con el principio o el
 *    final del GPX, con las coordenadas que propone el propio GPX.
 * Uso suelto: node scripts/audit.mjs (lee las fichas ya generadas en public/data).
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { gaugeSummary } from './gauges.mjs';
import { gradientOutliers } from './gradients.mjs';
import { altFix, gpxKey, ON_RIVER } from './alt-points.mjs';
import { distKm, project } from './points.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = 6371;
const rad = (x) => (x * Math.PI) / 180;
const dist = (a, b) => { const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const TOL = 1.5; // km
const r1 = (x) => Math.round(x * 10) / 10;
const pt = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];

/**
 * Por qué no hay desembarque válido, mirando el valor tal cual de la hoja (raw):
 *  latlon  → LatitudFin repite la longitud (fórmula antigua): la latitud se perdió, la longitud vale
 *  copia   → el desembarque es una copia del embarque
 *  vacio   → no hay desembarque
 *  lejos   → a más de 80 km del embarque · cerca → a menos de 50 m · roto → no es un número
 */
function endCause(s, raw) {
  if (s.end) return null;
  const la = raw?.endLat, lo = raw?.endLon;
  if (raw && (la == null || lo == null)) return la == null && lo == null ? 'vacio' : 'roto';
  if (!raw) return 'vacio';
  if (la === lo) return Math.abs(lo - s.start[1]) < 1e-6 ? 'copia' : 'latlon';
  if (Math.abs(la) > 90 || Math.abs(lo) > 180) return 'roto';
  const d = dist(s.start, [la, lo]);
  return d > 80 ? 'lejos' : d < 0.05 ? 'cerca' : 'roto';
}

/** Punto más bajo del track (en una ruta circular de río suele ser el desembarque). */
function lowest(t) {
  if (!Array.isArray(t.ele) || t.ele.length !== t.coords.length) return null;
  let k = -1;
  for (let i = 0; i < t.ele.length; i++) if (t.ele[i] != null && (k < 0 || t.ele[i] < t.ele[k])) k = i;
  return k < 0 ? null : { p: pt(t.coords[k]), ele: t.ele[k], i: k, n: t.coords.length };
}
const swap = (p) => (p ? [p[1], p[0]] : null);

/** Sitios de Google Maps de las columnas Inicio y Fin y su distancia a las coordenadas de la hoja. */
function places(s, r) {
  if (!r || (!r.inLink && !r.outLink)) return null;
  const one = (name, link, p, ref) => (link || name ? { name: name || null, link: link || null, p: p || null, d: p && ref ? r1(dist(p, ref)) : null } : null);
  return { in: one(r.inName, r.inLink, r.inPt, s.start), out: one(r.outName, r.outLink, r.outPt, s.end), same: !!r.inLink && r.inLink === r.outLink };
}

/**
 * Propuestas a partir de los sitios de Google Maps. Confianza alta si el sitio coincide con el GPX o si su
 * longitud es la que quedó en la hoja cuando la fórmula antigua copió la longitud en LatitudFin.
 */
function placeFixes(s, r, gps, cause) {
  const out = [];
  if (!r) return out;
  const plausible = (p) => p && dist(s.start, p) < 80 && dist(s.start, p) > 0.05;
  if (!s.end && r.outPt && r.inLink !== r.outLink && plausible(r.outPt)) {
    const lonMatch = cause === 'latlon' && r.endLon != null && Math.abs(r.outPt[1] - r.endLon) < 0.002;
    const gpxMatch = gps && !gps.loop && dist(r.outPt, gps.b) <= TOL;
    out.push({ k: 'endPlace', l: `Desembarque = sitio de Google Maps «${r.outName || 'Fin'}»`, conf: lonMatch || gpxMatch ? 'alta' : 'media', end: pt(r.outPt),
      why: lonMatch ? 'su longitud es la que quedó en LatitudFin/LongitudFin' : gpxMatch ? 'coincide con el final del GPX' : 'sitio cercano al desembarque: comprobar en el mapa' });
  }
  if (gps && dist(s.start, gps.a) > TOL && r.inPt && dist(r.inPt, gps.a) <= TOL) {
    out.push({ k: 'startPlace', l: `Embarque = sitio de Google Maps «${r.inName || 'Inicio'}»`, conf: 'media', start: pt(r.inPt), why: 'el sitio coincide con el principio del GPX' });
  }
  return out;
}
const PLACE_FAR = 3; // km: un sitio de Inicio/Fin más lejos que esto de su coordenada merece una revisión

export async function buildAudit(sections, { dataDir = path.join(ROOT, 'public', 'data'), cacheFile = path.join(ROOT, 'data-cache', 'tracks.json'), raw = {}, gradStats = null, cols = null, gaugeSuggest = null, extra = null, fixed = [] } = {}) {
  const cache = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, 'utf8')) : {};
  const missing = [];
  const issues = [];
  /** Lista única para /admin/trazados/: cada tramo con problema, su causa y soluciones propuestas. */
  const review = [];
  // Fichas que comparten el mismo GPX: el track es más largo que cada tramo.
  const useOf = new Map();
  for (const s of sections) { const k = gpxKey(s); if (k) useOf.set(k, (useOf.get(k) || 0) + 1); }
  const counts = { total: sections.length, verified: 0, track: 0, gps: 0, osm: 0, missing: 0, coherent: 0, issues: 0, loops: 0, endFromGpx: 0, slalom: 0, alts: 0 };
  for (const s of sections) {
    if (s.verified) counts.verified++;
    if (s.slalom) counts.slalom++;
    const base = { split: s.split || null, gpxFrom: s.gpxId ? 'drive' : /\/api\/gpx\//.test(s.links?.gpx || '') ? 'wikiloc' : null, id: s.id, r: s.river, s: s.section, page: s.page || null, row: s.source?.row || null, w: s.wikilocId || null, v: s.verified ? 1 : 0, start: s.start, end: s.end || null };
    const tf = path.join(dataDir, 'tracks', `${s.id}.json`);
    if (!s.track || !existsSync(tf)) {
      counts.missing++;
      const c = cache[s.id];
      let why;
      if (s.slalom) why = 'campo de slalom (se rema en circuito)';
      else if (s.kind !== 'river') why = 'lago o mar sin GPX';
      else if (!s.end) why = 'sin coordenada de fin';
      else if (c && c.status === 'fail') why = /GPX/.test(c.error || '') ? `GPX con problemas: ${c.error}` : `OpenStreetMap no encuentra el cauce: ${c.error}`;
      else if (dist(s.start, s.end) > 60) why = 'inicio y fin a más de 60 km';
      else why = 'pendiente de calcular por OpenStreetMap';
      missing.push({ ...base, why, km: s.km || null });
      const cause = endCause(s, raw[s.id]);
      const fixes = [];
      if (cause === 'latlon' || cause === 'copia' || cause === 'vacio' || cause === 'lejos' || cause === 'cerca' || cause === 'roto') {
        const r = raw[s.id];
        if (r && r.endLat != null && r.endLon != null && Math.abs(r.endLat) <= 180 && Math.abs(r.endLon) <= 90 && Math.abs(r.endLon) > 0 && dist(s.start, [r.endLon, r.endLat]) < 80 && dist(s.start, [r.endLon, r.endLat]) > 0.05) {
          fixes.push({ k: 'swapEnd', l: 'Intercambiar latitud y longitud del desembarque', conf: 'media', end: pt([r.endLon, r.endLat]) });
        }
      }
      fixes.unshift(...placeFixes(s, raw[s.id], null, cause));
      if (s.kind === 'river' && !s.slalom && (cause || why !== 'pendiente de calcular por OpenStreetMap')) {
        review.push({ ...base, kind: cause ? 'sinFin' : 'sinTrazado', cause, why, km: s.km || null, endRaw: raw[s.id] ? [raw[s.id].endLat, raw[s.id].endLon] : null, gps: null, places: places(s, raw[s.id]), fixes });
      }
      continue;
    }
    counts.track++;
    const t = JSON.parse(await readFile(tf, 'utf8'));
    if (t.source !== 'GPX') { counts.osm++; continue; }
    counts.gps++;
    const a = t.coords[0], b = t.coords[t.coords.length - 1];
    const lm = raw[s.id]?.loopSheet; // columna «Circular» de la hoja (s/n); si está vacía, se detecta
    const loop = lm === 's' ? true : lm === 'n' ? false : dist(a, b) < 0.3;
    if (loop) { counts.loops++; }
    if (fixed.includes(s.id)) { counts.coherent++; continue; } // coordenadas-fijas.json: manda la hoja, ya decidido
    const ds = dist(s.start, a);
    const de = s.end ? dist(s.end, b) : null;
    const rs = dist(s.start, b);
    const re = s.end ? dist(s.end, a) : null;
    const prop = { gpxStart: pt(a), gpxEnd: pt(b) };
    let kind = null, msg = null;
    // Circular: el GPX suele empezar donde se deja el coche. Si el embarque está en el recorrido, está bien.
    const startOn = loop && project(t.coords, s.start).d <= ON_RIVER;
    if (loop) {
      if (ds > TOL && !startOn) { kind = 'inicio'; msg = `ruta circular: el embarque está a ${r1(ds)} km del GPX`; }
    } else if (!s.end) {
      counts.endFromGpx++;
      kind = ds > TOL && rs > TOL ? 'inicio+sinfin' : 'sinfin';
      msg = kind === 'sinfin' ? 'sin coordenada de fin: el GPX propone el desembarque' : `sin coordenada de fin y embarque a ${r1(Math.min(ds, rs))} km del GPX`;
    } else if (ds <= TOL && de <= TOL) {
      counts.coherent++;
    } else if (rs <= TOL && re <= TOL) {
      kind = 'invertido'; msg = 'embarque y desembarque invertidos respecto al GPX';
    } else if (ds > TOL && de > TOL) {
      kind = 'ambos'; msg = `embarque a ${r1(ds)} km y desembarque a ${r1(de)} km del GPX`;
    } else if (ds > TOL) {
      kind = 'inicio'; msg = `embarque a ${r1(ds)} km del principio del GPX`;
    } else {
      kind = 'fin'; msg = `desembarque a ${r1(de)} km del final del GPX`;
    }
    if (s.slalom && kind && !/inicio|ambos|invertido/.test(kind)) kind = null; // slalom: el desembarque no importa
    if (kind) { counts.issues++; issues.push({ ...base, kind, msg, ds: r1(ds), de: de == null ? null : r1(de), loop: loop ? 1 : 0, ...prop }); }

    // Revisión con soluciones propuestas.
    const cause = endCause(s, raw[s.id]);
    const r0 = raw[s.id];
    const low = loop ? lowest(t) : null;
    const fixes = [];
    const lonOk = cause === 'latlon' && r0 && Math.abs(r0.endLon - b[1]) < 0.02;
    if (!loop) {
      if (!s.end && ds <= TOL) fixes.push({ k: 'endGpx', l: 'Desembarque = final del GPX', conf: lonOk || cause !== 'latlon' ? 'alta' : 'media', end: pt(b), why: lonOk ? 'la longitud de la hoja coincide con el final del GPX' : null });
      else if (!s.end) fixes.push({ k: 'endGpx', l: 'Desembarque = final del GPX', conf: 'baja', end: pt(b), why: 'el GPX tampoco empieza en el embarque' });
      if (kind === 'invertido') fixes.push({ k: 'invert', l: 'Intercambiar embarque y desembarque', conf: 'alta', start: s.end, end: s.start });
      if (s.end && de > TOL) fixes.push({ k: 'endGpx', l: 'Desembarque = final del GPX', conf: ds <= TOL ? 'media' : 'baja', end: pt(b) });
      if (ds > TOL && kind !== 'invertido') fixes.push({ k: 'startGpx', l: 'Embarque = principio del GPX', conf: s.end && de <= TOL ? 'media' : 'baja', start: pt(a) });
      if (s.end && ds > TOL && de > TOL && kind !== 'invertido') fixes.push({ k: 'bothGpx', l: 'Embarque y desembarque = los del GPX', conf: 'baja', start: pt(a), end: pt(b) });
    } else {
      if (ds > TOL && !startOn) fixes.push({ k: 'startGpx', l: 'Embarque = principio del GPX (ruta circular)', conf: 'media', start: pt(a) });
      if (!s.end && low) fixes.push({ k: 'endLow', l: `Desembarque = punto más bajo del GPX (${Math.round(low.ele)} m)`, conf: 'media', end: low.p, why: 'en una ruta circular el río suele acabar en el punto más bajo' });
    }
    if (ds > TOL && dist(swap(s.start), a) <= TOL) fixes.unshift({ k: 'swapStart', l: 'Intercambiar latitud y longitud del embarque', conf: 'alta', start: swap(s.start) });
    for (const f of placeFixes(s, r0, { a, b, loop }, cause)) (f.conf === 'alta' ? fixes.unshift(f) : fixes.push(f));
    // 124 · Puntos de la hoja que están en el recorrido pero no en sus extremos: alternativos.
    const shared = useOf.get(gpxKey(s)) || 1;
    const alt = altFix(s, t.coords, r0, { shared, loop });
    if (alt) {
      counts.alts++;
      const RANK = { alta: 0, media: 1, baja: 2 };
      const i = fixes.findIndex((f) => RANK[f.conf] >= RANK[alt.conf]);
      fixes.splice(i < 0 ? fixes.length : i, 0, alt);
    }
    const pl = places(s, r0);
    // Un sitio lejos de su coordenada ya no es un aviso si está guardado como punto alternativo.
    const isAlt = (p) => p && (s.points || []).some((q) => (q.src === 'hoja' || q.src === 'auto') && q.lat != null && distKm([q.lat, q.lon], p) < 0.15);
    const placeFar = pl && !pl.same && (((pl.in?.d ?? 0) > PLACE_FAR && !isAlt(pl.in?.p)) || ((pl.out?.d ?? 0) > PLACE_FAR && !isAlt(pl.out?.p)));
    if (s.slalom && !kind) continue; // slalom: sin revisión de desembarque
    if (kind || fixes.length || (loop && !s.end) || placeFar) {
      review.push({ ...base, kind: kind ? (loop ? 'circular' : kind) : loop ? 'circular' : !s.end ? 'sinFin' : alt && !placeFar ? 'alternativo' : 'lugar', msg, cause, km: s.km || null, ...(shared > 1 ? { shared } : {}), ...(startOn ? { startOn: 1 } : {}), ds: r1(ds), de: de == null ? null : r1(de), loop: loop ? 1 : 0,
        endRaw: r0 ? [r0.endLat, r0.endLon] : null, gps: { a: pt(a), b: pt(b), km: t.km ?? null, low: low ? { p: low.p, ele: Math.round(low.ele), at: Math.round((low.i / low.n) * 100) } : null }, places: pl, fixes });
    }
  }
  const order = (x) => (x.v ? 0 : 1);
  missing.sort((x, y) => order(x) - order(y) || x.why.localeCompare(y.why) || x.r.localeCompare(y.r, 'es'));
  issues.sort((x, y) => order(x) - order(y) || Math.max(y.ds || 0, y.de || 0) - Math.max(x.ds || 0, x.de || 0));
  // Pendientes que no encajan con la clase o con RiverApp (no son de coordenadas, pero se revisan igual).
  if (gradStats) {
    const byId = new Map(sections.map((s) => [s.id, s]));
    for (const o of gradientOutliers(sections, gradStats)) {
      if (review.some((x) => x.id === o.id)) continue;
      const s = byId.get(o.id);
      review.push({ id: s.id, r: s.river, s: s.section, v: s.verified ? 1 : 0, row: s.source?.row || null, page: s.page || null, w: s.wikilocId || null,
        start: s.start, end: s.end, kind: 'pendiente', msg: o.why.join(' · '), cause: null, loop: s.track?.loop ? 1 : 0, gps: null, fixes: [] });
    }
  }
  review.sort((x, y) => order(x) - order(y) || (y.fixes[0]?.conf === 'alta') - (x.fixes[0]?.conf === 'alta') || x.r.localeCompare(y.r, 'es'));
  counts.review = review.length;
  const gauges = gaugeSummary(sections);
  if (gaugeSuggest) gauges.suggest = gaugeSuggest; // estaciones propuestas (Hub'Eau, Francia)
  const out = { tolKm: TOL, counts, cols, missing, issues, review, gauges, ...(extra || {}) };
  await writeFile(path.join(dataDir, 'auditoria.json'), JSON.stringify(out) + '\n');
  return counts;
}

/**
 * Sin leer la hoja también se calculan trazados: se apuntan en la auditoría guardada los tramos que lo han ganado o perdido desde
 * entonces, y lo demás se queda como estaba. Si no, el panel seguía dando por pendientes tramos que ya lo tenían. → ¿ha cambiado?
 */
export async function refreshTrackAudit(sections, { dataDir = path.join(ROOT, 'public', 'data') } = {}) {
  const file = path.join(dataDir, 'auditoria.json'), before = await readFile(file, 'utf8'), a = JSON.parse(before);
  const has = new Set();
  let gps = 0;
  for (const s of sections) {
    const tf = path.join(dataDir, 'tracks', `${s.id}.json`);
    if (!s.track || !existsSync(tf)) continue;
    has.add(s.id);
    if (JSON.parse(await readFile(tf, 'utf8')).source === 'GPX') gps++;
  }
  Object.assign(a.counts, { total: sections.length, track: has.size, gps, osm: has.size - gps, missing: sections.length - has.size });
  a.missing = a.missing.filter((x) => !has.has(x.id));
  a.review = a.review.filter((x) => x.kind !== 'sinTrazado' || !has.has(x.id));
  a.counts.review = a.review.length;
  const after = JSON.stringify(a) + '\n';
  if (after === before) return false;
  await writeFile(file, after);
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = path.join(ROOT, 'public', 'data', 'sections');
  const sections = [];
  for (const f of (await readdir(dir)).sort()) if (f.endsWith('.json')) sections.push(JSON.parse(await readFile(path.join(dir, f), 'utf8')));
  console.log(await buildAudit(sections));
}
