import test from 'node:test';
import assert from 'node:assert/strict';
import { isDirect, matchGauge, nearLine, riverKey, riverFromLabel, gaugeNote } from './external/rivermap-gauges-match.mjs';
import { applyRiverMapGauge, flowStationList, flowAlertList } from './gauges.mjs';
import { riverMapGraph } from './rivermap-layer.mjs';
import { mountFlowStatus } from '../public/js/flow-live.js';

const line = [[45, 6], [45, 6.1]]; // unos 7,9 km hacia el este
const st = (id, river, la, lo) => ({ id, river, name: id, p: [la, lo] });

test('el nombre del río tiene que coincidir entero', () => {
  assert.equal(riverKey("L'Aude"), riverKey('Aude'));
  assert.equal(riverKey(riverFromLabel("La Durance à Embrun [La Clapière]")), 'durance');
  assert.notEqual(riverKey('Drac Blanc'), riverKey('Drac Noir'));
  const s = { river: 'Drac Blanc', start: line[0], end: line[1], line };
  assert.deepEqual(matchGauge(s, [st('a', 'Le Drac Noir', 45, 6.05), st('b', 'Le Drac', 45, 6.05)]), []);
});

test('primero la estación del propio tramo; lejos no se propone', () => {
  const s = { river: 'Isère', start: line[0], end: line[1], line };
  const m = matchGauge(s, [st('arriba', "L'Isère", 45, 5.98), st('dentro', "L'Isère", 45.001, 6.05), st('lejos', "L'Isère", 45.3, 6)]);
  assert.deepEqual(m.map((x) => [x.id, x.where]), [['dentro', 'on'], ['arriba', 'up']]);
  assert.equal(nearLine([45, 6.13], line).where, 'down');
  assert.match(gaugeNote(m[1]), /parece estar aguas arriba \(a unos 1,6 km/); assert.match(gaugeNote(m[0]), /No se ha confirmado/);
});

const g = { src: 'hubeau', id: 'X031001001', url: 'https://www.vigicrues.gouv.fr/station/X031001001', label: 'Embrun', note: 'Sin confirmar.' };
const rm = () => ({ id: 'rm-1', kind: 'river', river: 'Durance', rivermap: { id: 1 }, links: { rivermapGauge: riverMapGraph('0780e190-0000-5000-8000-000000000000', 'm³/s') },
  flow: { units: 'm³/s', ranges: [{ src: 'Rivermap', on: 'q', min: 10, gmin: 20, gmax: 40, max: 80 }] } });

test('entra como referencia, sin avisos, y no cuenta como estación de la hoja', () => {
  const s = rm(); applyRiverMapGauge(s, g);
  assert.equal(s.flow.references[0].id, g.id); assert.equal(s.flow.stations, undefined);
  assert.equal(flowStationList([], [s])[0].lazy, true); assert.deepEqual(flowStationList([], [s])[0].referenceTramos, ['rm-1']); // sale en la capa de caudal
  assert.deepEqual(flowAlertList([s]), []);
  const own = { id: 'x', flow: { stations: [{ src: 'hubeau', id: g.id, api: true, url: g.url }] } };
  assert.equal(flowStationList([own], [s]).length, 1); assert.equal(flowStationList([own], [s])[0].lazy, undefined);
  const bad = rm(); applyRiverMapGauge(bad, { ...g, id: 'X000000000' }); assert.equal(bad.flow.references, undefined);
});

test('enlace al gráfico de RiverMap según la unidad', () => {
  const u = '0780E190-0000-5000-8000-000000000000';
  assert.match(riverMapGraph(u, 'cm'), /0780e190.*\.H$/); assert.match(riverMapGraph(u, 'm³/s'), /\.Q$/); assert.match(riverMapGraph(u, ''), /0000$/);
  assert.equal(riverMapGraph('x', 'cm'), null);
});

test('aunque la lectura caiga en el rango ideal de RiverMap, no hay semáforo', async () => {
  const old = globalThis.fetch, t = Date.now();
  globalThis.fetch = async () => ({ json: async () => ({ last: { t, tq: t, q: 30, h: null }, series: [[t, 30, null]], station: { name: 'Embrun', url: g.url }, source: { staleHours: 6 } }) });
  try {
    const s = rm(); applyRiverMapGauge(s, g);
    const root = { innerHTML: '', querySelector: () => null };
    await mountFlowStatus(root, s);
    assert.match(root.innerHTML, /30/); assert.match(root.innerHTML, /Referencia orientativa/); assert.match(root.innerHTML, /graph\.rivermap\.org/);
    assert.doesNotMatch(root.innerHTML, /fs-row good|fs-dot good|fs-range|fs-pick|Nivel ideal/);
  } finally { globalThis.fetch = old; }
});

test('«medido en el tramo» solo si no hay motivo para dudar, y tampoco lleva semáforo', async () => {
  const s = { line, km: 8, indirect: false }, m = { where: 'on', name: "L'Isère à Aime" };
  assert.equal(isDirect(s, m), true);
  for (const [a, b] of [[{ indirect: true }, {}], [{ km: 40 }, {}], [{ km: null }, {}], [{ line: null }, {}], [{}, { where: 'near' }], [{}, { name: 'La Loue [source canal]' }], [{}, { name: 'La Bourne - EDF' }]]) assert.equal(isDirect({ ...s, ...a }, { ...m, ...b }), false);
  const old = globalThis.fetch, t = Date.now();
  globalThis.fetch = async () => ({ json: async () => ({ last: { t, tq: t, q: 30, h: null }, series: [[t, 30, null]], source: { staleHours: 6 } }) });
  try {
    const x = rm(); applyRiverMapGauge(x, { ...g, direct: true });
    assert.deepEqual(flowAlertList([x]), []);
    const root = { innerHTML: '', querySelector: () => null };
    await mountFlowStatus(root, x);
    assert.match(root.innerHTML, /Medido en el tramo/);
    assert.doesNotMatch(root.innerHTML, /orientativa|fs-row good|fs-dot good|fs-range|Nivel ideal/);
  } finally { globalThis.fetch = old; }
});
