import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEhyd, parseTirolLevels, mergeLevels } from '../functions/_lib/flow-ehyd.js';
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
test('Tirol: nivel del CSV en metros, unido al caudal de su hora', () => {
  const csv = 'Landeck Bruggen;202036;Sanna;W;2026-12-22T05:30:00+0100;187.4;cm;775.3\nLandeck Bruggen;202036;Sanna;W;2026-12-22T05:45:00+0100;187.5;cm;775.3\nOtra;201194;Inn;W;2026-12-22T05:45:00+0100;90;cm;1';
  const h = parseTirolLevels(csv, '202036');
  assert.equal(h.length, 2);
  const m = mergeLevels(parseEhyd(f(), '202036'), h);
  assert.deepEqual(m.map((p) => [p.q, p.h]), [[6.63, 1.874], [null, 1.875]]);
  assert.deepEqual(mergeLevels(parseEhyd(f(), '202036'), []).length, 1);
});
