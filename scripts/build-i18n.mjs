// Junta i18n/ui.mjs, i18n/ui2.mjs, i18n/ui3.mjs, i18n/proponer.mjs, i18n/privacidad.mjs, i18n/places.mjs, i18n/content/*.mjs y data-cache/translations.json (DeepL) en public/i18n/<idioma>.json.
// Contenido: i18n/content-src.json (id → texto en castellano de la hoja) + traducciones por id.
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const LANGS = ['en', 'ca', 'fr', 'it'];
const load = async (f) => (await import(pathToFileURL(path.join(root, f)).href)).default;

const ui = [...await load('i18n/ui2.mjs'), ...await load('i18n/ui.mjs'), ...await load('i18n/ui3.mjs'), ...await load('i18n/proponer.mjs'), ...await load('i18n/privacidad.mjs')];
const places = await load('i18n/places.mjs');
const src = JSON.parse(await readFile(path.join(root, 'i18n/content-src.json'), 'utf8'));
const content = {};
for (const f of (await readdir(path.join(root, 'i18n/content'))).filter((x) => x.endsWith('.mjs')).sort()) Object.assign(content, await load(`i18n/content/${f}`));

// Traducciones automáticas (scripts/translate-auto.mjs, DeepL): solo para textos sin traducción a mano.
let auto = {};
try { auto = JSON.parse(await readFile(path.join(root, 'data-cache/translations.json'), 'utf8')); } catch { /* sin caché */ }

await mkdir(path.join(root, 'public/i18n'), { recursive: true });
for (const [i, lang] of LANGS.entries()) {
  const d = {};
  for (const row of [...ui, ...places]) if (row[i + 1] && row[i + 1] !== row[0]) d[row[0]] = row[i + 1];
  for (const [id, tr] of Object.entries(content)) {
    const es = src[id];
    if (es && tr[i] && tr[i] !== es) d[es.replace(/\s+/g, ' ').trim()] = tr[i];
  }
  let nAuto = 0;
  for (const t of Object.values(auto)) {
    const es = String(t.es || '').replace(/\s+/g, ' ').trim();
    if (es && t[lang] && t[lang] !== es && !(es in d)) { d[es] = t[lang]; nAuto++; }
  }
  await writeFile(path.join(root, `public/i18n/${lang}.json`), JSON.stringify(d));
  console.log(lang, Object.keys(d).length, 'textos', `(${nAuto} automáticos)`);
}
