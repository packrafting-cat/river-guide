import test from 'node:test';
import assert from 'node:assert/strict';
import { routeAlongRiver, trackDoubt } from './river-tracks.mjs';
import { withoutPath, nameCheck } from './rivermap-cauces.mjs';
import { placeEnds } from './auto-coords.mjs';

// Río recto de norte a sur (OSM lo dibuja aguas abajo), con un nodo cada ~550 m.
const osm = (name) => ({ elements: [...Array(11)].map((_, i) => ({ type: 'node', id: i + 1, lat: 45 - i * 0.005, lon: 7 }))
  .concat({ type: 'way', id: 99, nodes: [...Array(11)].map((_, i) => i + 1), tags: { waterway: 'river', name } }) });
const A = [45, 7.001], B = [44.95, 7.001];
const doubt = (name, a, b, river = 'Dezzo') => trackDoubt(routeAlongRiver(osm(name), a, b, river), a, b);

test('un cauce con su nombre, cerca de los extremos y aguas abajo se acepta', () => {
  assert.equal(doubt('Fiume Dezzo', A, B), null);
  assert.equal(doubt('Black Water', A, B, 'Blackwater'), null);
});
test('lo dudoso se rechaza con su motivo', () => {
  assert.match(doubt('Oglio', A, B), /nombre/);
  assert.match(doubt('Dezzo', B, A), /aguas arriba/);
  assert.match(doubt('Dezzo', [45, 7.01], B), /embarque está a 0\.8 km/);
  assert.match(doubt('Dezzo', A, [44.95, 7.01]), /desembarque está a 0\.8 km/);
  assert.equal(trackDoubt(null, A, B), 'sin camino por el cauce');
});
test('solo se calculan los que RiverMap da sin trazado', () => {
  assert.deepEqual(withoutPath([{ uuid: 'a' }, { uuid: 'b' }, { uuid: 'c' }], { a: [[1, 1], [2, 2]], b: [[1, 1]] }).map((s) => s.uuid), ['b', 'c']);
});
test('el sitio de «Fin» da el desembarque antes de calcular el cauce, sin pisar la hoja', () => {
  const l = [{ id: 'x', kind: 'river', start: [45, 7], end: null }, { id: 'y', kind: 'river', start: [45, 7], end: [45.1, 7] }, { id: 'z', kind: 'river', start: [45, 7], end: null }];
  const p = { outPt: [45.05, 7], inLink: 'a', outLink: 'b' };
  assert.equal(placeEnds(l, { raw: { x: p, y: p, z: p }, fixed: ['z'] }), 1);
  assert.deepEqual(l.map((s) => s.end), [[45.05, 7], [45.1, 7], null]);
  assert.equal(l[0].auto.end, 'sitio');
});
test('el nombre solo se perdona en los tramos confirmados', () => {
  assert.deepEqual(nameCheck('rm-5043'), { dataSource: 'RiverMap' });
  assert.deepEqual(nameCheck('rm-925'), { strictTrack: true });
});
