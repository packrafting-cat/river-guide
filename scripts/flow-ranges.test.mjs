import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SHEET_SRC, citedBook, flowRanges, unitOf } from './flow-ranges.mjs';
import { flowAlertList } from './gauges.mjs';

const by = (r) => Object.fromEntries(r.ranges.map((x) => [x.src, [x.on, x.min, x.gmin, x.gmax, x.max]]));

test('unidad de una celda', () => {
  assert.deepEqual(['25', '0,55m', '0.45 m', '40 cm', '115-150cm', '25 m³/s', '10 m3/s', '1 metro', '?', ''].map(unitOf), [null, 'm', 'm', 'cm', 'cm', 'q', 'q', 'm', null, null]);
});

test('RiverMap: vale la unidad de la hoja y, si falta, la de su extracto', () => {
  assert.deepEqual(by(flowRanges({ rivermap: ['10', '20-70', '200', ''] })).Rivermap, ['q', 10, 20, 70, 200]);
  const etive = flowRanges({ rivermap: ['30', '40-65', '75', ''], rmUnits: 'cm' });
  assert.deepEqual(by(etive).Rivermap, ['h', 0.3, 0.4, 0.65, 0.75]);
  assert.equal(etive.units, 'cm');
  assert.deepEqual(by(flowRanges({ rivermap: ['100cm', '115-150cm', '160cm', ''] })).Rivermap, ['h', 1, 1.15, 1.5, 1.6]);
  assert.deepEqual(by(flowRanges({ rivermap: ['?', '0-150', '200', 'cm'] })).Rivermap, ['h', null, 0, 1.5, 2]);
  assert.deepEqual(by(flowRanges({ rivermap: ['-50', '-25', '', 'cm'] })).Rivermap, ['h', -0.5, -0.375, -0.25, null], 'niveles bajo cero');
  assert.deepEqual(by(flowRanges({ rivermap: ['30', '35-80', '0', 'cm'] })).Rivermap, ['h', 0.3, 0.35, 0.8, null], 'un máximo de 0 no es un máximo');
});

test('sin unidad, se toma la que cuadra con otra fuente: Guil T3', () => {
  const r = flowRanges({ rivermap: ['30', '35-70', '', 'cm'], ww: ['30', '50', '70'], riverapp: ['0,3', '0,5', '0,7'] });
  assert.deepEqual(by(r), { Rivermap: ['h', 0.3, 0.35, 0.7, null], 'whitewater.guide': ['h', 0.3, 0.4, 0.6, 0.7], RiverApp: ['h', 0.3, 0.4, 0.6, 0.7] });
});

test('si no se puede saber, no se usa', () => {
  const doubt = (x) => { const r = flowRanges(x); return [Object.keys(by(r)), r.doubtful]; };
  assert.deepEqual(doubt({ ww: ['0,6', '0,95', '1,3'] }), [[], ['whitewater.guide']], 'Lor: serán metros, pero no lo dice');
  assert.deepEqual(doubt({ rivermap: ['10', '40', '', 'm³/s'], riverapp: ['0,3', '1', '1,5'] }), [['Rivermap'], ['RiverApp']], 'Durance T6');
  assert.deepEqual(doubt({ ww: ['50', '80', '110'], riverapp: ['0,35', '0,5', '0,8'] }), [[], ['whitewater.guide', 'RiverApp']], 'Guil T1: centímetros y metros que no cuadran');
  assert.deepEqual(doubt({ rivermap: ['60', '95-170', '200', 'm³/s'], ww: ['30', '60', '110'], riverapp: ['0,3', '0,6', '1,1'] }), [['Rivermap'], ['whitewater.guide', 'RiverApp']], 'Guil T7: aunque se parezca al caudal');
  assert.deepEqual(doubt({ rivermap: ['20', '30-70', '90', 'cm'], riverapp: ['80', '', ''] }), [['Rivermap'], ['RiverApp']]);
});

test('los caudales normales siguen igual', () => {
  assert.deepEqual(by(flowRanges({ rivermap: ['20', '30-90', '300', 'm³/s'], ww: ['25', '60', '150'], riverapp: ['15', '', ''] })), { Rivermap: ['q', 20, 30, 90, 300], 'whitewater.guide': ['q', 25, 42.5, 105, 150], RiverApp: ['q', 15, null, null, null] });
  assert.deepEqual(by(flowRanges({ ww: ['8', '16', '150'] })), { 'whitewater.guide': ['q', 8, 12, 83, 150] });
  assert.deepEqual(by(flowRanges({ sheet: ['7', '100', '10', '30'] })), { 'Packrafting.cat': ['q', 7, 10, 30, 100] });
  assert.deepEqual(by(flowRanges({ sheet: ['7', '100', '300', '30'] })), { 'Packrafting.cat': ['q', 7, null, null, 100] }, 'un ideal que no cuadra no tira lo demás');
  assert.deepEqual(by(flowRanges({ riverapp: ['0.45m', '0.8', '1.2'] })), { RiverApp: ['h', 0.45, 0.625, 1, 1.2] }, 'la unidad de una celda vale para las tres');
  assert.deepEqual(flowRanges({}).ranges, []);
});

test('el rango es del libro si la celda Medidor acaba citándolo', () => {
  for (const t of ['Najerilla en Mansilla: desde 10 m³/s; bueno, 20 (Al sur del Pirineo, 2013)', 'x (Al sur del Pirineo)', 'x (Al sur del Pirineo, 2013, p. 203).']) assert.equal(citedBook(t), 'Al sur del Pirineo', t);
  for (const t of ['', null, 'Al sur del Pirineo', '(Al sur del Pirineo, 2013) y nuestra experiencia', 'Sella en Pervis (1,20 m)', 'x (Otro libro, 2013)']) assert.equal(citedBook(t), null, String(t));
});
test('en el SAIH Ebro, el rango del libro vale para el medidor de su fila, igual en los avisos y en la ficha', async () => {
  const s = (src) => ({ id: 'x', river: 'Ebro', kind: 'river', flow: { stations: [{ src: 'saih-ebro', id: 'A040', api: false }], ranges: [{ src, on: 'q', min: 15, gmin: null, gmax: null, max: null }] } });
  assert.equal(flowAlertList([s('Al sur del Pirineo')]).length, 1);
  assert.equal(flowAlertList([s('RiverApp')]).length, 0);
  const js = await readFile(new URL('../public/js/flow-live.js', import.meta.url), 'utf8');
  assert.deepEqual(js.match(/SHEET_SRC = \[(.*?)\]/)[1].split(', ').map((x) => x.slice(1, -1)), SHEET_SRC);
});

test('un ideal con niveles bajo cero conserva el signo', () => {
  const r = (min, good) => flowRanges({ rivermap: [min, good, '', 'cm'] }).ranges[0];
  assert.deepEqual([r('-35', '-20-0').gmin, r('-35', '-20-0').gmax], [-0.2, 0]);
  assert.deepEqual([r('-90', '-80--60').gmin, r('-90', '-80--60').gmax], [-0.8, -0.6]);
  assert.deepEqual([r('-30', '-10-20').gmin, r('-30', '-10-20').gmax], [-0.1, 0.2]);
  assert.deepEqual([r('20', '40-80').gmin, r('20', '40-80').gmax], [0.4, 0.8]);
});

test('RiverMap con un solo valor medio: la zona ideal es la que enseña su web', () => {
  const r = (rivermap, rmBand) => by(flowRanges({ rivermap, rmBand })).Rivermap;
  assert.deepEqual(r(['6', '50', '200', 'm³/s']), ['q', 6, 28, 125, 200], 'Sarine: allí, 28–130, redondeado');
  assert.deepEqual(r(['7', '20', '', 'm³/s'], ['', '40']), ['q', 7, 13.5, 40, null], 'Allier: manda el límite que da');
  assert.deepEqual(r(['4', '6', '', 'm³/s'], [6, null]), ['q', 4, 6, 6, null], 'Aude: 6 ya es el inicio del ideal');
  assert.deepEqual(r(['10', '40', '', 'm³/s']), ['q', 10, 25, 40, null], 'sin máximo no se inventa: por encima del valor medio, alto');
  assert.deepEqual(r(['', '40', '', 'm³/s']), ['q', null, 40, 40, null]);
  assert.deepEqual(r(['5', '12', '25', 'm³/s'], ['30', '']), ['q', 5, 8.5, 18.5, 25].map((v, i) => (i === 2 || i === 3 ? 12 : v)), 'un límite que no cuadra no tira el rango');
  assert.deepEqual(r(['10', '20-70', '200', 'm³/s']), ['q', 10, 20, 70, 200], 'con intervalo, sin cambios');
});
