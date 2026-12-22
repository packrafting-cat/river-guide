// Aportar sin GPX: lectura de coordenadas y aviso de tramo existente. node --test scripts/proponer.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePoint } from '../public/js/point-picker.js';
import { canonicalCountry, searchCountries, countries } from '../public/js/paises.js';
import { findSections, riverKey, riverNames, searchRivers, similarRivers, whatIsNew } from '../public/js/tramo-existente.js';

test('parsePoint: coordenadas y enlaces largos de Google Maps', () => {
  assert.deepEqual(parsePoint('42.1234, 1.5'), [42.1234, 1.5]);
  assert.deepEqual(parsePoint('42,1234 1,5678'), [42.1234, 1.5678]);
  assert.deepEqual(parsePoint('https://www.google.com/maps/place/X/@42.1,1.2,15z/data=!3d42.333!4d1.444'), [42.333, 1.444]);
  assert.deepEqual(parsePoint('https://maps.google.com/?q=42.5,-1.25'), [42.5, -1.25]);
  for (const bad of ['https://maps.app.goo.gl/abc', 'Sort', '95.1, 3.2', '']) assert.equal(parsePoint(bad), null);
});

test('findSections: mismo río, mismo tramo y ríos con el mismo nombre', () => {
  const index = [
    { id: 'a', r: 'Sella', c: 'España', p: [43.388, -5.185], e: [43.432, -5.063] },
    { id: 'b', r: 'Dee', c: 'Reino Unido', p: [57, -3], e: [57, -2.9] }, { id: 'c', r: 'Dee', c: 'Irlanda', p: [53, -6], e: [53, -6.1] },
  ];
  assert.equal(riverKey('Riu Sèlla'), 'sella');
  assert.deepEqual(findSections(index, { river: 'río sella' }).river.map((s) => s.id), ['a']);
  assert.deepEqual(findSections(index, { river: 'Dee', country: 'Irlanda' }).river.map((s) => s.id), ['c']);
  assert.deepEqual(findSections(index, { river: 'otro', start: [43.389, -5.186], end: [43.431, -5.064] }).same.map((s) => s.id), ['a']);
  assert.equal(findSections(index, { river: 'Sella', start: [43.388, -5.185], end: [43.40, -5.15] }).near.length, 1);
  assert.equal(findSections(index, {}).river.length, 0);
});

test('países: filtro sin acentos, otros idiomas y nombres de la hoja', async () => {
  const { readFile } = await import('node:fs/promises');
  assert.equal(searchCountries('espa')[0].es, 'España');
  assert.equal(searchCountries('mex')[0].es, 'México');
  assert.equal(searchCountries('unid')[0].es.includes('Unid'), true);
  assert.equal(canonicalCountry('spain'), 'España');
  assert.equal(canonicalCountry('EEUU'), 'Estados Unidos');
  assert.equal(canonicalCountry('Suiza-Francia'), 'Suiza-Francia');
  assert.equal(searchCountries('zzz').length, 0);
  const es = new Set(countries().map((c) => c.es));
  const index = JSON.parse(await readFile(new URL('../public/data/index.json', import.meta.url)));
  assert.deepEqual([...new Set(index.map((s) => s.c))].filter((c) => c && !c.includes('-') && !es.has(c)), []);
});

test('whatIsNew: río nuevo, mismo nombre en otro país, país nuevo y parecidos', () => {
  const index = [
    { r: 'Sella', c: 'España' }, { r: 'Noguera Pallaresa', c: 'España', cs: ['España', 'Catalunya'] }, { r: 'Noguera Pallaresa', c: 'España', cs: ['España', 'Catalunya'] },
    { r: 'Dee', c: 'Reino Unido', cs: ['Reino Unido', 'Escocia'] }, { r: 'Doubs', c: 'Suiza-Francia', cs: ['Suiza', 'Francia'] }, { r: 'Ter', c: 'España' },
  ];
  const w = (river, country) => { const x = whatIsNew(index, { river, country }); return [x.river, x.country]; };
  assert.deepEqual(w('Río Sella', 'España'), ['known', 'known']);
  assert.deepEqual(w('Noguera Pallaresa', 'Catalunya'), ['known', 'known']);
  assert.deepEqual(w('Doubs', 'Francia'), ['known', 'known']);
  assert.deepEqual(w('Dee', 'Irlanda'), ['abroad', 'new']);
  assert.deepEqual(whatIsNew(index, { river: 'Dee', country: 'Irlanda' }).where, ['Reino Unido']);
  assert.deepEqual(w('Valira', 'Andorra'), ['new', 'new']);
  assert.deepEqual(w('Sella', ''), ['known', '']);
  assert.deepEqual(whatIsNew([], { river: 'Sella', country: 'España' }).river, ''); // sin datos no se afirma nada
  const names = riverNames(index);
  assert.equal(names.find((n) => n.r === 'Noguera Pallaresa').n, 2);
  assert.deepEqual(similarRivers(names, 'Selle').map((n) => n.r), ['Sella']);
  assert.deepEqual(similarRivers(names, 'Noguera').map((n) => n.r), ['Noguera Pallaresa']);
  assert.deepEqual(similarRivers(names, 'Tera').map((n) => n.r), []);
  assert.deepEqual(searchRivers(names, 'pall').map((n) => n.r), ['Noguera Pallaresa']);
});
