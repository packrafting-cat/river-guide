import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEhyd } from '../functions/_lib/flow-ehyd.js';
import { gaugeStations } from './gauges.mjs';

// Mismos campos que la API el 22/12/2026.
const f = (x) => ({ type: 'Feature', properties: { hzbnr: 202036, wert: 6.63, einheit: 'm³/s', zeitpunkt: '2026-12-22T05:30:00+01:00', parameter: 'Q', ...x } });

test('ehyd: caudal en m³/s y hora con zona', () => {
  assert.deepEqual(parseEhyd(f(), '202036'), [{ t: Date.UTC(2026, 11, 22, 4, 30), q: 6.63, h: null }]);
});
test('ehyd: también dentro de una colección', () => {
  assert.equal(parseEhyd({ type: 'FeatureCollection', features: [f()] }, '202036')[0].q, 6.63);
  assert.throws(() => parseEhyd({ type: 'FeatureCollection', features: [] }, '202036'));
});
test('ehyd: nivel en cm pasa a metros', () => {
  assert.deepEqual(parseEhyd(f({ parameter: 'W', einheit: 'cm', wert: 148 }), '202036')[0].h, 1.48);
});
test('ehyd: sin lectura, unidad rara u otra estación', () => {
  assert.deepEqual(parseEhyd(f({ wert: null }), '202036'), []);
  assert.deepEqual(parseEhyd(f({ einheit: 'l/s' }), '202036'), []);
  assert.throws(() => parseEhyd(f(), '201459'));
});
test('ehyd: los enlaces de Tirol y Salzburgo dan estación con API', () => {
  for (const [u, id] of [['https://hydro.tirol.gv.at/#/Wasserstand?station=202036', '202036'], ['https://www.salzburg.gv.at/wasser/hydro/#/Fliessgew%C3%A4sser?station=203497', '203497']]) {
    const [s] = gaugeStations(u, 'X');
    assert.deepEqual([s.src, s.id, s.api, s.label], ['ehyd', id, true, 'X']);
  }
});
