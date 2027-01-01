// Junta i18n/material.mjs, i18n/caracter.mjs, i18n/remanso.mjs, i18n/quedadas.mjs, i18n/normas.mjs, i18n/zonas.mjs, i18n/zonas-mundo.mjs, i18n/wrapped.mjs, i18n/ui.mjs, i18n/ui2.mjs, i18n/ui3.mjs, i18n/proponer.mjs, i18n/privacidad.mjs, i18n/places.mjs, i18n/content/*.mjs, i18n/pl/*.json y data-cache/translations.json (DeepL) en public/i18n/<idioma>.json.
// Contenido: i18n/content-src.json (id → texto en castellano de la hoja) + traducciones por id.
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LANGS = ['en', 'ca', 'fr', 'it', 'pl'];
const load = async (f) => (await import(pathToFileURL(path.join(root, f)).href)).default;

const ui = [...await load('i18n/material.mjs'), ...await load('i18n/caracter.mjs'), ...await load('i18n/canales.mjs'), ...await load('i18n/regiones.mjs'), ...await load('i18n/zonas.mjs'), ...await load('i18n/zonas-mundo.mjs'), ...await load('i18n/remanso.mjs'), ...await load('i18n/quedadas.mjs'), ...await load('i18n/normas.mjs'), ...await load('i18n/wrapped.mjs'), ...await load('i18n/ui2.mjs'), ...await load('i18n/ui.mjs'), ...await load('i18n/ui3.mjs'), ...await load('i18n/proponer.mjs'), ...await load('i18n/privacidad.mjs'), ...await load('i18n/canada.mjs'), ...await load('i18n/wwguide.mjs')];
const places = await load('i18n/places.mjs');
const src = JSON.parse(await readFile(path.join(root, 'i18n/content-src.json'), 'utf8'));
const content = {};
for (const f of (await readdir(path.join(root, 'i18n/content'))).filter((x) => x.endsWith('.mjs')).sort()) Object.assign(content, await load(`i18n/content/${f}`));

// Polaco: va aparte, por texto en castellano, y no como sexta columna. Si una fila de ui*.mjs lleva la sexta, manda ella.
const plText = {};
for (const f of (await readdir(path.join(root, 'i18n/pl'))).filter((x) => x.endsWith('.json')).sort()) Object.assign(plText, JSON.parse(await readFile(path.join(root, 'i18n/pl', f), 'utf8')));
// En polaco el mes de una fecha va en genitivo: «24 de diciembre de 2026» → «24 grudnia 2026». Van delante de los patrones generales.
const PL_MONTHS = { enero: 'stycznia', febrero: 'lutego', marzo: 'marca', abril: 'kwietnia', mayo: 'maja', junio: 'czerwca', julio: 'lipca', agosto: 'sierpnia', septiembre: 'września', octubre: 'października', noviembre: 'listopada', diciembre: 'grudnia' };

// Traducciones automáticas (scripts/translate-auto.mjs, DeepL): solo para textos sin traducción a mano.
let auto = {};
try { auto = JSON.parse(await readFile(path.join(root, 'data-cache/translations.json'), 'utf8')); } catch { /* sin caché */ }

await mkdir(path.join(root, 'public/i18n'), { recursive: true });
for (const [i, lang] of LANGS.entries()) {
  const d = {};
  if (lang === 'pl') for (const [es, pl] of Object.entries(PL_MONTHS)) { d[`~Descensos del {n} de ${es} de {m}`] = `Spływy z {n} ${pl} {m}`; d[`~{n} de ${es} de {m}`] = `{n} ${pl} {m}`; d[`~{n} ${es.slice(0, 3)} {m}`] = `{n} ${pl} {m}`; d[`~{n} de ${es}`] = `{n} ${pl}`; }
  for (const row of [...ui, ...places]) if (row[i + 1] && row[i + 1] !== row[0]) d[row[0]] = row[i + 1];
  for (const [id, tr] of Object.entries(content)) {
    const es = src[id];
    if (es && tr[i] && tr[i] !== es) d[es.replace(/\s+/g, ' ').trim()] = tr[i];
  }
  if (lang === 'pl') for (const [es, pl] of Object.entries(plText)) if (pl && pl !== es && !(es in d)) d[es] = pl;
  let nAuto = 0;
  for (const t of Object.values(auto)) {
    const es = String(t.es || '').replace(/\s+/g, ' ').trim();
    if (es && t[lang] && t[lang] !== es && !(es in d)) { d[es] = t[lang]; nAuto++; }
  }
  await writeFile(path.join(root, `public/i18n/${lang}.json`), JSON.stringify(d));
  console.log(lang, Object.keys(d).length, 'textos', `(${nAuto} automáticos)`);
}
