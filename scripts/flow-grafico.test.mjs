import test from 'node:test';
import assert from 'node:assert/strict';
import { limits, mountFlow, spread } from '../public/js/flow-live.js';
import { uuidFetch } from '../functions/_lib/flow-rivermap.js';
import { redFetch } from '../functions/_lib/flow-rivermap-red.js';

test('topes del rango, de abajo arriba; con un solo ideal, un solo rótulo', () => {
  assert.deepEqual(limits({ min: 6, gmin: 28, gmax: 125, max: 200 }), [[6, 'low', 'mín. '], [28, 'good', ''], [125, 'good', ''], [200, 'vhigh', 'máx. ']]);
  assert.deepEqual(limits({ min: 4, gmin: 6, gmax: 6, max: null }), [[4, 'low', 'mín. '], [6, 'good', 'ideal ']]);
  assert.deepEqual(limits(null), []);
});
test('los rótulos juntos se separan sin salirse', () => {
  for (const ys of [[148, 147, 146, 145], [12, 11, 10], [100, 60, 20], [5, 5, 5]]) {
    const o = spread(ys, 12, 10, 148);
    o.forEach((y, i) => assert.ok(y >= 10 && y <= 148 && (!i || o[i - 1] - y >= 12), `${ys} → ${o}`));
  }
});

async function draw(range, qs) {
  const old = globalThis.fetch, now = Date.now(), series = qs.map((q, i) => [now - (qs.length - 1 - i) * 36e5, q, null]), t = series.at(-1)[0], id = `G${Math.random()}`;
  globalThis.fetch = async () => ({ json: async () => ({ last: { t, tq: t, q: qs.at(-1), h: null }, series, stats: {}, station: {}, source: { credit: 'x', staleHours: 6 } }) });
  const body = { innerHTML: '', clientWidth: 600, querySelector: () => null, querySelectorAll: () => [] };
  const el = { classList: { add() {} }, innerHTML: '', querySelector: (s) => (s === '.fl-body' ? body : null) };
  try {
    mountFlow(el, { id, flow: { stations: [{ src: 'hubeau', id, api: true, name: 'x', url: 'https://x.es' }], ranges: range ? [{ src: 'Rivermap', on: 'q', ...range }] : [] } });
    await new Promise((r) => setTimeout(r, 20));
    return body.innerHTML;
  } finally { globalThis.fetch = old; }
}
test('el mínimo y el ideal se ven aunque el río vaya muy por debajo', async () => {
  const h = await draw({ min: 6, gmin: 28, gmax: 125, max: 200 }, [5, 5, 5]);
  assert.equal(h.match(/class="lim /g).length, 4);
  for (const t of ['mín. 6', '28', 'ideal', '125', 'máx. 200']) assert.ok(h.includes(`>${t}</text>`), t);
  assert.match(h, /class="now"[^>]*fill="#4d4d4d"/);
  assert.match(h, /data-days="3" aria-pressed="true"/);
});
test('un máximo muy lejano se anota arriba, sin aplastar la curva', async () => {
  const h = await draw({ min: 10, gmin: 20, gmax: 70, max: 1200 }, [30, 32, 31]);
  assert.match(h, />máx\. 1[.]?200 ↑</); assert.equal(h.match(/class="lim /g).length, 3);
  assert.ok(Number(h.match(/data-hi="([^"]+)"/)[1]) < 100);
});
test('sin rango no hay topes, barra ni color', async () => {
  assert.doesNotMatch(await draw(null, [5, 6]), /class="lim|class="tag|class="now"|Rango según/);
});

test('RiverMap: la primera vez pide 3 días en trozos de 6 h; si falla uno antiguo, vale lo demás', async () => {
  const old = globalThis.fetch, asked = [];
  globalThis.fetch = async (u) => { asked.push(String(u)); if (asked.length === 5) throw new Error('x'); return { ok: true, status: 200, json: async () => ({ readings: { m3s: [{ ts: Math.floor(Date.now() / 1000) - 60, v: 5 }] } }) }; };
  try {
    const env = { RIVERMAP_API_KEY: '00000000-0000-0000-0000-000000000000' }, id = 'c22f7b73-a0e0-53f4-a302-7b8151102cbe';
    const { points } = await uuidFetch(id, null, env, 72);
    assert.equal(asked.length, 12); assert.ok(points.length >= 11);
    asked.length = 0; await uuidFetch(id, Date.now() - 36e5, env, 72); assert.equal(asked.length, 1, 'después, solo lo que falta');
    asked.length = 0; await uuidFetch(id, null, env); assert.equal(asked.length, 2, 'el Ebro sigue con 12 h');
  } finally { globalThis.fetch = old; }
});

test('RiverMap: dos fichas nuevas seguidas no agotan el límite de la clave', async () => {
  const old = globalThis.fetch; let asked = 0, turn = 0;
  globalThis.fetch = async () => { asked++; return { ok: true, status: 200, json: async () => ({ readings: { m3s: [] } }) }; };
  const DB = { prepare: () => ({ bind: (k, now, limit) => ({ first: async () => (turn < limit ? ((turn = Number(now)), { k }) : null) }) }) };
  const env = { RIVERMAP_API_KEY: '00000000-0000-0000-0000-000000000000', DB }, id = 'c22f7b73-a0e0-53f4-a302-7b8151102cbe';
  try {
    await redFetch(id, null, env); assert.equal(asked, 12);
    asked = 0; await redFetch(id, null, env); assert.equal(asked, 2, 'sin turno, 12 h');
    turn = 0; asked = 0; await redFetch(id, Date.now() - 36e5, env); assert.equal(asked, 1); assert.equal(turn, 0, 'una lectura normal no gasta el turno');
    asked = 0; await redFetch(id, null, { ...env, DB: null }); assert.equal(asked, 2, 'sin base de datos');
  } finally { globalThis.fetch = old; }
});

test('la fila «Mín. · Óptimo · Máx.» solo falta donde el bloque ya enseña el rango', async () => {
  const { rangeInBlock } = await import('../public/js/rango-modelo.js');
  const ranges = [{ src: 'Rivermap', on: 'q', min: 6, gmin: 78, gmax: 200, max: 250 }], st = (o) => ({ ranges, stations: [{ src: 'x', id: '1', ...o }] });
  assert.equal(rangeInBlock(st({ api: true })), true);
  assert.equal(rangeInBlock(st({ src: 'saih-ebro' })), true, 'lo lee el navegador');
  for (const f of [st({ api: false }), st({ api: true, reference: true }), { ranges }, { ranges: [], stations: [{ api: true }] }, null]) assert.equal(rangeInBlock(f), false);
});
test('si no hay gráfico con el rango, el bloque lo escribe', async () => {
  const r = { min: 10, gmin: 15, gmax: 30, max: 40 };
  assert.match(await draw(r, [5]), /Rango recomendado \(Rivermap\): mín\. 10 m³\/s · ideal 15–30 m³\/s · máx\. 40 m³\/s\./, 'una sola lectura no da gráfico');
  assert.doesNotMatch(await draw(r, [5, 6, 7]), /Rango recomendado/);
  assert.doesNotMatch(await draw(null, [5]), /Rango recomendado/);
});
