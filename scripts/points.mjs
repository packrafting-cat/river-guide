/**
 * 52 · Rápidos, peligros y puntos de interés con su punto kilométrico (PK).
 *
 * Dos fuentes:
 *  - Waypoints (<wpt>) de los GPX del descenso: los de Wikiloc guardados en /api/gpx/<id>.gpx y los de
 *    Google Drive (columna «GPX»). El tipo se deduce del nombre (rápido, sifón, presa, porteo…).
 *  - Pestaña «Puntos» de la hoja (una fila por punto): Tramo (id) · Tipo · Nombre · Grado · Lat · Lon ·
 *    PK · Descripción · Publicar. Manda sobre el waypoint del GPX que esté a menos de 80 m.
 * El PK se calcula proyectando el punto sobre el track del tramo (public/data/tracks/<id>.json) y
 * escalando a los km del track original. Los waypoints a más de 400 m del recorrido se descartan.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const UA = 'PackraftingCat-RiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)';
const R = 6371.0088;
const rad = (d) => (d * Math.PI) / 180;
export function distKm(a, b) {
  const dla = rad(b[0] - a[0]), dlo = rad(b[1] - a[1]);
  const h = Math.sin(dla / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dlo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Tipos (código → etiqueta): el orden de las reglas importa (un «sifón bajo el puente» es un peligro).
export const POINT_TYPES = {
  hazard: 'Peligro', rapid: 'Rápido', weir: 'Presa / azud', portage: 'Porteo', putin: 'Embarque alternativo',
  takeout: 'Desembarque alternativo', escape: 'Escape', bridge: 'Puente', water: 'Agua potable', camp: 'Acampada', info: 'Interés',
};
const RULES = [
  ['hazard', /peligr|danger|sif[oó]n|s[iy]phon|[aá]rbol|arbre|tree|strainer|rebufo|rulo|drossage|undercut|cuidado|atenci[oó]n|warning|caution|⚠|☠|hierros?|ferralla|cable|rebuf/i],
  ['portage', /porte[oa]|portage|porteig|portejar|carry|walk ?around|rodear/i],
  ['weir', /presa|azud|assut|resclosa|weir|barrage|\bdam\b|pesquera|central|chute d.eau artificielle/i],
  ['rapid', /r[aá]pid|rapide|rabion|ressaut|seuil|\bdrop\b|cascad|salto|chute|tobog[aá]n|cach[oó]n|\bclase\b|\bclass\b|\bola\b|wave|hole/i],
  ['putin', /embarque|embarcament|put.?in|embarquement|einstieg|\binicio\b|\bstart\b/i],
  ['takeout', /desembarc|take.?out|d[eé]barquement|sortida|ausstieg|\bfinal\b|\bfin\b|\bend\b/i],
  ['escape', /escape|salida de emergencia|sortie|exit|evacuaci/i],
  ['bridge', /puente|\bpont\b|bridge|pasarela|br[uü]cke/i],
  ['water', /fuente|\bfont\b|agua potable|source|spring|water point/i],
  ['camp', /camping|vivac|bivou?ac|acampada|acampar|camp\b|refugio|refuge/i],
];
const SHEET_TYPE = (t) => {
  const n = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!n) return null;
  for (const [k, v] of Object.entries(POINT_TYPES)) if (n === v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() || n === k) return k;
  for (const [k, re] of RULES) if (re.test(n)) return k;
  return 'info';
};
export function classify(name, sym = '') {
  const t = `${name} ${sym}`;
  for (const [k, re] of RULES) if (re.test(t)) return k;
  return gradeIn(name) ? 'rapid' : 'info';
}
const RN = '(?:VI|IV|V|III|II|I)[+-]?(?:\\s*[-/]\\s*(?:VI|IV|V|III|II|I)[+-]?)?';
const gradeIn = (t) => {
  const s = String(t);
  return (s.match(new RegExp(`(?:clase|class|grado|grade|cl\\.)\\s*(${RN})(?![A-Za-z])`, 'i')) || [])[1]
    || (s.match(new RegExp(`(?:^|[\\s(])((?:VI|IV|V|III|II)[+-]?(?:\\s*[-/]\\s*(?:VI|IV|V|III|II|I)[+-]?)?)(?=$|[\\s),.])`)) || [])[1] || null;
};

const unx = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
const JUNK = /^(foto|photo|picture|imagen|image|img|wpt|waypoint|punto|point|pt|wp|\d+|[a-z]?\d+)$/i;

/** Waypoints de un GPX (texto): [{ lat, lon, name, desc, sym }]. */
export function parseWpts(t) {
  const out = [];
  for (const m of String(t).matchAll(/<wpt\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/wpt>)/g)) {
    const lat = Number((m[1].match(/lat\s*=\s*["']([^"']+)/) || [])[1]);
    const lon = Number((m[1].match(/lon\s*=\s*["']([^"']+)/) || [])[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const body = m[2] || '';
    const tag = (n) => unx((body.match(new RegExp(`<${n}>([\\s\\S]*?)<\\/${n}>`)) || [])[1]);
    const name = tag('name').slice(0, 90);
    let desc = tag('desc') || tag('cmt');
    if (desc === name) desc = '';
    out.push({ lat: +lat.toFixed(5), lon: +lon.toFixed(5), name, desc: desc.slice(0, 280), sym: tag('sym') || tag('type') });
  }
  return out;
}

/** Proyección de p sobre la polilínea: { pk (km a lo largo), d (km al recorrido) }. */
export function project(coords, p) {
  let acc = 0, best = { pk: 0, d: Infinity };
  const kx = Math.cos(rad(p[0])) * 111.32, ky = 110.574;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    const seg = distKm(a, b);
    const ax = a[1] * kx, ay = a[0] * ky, bx = b[1] * kx, by = b[0] * ky, px = p[1] * kx, py = p[0] * ky;
    const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
    const u = L2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / L2)) : 0;
    const d = Math.hypot(ax + u * vx - px, ay + u * vy - py);
    if (d < best.d) best = { pk: acc + u * seg, d };
    acc += seg;
  }
  return { ...best, len: acc };
}

const YES = /^(s|si|sí|y|yes|1|x|true)$/i;
const NO = /^(n|no|0|false)$/i;
const numIn = (v) => { const n = Number(String(v ?? '').replace(',', '.').trim()); return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };

/** Filas de la pestaña «Puntos» → Map id del tramo → puntos. */
function sheetPoints(rows, sectionsById, byName) {
  const map = new Map();
  if (!rows?.length) return map;
  for (const r of rows) {
    if (NO.test(r.Publicar || '')) continue;
    const raw = String(r['Tramo (id)'] || r.Tramo || '').trim();
    const id = sectionsById.has(raw) ? raw : byName.get(raw.toLowerCase()) || null;
    if (!id) continue;
    const lat = numIn(r.Lat ?? r.Latitud), lon = numIn(r.Lon ?? r.Longitud);
    const name = String(r.Nombre || '').trim();
    if (!name && lat == null) continue;
    const p = {
      type: SHEET_TYPE(r.Tipo) || classify(name), name: name || null, grade: String(r.Grado || '').trim() || null,
      lat: lat != null && lon != null ? +lat.toFixed(5) : null, lon: lat != null && lon != null ? +lon.toFixed(5) : null,
      pk: numIn(r.PK), desc: String(r['Descripción'] || r.Descripcion || '').trim().slice(0, 400) || null, src: 'hoja',
    };
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(p);
  }
  return map;
}

/**
 * Añade s.points a cada tramo. Devuelve un resumen para el log.
 * `gpxBase`: web con /api/gpx (Wikiloc). Los GPX se descargan solo cuando cambian (caché en `cacheFile`).
 */
export async function applyPoints(sections, { tracksDir, trackKm, cacheFile, gpxBase, sheetRows = null, log = console.log, budgetMin = 4 } = {}) {
  const cache = existsSync(cacheFile) ? JSON.parse(await readFile(cacheFile, 'utf8')) : {};
  const byId = new Map(sections.map((s) => [s.id, s]));
  const byName = new Map(sections.map((s) => [`${s.river} - ${s.section}`.toLowerCase(), s.id]));
  for (const s of sections) byName.set(`${s.river} · ${s.section}`.toLowerCase(), s.id);
  const fromSheet = sheetRows ? sheetPoints(sheetRows, byId, byName) : null;
  const t0 = Date.now();
  let fetched = 0, failed = 0, withPts = 0, nGpx = 0, nSheet = 0;
  const keep = new Set();

  // 1) Waypoints de los GPX (con caché por versión del GPX).
  const jobs = [];
  for (const s of sections) {
    const key = s.publicGpx ? `public:${s.publicGpx}` : s.gpxId ? `drive:${s.gpxId}` : s.wikilocGpxKey ? `wl:${s.wikilocGpxKey}` : null;
    if (!key) continue;
    keep.add(key);
    const ver = s.publicGpx || s.gpxId || s.wlGpx || '';
    if (cache[key] && cache[key].v === ver) continue;
    jobs.push({ key, ver, local: s.publicGpx && /^[a-z0-9-]+$/.test(s.id) ? path.join(path.dirname(tracksDir), 'gpx', `${s.id}.gpx`) : null, url: s.gpxId ? `https://drive.usercontent.google.com/download?id=${encodeURIComponent(s.gpxId)}&export=download` : `${gpxBase}/api/gpx/${s.wikilocGpxKey}.gpx` });
  }
  const worker = async () => {
    while (jobs.length) {
      if (Date.now() - t0 > budgetMin * 60e3) return;
      const j = jobs.shift();
      try {
        let t;
        if (j.local) t = await readFile(j.local, 'utf8');
        else {
          const r = await fetch(j.url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
          if (!r.ok) throw new Error(String(r.status));
          t = await r.text();
        }
        if (!/<gpx[\s>]/.test(t)) throw new Error('no es un GPX');
        cache[j.key] = { v: j.ver, w: parseWpts(t) };
        fetched++;
      } catch (e) { failed++; if (failed <= 5) log(`  Waypoints ${j.key}: ${e.message}`); }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const k of Object.keys(cache)) if (!keep.has(k)) delete cache[k];
  const sorted = Object.fromEntries(Object.keys(cache).sort().map((k) => [k, cache[k]]));
  await writeFile(cacheFile, JSON.stringify(sorted) + '\n');

  // 2) Puntos de cada tramo con su PK.
  for (const s of sections) {
    let coords = null, len = null;
    const tf = path.join(tracksDir, `${s.id}.json`);
    if (existsSync(tf)) {
      try { const t = JSON.parse(await readFile(tf, 'utf8')); if (t.coords?.length > 1) coords = t.coords; } catch {}
    }
    const km = trackKm(s);
    const scale = (l) => (km && l ? km / l : 1);
    const pts = [];
    const key = s.publicGpx ? `public:${s.publicGpx}` : s.gpxId ? `drive:${s.gpxId}` : s.wikilocGpxKey ? `wl:${s.wikilocGpxKey}` : null;
    for (const w of (key && cache[key]?.w) || []) {
      if (!w.name || JUNK.test(w.name.trim())) continue;
      const type = classify(w.name, w.sym);
      let pk = null;
      if (coords) {
        const pr = project(coords, [w.lat, w.lon]);
        if (pr.d > 0.4) continue; // lejos del recorrido (aparcamiento, restaurante…)
        len = pr.len; pk = pr.pk * scale(pr.len);
        // El embarque y el desembarque ya salen en la tabla.
        if ((pk < 0.15 || (km && km - pk < 0.15)) && /putin|takeout|info/.test(type) && !gradeIn(w.name)) continue;
      }
      pts.push({ type, name: w.name, grade: type === 'rapid' ? gradeIn(w.name) : null, lat: w.lat, lon: w.lon, pk, desc: w.desc || null, src: 'gpx' });
    }
    // La hoja manda: sustituye al waypoint del GPX que tenga a menos de 80 m.
    const sheet = fromSheet ? fromSheet.get(s.id) || [] : (s.points || []).filter((p) => p.src === 'hoja');
    // 123 · Embarques y desembarques de otras fuentes que están en el recorrido (scripts/auto-coords.mjs).
    const auto = s.autoAlts ? s.autoAlts.map((a) => ({ type: a.type, name: a.name, grade: null, lat: +a.p[0].toFixed(5), lon: +a.p[1].toFixed(5), pk: null, desc: null, src: 'auto' }))
      : fromSheet ? [] : (s.points || []).filter((p) => p.src === 'auto');
    delete s.autoAlts;
    for (const p of [...sheet, ...auto.filter((a) => !sheet.some((h) => h.type === a.type && h.lat != null && distKm([h.lat, h.lon], [a.lat, a.lon]) < 0.15))]) {
      const q = { ...p };
      if (q.lat != null && coords) {
        const pr = project(coords, [q.lat, q.lon]);
        if (q.pk == null && pr.d <= 1) q.pk = pr.pk * scale(pr.len);
      }
      if (q.lat != null) {
        for (let i = pts.length - 1; i >= 0; i--) if (pts[i].src === 'gpx' && distKm([pts[i].lat, pts[i].lon], [q.lat, q.lon]) < 0.08) pts.splice(i, 1);
      }
      pts.push(q);
    }
    for (const p of pts) if (p.pk != null) p.pk = Math.round(p.pk * 100) / 100;
    pts.sort((a, b) => (a.pk ?? 1e9) - (b.pk ?? 1e9));
    if (pts.length) { s.points = pts.slice(0, 60); withPts++; nGpx += pts.filter((p) => p.src === 'gpx').length; nSheet += pts.filter((p) => p.src === 'hoja').length; }
    else delete s.points;
  }
  log(`Puntos (52): ${withPts} tramos con puntos · ${nGpx} waypoints de GPX · ${nSheet} de la pestaña «Puntos»${fromSheet ? '' : ' (pestaña sin leer: se conservan los de la ficha)'} · ${fetched} GPX leídos${failed ? `, ${failed} con error` : ''}${jobs.length ? `, ${jobs.length} pendientes` : ''}.`);
}
