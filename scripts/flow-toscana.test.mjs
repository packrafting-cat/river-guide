import test from 'node:test';
import assert from 'node:assert/strict';
import { parseToscana, cfrToscana } from '../functions/_lib/flow-toscana.js';
import { levelOf } from '../functions/_lib/flow-alerts.js';
import { gaugeStations } from './gauges.mjs';

const html = `<script>VALUES[0] = new Array("0","21/12/2026 23.45","2.10","45.20");
VALUES[2] = new Array("2","01/07/2026 00.30","1,05","");
VALUES[1] = new Array("1","22/12/2026 00.00","2.08","-999");
VALUES[3] = new Array("3","22/12/2026 00.15","-999","");
VALUES[4] = new Array("4","22/12/2026 00.30","","");</script>`;

test('Toscana: nivel y caudal, en orden y con la hora solar (UTC+1)', () => {
  assert.deepEqual(parseToscana(html), [
    { t: Date.UTC(2026, 5, 30, 23, 30), q: null, h: 1.05 },
    { t: Date.UTC(2026, 11, 21, 22, 45), q: 45.2, h: 2.1 },
    { t: Date.UTC(2026, 11, 21, 23, 0), q: null, h: 2.08 }]);
  assert.equal(parseToscana(html, Date.UTC(2026, 11, 21, 23)).length, 1);
  assert.deepEqual(parseToscana('<html></html>'), []);
});

test('Toscana: el enlace de la hoja da estación con API', () => {
  const [a] = gaugeStations(cfrToscana.page('TOS02004231'), 'Ponte di Lucchio');
  assert.deepEqual([a.src, a.id, a.api], ['cfr-toscana', 'TOS02004231', true]);
});

test('Solo con mínimo: por debajo se avisa; por encima no se valora (puede ir en crecida)', () => {
  const r = { on: 'h', min: 1.1, gmin: null, gmax: null, max: null };
  assert.equal(levelOf(0.9, r), 'vlow');
  assert.equal(levelOf(4.09, r), null);
  assert.equal(levelOf(1.2, { ...r, max: 1.8 }), 'in');
});
