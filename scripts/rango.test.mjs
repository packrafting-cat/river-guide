import test from 'node:test';
import assert from 'node:assert/strict';
import { ownFields, rangeError, rangeText, touchesRange } from '../public/js/rango.js';
import { flowRanges } from './flow-ranges.mjs';
import { judge } from '../functions/_lib/flow-alerts.js';

const full = { flowMin: '10', flowGoodMin: '20', flowGoodMax: '40,5', flowMax: '60', flowSource: 'mi experiencia' };
test('el rango se envía entero, en orden, con una unidad y con fuente', () => {
  assert.equal(rangeError(full), null);
  assert.equal(rangeError({}), null);
  assert.equal(rangeError({ flowMax: '90' }).key, 'flowMin');
  assert.equal(rangeError({ ...full, flowGoodMin: '(vacío)' }).key, 'flowGoodMin');
  assert.equal(rangeError({ ...full, flowSource: '' }).key, 'flowSource');
  assert.equal(rangeError({ ...full, flowMax: 'unos 60' }).key, 'flowMax');
  assert.match(rangeError({ ...full, flowMax: '5' }).text, /menos a más/);
  assert.match(rangeError({ ...full, flowMax: '60 cm' }).text, /misma unidad/);
  assert.equal(rangeError({ ...full, flowMin: '10 cm', flowGoodMin: '20 cm', flowGoodMax: '40cm', flowMax: '60 cm' }), null);
});
test('solo se rellena con el rango propio, y se lee igual al volver de la hoja', () => {
  const rm = { src: 'Rivermap', on: 'q', min: 1, gmin: 2, gmax: 3, max: 4 };
  assert.deepEqual(ownFields({ min: '1', max: '4', ranges: [rm] }), {});
  for (const sheet of [['10', '60', '20', '40,5'], ['0,3 m', '1,2 m', '0,5 m', '0,9 m']]) {
    const [own] = flowRanges({ sheet }).ranges, f = ownFields({ ranges: [rm, own] });
    assert.deepEqual([f.flowMin, f.flowMax, f.flowGoodMin, f.flowGoodMax], sheet);
  }
  assert.equal(rangeText(rm), 'mín. 1 m³/s · ideal 2–3 m³/s · máx. 4 m³/s');
  assert.deepEqual([touchesRange({ flowMax: '(vacío)' }), touchesRange({ flowSource: 'x' })], [true, false]);
});
test('manda el rango de Packrafting.cat si está entero; las otras fuentes siguen', () => {
  const rm = ['10', '20-40', '60', 'm³/s'], srcs = (a) => flowRanges(a).ranges.map((r) => r.src);
  assert.deepEqual(srcs({ rivermap: rm, sheet: ['15', '90', '30', '70'] }), ['Packrafting.cat', 'Rivermap']);
  assert.deepEqual(srcs({ rivermap: rm, sheet: ['', '90', '', ''] }), ['Rivermap', 'Packrafting.cat'], 'sin mínimo no manda');
  assert.deepEqual(srcs({ rivermap: rm, sheet: ['15', '90', '', ''] }), ['Rivermap', 'Packrafting.cat'], 'sin ideal tampoco');
  const last = { q: 75, h: 1.5, t: 1 }, of = (a, l = last) => { const j = judge(l, flowRanges(a).ranges); return [j.r.src, j.on, j.level]; };
  assert.deepEqual(of({ rivermap: rm, sheet: ['15', '90', '30', '70'] }), ['Packrafting.cat', 'q', 'high']);
  const level = { rivermap: rm, sheet: ['0,3 m', '1,2 m', '0,5 m', '0,9 m'] };
  assert.deepEqual(of(level), ['Packrafting.cat', 'h', 'vhigh']);
  assert.deepEqual(of(level, { q: 30, h: null, t: 1 }), ['Rivermap', 'q', 'good'], 'sin lectura de nivel, la siguiente fuente');
});
