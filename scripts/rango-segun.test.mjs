import test from 'node:test';
import assert from 'node:assert/strict';
import { bySource, combine, levelOf, mixLevel, pickRange, viewBy } from '../public/js/rango-modelo.js';
import { judge } from '../functions/_lib/flow-alerts.js';

const r = (src, min, gmin, gmax, max, on = 'q') => ({ src, on, min, gmin, gmax, max });
const RM = r('Rivermap', 10, 20, 70, 200), WW = r('whitewater.guide', 18, 24, 165, 300), RA = r('RiverApp', 14, null, null, 25);
const see = (last, ranges) => { const j = judge({ t: 1, ...last }, ranges); return { l: j.level || 'norange', on: j.on, v: j.v, t: 1, ...bySource(last, ranges, j) }; };

test('combinado: con tres, el valor central; con dos parecidos, la media; si no, el primero', () => {
  assert.deepEqual([combine([RM, WW, RA]).min, combine([RM, WW, RA]).max], [14, 200]);
  const two = combine([r('a', 10, 20, 40, 100), r('b', 12, 24, 100, 120)]);
  assert.deepEqual([two.min, two.gmin, two.gmax, two.max], [11, 22, 40, 110]);
  assert.equal(combine([RM]), null);
});
test('combinado: el Gállego no llega a 700 y un rojo de una fuente nunca sale en verde', () => {
  assert.equal(combine([r('Rivermap', 13, 35, 120, 200), r('whitewater.guide', 12, 31, 625, 1200)]).max, 200);
  const a = r('Rivermap', 2, 9, 23, 30), b = r('RiverApp', 3, 10, 34, 40);
  assert.equal(levelOf(31, a), 'vhigh'); assert.equal(levelOf(31, b), 'good');
  assert.equal(mixLevel(31, [a, b]), 'high');
  for (let v = 1; v < 60; v++) if ([a, b].some((x) => levelOf(v, x) === 'vhigh')) assert.ok(['high', 'vhigh'].includes(mixLevel(v, [a, b])), v);
});
test('cada fuente da su nivel y se marca si no coinciden', () => {
  const x = see({ q: 30 }, [RM, WW, RA]);
  assert.deepEqual([x.l, x.s, x.d], ['good', 'Rivermap', 1]);
  assert.deepEqual(x.a, { Rivermap: 'good', 'whitewater.guide': 'good', RiverApp: 'vhigh' });
  assert.equal(viewBy(x, 'RiverApp').l, 'vhigh'); assert.equal(viewBy(x, 'mix').l, 'high'); assert.equal(viewBy(x, 'auto'), x);
  assert.deepEqual([viewBy(x, 'own').l, viewBy(x, 'own').no], ['norange', 'own']);
  assert.equal(see({ q: 30 }, [RM]).a, undefined);
  assert.equal(viewBy(see({ q: 30 }, [r('Al sur del Pirineo', 10, 20, 40, 60)]), 'own').l, 'good');
});
test('una fuente en metros se juzga con el nivel, no con el caudal', () => {
  const x = see({ q: 30, h: 1.5 }, [RM, r('whitewater.guide', 1.2, 1.4, 1.7, 1.8, 'h')]), y = viewBy(x, 'whitewater.guide');
  assert.deepEqual([x.on, x.v, y.on, y.v, y.l], ['q', 30, 'h', 1.5, 'good']);
  assert.equal(x.m, undefined);
});
test('una lectura antigua, orientativa o sin rango no cambia al elegir fuente', () => {
  for (const x of [{ l: 'stale', s: 'Rivermap', a: { RiverApp: 'good' } }, { l: 'reference', v: 3 }, { l: 'norange', v: 3 }]) assert.equal(viewBy(x, 'RiverApp'), x);
});
test('la ficha elige el mismo rango que el mapa', () => {
  assert.equal(pickRange([RM, RA], 'RiverApp'), RA); assert.equal(pickRange([RM, RA], 'own'), undefined); assert.equal(pickRange([RM, RA], 'mix').src, 'Combinado');
});
