/**
 * 123 · Coordenadas que se corrigen solas en la sincronización (criterio de Sergi, 22/12: «si hay GPX manda
 * el GPX» y los puntos de otras fuentes pasan a ser embarques o desembarques alternativos).
 *
 * No escribe en la hoja: corrige lo que se publica. Dos pasos:
 *  1. autoRows: filas sin embarque válido (hasta ahora se descartaban). Por orden: la misma ruta de Wikiloc y los
 *     mismos km que otra fila → es el mismo tramo; otra fila del mismo tramo; el GPX; los sitios de Inicio/Fin.
 *  2. autoEnds: tramos con GPX cuyos extremos no son los de la hoja → mandan los del GPX, y los puntos de la hoja
 *     y de Google Maps que están en el recorrido quedan como alternativos (con PK, en la tabla y en el perfil).
 *
 * El GPX no manda si no es claramente el de ese tramo: compartido por varios tramos, circular o con aproximación
 * a pie, grabado aguas arriba o con km muy distintos de los de la hoja. Esos casos siguen en /admin/trazados/.
 * Excepciones a mano: scripts/coordenadas-fijas.json → «hojaManda»: [ids].
 */
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { descentKey } from './section-pages.mjs';
import { distKm, project } from './points.mjs';
import { ON_RIVER, AT_END, SAME, gpxKey } from './alt-points.mjs';
import { point, num, wikilocId } from './sheet-issues.mjs';
import { isSlalom } from './slalom.mjs';
import { gpsSplit } from './track-split.mjs';

export const KM_TOL = 0.35;  // diferencia máxima entre los km de la hoja y los del GPX
const LOOP = 0.3;            // km entre principio y final: ruta circular
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const r6 = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];
const okEnd = (a, b) => !!(a && b && distKm(a, b) >= 0.05 && distKm(a, b) <= 80);
const split = (x) => { const [r, ...t] = String(x).split('|'); return descentKey(r, t.join('|')); };
const kmFit = (a, b, tol) => !(a > 0) || !(b > 0) || Math.abs(a - b) / a <= tol;

/** Datos de cada fila que necesitan los dos usos: clave del tramo, coordenadas y GPX. */
function scan(rows, rules) {
  const col = new Map(rows[0].map((h, i) => [clean(h), i]).reverse());
  const alias = new Map(Object.entries(rules.unir || {}).map(([a, b]) => [split(a), split(b)]));
  const list = rows.slice(1).map((r, i) => {
    const g = (n) => clean(r[col.get(n)]);
    const own = descentKey(g('Río'), g('Tramo'));
    const start = point(g('Latitud_inicio'), g('Longitud_inicio')), end = point(g('LatitudFin'), g('LongitudFin'));
    const drive = (g('GPX').match(/drive\.google\.com\/file\/d\/([\w-]{20,})/) || [])[1];
    const stored = (g('GPX').match(/\/api\/gpx\/(p?\d+)\.gpx/) || [])[1];
    const w = stored || wikilocId(g('wikiloc_id'), g('wikilocUrl'));
    return { row: i + 2, g, river: g('Río'), named: !!g('Tramo'), own, key: alias.get(own) || own, start, end: start && end && end[0] !== end[1] && okEnd(start, end) ? end : null,
      gpx: drive ? `drive:${drive}` : w ? `wl:${w}` : null, km: num(g('km')) };
  }).filter((x) => x.river && x.named && !/^(totales?|(19|20)\d[\dX])$/i.test(x.river) && !/^totales?$/i.test(x.g('Tramo')));
  return { col, list };
}

/** GPX que hacen falta para autoRows (filas sin embarque válido). */
export const neededGpx = (rows, rules = {}) => [...new Set(scan(rows, rules).list.filter((x) => !x.start && x.gpx).map((x) => x.gpx))];

/**
 * @param gpx   { 'wl:<id>' | 'drive:<id>': [[lat, lon, ele?]…] }
 * @param links { enlace de Google Maps: [lat, lon] | null }
 * @returns { rows (copia con las coordenadas puestas), fixes: Map fila → { start, end, src, srcEnd, from? }, alias: Map clave → clave }
 */
export function autoRows(rows, { links = {}, gpx = {}, rules = {}, fixed = [] } = {}) {
  const { col, list } = scan(rows, rules);
  const fixes = new Map(), alias = new Map(), keep = new Set(fixed);
  const byKey = new Map(), byGpx = new Map();
  for (const x of list) {
    byKey.set(x.key, [...(byKey.get(x.key) || []), x]);
    if (x.gpx) byGpx.set(x.gpx, [...(byGpx.get(x.gpx) || []), x]);
  }
  for (const x of list) {
    if (x.start || keep.has(x.g('id'))) continue;
    const inPt = links[x.g('__inicioLink')] || null, outPt = links[x.g('__finLink')] || null;
    const same = byGpx.get(x.gpx) || [];
    let f = null;
    let twin = byKey.get(x.key).find((y) => y.start);
    if (!twin && x.gpx) {
      twin = same.find((y) => y.start && y.key !== x.key && descentKey(y.river, '') === descentKey(x.river, '') && x.km > 0 && y.km > 0 && kmFit(y.km, x.km, 0.1));
      if (twin) alias.set(x.key, twin.key);
    }
    if (twin) f = { start: twin.start, end: twin.end, src: 'fila', srcEnd: twin.end ? 'fila' : null, from: twin.row };
    const t = gpx[x.gpx];
    if (!f && t?.length > 1 && same.every((y) => y.key === x.key)) {
      let len = 0;
      for (let i = 1; i < t.length; i++) len += distKm(t[i - 1], t[i]);
      const a = t[0], b = t[t.length - 1], loop = distKm(a, b) < LOOP;
      const up = a[2] != null && b[2] != null && b[2] - a[2] > 5;
      if (!up && kmFit(x.km, len, KM_TOL)) {
        const low = loop && okEnd(a, outPt) ? outPt : null;
        f = { start: r6(a), end: loop ? low : r6(b), src: 'gpx', srcEnd: loop ? (low ? 'sitio' : null) : 'gpx' };
      }
    }
    if (!f && inPt) f = { start: inPt, end: okEnd(inPt, outPt) ? outPt : null, src: 'sitio', srcEnd: okEnd(inPt, outPt) ? 'sitio' : null };
    if (!f) continue;
    // Estaba a Map = 0 porque no tenía coordenadas: si la hemos bajado o tiene artículo publicado y se sabe la
    // dificultad, sale en el mapa. El resto queda como ficha sin verificar.
    const graded = ['river_class', 'Categoría', 'Dificultad', 'RiverApp Class', 'Eaux Vives level', 'Rivermap Level'].some((n) => /\b(VI|IV|V|I{1,3})\b/.test(x.g(n).replace(/\(.*?\)/g, ' ')));
    if (f.src !== 'fila' && x.g('Map') !== '1' && graded && (num(x.g('#')) > 0 || x.g('Publish').toLowerCase() === 's')) f.show = true;
    fixes.set(x.row, f);
  }
  const out = rows.map((r, i) => {
    const f = fixes.get(i + 1);
    // Con otra fila del mismo tramo no hace falta otra ficha: el descenso ya cuenta en la suya (mergeRepeats).
    if (!f || f.src === 'fila') return r;
    const q = [...r];
    const put = (n, v) => { const c = col.get(n); while (q.length <= c) q.push(''); q[c] = v; };
    put('Latitud_inicio', String(f.start[0])); put('Longitud_inicio', String(f.start[1]));
    put('LatitudFin', f.end ? String(f.end[0]) : ''); put('LongitudFin', f.end ? String(f.end[1]) : '');
    if (f.show) put('Map', '1');
    return q;
  });
  return { rows: out, fixes, alias };
}

/** Por qué el GPX no manda en un tramo (o null si manda). */
export function gpxDoubt(s, t, { shared = 1, circular = false } = {}) {
  const c = t?.coords;
  if (!(c?.length > 1) || t.source !== 'GPX') return 'sin GPX';
  if (s.kind !== 'river') return 'lago o mar';
  const loop = distKm(c[0], c[c.length - 1]) < LOOP;
  if (s.slalom || isSlalom({ ...s, track: { loop } })) return 'campo de slalom';
  if (shared > 1) return 'GPX compartido por varios tramos';
  if (loop || circular) return 'ruta circular'; // `circular`: columna «Circular» = s, aunque el GPX no cierre del todo
  if (gpsSplit({ ...s, track: { ...(s.track || {}), loop: false } }, t)) return 'con aproximación a pie';
  const e = t.ele;
  if (e && e[0] != null && e[e.length - 1] != null && e[e.length - 1] - e[0] > 5) return 'grabado aguas arriba';
  if (!kmFit(s.km, t.km, KM_TOL)) return `el GPX tiene ${t.km} km y la hoja ${s.km}`;
  return null;
}

/** El GPX manda en s.start y s.end; los demás puntos del recorrido, a s.autoAlts. Devuelve lo cambiado o null. */
export function gpxRules(s, t, raw = null, opt = {}) {
  if (gpxDoubt(s, t, opt)) return null;
  const c = t.coords, A = r6(c[0]), B = r6(c[c.length - 1]), alts = [];
  const add = (type, p, name) => {
    if (!p || distKm(p, A) <= AT_END || distKm(p, B) <= AT_END) return;
    const pr = project(c, p);
    // Un desembarque casi al principio o un embarque casi al final es una coordenada equivocada, no otro acceso.
    if (pr.d > ON_RIVER || (type === 'takeout' ? pr.pk / pr.len < 0.3 : pr.pk / pr.len > 0.7)) return;
    if (!alts.some((q) => q.type === type && distKm(q.p, p) <= SAME)) alts.push({ type, name: name || null, p: r6(p) });
  };
  const J = raw?.inPt || null, K = raw?.outPt && raw.inLink !== raw.outLink ? raw.outPt : null;
  add('putin', J, raw?.inName); add('takeout', K, raw?.outName);
  add('putin', s.start, !J ? s.putIn : null); add('takeout', s.end, !K ? s.takeOut : null);
  const start = distKm(s.start, A) > AT_END, end = !s.end || distKm(s.end, B) > AT_END;
  if (!start && !end && !alts.length) return null;
  if (start) s.start = A;
  if (end) s.end = B;
  if (alts.length) s.autoAlts = alts;
  s.auto = { ...(s.auto || {}), ...(start ? { start: 'gpx' } : {}), ...(end ? { end: 'gpx' } : {}) };
  return { start, end, alts: alts.length };
}

/** Sin desembarque en la hoja: vale el sitio de Google Maps de «Fin» si es plausible. Devuelve cuántos ha rellenado. */
export function placeEnds(sections, { raw = {}, fixed = [] } = {}) {
  const keep = new Set(fixed);
  let n = 0;
  for (const s of sections) {
    const K = raw[s.id]?.outPt;
    if (keep.has(s.id) || !s.start || s.end || s.kind !== 'river' || isSlalom(s) || !K || raw[s.id].inLink === raw[s.id].outLink || !okEnd(s.start, K)) continue;
    s.end = r6(K); s.auto = { ...(s.auto || {}), end: 'sitio' }; n++;
  }
  return n;
}

/** Aplica gpxRules a todos los tramos con track y, sin GPX, rellena el desembarque con el sitio de «Fin». */
export async function autoEnds(sections, { tracksDir, raw = {}, fixed = [], log = console.log } = {}) {
  const use = new Map(), keep = new Set(fixed);
  const key = (s) => (s.wikilocGpxKey && !s.publicGpx && !s.gpxId ? `wl:${s.wikilocGpxKey}` : gpxKey(s));
  for (const s of sections) { const k = key(s); if (k) use.set(k, (use.get(k) || 0) + 1); }
  const n = { start: 0, end: 0, alts: 0, place: 0, km: 0 };
  for (const s of sections) {
    if (keep.has(s.id) || !s.start) continue;
    const f = path.join(tracksDir, `${s.id}.json`);
    const t = existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null;
    const opt = { shared: use.get(key(s)) || 1, circular: raw[s.id]?.loopSheet === 's' };
    const r = gpxRules(s, t, raw[s.id], opt);
    if (r) { n.start += r.start ? 1 : 0; n.end += r.end ? 1 : 0; n.alts += r.alts; }
    if (!(s.km > 0) && t?.km > 0 && !gpxDoubt(s, t, opt)) { s.km = Math.round(t.km * 10) / 10; s.auto = { ...(s.auto || {}), km: 'gpx' }; n.km++; }
  }
  n.place = placeEnds(sections, { raw, fixed });
  log(`Coordenadas automáticas: el GPX manda en ${n.start} embarques y ${n.end} desembarques; ${n.alts} puntos alternativos; ${n.place} desembarques del sitio de «Fin»; ${n.km} distancias.`);
  return n;
}
