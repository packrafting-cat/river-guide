// Medidores de los tramos de RiverMap: una consulta para todos, nivel con su rango, fuente a la vista y sin enseñar la clave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/flow/[[path]].js';
import { BLOCKED, catalogue, plainTerms } from '../functions/_lib/flow-rivermap-red.js';
import { applyRiverMapStation, flowAlertList, flowStationList, riverMapGaugeMap, applyOwnRiverMap } from './gauges.mjs';
import { mountFlowStatus } from '../public/js/flow-live.js';

const KEY = '11111111-2222-3333-4444-555555555555', MIN = 6e4, HOUR = 36e5;
const U = (n) => `0000000${n}-0000-4000-8000-000000000000`, SRC = U(9), T0 = Date.UTC(2026, 11, 24, 12), sec = (t) => t / 1000;
const GAUGES = { [U(1)]: { 'rm-1': ['q', 5, 10, 20, 40], 'rm-2': null }, [U(2)]: { 'rm-3': ['h', 0.6, 1.1, 1.1, 1.5] } };
const LIST = { stations: [{ id: U(1).toUpperCase(), name: 'Embrun', river: { fr: 'Durance' }, dataSourceId: SRC, sourceLinks: { fr: { flow: 'https://org.example/embrun', level: null } } }, { id: U(2), name: 'Sin enlace', river: {}, dataSourceId: SRC, sourceLinks: {} }, { id: U(5), name: 'Ajena', dataSourceId: SRC }, { id: U(6), name: 'Graus', dataSourceId: SRC, sourceLinks: { es: { flow: 'https://www.saihebro.com/tiempo-real/estacion-aforos-A145' } } }],
  sources: [{ id: SRC, name: 'Organismo', shortName: 'ORG', website: 'https://org.example/', countryCode: 'FR', licensingTerms: 'Datos con licencia [Abierta](https://org.example/lic).' }] };

function world(t, key = KEY) {
  const sql = new DatabaseSync(':memory:'), w = { now: T0, calls: [], q: 15, sql };
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => ({ meta: { rows_written: Number(sql.prepare(q).run(...a).changes) } }), all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const files = { '/data/flow-stations.json': [{ src: 'saih-ebro', id: 'A145', name: 'A145', tramos: ['esera'] }], '/data/flow-alerts.json': [], '/data/rivermap-medidores.json': GAUGES };
  const env = { ...(key ? { RIVERMAP_API_KEY: key } : {}), DB: { prepare: (q) => st(q), batch: async (l) => { const o = []; for (const x of l) o.push(await x.run()); return o; } }, ASSETS: { fetch: async (u) => Response.json(files[new URL(u).pathname]) } };
  t.mock.method(Date, 'now', () => w.now);
  t.mock.method(globalThis, 'fetch', async (u, init) => {
    w.calls.push(String(u)); assert.equal(init.headers['x-key'], KEY); assert.ok(!String(u).includes(KEY));
    if (w.fail) return new Response(KEY, { status: w.fail });
    if (/stations$/.test(u)) return Response.json(LIST);
    const one = { m3s: [{ ts: sec(w.now - 40 * MIN), v: 1 }, { ts: sec(w.now - 10 * MIN), v: w.q }], cm: [] };
    return Response.json({ readings: /stations\/readings/.test(u) ? { [U(1)]: one, [U(2)]: { cm: [{ ts: sec(w.now - 10 * MIN), v: 160 }] }, [U(5)]: one, [U(6)]: one } : one });
  });
  w.get = async (path) => (await onRequest({ request: new Request(`https://x/api/flow/${path}`), env, params: { path: path.split('?')[0].split('/') }, waitUntil() {} })).json();
  return w;
}

test('primero la lista, después las lecturas; una consulta trae todas y los niveles salen con su rango', async (t) => {
  const w = world(t);
  assert.equal((await w.get('levels')).lateRm, true);
  assert.equal((await w.get('rivermap')).more, true);
  assert.equal((await w.get('rivermap')).read, 3);
  assert.equal(w.calls.length, 2);
  const x = await w.get('levels');
  assert.equal(x.lateRm, undefined);
  assert.deepEqual(['rm-1', 'rm-2', 'rm-3'].map((k) => x.tramos[k].l), ['good', 'norange', 'vhigh']);
  assert.deepEqual([x.tramos['rm-1'].v, x.tramos['rm-3'].v], [15, 1.6]);
  assert.deepEqual([x.tramos.esera.l, x.tramos.esera.v], ['norange', 15]); // SAIH Ebro que solo llega por RiverMap
  w.now += 10 * MIN; assert.equal((await w.get('rivermap')).skipped, true); // como mucho una cada 25 min
  w.now += 20 * MIN; w.q = 50; assert.equal((await w.get('rivermap')).ok, true);
  assert.equal((await w.get('levels')).tramos['rm-1'].l, 'vhigh');
  assert.equal(w.calls.length, 3); assert.match(w.calls[2], /from=90$/);
  w.now += 7 * HOUR; assert.equal((await w.get('levels')).tramos['rm-1'].l, 'stale');
});
test('la ficha dice de quién es el dato y con qué licencia; un medidor ajeno no se sirve', async (t) => {
  const w = world(t);
  assert.ok((await w.get(`rivermap/${U(1)}`)).error); // aún no se sabe de quién es
  await w.get('rivermap');
  const x = await w.get(`rivermap/${U(1)}?days=1`);
  assert.deepEqual([x.station.name, x.station.url, x.source.credit, x.source.short, x.source.licenseUrl, x.last.q], ['Embrun · Durance', 'https://org.example/embrun', 'Organismo', 'ORG', 'https://org.example/lic', 15]);
  assert.match((await w.get(`rivermap/${U(2)}?days=1`)).station.url, /graph\.rivermap\.org/);
  assert.ok((await w.get(`rivermap/${U(5)}`)).error);
  const f = await w.get('rivermap?fuentes=1');
  assert.deepEqual([f.sources[0].name, f.sources[0].stations, f.sources[0].tramos], ['Organismo', 3, 3]);
});
test('una fuente que no lo permite no se enseña', async (t) => {
  const w = world(t); BLOCKED.add(SRC); t.after(() => BLOCKED.delete(SRC));
  await w.get('rivermap'); await w.get('rivermap');
  assert.deepEqual((await w.get('levels')).tramos, {}); assert.ok((await w.get(`rivermap/${U(1)}`)).error);
});
test('un fallo no borra lo leído ni enseña la clave, y sin clave no se consulta nada', async (t) => {
  const w = world(t); await w.get('rivermap'); await w.get('rivermap');
  w.now += 30 * MIN; w.fail = 429;
  const e = await w.get('rivermap'); assert.match(e.error, /429/); assert.ok(!JSON.stringify([e, await w.get('rivermap?fuentes=1')]).includes(KEY));
  assert.equal((await w.get('levels')).tramos['rm-1'].v, 15);
  const s = world({ mock: { method() {} } }, null), n = w.calls.length;
  assert.equal((await s.get('rivermap')).off, true); assert.equal((await s.get('levels')).lateRm, undefined); assert.equal(w.calls.length, n);
});
test('catálogo: sin fuente conocida no entra, y los enlaces raros se quitan', () => {
  const c = catalogue({ stations: [{ id: U(1), name: 'X', dataSourceId: 'otra' }, { id: U(2), name: 'Y', dataSourceId: SRC, sourceLinks: { en: { flow: 'javascript:alert(1)' } } }], sources: LIST.sources }, GAUGES);
  assert.deepEqual(Object.keys(c.st), [U(2)]); assert.equal(c.st[U(2)][2], null);
  assert.deepEqual(plainTerms('Bajo (LO 2.0)[ https://e.fr/lo.pdf], abierta'), { text: 'Bajo LO 2.0, abierta', link: 'https://e.fr/lo.pdf' });
  assert.deepEqual(plainTerms('Ver [**CC BY**](https://cc.org/by) *ya*'), { text: 'Ver CC BY ya', link: 'https://cc.org/by' });
});
test('la ficha del tramo da el nivel con el medidor de RiverMap, sin avisos ni lectura en bloque', async () => {
  const s = { id: 'rm-1', kind: 'river', grade: 'III', links: { rivermapGauge: `https://graph.rivermap.org/calibration/${U(1)}.Q` }, flow: { ranges: [{ src: 'Rivermap', on: 'q', min: 5, gmin: 10, gmax: 20, max: 40 }] } };
  applyRiverMapStation(s);
  assert.deepEqual(riverMapGaugeMap([s]), { [U(1)]: { 'rm-1': ['q', 5, 10, 20, 40] } });
  assert.deepEqual(flowStationList([], [s]), []); assert.deepEqual(flowAlertList([]), []);
  const old = globalThis.fetch, t = Date.now();
  globalThis.fetch = async () => ({ json: async () => ({ last: { t, tq: t, q: 15, h: null }, series: [[t, 15, null]], station: { name: 'Embrun · Durance', url: 'https://org.example/embrun' }, source: { credit: 'Organismo' } }) });
  try {
    const root = { innerHTML: '', querySelector: () => null }; await mountFlowStatus(root, s);
    assert.match(root.innerHTML, /Nivel ideal/); assert.match(root.innerHTML, /Embrun · Durance/); assert.match(root.innerHTML, /Organismo/);
  } finally { globalThis.fetch = old; }
});
test('tramo nuestro: el medidor de RiverMap va el último y solo con el rango de RiverMap', async () => {
  const at = { 7: { station: U(1), indirect: true } }, mk = (st) => ({ id: 'x', kind: 'river', links: { rivermap: 'https://rivermap.org/hinweise.php?id=7' }, flow: { ...(st ? { stations: [st] } : {}), ranges: [{ src: 'Packrafting.cat', on: 'q', min: 1, gmin: 2, gmax: 3, max: 4 }, { src: 'Rivermap', on: 'q', min: 5, gmin: 10, gmax: 20, max: 40 }] } });
  const own = { src: 'hubeau', id: 'A1', api: true, name: 'H', url: 'https://h' }, s = mk(own), solo = mk();
  for (let i = 0; i < 2; i++) applyOwnRiverMap([s, solo], (id) => at[id]);
  assert.deepEqual(s.flow.stations.map((x) => x.src), ['hubeau', 'rivermap']); assert.equal(solo.flow.stations.length, 1); assert.match(solo.flow.stations[0].name, /indirecto/);
  assert.deepEqual(flowStationList([s]).map((x) => x.src), ['hubeau']); assert.deepEqual(flowAlertList([s])[0].stations, ['hubeau:A1']); assert.deepEqual(flowAlertList([solo]), []);
  const old = globalThis.fetch, t = Date.now();
  globalThis.fetch = async (u) => ({ json: async () => (String(u).includes('hubeau') ? { error: 'x' } : { last: { t, tq: t, q: 15, h: null }, series: [], station: { name: 'Embrun' }, source: {} }) });
  try {
    for (const x of [s, solo]) { const root = { innerHTML: '', querySelector: () => null }; await mountFlowStatus(root, x); assert.match(root.innerHTML, /Nivel ideal/); assert.doesNotMatch(root.innerHTML, /Rango según/); }
  } finally { globalThis.fetch = old; }
});
test('en el mapa, el medidor de RiverMap con rango manda sobre una lectura nuestra sin rango', async (t) => {
  const w = world(t); w.now += 24 * HOUR; GAUGES[U(1)].esera = ['q', 5, 6, 8, 12]; t.after(() => { delete GAUGES[U(1)].esera; });
  await w.get('rivermap'); await w.get('rivermap');
  assert.equal((await w.get('levels')).tramos.esera.l, 'vhigh');
});
