import test from 'node:test';
import assert from 'node:assert/strict';
import { mountFlowStatus } from '../public/js/flow-live.js';

const url = 'https://www.vigicrues.gouv.fr/station/V505401001';
const section = (id) => ({ id, kind: 'river', grade: 'I-II', flow: {
  stations: [{ src: 'hubeau', id: 'V505401001', api: true, name: "Hub'Eau / Vigicrues (Francia)", label: "Vallon-Pont-d'Arc", url }],
  ranges: [{ src: 'Rivermap', on: 'q', min: 5, gmin: 33, gmax: 105, max: 150 }],
} });

test('el medidor enlaza a su página y cada tope del rango lleva el color de su nivel', async () => {
  const old = globalThis.fetch, t = Date.now();
  globalThis.fetch = async () => ({ json: async () => ({ last: { t, tq: t, q: 89, h: null }, series: [[t, 89, null]], station: { name: "Vallon-Pont-d'Arc", url }, source: { staleHours: 6 } }) });
  try {
    const root = { innerHTML: '', querySelector: () => null };
    await mountFlowStatus(root, section('estado-test'));
    assert.match(root.innerHTML, /Nivel ideal/);
    assert.match(root.innerHTML, new RegExp(`<a href="${url}" target="_blank" rel="noopener">Vallon-Pont-d&#39;Arc · Hub&#39;Eau / Vigicrues \\(Francia\\) ↗</a>`));
    assert.match(root.innerHTML, /fs-r low">mín\. 5/);
    assert.match(root.innerHTML, /fs-r good">ideal 33–105 m³\/s</);
    assert.match(root.innerHTML, /fs-r vhigh">máx\. 150/);
  } finally { globalThis.fetch = old; }
});
