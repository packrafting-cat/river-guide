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

test('versión reducida: valor, tendencia y rango sin textos; avisa si pasa del máximo', async () => {
  const old = globalThis.fetch, t = Date.now(), ls = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => (k === 'rg-flow-compact' ? '1' : null), setItem() {} };
  const mini = await import('../public/js/flow-live.js?reducido');
  const run = async (q, id, when = t) => {
    globalThis.fetch = async () => ({ json: async () => ({ last: { t: when, tq: when, q, h: null }, trend: { q: { dir: 'down', on: 'q' } }, series: [[t, q, null]], station: { name: 'x', url }, source: { staleHours: 6 } }) });
    const root = { innerHTML: '', querySelector: () => null }, d = section(id);
    d.flow.stations[0].id = id; await mini.mountFlowStatus(root, d); return root.innerHTML;
  };
  try {
    const ok = await run(89, 'MINI1');
    assert.match(ok, /fs-mini good/); assert.match(ok, /89 m³\/s/); assert.match(ok, />↘</);
    assert.match(ok, /≥ 5,0</); assert.match(ok, />33–105</); assert.match(ok, /≤ 150</);
    assert.doesNotMatch(ok, /⚠️|fs-desc/);
    assert.match(await run(200, 'MINI2'), /fs-mini vhigh[\s\S]*⚠️/);
    assert.match(await run(89, 'MINI3', t - 9 * 36e5), /stale[\s\S]*⚠️ hace 9 h/);
  } finally { globalThis.fetch = old; globalThis.localStorage = ls; }
});

test('la ficha del mapa sale reducida de entrada y no depende de lo elegido en la ficha completa', async () => {
  const old = globalThis.fetch, t = Date.now(), ls = globalThis.localStorage;
  globalThis.fetch = async () => ({ json: async () => ({ last: { t, tq: t, q: 89, h: null }, series: [[t, 89, null]], station: { name: 'x', url }, source: { staleHours: 6 } }) });
  const run = async (store, tag) => {
    globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem() {} };
    const m = await import(`../public/js/flow-live.js?${tag}`), out = {};
    for (const w of ['map', undefined]) { const root = { innerHTML: '', querySelector: () => null }; await m.mountFlowStatus(root, section('mapa-test'), w); out[w || 'page'] = /fs-mini/.test(root.innerHTML); }
    return out;
  };
  try {
    assert.deepEqual(await run({}, 'mapa1'), { map: true, page: false });
    assert.deepEqual(await run({ 'rg-flow-compact': '0' }, 'mapa2'), { map: true, page: false });
    assert.deepEqual(await run({ 'rg-flow-compact-mapa': '0', 'rg-flow-compact': '1' }, 'mapa3'), { map: false, page: true });
  } finally { globalThis.fetch = old; globalThis.localStorage = ls; }
});

test('versión reducida sin estado: el aviso corto va en lugar del rango y nunca lleva color', async () => {
  const old = globalThis.fetch, t = Date.now(), ls = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.fetch = async () => ({ json: async () => ({ last: { t, tq: t, q: 8.6, h: null }, trend: { q: { dir: 'flat', on: 'q' } }, series: [[t, 8.6, null]], station: { name: 'x', url }, source: { staleHours: 6 } }) });
  const m = await import('../public/js/flow-live.js?sinestado');
  const st = section('x').flow.stations[0], ranges = [{ src: 'whitewater.guide', on: 'q', min: 1, gmin: 2, gmax: 5, max: 6 }];
  const run = async (flow) => { const root = { innerHTML: '', querySelector: () => null }; await m.mountFlowStatus(root, { id: 'sin-estado', kind: 'river', flow }, 'map'); return root.innerHTML; };
  const ref = (note, more) => run({ references: [{ ...st, note, ...more }], ranges });
  try {
    const deza = await ref('Mide aguas abajo de este tramo, a unos 5 km en línea recta, al final del Bajo Deza: recoge también el agua que entra por el camino.');
    assert.match(deza, /fs-mini none/); assert.match(deza, /8,6 m³\/s/); assert.match(deza, /fs-toggle/);
    assert.match(deza, /fs-lims"><span>Orientativo<\/span> · <span>5 km aguas abajo<\/span><\/span>/);
    assert.doesNotMatch(deza, /⚠️|fs-r |vhigh/);
    assert.match(await ref('Mide aguas arriba, a unos 1,4 km en línea recta del embarque.'), /1,4 km aguas arriba</);
    assert.match(await ref('Mide unos 600 m aguas abajo del desembarque, ya en el Bajo Arnego.'), />600 m aguas abajo</);
    assert.match(await ref('Mide mucho más abajo, a unos 10 km en línea recta del desembarque.'), />10 km aguas abajo</);
    assert.match(await ref('La estación está en el desembarque de este tramo.'), /<span>Orientativo<\/span><\/span>/);
    assert.match(await ref('Desactivación temporal por lecturas anómalas.'), /⚠️/);
    assert.match(await ref('Está cerca del tramo (a unos 3 km en línea recta).', { unconfirmed: true }), />Sin confirmar<\/span> · <span>a 3 km</);
    assert.match(await ref('Estación oficial situada en este tramo.', { direct: true }), /fs-mini none[\s\S]*>Sin rango</);
    assert.match(await run({ stations: [st] }), /fs-mini none[\s\S]*>Sin rango</);
  } finally { globalThis.fetch = old; globalThis.localStorage = ls; }
});
