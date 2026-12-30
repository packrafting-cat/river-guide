// Páginas de país: una sola cifra con los tramos de todas las fuentes, y RiverMap citado al pie.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeGroups, placePage } from './section-pages.mjs';
import { makeTranslator } from '../public/js/i18n-core.js';

const s = (id, river, o) => ({ id, river, section: id, country: 'Austria', countries: null, kind: 'river', page: `/rios/${river.toLowerCase()}/${id}/`, start: [47, 11], end: null, km: 5, gmin: 2, gmax: 3, grade: 'II-III', verified: true, links: {}, blog: [], ...o });
const t = { head: '<head><title>x</title></head>', foot: '' };
const page = (own, more) => placePage(placeGroups(own)[0], null, t, 'https://x', more);
const own = [s('a', 'Inn')], more = [s('b', 'Inn', { rivermap: {}, gmax: 5 }), s('c', 'Enns', { rivermap: {} }), s('d', 'Enns', { wwguide: true })];

test('suma todas las fuentes, sin contar dos veces el mismo río, y cita RiverMap', () => {
  const html = page(own, more);
  assert.match(html, /<p class="lead">2 ríos · 4 tramos<\/p>/);
  assert.match(html, /<dt>Tramos<\/dt><dd>4<\/dd>/);
  assert.doesNotMatch(html, /Además/);
  assert.match(html, /Aquí salen 1 de los 4 tramos\./);
  assert.match(html, /opendatacommons\.org\/licenses\/odbl/);
  assert.doesNotMatch(html, /whitewater\.guide/); // sin su pie ni su logo (Sergi, 30/12/2026, 06:07)
});
test('sin importados no cambia nada ni se citan fuentes', () => {
  const html = page(own, []);
  assert.match(html, /1 río · 1 tramo</); assert.doesNotMatch(html, /Aquí salen|opendatacommons/);
});
test('textos nuevos en los cinco idiomas', () => {
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) {
    const tr = makeTranslator(JSON.parse(readFileSync(new URL(`../public/i18n/${l}.json`, import.meta.url), 'utf8')));
    for (const x of ['Aquí salen 3 de los 273 tramos.', 'Ver todos en el mapa', '1.273 tramos de 190 ríos en Austria de clase I a V+: mapa, dificultad, distancia y embarques.']) assert.notEqual(tr.text(x), x, `${l}: ${x}`);
  }
});
