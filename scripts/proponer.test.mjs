// Aportar sin GPX: lectura de coordenadas y aviso de tramo existente. node --test scripts/proponer.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePoint } from '../public/js/point-picker.js';
import { findSections, riverKey } from '../public/js/tramo-existente.js';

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
