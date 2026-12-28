// Remanso y Compartir en los seis idiomas: cada frase con huecos de T() tiene traducción, con los mismos huecos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import rows from '../i18n/remanso.mjs';

const js = ['el-rio', 'el-rio-modelo', 'el-rio-estuve', 'compartir', 'compartir-modelo', 'compartir-lienzo'], read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'), holes = (s) => [...new Set([...s.matchAll(/\{(\w+)/g)].map((m) => m[1]))].sort().join();

test('las filas están completas y conservan los huecos', () => {
  for (const r of rows) { assert.equal(r.length, 6, r[0]); for (const t of r) { assert.ok(t, r[0]); assert.equal(holes(t), holes(r[0]), `${r[0]} → ${t}`); } }
});
test('todo lo que pasa por T() está en el diccionario publicado', () => {
  const keys = new Set(js.flatMap((f) => [...read(`js/${f}.js`).matchAll(/\bT\((?:[^'`\n,]*\?\s*)?'([^'\n]+)'(?:\s*:\s*'([^'\n]+)')?/g)].flatMap((m) => m.slice(1).filter(Boolean))));
  // El botón de compartir monta su frase por partes: aquí van enteras.
  for (const k of ['Compartir la imagen', 'Compartir la imagen con el texto', 'Descargar la imagen', 'Compartir las {n} láminas', 'Descargar las {n} láminas', 'Compartir las {n} fotos con el texto', 'Descargar las {n} fotos']) keys.add(k);
  assert.ok(keys.size > 40);
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) { const d = JSON.parse(read(`i18n/${l}.json`)), i = ['es', 'en', 'ca', 'fr', 'it', 'pl'].indexOf(l); for (const k of keys) assert.ok(d[k] || rows.some((r) => r[0] === k && r[i] === k), `${l}: ${k}`); }
});
test('las frases salen enteras en cada idioma, también el plural polaco', async () => {
  globalThis.fetch = async () => Response.json(JSON.parse(read('i18n/pl.json')));
  globalThis.RG_LANG = 'pl';
  const m = await import('../public/js/idioma.js?pl'); await m.ready;
  assert.equal(m.T('Hace {n} años', { n: 3 }), '3 lata temu'); assert.equal(m.T('Hace {n} años', { n: 5 }), '5 lat temu');
  assert.equal(m.T('Hola, {a}', { a: '$& {n}' }), 'Cześć, $& {n}', 'un nombre raro no rompe la frase');
  delete globalThis.RG_LANG;
});
