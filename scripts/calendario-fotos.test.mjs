/** Votos, fotos propuestas y pedidos del calendario, con la Function real y SQLite en memoria. */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/calfotos/[[path]].js';
import { onRequestGet as album } from '../functions/api/album.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { ensureReferences } from '../functions/_lib/references.js';
import { calFotosOnDelete } from '../functions/_lib/cal-fotos.js';
import { leerPedido, mesDe, talla } from '../public/js/calendario-fotos-modelo.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const abierto = Date.parse('2026-12-28T10:00:00Z');
mock.timers.enable({ apis: ['Date'], now: abierto });
const src = (n) => `https://lh3.googleusercontent.com/pw/FotoDePrueba${String(n).padStart(20, '0')}`;
const foto = (n, x) => ({ src: src(n), w: 4000, h: 3000, t: Date.parse('2026-05-10T12:00:00Z') + n * 1000, ...x });
async function sitio() {
  mock.timers.setTime(abierto);
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...a) ?? null; }, async all() { return { results: sql.prepare(q).all(...a) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...a).changes) } }; } });
  const env = { ADMIN_TOKEN: 'fixture', DB: { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } } }, galleta = {};
  await ensureAuth(env.DB); await ensureReferences(env.DB);
  for (const [id, role, socio] of [['ana', 'user', 1], ['leo', 'user', 1], ['eva', 'user', 0], ['edu', 'editor', 0]]) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, ?, 'active', 1, NULL)").run(id, id, role);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    if (socio) sql.prepare("INSERT INTO ref_honors VALUES (?, 'socio', '2026')").run(id);
    galleta[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role })).split(';')[0];
  }
  const go = async (path, as, method = 'GET', body) => {
    const r = await onRequest({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/calfotos/${path}`, { method, headers: { origin: SITE, ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: galleta[as] } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: await r.json() };
  };
  const equipo = (n, x = {}) => go('equipo', 'edu', 'POST', { fotos: Array.from({ length: n }, (_, i) => foto(i + 1)), tipo: 'packrafters', estado: 'si', ...x });
  return { sql, go, equipo };
}
const propia = (n, x) => ({ fotos: [foto(n)], tipo: 'packrafters', autor: 'Ana Ruiz', permiso: true, ...x });

test('solo entran socios y equipo; cada zona, con su papel', async () => {
  const { go } = await sitio();
  assert.deepEqual([(await go('')).s, (await go('', 'eva')).s, (await go('', 'ana')).s, (await go('', 'edu')).s], [401, 403, 200, 200]);
  assert.deepEqual([(await go('equipo', 'ana')).s, (await go('equipo', 'edu')).s, (await go('pedidos', 'edu')).s, (await go('pedidos', 'admin')).s], [403, 200, 403, 200]);
  assert.equal((await go('voto/1', 'eva', 'PUT', { si: true })).s, 403);
});
test('un voto por persona y foto, y nadie ve cuántos lleva', async () => {
  const { go, equipo } = await sitio(); await equipo(2);
  for (let i = 0; i < 2; i++) assert.equal((await go('voto/1', 'ana', 'PUT', { si: true })).s, 200);
  await go('voto/1', 'leo', 'PUT', { si: true });
  const v = (await go('', 'ana')).j.fotos; assert.deepEqual(v.map((f) => f.voto), [1, 0]);
  for (const k of ['votos', 'album', 'uid', 'de']) assert.ok(!(k in v[0]), k);
  assert.deepEqual((await go('equipo', 'edu')).j.fotos.map((f) => [f.id, f.votos]), [[1, 2], [2, 0]]);
  await go('voto/1', 'ana', 'PUT', { si: false }); assert.equal((await go('equipo', 'edu')).j.fotos[0].votos, 1);
  assert.equal((await go('voto/99', 'ana', 'PUT', { si: true })).s, 404);
});
test('una foto propuesta no la ve nadie más, ni se puede votar, hasta que se acepta; y se puede retirar', async () => {
  const { go } = await sitio();
  assert.equal((await go('propias', 'ana', 'POST', propia(1, { permiso: false }))).s, 400); assert.equal((await go('propias', 'ana', 'POST', propia(1, { autor: ' ' }))).s, 400);
  assert.equal((await go('propias', 'ana', 'POST', propia(1))).j.nuevas, 1);
  assert.deepEqual([(await go('', 'ana')).j.fotos.length, (await go('', 'leo')).j.fotos.length, (await go('voto/1', 'leo', 'PUT', { si: true })).s], [1, 0, 404]);
  await go('equipo', 'edu', 'PUT', { ids: [1], estado: 'si' }); assert.equal((await go('voto/1', 'leo', 'PUT', { si: true })).s, 200);
  assert.equal((await go('propias/1', 'leo', 'DELETE')).s, 404);
  mock.timers.setTime(Date.parse('2027-01-20T10:00:00Z')); assert.equal((await go('propias/1', 'ana', 'DELETE')).s, 200, 'también con el plazo cerrado'); assert.equal((await go('', 'leo')).j.fotos.length, 0);
});
test('tope por persona, repetidas y pequeñas; un socio no puede marcarlas como aceptadas', async () => {
  const { go, equipo } = await sitio();
  const r = (await go('propias', 'ana', 'POST', { ...propia(1), estado: 'si', fotos: Array.from({ length: 20 }, (_, i) => foto(i + 1)) })).j; assert.equal(r.nuevas, 12);
  assert.ok((await go('', 'ana')).j.fotos.every((f) => f.estado === 'nueva'));
  const e = (await equipo(1, { fotos: [foto(1), foto(99, { t: foto(2).t }), foto(50), foto(51, { w: 800, h: 600 }), foto(52, { src: 'https://malo.example/a.jpg' })] })).j;
  assert.deepEqual(e, { nuevas: 1, repetidas: 2, fuera: 2 });
});
test('los pies los propone el socio y los pone el equipo', async () => {
  const { go, equipo } = await sitio(); await equipo(1);
  await go('pie/1', 'ana', 'PUT', { pie: ' Leo en el\nMijares ' });
  assert.equal((await go('', 'leo')).j.fotos[0].pie, ''); assert.equal((await go('', 'ana')).j.fotos[0].mipie, 'Leo en el Mijares');
  assert.deepEqual((await go('equipo', 'edu')).j.pies, [{ foto: 1, texto: 'Leo en el Mijares', de: 'ana' }]);
  await go('equipo', 'edu', 'PUT', { ids: [1], pie: 'Leo en el Mijares' }); assert.equal((await go('', 'leo')).j.fotos[0].pie, 'Leo en el Mijares');
});
test('pedidos: sin prisa, en un encuentro, en casa o solo participar', async () => {
  assert.ok(leerPedido({ entrega: 'prisa', paisajes: 0, packrafters: 0 }).error); assert.ok(leerPedido({ entrega: 'encuentro', paisajes: 1, packrafters: 0 }).error); assert.ok(leerPedido({ entrega: 'prisa', paisajes: 9, packrafters: 0 }).error); assert.ok(leerPedido({ entrega: 'toString' }).error);
  assert.deepEqual(leerPedido({ entrega: 'solo', paisajes: 3, packrafters: 1 }).pedido, { entrega: 'solo', paisajes: 0, packrafters: 0, encuentro: '' });
  const { go } = await sitio();
  assert.equal((await go('pedido', 'ana', 'PUT', { entrega: 'prisa', paisajes: 1, packrafters: 2 })).s, 200);
  const p = (await go('pedidos', 'admin')).j.pedidos; assert.deepEqual([p.length, p[0].de, p[0].paisajes, p[0].packrafters], [1, 'ana', 1, 2]);
  await go('pedidos', 'admin', 'PUT', { uid: 'ana', entregado: true }); assert.equal((await go('pedido', 'ana', 'PUT', { entrega: 'solo' })).s, 409);
  await go('pedidos', 'admin', 'PUT', { pago: 'Bizum 000' }); assert.equal((await go('', 'leo')).j.pago, 'Bizum 000'); assert.equal((await go('pedidos', 'edu', 'PUT', { pago: 'otra cuenta' })).s, 403);
});
test('plazos, con la hora de España', async () => {
  const { go, equipo } = await sitio(); await equipo(1); const p = { entrega: 'prisa', paisajes: 1, packrafters: 0 };
  mock.timers.setTime(Date.parse('2027-01-06T22:59:00Z')); assert.equal((await go('voto/1', 'ana', 'PUT', { si: true })).s, 200);
  mock.timers.setTime(Date.parse('2027-01-06T23:01:00Z')); assert.equal((await go('voto/1', 'ana', 'PUT', { si: false })).s, 409); assert.equal((await go('pedido', 'ana', 'PUT', p)).s, 200);
  mock.timers.setTime(Date.parse('2027-01-07T23:01:00Z')); assert.equal((await go('pedido', 'ana', 'PUT', p)).s, 409); assert.equal((await go('', 'ana')).s, 200);
});
test('al borrar la cuenta no queda nada que lleve a la persona', async () => {
  const { sql, go } = await sitio();
  await go('propias', 'ana', 'POST', { ...propia(1), fotos: [foto(1), foto(2)] }); await go('equipo', 'edu', 'PUT', { ids: [1], estado: 'si' }); await go('voto/1', 'ana', 'PUT', { si: true }); await go('pie/1', 'ana', 'PUT', { pie: 'x' }); await go('pedido', 'ana', 'PUT', { entrega: 'solo' });
  for (const q of calFotosOnDelete) sql.prepare(q).run('ana');
  assert.deepEqual(sql.prepare('SELECT id, uid FROM cal_fotos').all().map((x) => ({ ...x })), [{ id: 1, uid: null }]);
  for (const t of ['cal_votos', 'cal_pies', 'cal_pedidos']) assert.equal(sql.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
});
test('tamaño para imprimir, y mes y fecha desde el álbum', async (t) => {
  assert.deepEqual([talla({ w: 4000, h: 3000 }), talla({ w: 1080, h: 1920 }), talla({ w: 1024, h: 768 })], ['entera', 'media', 'no']); assert.equal(mesDe(undefined), 0);
  const html = `<title>Río - Google Fotos</title>["AF",["${src(1)}",4000,3000,null,[null,1],[159]],1726329575000,"abc",7200000,1763138820700,["x"]],["AF",["${src(2)}",3000,2000,null]]`;
  globalThis.caches = { default: { match: async () => null, put: async () => {} } }; t.mock.method(globalThis, 'fetch', async () => new Response(html));
  const r = await (await album({ request: new Request(`${SITE}/api/album?u=https://photos.app.goo.gl/abcde`), waitUntil: () => {} })).json();
  assert.deepEqual(r.photos.map((p) => p.t), [1726336775000, undefined]); assert.equal(mesDe(r.photos[0].t), 9);
});
