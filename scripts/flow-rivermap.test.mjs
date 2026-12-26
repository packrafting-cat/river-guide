// SAIH Ebro leído con la API de RiverMap: unidades, clave, límites y convivencia con el histórico.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/flow/[[path]].js';
import { EBRO_UUID, ebroFetch, ebroReady, stamp, toPoints } from '../functions/_lib/flow-rivermap.js';
import { flowAlertList } from './gauges.mjs';
import { mountFlow, mountFlowStatus } from '../public/js/flow-live.js';

const KEY = '11111111-2222-3333-4444-555555555555', HOUR = 36e5;
const T0 = Math.floor((Date.now() - 20 * 6e4) / 9e5) * 9e5, sec = (t) => t / 1000;
const good = () => ({ elapsedMs: 1, readings: { m3s: [{ ts: sec(T0 - 3 * HOUR), v: 10 }, { ts: sec(T0), v: 12.5 }], cm: [{ ts: sec(T0), v: 90 }] } });
async function withFetch(fn, run) {
  const old = globalThis.fetch, calls = [];
  globalThis.fetch = async (u, init) => { calls.push({ u: String(u), init }); return fn(String(u), init); };
  try { return await run(calls); } finally { globalThis.fetch = old; }
}
function world(key = KEY) {
  const sql = new DatabaseSync(':memory:');
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => { const r = sql.prepare(q).run(...a); return { meta: { rows_written: Number(r.changes) } }; }, all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const files = { '/data/flow-stations.json': ['A047', 'E051'].map((id) => ({ src: 'saih-ebro', id, name: id, url: 'https://www.saihebro.com/x', tramos: [`t-${id}`] })), '/data/flow-alerts.json': [] };
  const env = { ...(key ? { RIVERMAP_API_KEY: key } : {}), DB: { prepare: (q) => st(q), batch: async (l) => { const o = []; for (const x of l) o.push(await x.run()); return o; } },
    ASSETS: { fetch: async (u) => { const f = files[new URL(u).pathname]; return f ? Response.json(f) : new Response('<html>', { headers: { 'content-type': 'text/html' } }); } } };
  return async (path) => (await onRequest({ request: new Request(`https://x/api/flow/${path}`), env, params: { path: path.split('?')[0].split('/') }, waitUntil() {} })).json();
}

test('los UUID son los de scripts/rivermap-stations.json', () => {
  const known = JSON.parse(readFileSync(new URL('./rivermap-stations.json', import.meta.url), 'utf8')).estaciones;
  for (const [id, uuid] of Object.entries(EBRO_UUID)) assert.match(known[uuid]?.url || '', new RegExp(`${id}$`), id);
});
test('nivel en metros, caudal en m³/s; sin negativos ni valores raros', () => {
  assert.deepEqual(toPoints(good().readings).at(-1), { t: T0, q: 12.5, h: 0.9 });
  assert.deepEqual(toPoints({ m3s: [{ ts: 1, v: -2 }, { ts: 2, v: null }, { ts: null, v: 3 }] }), []);
  assert.equal(stamp(Date.UTC(2026, 11, 24, 8, 5)), '202612240805');
});
test('la clave va en la cabecera y cada consulta abarca 6 h como mucho', async () => {
  await withFetch(() => Response.json(good()), async (calls) => {
    const x = await ebroFetch('A047', 0, { RIVERMAP_API_KEY: ` ${KEY}\n` });
    assert.equal(x.points.at(-1).q, 12.5);
    assert.equal(calls.length, 2);
    for (const { u, init } of calls) {
      assert.doesNotMatch(u, new RegExp(KEY));
      assert.equal(init.headers['x-key'], KEY);
      const [a, b] = ['from', 'to'].map((k) => new URL(u).searchParams.get(k).replace(/(....)(..)(..)(..)(..)/, '$1-$2-$3T$4:$5Z')).map(Date.parse);
      assert.ok(b > a && b - a <= 6 * HOUR);
    }
  });
  await withFetch(() => Response.json(good()), async (calls) => { await ebroFetch('A047', Date.now() - HOUR, { RIVERMAP_API_KEY: KEY }); assert.equal(calls.length, 1); });
});
test('ningún error enseña la clave', async () => {
  const cases = [() => { throw new Error(`fallo con ${KEY}`); }, () => new Response(KEY, { status: 401 }), () => new Response(KEY, { status: 429 }), () => new Response(KEY), () => Response.json({ readings: null, key: KEY })];
  for (const c of cases) await withFetch(c, () => assert.rejects(ebroFetch('A047', 0, { RIVERMAP_API_KEY: KEY }), (e) => /^RiverMap/.test(e.message) && !e.message.includes(KEY)));
});
test('sin clave no se consulta RiverMap, y una estación sin emparejar no se consulta en ningún sitio', async () => {
  assert.equal(ebroReady('A047', {}), false);
  assert.equal(ebroReady('A145', { RIVERMAP_API_KEY: KEY }), false);
  await withFetch(() => Response.json(good()), async (calls) => {
    assert.equal((await world(null)('saih-ebro/E051?days=7')).last, null);
    assert.equal((await world()('saih-ebro/E051?days=7')).last, null);
    assert.equal(calls.length, 0);
    assert.equal((await world(null)('saih-ebro/A047?days=7')).last, null);
    assert.ok(calls.length && calls.every(({ u }) => u.startsWith('https://observatorioagua.miteco.es/')));
  });
});
test('con clave y GOTA sin servicio: el recolector guarda, la ficha tiene valor y serie, y el tramo sale en el mapa', async () => {
  await withFetch(() => Response.json(good()), async (calls) => {
    const api = world();
    const r = await api('refresh');
    assert.deepEqual([r.stations, r.refreshed, r.done[0].ok], [1, 1, true]);
    const n = calls.length, x = await api('saih-ebro/A047?days=7');
    assert.equal(calls.length, n); // recién leída: no se vuelve a consultar
    assert.deepEqual([x.last.q, x.last.h, x.series.length, x.trend.q.dir], [12.5, 0.9, 2, 'up']);
    assert.match(x.source.credit, /SAIH Ebro/);
    const l = await api('levels');
    assert.deepEqual([l.late, l.tramos['t-A047'].v, l.tramos['t-A047'].l], [0, 12.5, 'norange']);
  });
});
test('avisos y mapa: solo el rango que es de esa estación', () => {
  const s = (over) => ({ id: 'x', river: 'Ara', kind: 'river', flow: { stations: [{ src: 'saih-ebro', id: 'A040', api: false }], rangeStation: 'saih-ebro:A040', ranges: [{ src: 'whitewater.guide', on: 'q', min: 250, max: 380 }, { src: 'Rivermap', on: 'q', min: 5, max: 40 }], ...over } });
  assert.deepEqual(flowAlertList([s()])[0].ranges.map((r) => r.src), ['Rivermap']);
  assert.equal(flowAlertList([s({ rangeStation: 'saih-ebro:A383' })]).length, 0);
  assert.equal(flowAlertList([s({ stations: [{ src: 'saih-ebro', id: 'A145', api: false }] })]).length, 0);
});
test('la ficha usa las lecturas de la guía si son recientes, con el rango de su estación', async () => {
  const mk = (t) => ({ station: { name: 'Boltaña' }, source: { credit: 'SAIH Ebro' }, last: { t, q: 12.5, tq: t, h: null, th: null }, trend: { q: null, h: null }, series: [[t - HOUR, 12, null], [t, 12.5, null]], stats: null, days: 7 });
  const show = async (id, x) => {
    const live = { hidden: true }, body = { innerHTML: '', clientWidth: 600, querySelectorAll: () => [], querySelector: () => null };
    const root = { innerHTML: '', classList: { add() {} }, querySelector: (s) => (s === '.fl-body' ? body : s === '.fl-live' ? live : null) };
    const d = { id: `f-${id}`, kind: 'river', flow: { stations: [{ src: 'saih-ebro', id, api: false, name: 'SAIH Ebro', label: 'Boltaña', url: 'https://www.saihebro.com/x' }], rangeStation: `saih-ebro:${id}`, ranges: [{ src: 'Rivermap', on: 'q', min: 5, gmin: 8, gmax: 20, max: 40 }] } };
    // El SAIH no contesta al navegador; la guía sí.
    return withFetch((u) => (u.startsWith('https://www.saihebro.com/') ? new Response('', { status: 500 }) : Response.json(x)), async () => {
      mountFlow(root, d); await new Promise((r) => setTimeout(r, 20));
      const chart = body.innerHTML; await mountFlowStatus(root, d);
      return { chart, status: root.innerHTML, live: !live.hidden };
    });
  };
  const now = await show('A040', mk(T0));
  assert.match(now.chart, /Nivel ideal/); assert.match(now.chart, /data-days="1"/); assert.equal(now.live, true);
  assert.match(now.status, /Nivel ideal/);
  const old = await show('A059', mk(T0 - 10 * HOUR));
  assert.doesNotMatch(old.chart, /Nivel ideal/); assert.equal(old.live, false);
  assert.match(old.status, /Sin información de caudal en tiempo real/);
});
