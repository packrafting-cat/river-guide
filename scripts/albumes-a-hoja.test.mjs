// Álbum puesto en el panel → la fila de ese descenso en la hoja, y nada más.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { plan, readRows, run } from './albumes-a-hoja.mjs';
import { onRequest } from '../functions/api/companions/[[path]].js';

const HEAD = ['Río', 'Tramo', 'Dia', 'photosUrl', 'photos2Url', 'medidorUrl'];
const sheet = () => [HEAD, ['Segre', 'Final', '18/04/2022', 'a', 'b', 'm'], ['Segre', 'Final ', '13/12/2026', 'a', 'b', 'm'], ['Ter', '', '1/1/2026', 'x', 'y'], ['Sella', 'T1', '2/2/2026']];
const KEY = '2026-12-13|Segre|Final';
const fake = (values, { status, formula, shift } = {}) => {
  const calls = [];
  return { values, calls, api: async (path, init) => {
    calls.push(path.split('?')[0]);
    if (path.startsWith('/values/Rutas')) return { values: values.map((r) => [...r]) };
    if (path.startsWith('/values:batchGet')) return { valueRanges: new URLSearchParams(path.split('?')[1]).getAll('ranges').map(() => ({ values: [[formula ? '=A1' : 'a']] })) };
    if (status) throw Object.assign(Error('x'), { status });
    if (shift) values.splice(1, 0, ['Nuevo', '', '3/3/2026']);
    for (const { range, values: [v] } of JSON.parse(init.body).data) { const [, a, n, b] = range.match(/^Rutas!([A-Z]+)(\d+):([A-Z]+)\d+$/); assert.equal(a + b, 'DE'); const row = values[n - 1]; while (row.length < 5) row.push(''); [row[3], row[4]] = v; }
    return {};
  } };
};
test('escribe solo las dos celdas de su fila y guarda lo que había', async () => {
  const f = fake(sheet()), [x] = await run(f.api, { [KEY]: 'n' });
  assert.deepEqual([x.ok, x.row, x.before, x.after], [true, 3, ['a', 'b'], ['n', 'a']]);
  const want = sheet(); want[2] = ['Segre', 'Final ', '13/12/2026', 'n', 'a', 'm']; assert.deepEqual(f.values, want);
});
test('una fila sin álbumes, y repetir no vuelve a escribir', async () => {
  const f = fake(sheet()); await run(f.api, { '2026-02-02|Sella|T1': 'n' }); assert.deepEqual(f.values[4].slice(3), ['n', '']);
  f.calls.length = 0; assert.equal((await run(f.api, { '2026-02-02|Sella|T1': 'n' }))[0].ok, true); assert.deepEqual(f.calls, ['/values/Rutas']);
});
test('no escribe si se perdería un álbum, si no está la fila, si hay fórmula o sin permiso', async () => {
  const { rows } = readRows(sheet());
  assert.equal(plan(rows, { '2026-01-01|Ter|': 'n' }).done[0].problem, 'perder');
  assert.equal(plan(rows, { '2026-01-02|Ter|': 'n' }).done[0].problem, 'fila');
  for (const [o, p] of [[{ formula: true }, 'formula'], [{ status: 403 }, 'permiso']]) { const f = fake(sheet(), o); assert.equal((await run(f.api, { [KEY]: 'n' }))[0].problem, p); assert.deepEqual(f.values, sheet()); }
  await assert.rejects(run(fake(sheet(), { status: 500 }).api, { [KEY]: 'n' }));
});
test('si una fila se mueve en ese instante, se avisa', async () => assert.equal((await run(fake(sheet(), { shift: true }).api, { [KEY]: 'n' }))[0].problem, 'comprobar'));
test('si faltan las columnas, no toca nada', () => assert.throws(() => readRows([['Río', 'Tramo', 'Dia', 'photosUrl']])));
test('el recorrido en la D1: pendiente, pasado y, cuando la hoja lo tiene, manda la hoja', async () => {
  const sql = new DatabaseSync(':memory:'), make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => sql.prepare(q).run(...a) });
  const env = { DB: { prepare: (q) => make(q) }, ADMIN_TOKEN: 'k' };
  const go = async (path, method = 'GET', body, admin = true) => { const r = await onRequest({ env, params: { path: [path] }, request: new Request('https://x.test/api/companions/' + path, { method, body: body && JSON.stringify(body), headers: admin ? { authorization: 'Bearer k' } : {} }) }); return { status: r.status, body: await r.json() }; };
  const url = 'https://photos.app.goo.gl/n', old = 'https://photos.app.goo.gl/a', data = (albums) => go('data', 'POST', { companions: [{ id: 'ana' }], rows: [{ row: 3, d: '2026-12-13', r: 'Segre', s: 'Final', albums }] });
  await data([old]); await go('albumes', 'PUT', { key: KEY, url });
  for (const [p, m] of [['albumes-hoja', 'GET'], ['albumes-hoja', 'POST'], ['albumes-log', 'GET']]) assert.equal((await go(p, m, m === 'POST' ? { results: [] } : null, false)).status, 401);
  assert.deepEqual((await go('albumes-hoja')).body.albums, { [KEY]: url });
  await go('albumes-hoja', 'POST', { results: [{ key: KEY, url, problem: 'permiso' }] });
  assert.deepEqual((await go('albumes-hoja')).body.albums, { [KEY]: url }, 'se reintenta');
  await go('albumes-hoja', 'POST', { results: [{ key: KEY, url, ok: true, row: 3, before: [old, ''], after: [url, old] }] });
  assert.deepEqual((await go('albumes-hoja')).body.albums, {});
  assert.deepEqual((await go('albumes-log')).body[KEY].before, [old, '']);
  assert.deepEqual((await go('albumes')).body, { [KEY]: url }, 'el panel lo enseña hasta la siguiente lectura');
  await data([url, old]); assert.deepEqual((await go('albumes')).body, {});
});
