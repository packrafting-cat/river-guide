import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/companions/[[path]].js';
import { DatabaseSync } from 'node:sqlite';
import { daysOf, googleDay, lacking, marcadasDe, pendingAlbums, photosOn, sheetAlbums, sortDays, toggle, tripKey } from '../public/admin/companeros/fotos/albumes.js';
import { normalizePhotoSelection, publicPhotoSelections } from '../functions/_lib/companion-photos.js';

const at = (d) => ({ t: Date.parse(d + 'T12:00:00Z') });
test('un elemento por día, con sus tramos y sin repetir el álbum; lo que no tiene fecha, aparte', () => {
  const l = daysOf([
    { row: 1, r: 'Noguera', s: 'A', d: '2026-09-26', people: 26, albums: ['a'] }, { row: 2, r: 'Noguera', s: 'B', d: '2026-09-26', people: 20, albums: ['a', 'b'] },
    { row: 3, r: 'Ter', d: null }, { row: 4, r: 'Ter', d: null },
  ]);
  assert.equal(l.length, 3); assert.deepEqual(l[0].trips.map((t) => t.s), ['A', 'B']); assert.deepEqual(l[0].albums, ['a', 'b']);
  assert.equal(l[0].people, 20); assert.ok(l[0].group);
});
test('orden: menos gente primero y sin álbum al final, o por fecha', () => {
  const l = daysOf([{ d: '2026-01-01', people: 1 }, { d: '2025-01-01', people: 5, albums: ['a'] }, { d: '2024-01-01', people: 2, albums: ['b'] }]);
  assert.deepEqual(sortDays(l, 'gente').map((x) => x.d.slice(0, 4)), ['2024', '2025', '2026']);
  assert.deepEqual(sortDays(l, 'fecha').map((x) => x.d.slice(0, 4)), ['2026', '2025', '2024']);
});
test('el álbum del tramo de otro año no se enseña como si fuera de ese día (Segre, 2022 y 2026)', () => {
  const x = photosOn([at('2022-04-18'), at('2022-04-18')], '2026-12-13', ['2022-04-18', '2026-12-13']);
  assert.deepEqual(x.list, []); assert.deepEqual(x.others, [{ d: '2022-04-18', n: 2 }]);
});
test('de un álbum de varios días, solo las de ese; sin ninguna, las del día de al lado si no es otro descenso', () => {
  const p = [at('2026-09-25'), at('2026-09-26'), {}];
  assert.deepEqual(photosOn(p, '2026-09-26').list, [p[1]]);
  const n = photosOn(p, '2026-09-27', ['2026-09-27']); assert.deepEqual(n.list, [p[1]]); assert.equal(n.near, '2026-09-26');
  assert.deepEqual(photosOn(p, '2026-09-27', ['2026-09-26', '2026-09-27']).list, []);
  assert.deepEqual(photosOn(p, '').list, []);
});
test('un álbum sin fechas se enseña, avisando', () => { const x = photosOn([{}, {}], '2026-09-26'); assert.equal(x.list.length, 2); assert.ok(x.undated); });
test('marcar y desmarcar una candidata', () => {
  const p = { url: 'https://x.test/1' };
  assert.deepEqual(toggle(toggle([], p), { url: p.url }), []);
});
test('las candidatas se guardan, con tope, y nunca son públicas', () => {
  const p = { url: 'https://x.test/1', source: 'https://photos.app.goo.gl/x', title: 'Ter' };
  const s = normalizePhotoSelection({ candidates: [p, p] });
  assert.equal(s.candidates.length, 1);
  assert.equal(normalizePhotoSelection({ candidates: Array(41).fill(p) }), null);
  assert.deepEqual(publicPhotoSelections({ ana: s }, [{ id: 'ana', publish: true }]).ana, {});
});
test('búsqueda de un día en Google Fotos', () => assert.equal(decodeURIComponent(googleDay('2026-12-13')), 'https://photos.google.com/u/1/search/13 de diciembre de 2026'));
test('el álbum del día pasa a la hoja sin perder los que solo están en esa fila', () => {
  const rows = [{ row: 26, d: '2022-04-18', r: 'Segre', s: 'Final', albums: ['a', 'b'] }, { row: 800, d: '2026-12-13', r: 'Segre', s: 'Final', albums: ['a', 'b'] }, { row: 9, d: '2026-01-01', r: 'Ter', s: '', albums: ['x', 'y'] }];
  assert.deepEqual(sheetAlbums(rows[1], 'n', rows), { first: 'n', second: 'a', lost: [] });
  assert.deepEqual(sheetAlbums(rows[2], 'n', rows), { first: 'n', second: 'x', lost: ['y'] });
  const fix = { [tripKey(rows[1])]: 'n' };
  assert.deepEqual(pendingAlbums(rows, fix).map((x) => x.row.row), [800]);
  assert.equal(pendingAlbums([{ ...rows[1], albums: ['n', 'a'] }], fix).length, 0, 'cuando la hoja ya lo tiene, deja de estar pendiente');
});
test('guardar y quitar el álbum de un descenso, solo administración', async () => {
  const sql = new DatabaseSync(':memory:'), make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => sql.prepare(q).run(...a) });
  const env = { DB: { prepare: (q) => make(q) }, ADMIN_TOKEN: 'k' };
  const go = async (path, method = 'GET', body, admin = true) => { const r = await onRequest({ env, params: { path: [path] }, request: new Request('https://x.test/api/companions/' + path, { method, body: body && JSON.stringify(body), headers: admin ? { authorization: 'Bearer k' } : {} }) }); return { status: r.status, body: await r.json() }; };
  await go('data', 'POST', { companions: [{ id: 'ana' }], rows: [{ row: 1, d: '2026-12-13', r: 'Segre', s: 'Final' }] });
  const key = '2026-12-13|Segre|Final', url = 'https://photos.app.goo.gl/abc';
  assert.equal((await go('albumes', 'GET', null, false)).status, 401);
  assert.equal((await go('albumes', 'PUT', { key, url }, false)).status, 401);
  assert.equal((await go('albumes', 'PUT', { key, url: 'https://otra.test/a' })).status, 400);
  assert.equal((await go('albumes', 'PUT', { key: '2026-12-14|Segre|Final', url })).status, 404);
  assert.equal((await go('albumes', 'PUT', { key, url })).status, 200);
  assert.deepEqual((await go('albumes')).body, { [key]: url });
  assert.equal((await go('sin-fotos', 'PUT', { key, on: true }, false)).status, 401);
  assert.equal((await go('sin-fotos', 'PUT', { key: '2026-12-14|x|', on: true })).status, 404);
  for (let i = 0; i < 2; i++) assert.equal((await go('sin-fotos', 'PUT', { key, on: true })).status, 200);
  assert.deepEqual((await go('sin-fotos')).body, { [key]: true });
  await go('sin-fotos', 'PUT', { key, on: false }); assert.deepEqual((await go('sin-fotos')).body, {});
  await go('albumes', 'PUT', { key, url: null }); assert.deepEqual((await go('albumes')).body, {});
});
test('descensos sin fotos de su día: cada fila por separado, y el álbum de otro descenso del mismo día', () => {
  const al = { bueno: [at('2026-06-08')], viejo: [at('2024-06-08')], sinfecha: [{}], roto: null }, of = (u) => al[u];
  const rows = [{ row: 1, albums: ['bueno'] }, { row: 2, albums: ['viejo'] }, { row: 3 }, { row: 4, albums: ['sinfecha'] }, { row: 5, albums: ['roto'] }, { row: 6, albums: ['viejo'] }];
  const x = lacking(rows, '2026-06-08', of, { settled: (r) => r.row === 6 });
  assert.deepEqual(x.rows.map((r) => r.row), [2, 3, 5]); assert.deepEqual(x.use, ['bueno']);
});

test('fotos donde se ha dicho que sale: primero sin nadie más, y nunca las descartadas, con defecto o escondidas', () => {
  const f = (src, quien, x = {}) => ({ src, quien, nivel: 1, defecto: '', oculta: 0, t: 1, ...x });
  const l = marcadasDe([f('grupo', ['Ana', 'Leo'], { nivel: 3 }), f('sola', ['Ana']), f('top', ['Ana'], { nivel: 2 }), f('sin nivel', ['Ana'], { nivel: 0 }), f('no', ['Ana'], { nivel: -1 }), f('movida', ['Ana'], { defecto: 'borrosa' }), f('oculta', ['Ana'], { oculta: 1 }), f('otra', ['Leo'])], (n) => n === 'Ana');
  assert.deepEqual(l.map((x) => x.src), ['top', 'sola', 'sin nivel', 'grupo']);
  assert.deepEqual(l.at(-1).con, ['Leo']);
});
