// Índice de tramos por río en Eaux-Vives y The Trail Code para /proponer/ → public/data/fuentes-rios.json:
// { rivers: { <clave del río>: [[fuente, nombre, ruta, país?]] } }. Solo nombre y enlace, como un buscador:
// ni coordenadas ni clase ni textos (Trail Code es «todos los derechos reservados»; de Eaux-Vives no consta licencia).
// Se quitan los tramos ya enlazados desde nuestras fichas. Sale de las cachés de las auditorías, sin red.
//   node scripts/external/rivers-index.mjs
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, CACHE, readJson, writeJson, ourSections, riverKey } from './common.mjs';

export const BASES = { ev: 'https://www.eauxvives.org/fr/rivieres/voir/', tc: 'https://thetrailcode.com/rios/' };
/** Nombres cortados: «… del desfiladero de», «Golette de Mollia o,» → sin las palabras sueltas del final. */
const CUT = /(?:[\s,;]+(?:o|ou|et|y|a|à|au|al|de|du|des|del|en|la|le|les|el|los|las))*[\s,;]*$/i;
/** «Zait Ahansal -> le gîte 10-» → sin el resto de los km ni las etiquetas pegadas al final. */
export const cleanName = (s) => String(s || '').replace(/\s*\?\s*km\b.*$/i, '').replace(/\s+Cl\s+(?:classe\s+)?[IVX1-6].*$/i, '').replace(/\s+\d+(?:[.,]\d+)?\s*-\s*$/, '').replace(/\s+env\.?$/i, '').replace(/\s+\d*\s*\([^)]*\.\.\.$/, '').replace(/\s*->\s*/g, ' – ').replace(/§/g, '').replace(/\s+/g, ' ').trim().replace(CUT, '');
const fromSlug = (s) => { const t = s.replace(/-/g, ' ').trim().replace(CUT, ''); return t.charAt(0).toUpperCase() + t.slice(1); };

export async function buildRiversIndex(log = console.log) {
  const [ev, evList, tc, tcAll, sections] = await Promise.all([readJson(path.join(CACHE, 'eauxvives-pages.json'), {}), readJson(path.join(CACHE, 'eauxvives-rivers.json'), []),
    readJson(path.join(CACHE, 'trailcode-pages.json'), {}), readJson(path.join(CACHE, 'trailcode-all.json'), []), ourSections()]);
  const used = new Set();
  for (const s of sections) for (const u of Object.values(s.links || {})) if (typeof u === 'string') used.add(u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').toLowerCase());
  const isUsed = (u) => used.has(u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').toLowerCase());
  const rivers = {};
  const add = (key, row) => { if (key && !isUsed(BASES[row[0]] + row[2])) (rivers[key] ||= []).push(row); };
  const names = new Map(evList.map((r) => [r.slug, r]));
  for (const slug of new Set([...names.keys(), ...Object.keys(ev)])) {
    const r = names.get(slug), key = riverKey((r?.name || slug.replace(/[-_]/g, ' ')).replace(/\([^)]*\)/g, ' ').replace(/\b(basse|haute|haut|bas|\d+)\b/gi, ' '));
    const list = ev[slug]?.p || [];
    for (const p of list) if (cleanName(p.name)) add(key, ['ev', cleanName(p.name).slice(0, 120), `${encodeURIComponent(slug)}/parcours:${p.id}`]);
    if (!list.length && r) add(key, ['ev', '', encodeURIComponent(slug), r.loc?.[0] || '']); // solo la página del río
  }
  for (const k of new Set([...tcAll, ...Object.keys(tc)])) { const [r, s] = k.split('/'); if (s) add(riverKey(r.replace(/-/g, ' ')), ['tc', fromSlug(s).slice(0, 120), k]); }
  const sorted = Object.fromEntries(Object.keys(rivers).sort().map((k) => [k, rivers[k]]));
  await writeJson(path.join(ROOT, 'public', 'data', 'fuentes-rios.json'), { bases: BASES, rivers: sorted });
  log(`Índice por río: ${Object.keys(sorted).length} ríos, ${Object.values(sorted).flat().length} tramos que no enlazamos`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await buildRiversIndex();
