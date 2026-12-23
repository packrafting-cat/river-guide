// RiverMap (https://rivermap.org/reuse.php): descarga el extracto abierto ODbL y los trazados OSM, los cruza con
// la guía y deja los candidatos, con su semáforo, para validarlos en /admin/rivermap/. Nunca escribe en la hoja.
//   node scripts/external/rivermap.mjs [--extract=fichero.json] [--paths=fichero.json]
// Con GOOGLE_ACCESS_TOKEN y SHEET_ID cruza también con las filas que no están en la web (Map = 0 o sin coordenadas).
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { candidate, okPoint, km, simplify } from './rivermap-match.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EXTRACT = 'https://rivermap.org/public/ODBL/extract.json';
const PATHS = 'https://api.rivermap.org/v3/sections/paths/export';
const OUT = path.join(ROOT, 'public/data/rivermap-candidatos.json');
const OUT_PATHS = path.join(ROOT, 'public/data/rivermap-trazados.json');
const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };

async function load(file, url) {
  if (file) return JSON.parse(await readFile(file, 'utf8'));
  // RiverMap a veces tarda en contestar: tres intentos con pausa. Si no responde, se conservan los datos anteriores.
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'TheRiverGuide-import/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)' }, signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === 3) throw new Error(`${url}: ${e.cause?.message || e.message}`);
      console.log(`${url}: ${e.cause?.message || e.message}; se reintenta.`);
      await new Promise((ok) => setTimeout(ok, i * 20000));
    }
  }
}

/** Coordenada de la hoja («42,5», «42.5»). */
const coord = (v) => (String(v ?? '').trim() ? Number(String(v).trim().replace(',', '.')) : null);
const rmId = (u) => Number(String(u || '').match(/rivermap\.\w+\/.*?[?&]inf=(\d+)/i)?.[1]) || null;

/** Nuestro recorrido por el río (sin vueltas a pie o en bici), para medir cuánto se solapan los tramos. */
const tracks = await readJson(path.join(ROOT, 'public/data/tracks-all.json'), {});
const lineFor = (id) => {
  const c = tracks[id]?.c;
  return Array.isArray(c) && c.length ? (Array.isArray(c[0]?.[0]) ? c.flat() : c) : null;
};

async function ourRows() {
  const index = await readJson(path.join(ROOT, 'public/data/index.json'), []);
  const byId = new Map(index.map((s) => [s.id, s]));
  const file = arg('rows'); // copia local de la pestaña «Rutas» ({ values }), para probar sin permisos de Google
  const token = process.env.GOOGLE_ACCESS_TOKEN, sheet = process.env.SHEET_ID || '1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E';
  if (file || (token && sheet)) {
    const r = file ? { ok: true, json: async () => JSON.parse(await readFile(file, 'utf8')) } : await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheet}/values/${encodeURIComponent('Rutas')}?valueRenderOption=FORMATTED_VALUE`, { headers: { authorization: `Bearer ${token}` } });
    if (r.ok) {
      const v = (await r.json()).values || [];
      const H = v[0].map((h) => String(h).trim());
      const at = (row, n) => String(row[H.indexOf(n)] ?? '').trim();
      const rows = v.slice(1).map((row, i) => {
        const id = at(row, 'id'), web = byId.get(id);
        const start = web?.p || okPoint(coord(at(row, 'Latitud_inicio')), coord(at(row, 'Longitud_inicio')));
        let end = web ? web.e || null : okPoint(coord(at(row, 'LatitudFin')), coord(at(row, 'LongitudFin')));
        if (start && end && km(start, end) > 150) end = null; // LatitudFin con la longitud repetida
        return { id, row: i + 2, river: at(row, 'Río'), section: at(row, 'Tramo'), country: at(row, 'País'), start, end, map: at(row, 'Map') === '1',
          rmId: Number(at(row, 'Rivermap ID')) || rmId(at(row, 'riverMapUrl')), uuid: at(row, 'Rivermap UUID').toLowerCase() || null, line: web ? lineFor(id) : null, web: !!web };
      }).filter((x) => x.id && x.river && x.section);
      return { rows, source: 'hoja' };
    }
    console.log(`La hoja no se pudo leer (${r.status}); se cruza solo con lo publicado.`);
  }
  // Respaldo: lo publicado (el enlace a RiverMap está en cada ficha).
  const rows = [];
  for (const s of index) {
    const d = await readJson(path.join(ROOT, 'public/data/sections', `${s.id}.json`), {});
    rows.push({ id: s.id, row: d.source?.row || null, river: s.r, section: s.s, country: s.c, start: s.p, end: s.e || null, map: !!s.ok, rmId: rmId(d.links?.rivermap), uuid: null, line: lineFor(s.id) });
  }
  return { rows, source: 'web' };
}

/** País por coordenadas (con margen de ~2 km para ríos frontera). Opcional: se instala en la Action. */
async function countryLookup() {
  try {
    const m = await import('@rapideditor/country-coder');
    const D = 0.02;
    return ([la, lo]) => [...new Set([[0, 0], [D, 0], [-D, 0], [0, D], [0, -D]].map(([a, b]) => m.iso1A2Code([lo + b, la + a], { level: 'territory' })).filter(Boolean))];
  } catch { console.log('Sin comprobación de país (falta @rapideditor/country-coder).'); return null; }
}

const data = await load(arg('extract'), EXTRACT);
const raw = data?.data?.sections;
if (!Array.isArray(raw) || !raw.length) throw new Error('El extracto no tiene el formato esperado (data.sections).');
const prev = await readJson(OUT, null);
if (prev?.sections?.length > 50 && raw.length < prev.total * 0.7) throw new Error(`El extracto trae ${raw.length} tramos y antes ${prev.total}: no se sustituye.`);

let paths = (await readJson(OUT_PATHS, {})).paths || {};
try {
  const p = await load(arg('paths'), PATHS);
  const next = {};
  for (const s of p.sections || []) {
    const c = s.path?.coordinates;
    if (!s.sectionUuid || !Array.isArray(c) || c.length < 2) continue;
    next[s.sectionUuid.toLowerCase()] = simplify(c.map(([lo, la]) => [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5]));
  }
  if (Object.keys(next).length) paths = next;
} catch (e) { console.log(`Trazados: ${e.message}. Se conservan los anteriores.`); }

const { rows, source } = await ourRows();
const countryAt = await countryLookup();
const sections = raw.map((r) => candidate(r, rows, { path: paths[String(r.uuid || '').toLowerCase()] || null, countryAt })).filter((x) => x.uuid);
const known = new Set(sections.map((x) => x.uuid));
paths = Object.fromEntries(Object.entries(paths).filter(([k]) => known.has(k)));
const count = (k) => sections.reduce((o, x) => { o[x[k]] = (o[x[k]] || 0) + 1; return o; }, {});
const out = {
  at: new Date().toISOString(), extractDate: data.header?.date ? new Date(data.header.date).toISOString().slice(0, 10) : null, total: raw.length, crossedWith: source,
  source: { name: 'RiverMap', url: 'https://rivermap.org/', extract: EXTRACT, license: 'ODbL 1.0', licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/' },
  counts: { light: count('light'), kind: count('kind'), country: count('c') }, sections,
};
await writeFile(OUT, `{${Object.entries(out).filter(([k]) => k !== 'sections').map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')},\n"sections":[\n${sections.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`);
await writeFile(OUT_PATHS, `${JSON.stringify({ license: 'ODbL 1.0', attribution: 'RiverMap; © OpenStreetMap contributors', paths })}\n`);
console.log(`RiverMap: ${raw.length} tramos (extracto del ${out.extractDate}), ${Object.keys(paths).length} con trazado, cruzados con ${rows.length} filas (${source}).`);
console.log(JSON.stringify(out.counts, null, 1));
