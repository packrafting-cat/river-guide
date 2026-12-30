import test from 'node:test';
import assert from 'node:assert/strict';
import { grade, candidate, licenseOf, wwId, lineOf } from './external/wwguide-tramos.mjs';

const node = (x = {}) => ({ id: '11111111-2222-3333-4444-555555555555', name: 'Classic', difficulty: 2.5, difficultyXtra: 'III+', distance: 6, river: { name: 'Tea' }, region: { id: 'r', name: 'Galicia' },
  putIn: { coordinates: [-8.45, 42.23, 100] }, takeOut: { coordinates: [-8.5, 42.2, 50] }, seasonNumeric: [], tags: [], ...x });
const ours = (x = {}) => ({ id: 'tea-a', row: 5, river: 'Río Tea', section: 'A', start: [42.23, -8.45], end: [42.2, -8.5], map: true, web: true, uuid: null, ...x });

test('grado decimal a romano, con el paréntesis', () => {
  assert.equal(grade(2.5, 'III+'), 'II-III (III+)'); assert.equal(grade(4), 'IV'); assert.equal(grade(4, '(V, X)'), 'IV (V, X)'); assert.equal(grade(0), ''); assert.equal(grade(6), 'VI');
});
test('cruce: río nuevo, el mismo tramo, fila sin coordenadas y ya enlazado', () => {
  assert.deepEqual([candidate(node(), []).kind, candidate(node(), []).light], ['rio-nuevo', 'verde']);
  assert.equal(candidate(node(), [ours()]).kind, 'mismo');
  assert.equal(candidate(node(), [ours({ start: null, end: null })]).kind, 'sin-coordenadas');
  assert.equal(candidate(node(), [ours({ uuid: node().id })]).kind, 'enlazado');
  assert.equal(candidate(node(), []).p[0], 42.23, 'latitud primero');
});
test('datos dudosos: sin embarque, ola, km imposibles', () => {
  assert.equal(candidate(node({ putIn: null }), []).light, 'rojo');
  assert.equal(candidate(node({ takeOut: { coordinates: [-8.45, 42.23] } }), []).light, 'naranja');
  assert.match(candidate(node({ distance: 1 }), []).why.join(), /Dice 1 km/);
});
test('licencia: tramo, región y general; las cerradas y ND quedan señaladas', () => {
  assert.equal(licenseOf(node()).open, true);
  assert.equal(licenseOf(node({ region: { license: { name: 'Copyrighted', url: null } } })).open, false);
  assert.equal(licenseOf(node({ license: { name: 'ND', url: 'https://creativecommons.org/licenses/by-nc-nd/4.0/' } })).open, false);
  const c = candidate(node({ license: { name: 'Copyrighted', url: null }, season: 'After rain', flowsText: 'x' }), []);
  assert.deepEqual([c.open, c.season, c.flowText], [0, '', '']); assert.match(c.why.join(), /Derechos reservados/);
});
test('no guarda la descripción de sus autores; enlace y trazado', () => {
  assert.ok(!JSON.stringify(candidate(node({ description: 'TEXTO AJENO' }), [])).includes('TEXTO AJENO'));
  assert.equal(wwId('https://whitewater.guide/regions/a/sections/889467EA-c2fa-11ea-a7e6-3b85c63e314c'), '889467ea-c2fa-11ea-a7e6-3b85c63e314c');
  assert.equal(lineOf(node({ shape: [[0, 0], [1, 1]] })), null);
});

test('API de decisiones: sin sesión no entra; guarda, exporta y deshace', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { onRequest } = await import('../functions/api/wwguide/[[path]].js');
  const db = new DatabaseSync(':memory:');
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), run: async () => { db.prepare(sql).run(...a); return {}; }, all: async () => ({ results: db.prepare(sql).all(...a) }) });
  const DB = { prepare: (s) => st(s), batch: async (l) => { for (const x of l) await x.run(); } };
  const call = async (body, token = 'k', path = []) => { const r = await onRequest({ request: new Request('https://x/api/wwguide', { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) }), env: { DB, ADMIN_TOKEN: 'k' }, params: { path } }); return { status: r.status, ...(await r.json()) }; };
  const uuid = node().id;
  assert.notEqual((await call(null, 'mala')).status, 200);
  assert.equal((await call({ items: [{ uuid: 'no', action: 'add' }] })).status, 400);
  assert.equal((await call({ items: [{ uuid, action: 'same' }] })).status, 400, 'falta con cuál es el mismo');
  assert.equal((await call({ items: [{ uuid, action: 'add' }] })).saved, 1);
  assert.equal((await call()).decisions[uuid].a, 'add');
  assert.equal((await call(null, 'k', ['summary'])).counts.add, 1);
  assert.deepEqual((await call(null, 'mala', ['capa'])).uuids, [uuid], 'la lista de elegidos es pública');
  await call({ items: [{ uuid, action: 'none' }] });
  assert.deepEqual((await call()).decisions, {});
});

test('capa del mapa: solo los elegidos, sin los que ya tienen ficha nuestra, y rangos solo con unidad', async () => {
  const { layer, wwSection, wwDetail, kmOf } = await import('./wwguide-capa.mjs');
  const { wwNote } = await import('../public/js/wwguide-layer.js');
  const a = candidate(node({ difficultyXtra: 'V, X' }), []), b = candidate(node({ id: '22222222-2222-3333-4444-555555555555' }), [ours({ uuid: '22222222-2222-3333-4444-555555555555' })]);
  assert.deepEqual(layer([a, b], []).length, 0);
  const same = candidate(node({ id: '33333333-2222-3333-4444-555555555555' }), [ours()]), bad = { ...a, uuid: 'x', light: 'rojo' }, demo = { ...a, uuid: 'y', rg: 'Test region' }, all = [a, b, same, bad, demo];
  assert.deepEqual(layer(all, all.map((x) => x.uuid)).map((x) => x.uuid), [a.uuid], 'al elegirlos todos, sin repetidos, erróneos ni pruebas');
  assert.deepEqual(layer([a, b], [a.uuid, b.uuid]).map((x) => x.uuid), [a.uuid]);
  const later = { ...a, kind: 'mismo', targets: [{ id: 'esera-congosto-de-seira', map: false }] };
  assert.equal(layer([later], [a.uuid]).length, 1); assert.equal(layer([later], [a.uuid], new Set(['esera-congosto-de-seira'])).length, 0, 'publicado después de hacer la lista');
  assert.equal(kmOf({ km: 800, p: [56.8, -5], e: [56.806, -5] }), 0.8, 'metros apuntados como km');
  assert.equal(kmOf({ km: 450, p: [51, -74], e: [51.5, -78] }), 450); assert.equal(kmOf({ km: 0 }), null);
  const line = [[1, 2], [3, 4], [5, 6]], i = wwSection(a, line), d = wwDetail({ ...a, flow: { u: '', min: 1.8 }, level: { u: 'm', min: 0.8, opt: 1.4, max: null } }, line);
  assert.deepEqual([i.id, i.ww, i.f, i.tr], [`ww-${a.uuid}`, 1, 1, 1], 'con ficha propia, como los demás');
  assert.deepEqual(d.flow.ranges, [{ src: 'whitewater.guide', on: 'h', min: 0.8, max: null, gmin: 1.1, gmax: 1.4 }], 'sin unidad no hay número');
  assert.equal(wwDetail({ ...a, flow: { u: 'cfs', min: 100, opt: 200, max: 400 } }).flow.ranges[0].max, 11.3, 'pies cúbicos a m³/s');
  assert.deepEqual([d.id, d.done, d.line], [i.id, false, line]); assert.match(d.highlights, /marcado con una X/);
  assert.match(wwNote(d), /CC BY-NC-SA/); assert.match(wwNote(d), /whitewater\.guide\/regions/);
  const { sectionFile } = await import('../functions/_lib/section-file.js'), seen = [];
  const env = { ASSETS: { fetch: async (u) => { seen.push(u.pathname); return Response.json({ [d.id]: d }); } } };
  assert.equal((await sectionFile(env, { url: 'https://x/' }, d.id)).river, 'Tea'); assert.deepEqual(seen, ['/data/ww/11.json']);
});
