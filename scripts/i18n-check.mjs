/**
 * Comprueba que los textos de la interfaz están traducidos: recorre las páginas generadas (HTML en
 * castellano de public/), saca los textos y los atributos title/alt/placeholder/aria-label, y los pasa
 * por el diccionario de cada idioma (public/i18n/<idioma>.json) como hace la traducción al vuelo.
 * Lo que no se traduce y no es un dato de la hoja (nombres de río y tramo, lugares, textos de las fichas…)
 * se apunta en data-cache/i18n-pendientes.json (no en public: es un informe interno) y en el registro de la Action.
 *
 * No ve los textos que solo pinta el JavaScript en el navegador: para esos, abrir la página con ?i18n=debug
 * y ejecutar rgMissing() en la consola.
 *
 *   node scripts/i18n-check.mjs            → informe
 *   node scripts/i18n-check.mjs --strict   → además sale con error si falta algo (para CI)
 */
import { readFile, readdir, writeFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTranslator } from '../public/js/i18n-core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const LANGS = ['en', 'ca', 'fr', 'it', 'pl'];
const SKIP_DIRS = new Set(['admin', 'data', 'i18n', 'js', 'css', 'img', 'vendor', 'en', 'ca', 'fr', 'it', 'pl']);

async function* pages(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) || dir !== PUB) yield* pages(p); }
    else if (e.name.endsWith('.html')) yield p;
  }
}
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
function texts(html) {
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const out = [];
  for (const m of body.matchAll(/>([^<>]+)</g)) out.push(decode(m[1]));
  for (const m of body.matchAll(/\s(?:title|alt|placeholder|aria-label)="([^"]*)"/g)) out.push(decode(m[1]));
  return out.map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => /[A-Za-zÀ-ÿ]{3}/.test(t));
}

// Datos de la hoja que no se traducen con el diccionario de la interfaz (nombres) o que van por otra vía.
async function dataStrings() {
  const set = new Set();
  const add = (v) => { if (typeof v === 'string' && v.trim()) { set.add(v.trim()); for (const p of v.split(/ · |, /)) set.add(p.trim()); } };
  const dir = path.join(PUB, 'data', 'sections');
  for (const f of await readdir(dir)) {
    const s = JSON.parse(await readFile(path.join(dir, f), 'utf8'));
    for (const k of ['river', 'section', 'putIn', 'takeOut', 'region', 'area', 'country', 'basin', 'grade', 'description', 'highlights', 'imageCaption', 'imageAlt', 'transport', 'duration', 'landscape', 'craft', 'category']) add(s[k]);
    add(`${s.river} · ${s.section}`);
  }
  for (const f of ['expediciones.json', 'fuentes.json']) {
    try { JSON.stringify(JSON.parse(await readFile(path.join(PUB, 'data', f), 'utf8')), (k, v) => { add(v); return v; }); } catch { /* opcional */ }
  }
  return set;
}

// Nombres propios y marcas que se dejan igual en todos los idiomas.
const KEEP = /^(The River Guide( by Packrafting\.cat)?|Packrafting\.cat|Instagram|YouTube|Facebook|GitHub|WhatsApp|Telegram|Email|Google Maps|Google Earth|Waze|Wikiloc|Windy|Open-Meteo|Rivermap|RiverApp|Eaux-Vives.*|whitewater\.guide.*|Trail Code.*|River Guru.*|Kayaking Spain.*|Buy Me a Coffee|Newsletter|Blog|blog|GPX|KML|Tracks|Waypoints|OpenStreetMap|Leaflet|SAIH.*|Hub'Eau.*|USGS.*|SEPA.*|ARSO.*|SMHI.*|Foto \d+|E[1-4])$/;
const data = await dataStrings();
const dicts = Object.fromEntries(await Promise.all(LANGS.map(async (l) => [l, makeTranslator(JSON.parse(await readFile(path.join(PUB, 'i18n', `${l}.json`), 'utf8')))])));
const miss = new Map(); // texto → { pages, langs }
let nPages = 0;
for await (const file of pages(PUB)) {
  nPages++;
  const rel = '/' + path.relative(PUB, file).replace(/index\.html$/, '');
  const seen = new Set();
  for (const t of texts(await readFile(file, 'utf8'))) {
    const core = t.replace(/^·\s*/, '').replace(/\s*·\s*The River Guide( by Packrafting\.cat)?$/, '').replace(/\s*↗$/, '');
    if (/↗$/.test(t)) continue; // nombres de estaciones y sitios enlazados (datos)
    if (seen.has(t) || data.has(t) || data.has(core) || /^https?:|^[\d\s.,:–\-/·%°+]+$/.test(t)) continue;
    seen.add(t);
    // Falta si el diccionario no lo tiene y la traducción al vuelo lo deja igual (si el diccionario lo tiene
    // igual, p. ej. «Blog» o «Perfil» en catalán, está bien). Marcas y nombres propios: ver KEEP.
    if (KEEP.test(t)) continue;
    // build-i18n.mjs no guarda las entradas que quedan igual en un idioma (p. ej. «Perfil» en catalán):
    // por eso solo cuenta como pendiente lo que no traduce ningún idioma.
    const langs = LANGS.filter((l) => !dicts[l].has(t) && dicts[l].text(t) === t);
    if (langs.length < LANGS.length) continue;
    const m = miss.get(t) || { n: 0, langs: new Set(), example: rel };
    m.n++; langs.forEach((l) => m.langs.add(l));
    miss.set(t, m);
  }
}
// Solo lo que se repite en varias páginas (seguramente interfaz; lo de una sola página suele ser un dato).
const list = [...miss].map(([t, m]) => ({ t, pages: m.n, langs: [...m.langs], example: m.example }))
  .filter((x) => x.pages >= 2)
  .sort((a, b) => b.pages - a.pages);
await mkdir(path.join(ROOT, 'data-cache'), { recursive: true });
await writeFile(path.join(ROOT, 'data-cache', 'i18n-pendientes.json'), JSON.stringify({ pages: nPages, missing: list.length, list: list.slice(0, 300) }, null, 1) + '\n');
console.log(`i18n: ${nPages} páginas revisadas · ${list.length} textos de la interfaz sin traducir en algún idioma`);
for (const x of list.slice(0, 40)) console.log(`  [${x.langs.join(',')}] ${x.pages}× «${x.t.slice(0, 90)}» (p. ej. ${x.example})`);
if (process.argv.includes('--strict') && list.length) process.exit(1);
