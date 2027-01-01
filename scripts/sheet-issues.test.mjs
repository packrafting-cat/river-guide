import test from 'node:test';
import assert from 'node:assert/strict';
import { findIssues } from './sheet-issues.mjs';
import { onRequest } from '../functions/api/hoja/[[path]].js';

const H = ['Río', 'Tramo', 'Dia', 'País', 'km', 'Latitud_inicio', 'Longitud_inicio', 'LatitudFin', 'LongitudFin', 'Map', '#', 'Publish', 'blogURL', 'id', 'ubication', '__inicioLink', 'Circular'];
const base = { País: 'España', km: '5', Latitud_inicio: '40,1', Longitud_inicio: '-4,1', LatitudFin: '40,12', LongitudFin: '-4,12', Map: '1' };
let k = 0;
const row = (o) => { const x = { ...base, id: `x-${++k}`, ...o }; return H.map((h) => x[h] ?? ''); };
const none = { Latitud_inicio: '', Longitud_inicio: '', LatitudFin: '', LongitudFin: '' };
const parseDate = (v) => (/^\d+\/\d+\/20\d\d$/.test(v) ? v : null);
const run = (rows, o = {}) => findIssues([H, ...rows], { parseDate, ...o });
const kinds = (r, i = 0) => r.rows[i]?.issues.map((q) => q.k);

test('una fila correcta no sale; «ubication» rota no cuenta', () => {
  assert.equal(run([row({ Río: 'A', Tramo: 'a', ubication: '#REF!' })]).rows.length, 0);
});
test('sin embarque, embarque no válido y prioridad de lo que hemos bajado', () => {
  const r = run([row({ Río: 'A', Tramo: 'a', ...none }), row({ Río: 'B', Tramo: 'b', ...none, '#': '1' }), row({ Río: 'C', Tramo: 'c', Latitud_inicio: '#NAME?' })]);
  assert.equal(r.rows[0].r, 'B');
  assert.deepEqual(r.rows.find((x) => x.r === 'A').issues, [{ k: 'sin-inicio' }]);
  assert.equal(r.rows.find((x) => x.r === 'C').issues[0].k, 'inicio-roto');
});
test('repetición: propone las coordenadas de la otra fila, también con otro nombre', () => {
  const r = run([row({ Río: 'A', Tramo: 'Clásico' }), row({ Río: 'A', Tramo: 'El de siempre', ...none })], { rules: { unir: { 'A|El de siempre': 'A|Clásico' } } });
  assert.deepEqual(kinds(r), ['repetida']);
  assert.deepEqual(r.rows[0].props[0], { what: 'inicio', p: [40.1, -4.1], src: 'fila', conf: 'alta', row: 2 });
});
test('filas sin nombre de tramo no se toman por repeticiones', () => {
  assert.ok(kinds(run([row({ Río: 'A', Tramo: '' }), row({ Río: 'A', Tramo: '', ...none })])).includes('sin-inicio'));
});
test('desembarque, km, Map, fecha, país, publish e id', () => {
  const r = run([row({ Río: 'A', Tramo: 'a', LatitudFin: '-4,1', LongitudFin: '-4,1', km: '0', Map: '0', Dia: '1/1/0205', País: '', Publish: 's', id: '' })]);
  assert.deepEqual(new Set(kinds(r)), new Set(['sin-fin', 'km', 'map', 'fecha', 'pais', 'publish', 'id']));
  assert.equal(run([row({ Río: 'A', Tramo: 'a', LatitudFin: '', LongitudFin: '', Circular: 's' })]).rows.length, 0);
});
test('separadores, filas generales y planes no se revisan', () => {
  const r = run([row({ Río: '2025', ...none }), row({ Río: '202X', Tramo: 'x', ...none }), row({ Río: 'A', Tramo: 'TOTALES', ...none }), row({ Río: 'Ebro', Tramo: 'Todos los tramos', ...none }), row({ Río: 'Colorado', Tramo: 'T1', Map: '0', ...none })],
    { rules: { ignorarTramos: ['Todos los tramos'], ignorarPlanificados: ['Colorado'] } });
  assert.equal(r.checked, 0);
});
test('enlace de Inicio → propuesta', () => {
  const rows = [row({ Río: 'A', Tramo: 'a', ...none, __inicioLink: 'https://maps.app.goo.gl/x' })];
  assert.deepEqual(run(rows, { links: { 'https://maps.app.goo.gl/x': [41, 1] } }).rows[0].props[0].p, [41, 1]);
});

function fakeDB() {
  const t = { sheet_issues: new Map(), sheet_marks: new Map() };
  return { prepare(sql) {
    const m = t[/sheet_marks/.test(sql) ? 'sheet_marks' : 'sheet_issues']; let a = [];
    const st = { bind: (...x) => { a = x; return st; },
      run: async () => { if (/^INSERT/.test(sql)) m.set(a[0], m === t.sheet_marks ? { key: a[0], mark: a[1], note: a[2] } : { body: a[1] }); if (/^DELETE/.test(sql)) m.delete(a[0]); },
      first: async () => m.get(a[0]) || null, all: async () => ({ results: [...m.values()] }) };
    return st;
  } };
}
test('API: exige la clave, guarda la lista y las marcas, y no borra con datos vacíos', async () => {
  const env = { DB: fakeDB(), ADMIN_TOKEN: 'clave' };
  const call = async (method, p, body, tok = 'clave') => {
    const r = await onRequest({ env, params: { path: p ? p.split('/') : undefined }, request: new Request(`https://x.test/api/hoja/${p}`, { method, headers: { authorization: `Bearer ${tok}` }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return [r.status, await r.json()];
  };
  const list = run([row({ Río: 'A', Tramo: 'a', ...none, id: 'a-a', '#': '1' }), row({ Río: 'B', Tramo: 'b', ...none, id: 'b-b', '#': '1' }), row({ Río: 'C', Tramo: 'idea', ...none, id: 'c-c' })]);
  assert.equal((await call('GET', '', null, 'otra'))[0], 401);
  assert.equal((await call('POST', 'data', list, 'otra'))[0], 401);
  assert.equal((await call('POST', 'data', list))[1].rows, 3);
  assert.equal((await call('POST', 'data', { rows: [], checked: 0 }))[0], 400);
  assert.equal((await call('PUT', 'marks/a-a', { mark: 'otra' }))[0], 400);
  assert.equal((await call('PUT', 'marks/a-a', { mark: 'luego' }))[0], 200);
  const [, sum] = await call('GET', 'summary');
  assert.deepEqual([sum.total, sum.counts['sin-inicio']], [1, 1]);
  await call('DELETE', 'marks/a-a');
  assert.equal((await call('GET', ''))[1].data.rows.length, 3);
  assert.deepEqual((await call('GET', ''))[1].marks, {});
});

test('contexto: filas de alrededor, ficha, fotos, GPX, desembarque sin embarque y quién comparte el id', () => {
  const H2 = [...H, 'photosUrl', 'photos2Url', 'Compañeros', 'wikiloc_id'];
  const mk = (o) => { const x = { ...base, ...o }; return H2.map((h) => x[h] ?? ''); };
  const rows = [H2, mk({ Río: 'A', Tramo: 'a', id: 'a', Dia: '1/3/2025', photosUrl: 'https://photos.app.goo.gl/a' }), mk({ Río: '2025' }), mk({ Río: 'B', Tramo: 'b', id: 'b' }),
    mk({ Río: 'M', Tramo: 'm', id: 'm', ...none, LatitudFin: '40,5', LongitudFin: '-0,5', Dia: '28/3/2025', '#': '1', photosUrl: 'https://photos.app.goo.gl/x', photos2Url: 'https://photos.app.goo.gl/x', Compañeros: 'Ana', wikiloc_id: '12345' }),
    mk({ Río: 'N', Tramo: 'n', id: 'm', ...none, wikiloc_id: '99999' })];
  const r = findIssues(rows, { parseDate, pages: new Map([[2, '/rios/a/a/']]), noGpx: (w) => w === '99999' });
  const m = r.rows.find((x) => x.row === 5), n = r.rows.find((x) => x.row === 6);
  assert.deepEqual([m.before, m.after, m.f, m.who, m.g, m.end, m.start], [[2, 4], [6], ['https://photos.app.goo.gl/x'], 'Ana', 1, [40.5, -0.5], undefined]);
  assert.deepEqual(m.issues.find((q) => q.k === 'id').rows, [6]);
  assert.equal(n.g, 0);
  assert.deepEqual(r.near[2], { r: 'A', s: 'a', d: '1/3/2025', page: '/rios/a/a/', f: ['https://photos.app.goo.gl/a'] });
});
test('API: la ficha de prueba va aparte de la lista y solo la ve el equipo', async () => {
  const env = { DB: fakeDB(), ADMIN_TOKEN: 'clave' };
  const call = (method, p, body, tok = 'clave') => onRequest({ env, params: { path: p ? p.split('/') : undefined }, request: new Request(`https://x.test/api/hoja/${p}`, { method, headers: { authorization: `Bearer ${tok}` }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
  assert.equal((await call('POST', 'data', { checked: 1, rows: [], fichas: { 246: { s: { id: 'm' }, d: null } } })).status, 200);
  assert.equal((await (await call('GET', '')).json()).data.fichas, undefined);
  assert.equal((await (await call('GET', 'ficha/246')).json()).s.id, 'm');
  assert.equal((await call('GET', 'ficha/1')).status, 404);
  assert.equal((await call('GET', 'ficha/246', null, 'otra')).status, 401);
});
