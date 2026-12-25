import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractRange, matchRangeGauge } from './range-gauge.mjs';
import { applyOwnRiverMap, flowAlertList, flowStationList, gaugeStation, gaugeStations, riverMapGaugeMap } from './gauges.mjs';

const V = (id) => `https://www.vigicrues.gouv.fr/station/${id}`;
const rm = (on = 'q') => ({ src: 'Rivermap', on, min: 1, gmin: 2, gmax: 3, max: 4 });
const flow = (url, ...ranges) => ({ stations: gaugeStations(url, 'El de la hoja'), ranges });

test('el medidor del rango pasa delante y el de la hoja se conserva', () => {
  const f = flow(V('X043401001'), rm(), { ...rm(), src: 'RiverApp' });
  assert.equal(matchRangeGauge(f, { name: 'Le Lauzet', url: V('X045401001') }), 'cambiado');
  assert.deepEqual(f.stations.map((x) => [x.id, x.label]), [['X045401001', 'Le Lauzet'], ['X043401001', 'El de la hoja']]);
  assert.equal(f.ranges.length, 2);
  const two = flow(`${V('X043401001')}\n${V('X045401001')}`, rm());
  matchRangeGauge(two, { name: 'x', url: V('X045401001') });
  assert.deepEqual(two.stations.map((x) => x.id), ['X045401001', 'X043401001'], 'si ya estaba, solo cambia el orden');
});

test('el mismo medidor no se toca', () => {
  const f = flow(V('X031001001'), rm()), before = JSON.stringify(f);
  assert.equal(matchRangeGauge(f, { name: 'Embrun', url: V('X031001001') }), 'mismo');
  assert.equal(matchRangeGauge(f, undefined), null);
  assert.equal(JSON.stringify(f), before);
  assert.equal(matchRangeGauge(flow(V('Y111201001'), rm()), { name: 'Quillan', url: V('Y111201002') }), 'mismo', 'mismo sitio, mismo caudal');
  assert.equal(matchRangeGauge(flow(V('Y111201001'), rm('h')), { name: 'Quillan', url: V('Y111201002') }), 'cambiado', 'la altura depende de cada escala');
});

test('si no se puede leer, o manda nuestro rango, el de RiverMap no se usa', () => {
  const f = flow(V('U214201001'), rm());
  assert.equal(matchRangeGauge(f, { name: 'Ocourt', url: 'https://www.hydrodaten.admin.ch/de/2210.html' }), 'sin-rango');
  assert.equal(f.ranges, undefined);
  assert.equal(matchRangeGauge(flow(V('V500403001'), rm()), { name: 'Dos medidores', url: null }), 'sin-rango');
  const own = flow(V('X043401001'), rm(), { ...rm(), src: 'Packrafting.cat' });
  assert.equal(matchRangeGauge(own, { name: 'Le Lauzet', url: V('X045401001') }), 'sin-rango');
  assert.deepEqual([own.ranges.map((r) => r.src), own.stations.map((x) => x.id)], [['Packrafting.cat'], ['X043401001']]);
});

test('registro: UUID completos y direcciones que la guía entiende', () => {
  const { estaciones } = JSON.parse(readFileSync(new URL('./rivermap-stations.json', import.meta.url), 'utf8'));
  const unread = [];
  for (const [u, x] of Object.entries(estaciones)) {
    assert.match(u, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/); assert.ok(x.name);
    if (!x.url || !gaugeStation(x.url)?.id) unread.push(x.name);
  }
  assert.deepEqual(unread, ['Fontaulière (estimado: dos medidores)', 'Ocourt', 'Pré-Saint-Didier - Gare']);
});

test('SAIH Ebro: se lee la estación del rango, aunque no tenga API, y queda anotada', () => {
  const E = (id) => `https://www.saihebro.com/tiempo-real/estacion-aforos-${id}`;
  const f = flow(E('A252'), rm());
  assert.equal(matchRangeGauge(f, { name: 'Collegats', url: E('A102') }), 'cambiado');
  assert.deepEqual([f.stations.map((x) => x.id), f.rangeStation], [['A102', 'A252'], 'saih-ebro:A102']);
  const same = flow(E('A059'), rm());
  assert.equal(matchRangeGauge(same, { name: 'Gállego', url: E('A059') }), 'mismo');
  assert.equal(same.rangeStation, 'saih-ebro:A059');
});

test('si solo lo lee la API de RiverMap, el rango se conserva con su medidor y no genera avisos con el nuestro', () => {
  const U = '07aa3fb8-4a39-58ad-bf4e-acddaca0602a', ocourt = { name: 'Ocourt', url: 'https://www.hydrodaten.admin.ch/de/2210.html' };
  const f = flow(V('U214201001'), rm());
  assert.equal(matchRangeGauge(f, ocourt, U), 'rivermap');
  const s = { id: 'doubs', kind: 'river', links: { rivermap: 'https://rivermap.org/hinweise.php?id=22' }, flow: f };
  for (let i = 0; i < 2; i++) applyOwnRiverMap([s], () => ({ station: U }));
  assert.deepEqual(f.stations.map((x) => x.src), ['rivermap', 'hubeau']);
  assert.deepEqual(riverMapGaugeMap([s]), { [U]: { doubs: ['q', 1, 2, 3, 4] } });
  assert.deepEqual(flowAlertList([s]), []); assert.equal(flowStationList([s]).length, 1);
  const own = flow(V('U214201001'), rm(), { ...rm(), src: 'Packrafting.cat' });
  assert.equal(matchRangeGauge(own, ocourt, U), 'sin-rango', 'manda el rango de la hoja');
  assert.equal(matchRangeGauge(flow(V('U214201001'), rm()), ocourt, ''), 'sin-rango');
});

test('rango del extracto: solo si el enlace es al mismo tramo', () => {
  const x = { p: [46.3, 13.5], e: [46.34, 13.55], flow: { lw: 5, mwMin: 8, mw: 15, mwMax: 20, hw: 25, units: 'm³/s' } };
  assert.deepEqual(extractRange(x, [46.301, 13.5], [46.34, 13.551]), ['5', '8-20', '25', 'm³/s']);
  assert.deepEqual(extractRange({ ...x, flow: { lw: 15, mw: 45, hw: 90 } }, x.p, null), ['15', '45', '90', '']);
  assert.equal(extractRange(x, [46.33, 13.5], x.e), null, 'embarque de otro tramo');
  assert.equal(extractRange(x, x.p, [46.4, 13.6]), null, 'desembarque lejos');
  assert.equal(extractRange({ ...x, flow: { mwMin: 10 } }, x.p, x.e), null, 'sin mínimo ni máximo');
  assert.equal(extractRange(undefined, x.p, x.e), null);
});
