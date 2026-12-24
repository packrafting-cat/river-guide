// Histórico diario del SAIH Ebro sin caudal en directo: API, día suelto y bloque de la ficha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/flow/[[path]].js';
import { mountFlow, mountFlowStatus } from '../public/js/flow-live.js';

const DAY = 864e5, d8 = (t) => Number(new Date(t).toISOString().slice(0, 10).replaceAll('-', ''));
const today = Math.floor(Date.now() / DAY) * DAY;
const days = Array.from({ length: 800 }, (_, i) => [d8(today - (800 - i) * DAY), 10 + (i % 5), 5, 40 + (i === 790 ? 500 : 0), 1, 0.9, 1.4]);
function env() {
  const sql = new DatabaseSync(':memory:');
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => { const r = sql.prepare(q).run(...a); return { meta: { rows_written: Number(r.changes) } }; }, all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const files = { '/data/flow-stations.json': [{ src: 'saih-ebro', id: 'A047', name: 'Capella', url: 'https://www.saihebro.com/x', tramos: ['isabena'] }],
    '/data/sections/isabena.json': { id: 'isabena', country: 'España', flow: { stations: [{ src: 'saih-ebro', id: 'A047', api: false }] } },
    '/data/caudal-historico/saih-ebro/A047.json': { days } };
  return { DB: { prepare: (q) => st(q), batch: async (l) => { const o = []; for (const x of l) o.push(await x.run()); return o; } },
    ASSETS: { fetch: async (u) => { const f = files[new URL(u).pathname]; return f ? Response.json(f) : new Response('<html>', { headers: { 'content-type': 'text/html' } }); } } };
}
const call = async (path) => (await onRequest({ request: new Request(`https://x/api/flow/${path}`), env: env(), params: { path: path.split('?')[0].split('/') }, waitUntil() {} })).json();

test('la API da el histórico con sus extremos reales y sin valor actual', async () => {
  const x = await call('saih-ebro/A047?days=365');
  assert.equal(x.last, null);
  assert.ok(x.series.length >= 363 && x.series.every((p) => p.length === 3));
  assert.equal(x.stats.q.max, 540);
  assert.equal(x.daily.extremes, true);
  assert.equal(d8(x.daily.until), days.at(-1)[0]);
  assert.ok((await call('saih-ebro/A047?days=all')).series.length > 0);
});
test('el caudal de un día pasado sale del histórico', async () => {
  const [d] = days[100], iso = `${d}`.replace(/(....)(..)(..)/, '$1-$2-$3');
  const x = await call(`day?t=isabena&d=${iso}`);
  assert.deepEqual(x.readings[0].q, { v: days[100][1], min: 5, max: 40, mean: true });
});
test('la ficha enseña el histórico sin hacerlo pasar por caudal actual', async () => {
  const old = globalThis.fetch;
  const api = await call('saih-ebro/A047?days=365');
  api.series.splice(100, 60); // hueco de dos meses
  globalThis.fetch = async () => ({ json: async () => api });
  try {
    const body = { innerHTML: '', clientWidth: 600, querySelectorAll: () => [], querySelector: () => null };
    const root = { innerHTML: '', classList: { add() {} }, querySelector: (s) => (s === '.fl-body' ? body : null) };
    const d = { id: 'isabena', kind: 'river', flow: { stations: [{ src: 'saih-ebro', id: 'A047', api: false, name: 'SAIH Ebro', label: 'Capella', url: 'https://www.saihebro.com/x' }], ranges: [{ src: 'Rivermap', on: 'q', min: 5, gmin: 8, gmax: 20, max: 40 }] } };
    mountFlow(root, d);
    await new Promise((r) => setTimeout(r, 5));
    assert.match(body.innerHTML, /Sin caudal en directo/);
    assert.match(body.innerHTML, /Histórico hasta el/);
    assert.equal(body.innerHTML.match(/class="line" d="([^"]+)"/)[1].match(/M/g).length, 2); // no une el hueco
    assert.doesNotMatch(body.innerHTML, /fl-now|fl-val|fl-status|medias diarias: los picos/);
    await mountFlowStatus(root, d);
    assert.match(root.innerHTML, /Sin información de caudal en tiempo real/);
    assert.doesNotMatch(root.innerHTML, /histórico\)/);
  } finally { globalThis.fetch = old; }
});
