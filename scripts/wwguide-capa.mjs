// Tramos de whitewater.guide elegidos en /admin/wwguide/ → /data/wwguide.json, que el mapa enseña junto a los de RiverMap.
// Va en su propio fichero porque cada tramo lleva su licencia (CC BY-NC…, o derechos reservados con permiso): no mezclar con el ODbL de RiverMap.
import { applyZones } from './zonas.mjs';
import { countriesOf } from './countries.mjs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flowRanges, ordered } from './flow-ranges.mjs';

const X = '⚠️ Tiene un paso marcado con una X: suele ser infranqueable y hay que portearlo. Localízalo antes de embarcar.';
/** Rango con la unidad que entiende la guía: pies y pies cúbicos se pasan a metros. Sin unidad clara no se guarda. */
function rangesFor(x) {
  for (const f of [x.flow, x.level]) {
    const u = String(f?.u || '').toLowerCase(), [k, unit] = /^(m3\/s|m3s|m³\/s)$/.test(u) ? [1, 'm³/s'] : /^(ft3\/s|cfs)$/.test(u) ? [0.0283168, 'm³/s'] : u === 'ft' ? [0.3048, 'm'] : /^c?m$/.test(u) ? [1, u] : [];
    const v = k && [f.min, f.opt, f.max].map((n) => (n == null ? '' : `${k === 1 ? n : +(n * k).toFixed(1)} ${unit}`));
    const r = v && flowRanges({ ww: v }).ranges.filter((y) => y.src === 'whitewater.guide' && ordered(y));
    if (r?.length) return r;
  }
  return null;
}
/** Kilómetros. Unos 40 tramos (casi todos, arroyos de Escocia) vienen en metros («800» de un embarque a otro a 700 m): se pasan a km. */
export function kmOf({ km, p, e }) {
  if (!(km >= 0.1)) return null;
  if (km < 100 || !p || !e) return km;
  const r = Math.PI / 180, h = Math.sin((e[0] - p[0]) * r / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(e[0] * r) * Math.sin((e[1] - p[1]) * r / 2) ** 2;
  return km > 20 * Math.max(1, 12742 * Math.asin(Math.sqrt(h))) ? km / 1000 : km;
}
const full = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ''));
/** Candidato → tramo del mapa, con los nombres de campo de index.json. Sin campos vacíos: son miles y el mapa los baja todos. */
/** Las zonas en las que está, como las de nuestros tramos (scripts/zonas.mjs). */
const placed = (x) => { const s = applyZones({ country: x.c, start: x.p, end: x.e }), cs = countriesOf(s); return { countries: cs.length > 1 ? cs : null, zones: s.zones?.length ? s.zones : null }; };
export function wwSection(x, line = null) {
  if (!x?.uuid || !x.p || !x.r) return null;
  const z = placed(x);
  return { r: x.r, s: x.s || '', c: x.c || '', g: x.g || '', ...full({ cs: z.countries, z: z.zones, id: `ww-${x.uuid}`, ww: 1, f: 1, nr: 1, t: 'river', g0: x.g0, g1: x.g1, p: x.p, e: x.e, k: kmOf(x), tr: line ? 1 : null }) };
}
/** Su ficha, con los campos de data/sections/*.json: la abre el mismo panel que las nuestras. Un rango sin unidad no se guarda. */
export function wwDetail(x, line = null) {
  const ranges = rangesFor(x);
  return full({ id: `ww-${x.uuid}`, river: x.r, section: x.s || '', country: x.c, ...placed(x), start: x.p, end: x.e, km: kmOf(x), grade: x.g, gmin: x.g0, gmax: x.g1, kind: 'river', craft: 'packraft',
    dataSource: 'whitewater-guide', verified: true, done: false, highlights: /x/i.test(x.g?.match(/\(([^)]*)\)/)?.[1] || '') ? X : null,
    flow: ranges || x.gauge ? full({ ranges, gauge: x.gauge?.n, gaugeUrl: x.gauge?.url }) : null,
    links: { wwGuide: x.url }, wwguide: full({ lic: x.lic, licUrl: x.licUrl, by: x.by }), line });
}
/**
 * Los elegidos, salvo los que ya salen en el mapa como tramo nuestro o de RiverMap (saldrían dos veces), los de coordenadas
 * erróneas y las pruebas de whitewater.guide: en el panel se pueden elegir todos de golpe.
 */
export function layer(sections, chosen, live = new Set()) { // live: ids que ya salen en la guía; la lista de candidatos puede ser anterior a ellos
  const want = new Set(chosen);
  return sections.filter((x) => want.has(x.uuid) && x.light !== 'rojo' && x.rg !== 'Test region'
    && !(['enlazado', 'mismo'].includes(x.kind) && x.targets.some((t) => t.map || live.has(t.id))) && x.p && x.r);
}

async function main() {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'public/data/wwguide.json'), DIR = path.join(ROOT, 'public/data/ww');
  const base = process.env.PUSH_BASE || 'https://kayak-whitewater-river-guide.packrafting.cat';
  const r = await fetch(`${base}/api/wwguide/capa`, { headers: { 'user-agent': 'river-guide-sync' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`No se han podido leer los elegidos (HTTP ${r.status}): se queda lo que había.`);
  const { uuids } = await r.json();
  if (!Array.isArray(uuids)) throw new Error('Respuesta sin la lista de elegidos: se queda lo que había.');
  const data = JSON.parse(await readFile(path.join(ROOT, 'public/data/wwguide-candidatos.json'), 'utf8'));
  const paths = JSON.parse(await readFile(path.join(ROOT, 'public/data/wwguide-trazados.json'), 'utf8')).paths || {};
  const live = new Set(JSON.parse(await readFile(path.join(ROOT, 'public/data/index.json'), 'utf8')).filter((s) => s.ok).map((s) => s.id));
  const l = layer(data.sections, uuids, live), save = async (file, text) => { if (text !== await readFile(file, 'utf8').catch(() => '')) await writeFile(file, text); };
  await save(OUT, `{"source":${JSON.stringify(data.source)},\n"sections":[\n${l.map((x) => JSON.stringify(wwSection(x, paths[x.uuid]))).join(',\n')}\n]}\n`);
  // Las fichas van repartidas en unos 256 archivos, por las dos primeras cifras del uuid.
  const parts = new Map();
  for (const x of l) { const k = x.uuid.slice(0, 2); if (!parts.has(k)) parts.set(k, []); parts.get(k).push(`"ww-${x.uuid}":${JSON.stringify(wwDetail(x, paths[x.uuid]))}`); }
  await mkdir(DIR, { recursive: true });
  for (const [k, v] of parts) await save(path.join(DIR, `${k}.json`), `{\n${v.join(',\n')}\n}\n`);
  for (const f of await readdir(DIR)) if (!parts.has(f.replace('.json', ''))) await rm(path.join(DIR, f));
  console.log(`whitewater.guide: ${l.length} tramos en el mapa (${uuids.length} elegidos).`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
