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
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = 6371;
const rad = (x) => (x * Math.PI) / 180;
const dist = (a, b) => { const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const TOL = 1.5; // km
const r1 = (x) => Math.round(x * 10) / 10;
const pt = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];

export async function buildAudit(sections, { dataDir = path.join(ROOT, 'public', 'data'), cacheFile = path.join(ROOT, 'data-cache', 'tracks.json') } = {}) {
  const cache = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, 'utf8')) : {};
  const missing = [];
  const issues = [];
  const counts = { total: sections.length, verified: 0, track: 0, gps: 0, osm: 0, missing: 0, coherent: 0, issues: 0, loops: 0, endFromGpx: 0 };
  for (const s of sections) {
    if (s.verified) counts.verified++;
    const base = { id: s.id, r: s.river, s: s.section, page: s.page || null, row: s.source?.row || null, w: s.wikilocId || null, v: s.verified ? 1 : 0, start: s.start, end: s.end || null };
    const tf = path.join(dataDir, 'tracks', `${s.id}.json`);
    if (!s.track || !existsSync(tf)) {
      counts.missing++;
      const c = cache[s.id];
      let why;
      if (s.kind !== 'river') why = 'lago o mar sin GPX';
      else if (!s.end) why = 'sin coordenada de fin';
      else if (c && c.status === 'fail') why = /GPX/.test(c.error || '') ? `GPX con problemas: ${c.error}` : `OpenStreetMap no encuentra el cauce: ${c.error}`;
      else if (dist(s.start, s.end) > 60) why = 'inicio y fin a más de 60 km';
      else why = 'pendiente de calcular por OpenStreetMap';
      missing.push({ ...base, why, km: s.km || null });
      continue;
    }
    counts.track++;
    const t = JSON.parse(await readFile(tf, 'utf8'));
    if (t.source !== 'GPX') { counts.osm++; continue; }
    counts.gps++;
    const a = t.coords[0], b = t.coords[t.coords.length - 1];
    const loop = dist(a, b) < 0.3;
    if (loop) { counts.loops++; }
    const ds = dist(s.start, a);
    const de = s.end ? dist(s.end, b) : null;
    const rs = dist(s.start, b);
    const re = s.end ? dist(s.end, a) : null;
    const prop = { gpxStart: pt(a), gpxEnd: pt(b) };
    let kind = null, msg = null;
    if (loop) {
      if (ds > TOL) { kind = 'inicio'; msg = `ruta circular: el embarque está a ${r1(ds)} km del GPX`; }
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
    if (kind) { counts.issues++; issues.push({ ...base, kind, msg, ds: r1(ds), de: de == null ? null : r1(de), loop: loop ? 1 : 0, ...prop }); }
  }
  const order = (x) => (x.v ? 0 : 1);
  missing.sort((x, y) => order(x) - order(y) || x.why.localeCompare(y.why) || x.r.localeCompare(y.r, 'es'));
  issues.sort((x, y) => order(x) - order(y) || Math.max(y.ds || 0, y.de || 0) - Math.max(x.ds || 0, x.de || 0));
  const out = { tolKm: TOL, counts, missing, issues };
  await writeFile(path.join(dataDir, 'auditoria.json'), JSON.stringify(out) + '\n');
  return counts;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = path.join(ROOT, 'public', 'data', 'sections');
  const sections = [];
  for (const f of (await readdir(dir)).sort()) if (f.endsWith('.json')) sections.push(JSON.parse(await readFile(path.join(dir, f), 'utf8')));
  console.log(await buildAudit(sections));
}
