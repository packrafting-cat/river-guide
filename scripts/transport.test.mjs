import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTransport, splitTransport, transportHtml, TRANSPORT } from '../public/js/tramo-info.js';

test('un solo valor de la hoja queda igual', () => {
  for (const k of Object.keys(TRANSPORT)) assert.equal(cleanTransport(k), k);
  assert.equal(cleanTransport('Dos coches Planes de futuro'), 'Dos coches');
  assert.equal(cleanTransport(' '), null);
});
test('varios valores: separadores, orden fijo y sin repetidos', () => {
  for (const v of ['Avioneta, Packraft MultiDay', 'packraft multiday; avioneta', 'Avioneta + Travesía de varios días', 'Avioneta|Packraft MultiDay|Avioneta']) assert.equal(cleanTransport(v), 'Packraft MultiDay, Avioneta');
  assert.deepEqual(splitTransport('Raft+Bike, Helicóptero, Dos coches'), ['Dos coches', 'Raft+Bike', 'Helicóptero']);
});
test('la ficha enseña todos y escapa lo desconocido', () => {
  const h = transportHtml('Avioneta, Packraft MultiDay, <b>x');
  assert.equal(h.match(/class="transport"/g).length, 3);
  assert.ok(h.includes('Travesía de varios días') && h.includes('Avioneta') && h.includes('&lt;b&gt;x'));
});
