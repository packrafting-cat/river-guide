import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cerca, enPapel, mes, semanaIso, utc } from '../public/admin/calendario/modelo.js';
import { A3, encaje, laminaMes } from '../public/admin/calendario/lamina.js';
import { MINIMA, faltas, leerPagina, vacia } from '../public/admin/calendario/paginas.js';
import { DatabaseSync } from 'node:sqlite';
import { ensureAuth } from '../functions/_lib/auth.js';
import { onRequest } from '../functions/api/laminas/[[path]].js';
const ev = (x) => ({ id: 'E1', name: 'Encuentro', country: 'ES', start: '2027-05-08', end: '2027-05-09', status: 'confirmed', type: 'encuentro', discipline: 'packraft', featured: true, own: false, ...x });
const medir = (s, z) => s.length * z * 0.55;
const lamina = (M) => laminaMes(M, { fotos: [{ src: 'x.jpg' }], pie: 'Pie' }, medir);
test('semana ISO en los cambios de año', () => {
  assert.equal(semanaIso(utc('2027-01-01')), 53); assert.equal(semanaIso(utc('2027-01-04')), 1); assert.equal(semanaIso(utc('2027-12-31')), 52);
});
test('en papel, solo Europa y lo propio', () => {
  assert.equal(enPapel(ev({ country: 'PL' })), true); assert.equal(enPapel(ev({ country: 'US' })), false); assert.equal(enPapel(ev({ country: 'MX', own: true })), true);
  assert.equal(enPapel(ev({ country: 'PL', featured: false })), false); assert.equal(enPapel(ev({ status: 'cancelled' })), false);
  assert.equal(cerca(ev({ country: null, name: 'Galicia y norte de Portugal' })), 0);
});
test('los de fuera de Europa solo entran en un mes con un evento o ninguno y si son de packraft', () => {
  const nz = ev({ id: 'NZ', country: 'NZ' }), curso = ev({ id: 'C', country: 'NZ', type: 'curso' }), kayak = ev({ id: 'K', country: 'CL', discipline: 'kayak' });
  const ids = (l) => mes(2027, 5, l, {}).semanas.flatMap((s) => s.barras.map((b) => b.e.id));
  assert.deepEqual(ids([nz, curso, kayak]), ['NZ']); assert.deepEqual(ids([nz, ev({})]).sort(), ['E1', 'NZ']); assert.deepEqual(ids([nz, ev({}), ev({ id: 'E2' })]), ['E1', 'E2']);
});
test('un evento a caballo de dos meses se corta en cada uno', () => {
  const M = mes(2027, 5, [ev({ start: '2027-04-29', end: '2027-05-02' })], {}), [b] = M.semanas[0].barras;
  assert.deepEqual([b.a, b.b], [5, 6]);
});
test('por confirmar: raya discontinua si es de aquí', () => {
  const r = lamina(mes(2027, 5, [ev({ status: 'pending' })], {})).filter((e) => e.t === 'rect' && e.raya);
  assert.equal(r.length, 1);
});
test('por confirmar de fuera, o sin día concreto: al pie, sin barra', () => {
  const M = mes(2027, 5, [ev({ status: 'pending', country: 'PL' })], {});
  assert.equal(M.pie.length, 1); assert.equal(M.semanas.flatMap((s) => s.barras).length, 0);
});
test('un festivo sin comunidad pinta el día de rojo; uno autonómico, no', () => {
  const color = (f) => lamina(mes(2027, 5, [], { '2027-05-12': [f] })).find((e) => e.str === '12').fill;
  assert.equal(color({ nombre: 'Fiesta' }), '#d62828'); assert.notEqual(color({ nombre: 'Fiesta', donde: 'CM' }), '#d62828');
});
test('si no caben todos, los que sobran van al pie y nada se pierde', () => {
  const muchos = Array.from({ length: 9 }, (_, i) => ev({ id: 'E' + i, name: 'Encuentro número ' + i })), L = lamina(mes(2027, 5, muchos, {}));
  assert.ok(L.fuera.length > 0); assert.equal(L.filter((e) => /^Encuentro número/.test(e.str || '')).length + L.fuera.length, 9);
});
test('con los eventos de la guía, ninguna barra sale de la cuadrícula', () => {
  const eventos = JSON.parse(readFileSync(new URL('../public/data/eventos.json', import.meta.url))), festivos = JSON.parse(readFileSync(new URL('../public/admin/calendario/festivos-2027.json', import.meta.url)));
  for (let m = 1; m <= 12; m++) {
    const L = lamina(mes(2027, m, eventos, festivos));
    for (const e of L.slice(1)) if (e.t === 'rect') assert.ok(e.x >= 11.9 && e.x + e.w <= A3.w - 11.9 && e.y + e.h <= 407, `mes ${m}`);
  }
});

const SRC = 'https://lh3.googleusercontent.com/pw/AP1GczPruebaPruebaPruebaPrueba', foto = (x) => ({ src: SRC, w: 4000, h: 3000, fx: 0.5, fy: 0.5, fz: 1, ...x });
test('la foto llena siempre su hueco, con cualquier encuadre y zoom', () => {
  for (const [fx, fy, fz] of [[0, 0, 1], [1, 1, 1], [0.3, 0.8, 2.5]]) for (const [w, h] of [[4000, 3000], [3000, 4000]]) {
    const e = { x: 10, y: 20, w: 100, h: 60, fx, fy, fz }, m = encaje(e, w, h), cerca0 = 1e-9;
    assert.ok(m.x <= e.x + cerca0 && m.y <= e.y + cerca0 && m.x + m.w >= e.x + e.w - cerca0 && m.y + m.h >= e.y + e.h - cerca0);
  }
});
test('solo se guardan fotos de Google Fotos, con el encuadre dentro de sus límites', () => {
  const ok = leerPagina({ ...vacia(), fotos: [foto({ fx: 7, fz: 99, album: 'https://malo.example/' })], pie: ' Río\nMijares ' }).pagina;
  assert.deepEqual([ok.fotos[0].fx, ok.fotos[0].fz, ok.fotos[0].album, ok.pie], [1, 4, undefined, 'Río Mijares']);
  assert.ok(leerPagina({ ...vacia(), fotos: [foto({ src: 'https://malo.example/a.jpg' })] }).error);
  assert.ok(leerPagina({ ...vacia(), forma: 'constructor' }).error); assert.ok(leerPagina({ ...vacia(), pie: 'x'.repeat(300) }).error);
});
test('sin permiso o con poca resolución no va a imprenta', () => {
  const p = { ...vacia(), fotos: [foto()], pie: 'Pie', permiso: true };
  assert.deepEqual(faltas(p, [250]), []); assert.deepEqual(faltas({ ...p, permiso: false }, [250]), ['permiso sin confirmar']);
  assert.equal(faltas(p, [MINIMA - 1]).length, 1); assert.deepEqual(faltas({ ...p, forma: 'columnas' }, [250]), ['falta una foto']);
});
const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
async function sitio() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; } });
  const env = { ADMIN_TOKEN: 'fixture', DB: { prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } } };
  await ensureAuth(env.DB);
  return async (path, { method = 'GET', body, admin = true, q = '' } = {}) => {
    const r = await onRequest({ env, params: { path: path.split('/') }, request: new Request(`${SITE}/api/laminas/${path}${q}`, { method, headers: { origin: SITE, ...(admin ? { authorization: 'Bearer fixture' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: r.headers.get('content-type').includes('json') ? await r.json() : null, r };
  };
}
test('API: solo administración, y no pisa lo que ha guardado otra persona', async () => {
  const go = await sitio(), pagina = { ...vacia(), fotos: [foto()], pie: 'Uno' };
  for (const [p, o] of [['2027/paisajes', {}], ['2027/paisajes/5', { method: 'PUT', body: { pagina, v: 0 } }], ['foto', { q: `?u=${SRC}&w=1000` }]]) assert.equal((await go(p, { ...o, admin: false })).s, 401, p);
  assert.deepEqual((await go('2027/paisajes/5', { method: 'PUT', body: { pagina, v: 0 } })).j, { v: 1 });
  assert.equal((await go('2027/paisajes/5', { method: 'PUT', body: { pagina, v: 0 } })).s, 409);
  assert.deepEqual((await go('2027/paisajes/5', { method: 'PUT', body: { pagina: { ...pagina, pie: 'Dos' }, v: 1 } })).j, { v: 2 });
  assert.equal((await go('2027/paisajes/5', { method: 'PUT', body: { pagina, v: 1 } })).s, 409);
  const l = (await go('2027/paisajes')).j.paginas; assert.deepEqual([Object.keys(l), l[5].pie, l[5].v], [['5'], 'Dos', 2]);
  assert.deepEqual((await go('2027/packrafters')).j.paginas, {});
  for (const p of ['2027/paisajes/13', '2027/paisajes/5/x', '2026/paisajes/5', '2027/otro/5']) assert.equal((await go(p, { method: 'PUT', body: { pagina, v: 0 } })).s, 404, p);
});
test('la foto solo se trae de Google Fotos', async (t) => {
  const go = await sitio(), pedidas = [];
  t.mock.method(globalThis, 'fetch', async (u) => { pedidas.push(String(u)); return new Response('jpg', { headers: { 'content-type': 'image/jpeg' } }); });
  assert.equal((await go('foto', { q: `?u=${encodeURIComponent(SRC)}&w=3508` })).s, 200); assert.deepEqual(pedidas, [`${SRC}=w3508-rj`]);
  for (const q of ['?u=https://malo.example/&w=1000', `?u=${SRC}&w=99999`, `?u=${SRC}`]) assert.equal((await go('foto', { q })).s, 400);
  assert.equal(pedidas.length, 1);
});
