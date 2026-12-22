import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArpa, arpaPiemonte } from '../functions/_lib/flow-arpa.js';
import { gaugeStations } from './gauges.mjs';

// Misma forma que 002025900.geojson el 22/12/2026.
const ok = (value) => ({ value, valid_type: 'OK', flag_type: '0' });
const j = { type: 'Feature', properties: { sensor: '002025900', units_sym: 'm', idro: {
  '2026-12-22T05:00': ok(0.12), '2026-12-22T04:00': ok(0), '2026-12-22T03:00': { value: 9, valid_type: 'KO' }, '2026-12-22T02:00': ok(null), '2026-12-16T00:00': ok(0.1),
} } };

test('ARPA Piemonte: metros, UTC, en orden y solo lecturas válidas', () => {
  assert.deepEqual(parseArpa(j, '002025900', Date.UTC(2026, 11, 20)), [
    { t: Date.UTC(2026, 11, 22, 4), q: null, h: 0 }, { t: Date.UTC(2026, 11, 22, 5), q: null, h: 0.12 }]);
  assert.deepEqual(parseArpa(j, '002016901'), []);
  assert.deepEqual(parseArpa({}, '002025900'), []);
});

test('ARPA Piemonte: el enlace de la hoja da estación con API', () => {
  const [a] = gaugeStations(arpaPiemonte.page('002025900'), 'Campertogno');
  assert.deepEqual([a.src, a.id, a.api, a.label], ['arpa-piemonte', '002025900', true, 'Campertogno']);
});

