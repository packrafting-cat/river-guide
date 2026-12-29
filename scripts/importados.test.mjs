// Tramos importados de RiverMap en países, índices, estadísticas y sitemap: salen con su fuente y nunca se suman a los nuestros.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { countriesAt } from './countries.mjs';
import { countRivers, importedByCountry, importedMapHref } from '../public/js/places.js';
import { aggregate, importedSummary } from '../public/js/dashboard-model.js';
import { importedPlaces, wwSections } from './section-pages.mjs';
import { sitemap } from './site-pages.mjs';
import ui3 from '../i18n/ui3.mjs';

test('Escocia y Catalunya se deducen del embarque', () => {
  assert.deepEqual(countriesAt('Reino Unido', [55.8, -3.2]), ['Reino Unido', 'Escocia']); // Pentlands
  assert.deepEqual(countriesAt('Reino Unido', [58.2, -6.5]), ['Reino Unido', 'Escocia']); // Lewis
  assert.equal(countriesAt('Reino Unido', [54.55, -3.1]), null); // Lake District
  assert.equal(countriesAt('Reino Unido', [55.3, -1.9]), null); // Northumberland
  assert.equal(countriesAt('Reino Unido', [54.6, -6]), null); // Irlanda del Norte
  assert.deepEqual(countriesAt('España', [42.41, 1.13]), ['España', 'Catalunya']); // Sort
  assert.equal(countriesAt('España', [42.66, 0.21]), null); // Bielsa
  assert.equal(countriesAt('España', [43.4, -5.1]), null);
  assert.equal(countriesAt('Francia', [42.8, 1.5]), null);
  assert.equal(countriesAt('España', null), null);
});

test('un nombre es un río, aunque salga en dos países', () => {
  assert.equal(countRivers(['Ter', 'ter', 'Tèr', 'Doubs', '', null]), 2);
  const own = [{ id: 'a', r: 'Ter', c: 'España', t: 'river', ok: 1 }, { id: 'b', r: 'Ter', c: 'Catalunya', t: 'river', ok: 1 }, { id: 'c', r: 'Aar', c: 'Suiza', t: 'river' }];
  assert.equal(aggregate(own, [], []).rivers, 1); // «Aar» está sin revisar
});

const rm = [{ id: 'rm-1', r: 'Dee', c: 'Reino Unido', cs: ['Reino Unido', 'Escocia'] }, { id: 'rm-2', r: 'Dee', c: 'Reino Unido', cs: ['Reino Unido', 'Escocia'] }, { id: 'rm-3', r: 'Labe', c: 'Chequia' }];
test('importados por país y cifra aparte en las estadísticas', () => {
  assert.deepEqual([...importedByCountry(rm)], [['Reino Unido', { n: 2, rivers: 1 }], ['Escocia', { n: 2, rivers: 1 }], ['Chequia', { n: 1, rivers: 1 }]]);
  assert.deepEqual(importedSummary(rm), { sections: 3, rivers: 2, countries: 3 });
  assert.equal(importedSummary(rm, { country: 'Escocia' }).sections, 2);
  for (const f of [{ region: 'X' }, { basin: 'X' }, { river: 'X' }, { kind: 'lake' }, { country: 'Omán' }]) assert.equal(importedSummary(rm, f), null);
  assert.equal(importedSummary(null), null);
  assert.equal(importedMapHref('Chequia'), '/?pais=Chequia&fuente=rivermap');
});

test('los países que solo tienen importados tienen página y van en el sitemap; el alias /eventos/ no', () => {
  const s = (id, country, o) => ({ id, river: id, country, countries: null, page: `/rios/${id}/x/`, ...o });
  const own = [s('a', 'Francia', { verified: true })], imported = [s('b', 'Francia', { rivermap: {} }), s('c', 'Chequia', { rivermap: {} })];
  assert.deepEqual(importedPlaces(own, imported).map((g) => g.path), ['/paises/chequia/']);
  const x = sitemap(own, 'https://x', {}, imported);
  for (const l of ['', '/en', '/ca', '/fr', '/it', '/pl']) assert.ok(x.includes(`<loc>https://x${l}/paises/chequia/</loc>`), l);
  assert.equal(x.match(/<loc>https:\/\/x\/paises\/francia\/<\/loc>/g).length, 1);
  assert.doesNotMatch(x, /\/eventos\//);
});

test('la fuente y la licencia se citan donde salen los importados, y los textos están en los cuatro idiomas', async () => {
  const read = (f) => readFile(new URL(f, import.meta.url), 'utf8');
  for (const f of ['../public/guia/index.html', './index-pages.mjs', './section-pages.mjs']) assert.match(await read(f), /rivermap\.org[\s\S]{0,120}opendatacommons\.org\/licenses\/odbl/, f);
  const keys = new Set(ui3.map((r) => r[0]));
  for (const k of ['~Además, {n} tramos importados de RiverMap', '~{n} tramos de RiverMap', '1 tramo de RiverMap', '~{n} ríos en {m} países', 'Solo tramos importados', 'Guía + RiverMap', 'Solo RiverMap', 'Más filtros y orden', 'Página del río →', 'No cuentan en estas cifras.']) assert.ok(keys.has(k), k);
  for (const r of ui3.filter((x) => /RiverMap/.test(x[0]))) assert.ok(r.length === 5 && r.every(Boolean), r[0]);
});

test('las cabeceras dicen el total y cuánto es de cada fuente', async () => {
  const src = await readFile(new URL('./index-pages.mjs', import.meta.url), 'utf8') + await readFile(new URL('./section-pages.mjs', import.meta.url), 'utf8');
  assert.equal(src.match(/de la guía, \$\{thousands\([^)]*\)\} de RiverMap y \$\{thousands\([^)]*\)\} de whitewater\.guide\.<\/span>/g).length, 2); // tramos y países
  assert.match(src, /totalBox\('Ríos', all\)/); assert.doesNotMatch(src, /importados de RiverMap y whitewater\.guide\.<\/span>/); // ríos: solo el total, en su tarjeta
  const { makeTranslator } = await import('../public/js/i18n-core.js');
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) {
    const t = makeTranslator(JSON.parse(await readFile(new URL(`../public/i18n/${l}.json`, import.meta.url), 'utf8')));
    for (const x of ['7.048 tramos: 878 de la guía, 1.866 de RiverMap y 4.304 de whitewater.guide.', 'Además, 143 tramos de whitewater.guide', '35 tramos de whitewater.guide', '33 países.', 'Incluye 3 tramos importados de RiverMap']) assert.notEqual(t.text(x), x, `${l}: ${x}`);
  }
});

test('whitewater.guide: los países nuevos tienen página; sus tramos y sus ríos, no, y se abren en el mapa', async () => {
  const { sections } = JSON.parse(await readFile(new URL('../public/data/wwguide.json', import.meta.url), 'utf8'));
  const ww = wwSections(sections), own = [{ id: 'a', river: 'a', country: 'Francia', page: '/rios/a/x/', verified: true }];
  const imported = [{ id: 'c', river: 'c', country: 'Chequia', page: '/rios/c/x/', rivermap: {} }];
  const extra = importedPlaces([...own, ...imported], ww).map((g) => g.path);
  assert.ok(extra.includes('/paises/chile/')); assert.ok(!extra.includes('/paises/francia/') && !extra.includes('/paises/chequia/'));
  assert.ok(ww.every((s) => s.page === `/?t=${s.id}`));
  const x = sitemap(own, 'https://x', {}, imported, ['es'], ww);
  assert.ok(x.includes('<loc>https://x/paises/chile/</loc>')); assert.doesNotMatch(x, /ww-/);
  assert.equal(importedMapHref('Chile', 'wwguide'), '/?pais=Chile&fuente=wwguide');
});
