// Traducción automática (tarea 67) de los textos de la hoja que no tienen traducción hecha a mano.
//
// - Textos: descripción, «rápidos y peligros», pie y texto alternativo de la foto de cada tramo
//   (public/data/sections/*.json) y nombre y descripción de las expediciones (public/data/expediciones.json).
// - Las traducciones a mano (i18n/content-src.json + i18n/content/*.mjs) mandan: esos textos no se envían.
// - El polaco a mano está en i18n/pl/hoja.json, por texto en castellano: lo que hay ahí tampoco se envía.
// - Caché en data-cache/translations.json, por huella del texto en castellano: cada texto se traduce una
//   sola vez. En una sincronización normal no se envía nada. Si cambia el texto, cambia la huella y se
//   vuelve a traducir solo ese.
// - Servicio: DeepL API (DEEPL_API_KEY; las claves del plan Free acaban en «:fx» y van a api-free.deepl.com).
//   Sin clave, no hace nada y la guía sigue mostrando esos textos en castellano.
//
// Uso: DEEPL_API_KEY=… node scripts/translate-auto.mjs [--dry]   (después: node scripts/build-i18n.mjs)
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CACHE = path.join(root, 'data-cache/translations.json');
const LANGS = { en: 'EN-GB', ca: 'CA', fr: 'FR', it: 'IT', pl: 'PL' };
const MAX_CHARS = Number(process.env.TRANSLATE_MAX_CHARS || 60000); // por ejecución (texto en castellano)
const DRY = process.argv.includes('--dry');
const KEY = process.env.DEEPL_API_KEY || '';

export const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const hash = (s) => createHash('sha1').update(norm(s)).digest('hex').slice(0, 16);
const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };

/** Textos traducibles que publica la sincronización. */
async function texts() {
  const out = new Set();
  const add = (v) => { const t = norm(v); if (t.length >= 3 && /\p{L}/u.test(t)) out.add(t); };
  const dir = path.join(root, 'public/data/sections');
  for (const f of (await readdir(dir)).filter((x) => x.endsWith('.json'))) {
    const s = await readJson(path.join(dir, f), {});
    ['description', 'highlights', 'imageCaption', 'imageAlt'].forEach((k) => add(s[k]));
  }
  for (const e of await readJson(path.join(root, 'public/data/expediciones.json'), [])) { for (const x of [e, ...(e.parts || [])]) { add(x.name); add(x.description); } }
  return out;
}

/** Textos con traducción hecha a mano: idioma → textos. */
async function manual() {
  const src = await readJson(path.join(root, 'i18n/content-src.json'), {});
  const done = Object.fromEntries(Object.keys(LANGS).map((l) => [l, new Set()]));
  for (const f of (await readdir(path.join(root, 'i18n/content'))).filter((x) => x.endsWith('.mjs'))) {
    const m = (await import(pathToFileURL(path.join(root, 'i18n/content', f)).href)).default;
    for (const [id, tr] of Object.entries(m)) if (src[id]) ['en', 'ca', 'fr', 'it'].forEach((l, i) => { if (tr[i]) done[l].add(norm(src[id])); });
  }
  for (const [es, pl] of Object.entries(await readJson(path.join(root, 'i18n/pl/hoja.json'), {}))) if (pl) done.pl.add(norm(es));
  return done;
}

async function deepl(list, target) {
  const host = KEY.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const r = await fetch(`${host}/v2/translate`, {
    method: 'POST',
    headers: { authorization: `DeepL-Auth-Key ${KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ text: list, source_lang: 'ES', target_lang: target, preserve_formatting: true }),
  });
  if (r.status === 456) throw new Error('DeepL: se ha acabado la cuota del mes (456)');
  if (!r.ok) throw new Error(`DeepL ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).translations.map((t) => t.text);
}

async function main() {
  const cache = await readJson(CACHE, {});
  const all = await texts();
  const hand = await manual();
  const need = (t) => Object.keys(LANGS).filter((l) => !hand[l].has(t)); // idiomas que no están a mano
  const wanted = [...all].filter((t) => need(t).length);
  const missing = wanted.filter((t) => need(t).some((l) => !cache[hash(t)]?.[l]));
  console.log(`Textos: ${all.size} · a mano: ${all.size - wanted.length} · automáticos en caché: ${wanted.length - missing.length} · por traducir: ${missing.length}`);

  // Se quitan de la caché los textos que ya no existen o que ya tienen traducción a mano.
  const keep = new Set(wanted.map(hash));
  let pruned = 0;
  for (const h of Object.keys(cache)) if (!keep.has(h)) { delete cache[h]; pruned++; }

  let batch = [];
  let chars = 0;
  for (const t of missing) { if (chars + t.length > MAX_CHARS) break; batch.push(t); chars += t.length; }
  if (batch.length < missing.length) console.log(`Límite de ${MAX_CHARS} caracteres: se traducen ${batch.length} ahora y el resto en la próxima ejecución.`);

  if (batch.length && !KEY) { console.log('Sin DEEPL_API_KEY: no se traduce nada (los textos siguen en castellano).'); batch = []; }
  if (batch.length && DRY) { console.log(`--dry: se enviarían ${batch.length} textos (${chars} caracteres por idioma).`); batch = []; }

  let done = 0;
  try {
    for (let i = 0; i < batch.length; i += 40) {
      const part = batch.slice(i, i + 40);
      const res = {};
      for (const [l, target] of Object.entries(LANGS)) {
        const list = part.filter((t) => need(t).includes(l) && !cache[hash(t)]?.[l]); // solo lo que falta en ese idioma
        if (list.length) { const out = await deepl(list, target); res[l] = new Map(list.map((t, j) => [t, out[j]])); }
      }
      for (const t of part) {
        const now = Object.fromEntries(Object.entries(res).filter(([, m]) => m.has(t)).map(([l, m]) => [l, m.get(t)]));
        cache[hash(t)] = { ...cache[hash(t)], es: t, ...now, at: new Date().toISOString().slice(0, 10) };
      }
      done += part.length;
    }
  } catch (e) {
    console.warn(`Traducción interrumpida: ${e.message}`); // lo ya traducido se guarda igualmente
  }
  if (done || pruned) {
    const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => (a < b ? -1 : 1)));
    await writeFile(CACHE, `${JSON.stringify(sorted, null, 1)}\n`);
  }
  console.log(`Traducidos ahora: ${done} · quitados de la caché: ${pruned}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
