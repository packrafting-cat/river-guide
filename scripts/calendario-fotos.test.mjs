/** Votos, fotos propuestas y pedidos del calendario, con la Function real y SQLite en memoria. */
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/calfotos/[[path]].js';
import { onRequest as laminas } from '../functions/api/laminas/[[path]].js';
import { onRequestGet as album } from '../functions/api/album.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { ensureReferences } from '../functions/_lib/references.js';
import { calFotosOnDelete, retirarSrc } from '../functions/_lib/cal-fotos.js';
import { ensureFotos, publicas } from '../functions/_lib/fotos.js';
import { mine } from '../functions/_lib/avisos.js';
import { comoEventos, faltas, leerMio } from '../public/js/calendario-mio-modelo.js';
import { mes } from '../public/admin/calendario/modelo.js';
import { buscar } from '../public/admin/calendario/candidatas/personas.js';
import { leerFrase } from '../functions/_lib/describir.js';
import { esClave, esOpcion, largo, tipoDe, leerPedido, mesDe, talla } from '../public/js/calendario-fotos-modelo.js';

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
  const lamina = async (path, method = 'GET', body) => { const r = await laminas({ env, params: { path: path.split('/') }, request: new Request(`${SITE}/api/laminas/${path}`, { method, headers: { origin: SITE, cookie: galleta.edu }, ...(body ? { body: JSON.stringify(body) } : {}) }) }); return { s: r.status, j: await r.json() }; };
  return { sql, go, equipo, lamina, db: env.DB, env };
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
test('láminas de otros años: las pone el equipo y las ven los socios', async () => {
  const { go } = await sitio(), l = { 2026: { paisajes: { 0: src(1), 12: src(2) } } };
  assert.deepEqual((await go('', 'ana')).j.anteriores, {});
  assert.deepEqual([(await go('anteriores', 'ana', 'PUT', l)).s, (await go('anteriores', 'edu', 'PUT', l)).s], [403, 200]);
  for (const x of [{ 26: l[2026] }, { 2026: { otro: { 1: src(1) } } }, { 2026: { paisajes: { 13: src(1) } } }, { 2026: { paisajes: { 1: 'https://malo.example/a.jpg' } } }]) assert.equal((await go('anteriores', 'edu', 'PUT', x)).s, 400);
  assert.deepEqual((await go('', 'ana')).j.anteriores, l); assert.equal((await go('', 'eva')).s, 403);
});
test('pedidos: sin prisa, en una quedada, en casa o solo participar', async () => {
  assert.ok(leerPedido({ entrega: 'prisa', paisajes: 0, packrafters: 0 }).error); assert.ok(leerPedido({ entrega: 'encuentro', paisajes: 1, packrafters: 0 }).error); assert.ok(leerPedido({ entrega: 'prisa', paisajes: 9, packrafters: 0 }).error); assert.ok(leerPedido({ entrega: 'toString' }).error);
  assert.deepEqual(leerPedido({ entrega: 'solo', paisajes: 3, packrafters: 1 }).pedido, { entrega: 'solo', paisajes: 0, packrafters: 0, encuentro: '', versiones: {} });
  const { go } = await sitio();
  assert.equal((await go('pedido', 'ana', 'PUT', { entrega: 'prisa', paisajes: 1, packrafters: 2 })).s, 200);
  const p = (await go('pedidos', 'admin')).j.pedidos; assert.deepEqual([p.length, p[0].de, p[0].paisajes, p[0].packrafters], [1, 'ana', 1, 2]);
  await go('pedidos', 'admin', 'PUT', { uid: 'ana', entregado: true }); assert.equal((await go('pedido', 'ana', 'PUT', { entrega: 'solo' })).s, 409);
  await go('pedidos', 'admin', 'PUT', { pago: 'Bizum 000' }); assert.equal((await go('', 'leo')).j.pago, 'Bizum 000'); assert.equal((await go('pedidos', 'edu', 'PUT', { pago: 'otra cuenta' })).s, 403);
});
test('plazo para votar, con la hora de España; los pedidos no se cierran', async () => {
  const { go, equipo } = await sitio(); await equipo(1); const p = { entrega: 'prisa', paisajes: 1, packrafters: 0 };
  mock.timers.setTime(Date.parse('2027-01-06T22:59:00Z')); assert.equal((await go('voto/1', 'ana', 'PUT', { si: true })).s, 200);
  mock.timers.setTime(Date.parse('2027-01-06T23:01:00Z')); assert.equal((await go('voto/1', 'ana', 'PUT', { si: false })).s, 409); assert.equal((await go('pedido', 'ana', 'PUT', p)).s, 200);
  mock.timers.setTime(Date.parse('2027-06-01T10:00:00Z')); assert.equal((await go('pedido', 'ana', 'PUT', p)).s, 200); assert.equal((await go('', 'ana')).j.cierre.pedidos, true); assert.equal((await go('', 'ana')).s, 200);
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

const pagina = (n, x) => ({ forma: 'una', fotos: [{ src: src(n), w: 4000, h: 3000, fx: 0.5, fy: 0.5, fz: 1, album: 'https://photos.app.goo.gl/privado' }], pie: 'Pie', ...x });
const entero = (x) => ({ paginas: { ...Object.fromEntries(Array.from({ length: 13 }, (_, m) => [m, pagina(m + 1)])), ...x }, eventos: [{ id: 'E1', name: 'Encuentro', start: '2027-05-08', end: '2027-05-09', country: 'ES', status: 'confirmed', secreto: 'no' }], festivos: {} });
test('un calendario solo se da por acabado si no falta nada, y a los socios no les llega el álbum', async () => {
  const { go } = await sitio();
  assert.equal((await go('acabado/paisajes', 'ana', 'PUT', entero())).s, 403);
  for (const x of [{ 5: pagina(6, { pie: '' }) }, { 5: pagina(6, { fotos: [] }) }, { 5: undefined }]) assert.equal((await go('acabado/paisajes', 'edu', 'PUT', entero(x))).s, 400);
  assert.deepEqual((await go('mio', 'ana')).j, { acabados: {}, opciones: [], mio: null });
  assert.equal((await go('acabado/paisajes', 'edu', 'PUT', entero())).s, 200); assert.equal((await go('mio', 'eva')).s, 403);
  const { acabados } = (await go('mio', 'ana')).j; assert.deepEqual(Object.keys(acabados), ['paisajes']); assert.ok(!JSON.stringify(acabados).includes('privado')); assert.ok(!('secreto' in acabados.paisajes.eventos[0]));
  assert.deepEqual((await go('', 'ana')).j.acabados, [{ clave: 'paisajes', nombre: '', portada: src(1) }]); assert.ok((await go('acabado', 'edu')).j.paisajes);
  await go('acabado/paisajes', 'edu', 'DELETE'); assert.deepEqual((await go('mio', 'ana')).j.acabados, {});
});
test('el personalizado solo lo ve su dueño, no se pisa desde otro dispositivo y se puede borrar', async () => {
  const { go } = await sitio(), mio = { tipo: 'paisajes', titulo: 'El de Ana', paginas: { 3: pagina(50, { pie: '' }) }, fechas: [{ dia: '2027-06-01', texto: 'Cumple de Leo' }], v: 0 };
  assert.deepEqual((await go('mio', 'ana', 'PUT', mio)).j, { v: 1 }); assert.equal((await go('mio', 'ana', 'PUT', mio)).s, 409); assert.deepEqual((await go('mio', 'ana', 'PUT', { ...mio, v: 1 })).j, { v: 2 });
  assert.equal((await go('mio', 'ana')).j.mio.titulo, 'El de Ana'); assert.equal((await go('mio', 'leo')).j.mio, null); assert.ok(!JSON.stringify((await go('equipo', 'edu')).j).includes('El de Ana'));
  await go('mio', 'ana', 'DELETE'); assert.equal((await go('mio', 'ana')).j.mio, null);
});
test('retirar una foto que estaba en un calendario acabado lo quita a los socios', async () => {
  const { go } = await sitio(); await go('propias', 'ana', 'POST', propia(4)); await go('equipo', 'edu', 'PUT', { ids: [1], estado: 'si' });
  for (const t of ['paisajes', 'packrafters']) await go(`acabado/${t}`, 'edu', 'PUT', entero(t === 'packrafters' ? { 3: pagina(77) } : {}));
  assert.equal((await go('propias/1', 'ana', 'DELETE')).s, 200); assert.deepEqual((await go('', 'leo')).j.acabados.map((v) => v.clave), ['packrafters']);
});
test('fechas propias: solo de 2027, con sitio antes que lo demás y sin quitar los encuentros de un mes vacío', () => {
  const b = { tipo: 'paisajes', titulo: '', paginas: {} };
  for (const f of [{ dia: '2026-05-01', texto: 'x' }, { dia: '2027-02-30', texto: 'x' }, { dia: '2027-05-02', fin: '2027-05-01', texto: 'x' }, { dia: '2027-05-02', texto: ' ' }]) assert.ok(leerMio({ ...b, fechas: [f] }).error);
  assert.ok(leerMio({ ...b, fechas: [], paginas: { 13: pagina(1) } }).error); assert.ok(leerMio({ ...b, tipo: 'otro' }).error);
  const { fechas } = leerMio({ ...b, fechas: [{ dia: '2027-01-08', fin: '2027-01-08', texto: 'Cumple' }] }).mio; assert.deepEqual(fechas, [{ dia: '2027-01-08', texto: 'Cumple' }]);
  const nz = { id: 'NZ', name: 'Packraft Meetup', country: 'NZ', start: '2027-01-08', end: '2027-01-09', status: 'confirmed', type: 'encuentro', discipline: 'packraft' };
  assert.deepEqual(mes(2027, 1, [nz, nz, ...comoEventos(fechas)].slice(1), {}).semanas[1].barras.map((x) => x.e.id), ['mio-0', 'NZ']);
  assert.deepEqual(faltas(pagina(1, { pie: '' }), [250]), []); assert.equal(faltas(pagina(1), [100]).length, 1);
});

test('el aviso llega solo a la campana de los socios, una vez y cuando hay algo que ver', async () => {
  const { go, equipo, db } = await sitio(), enviar = (clase, as = 'admin') => go('avisos', as, 'POST', { clase });
  assert.equal((await enviar('votar', 'edu')).s, 403); assert.equal((await enviar('votar')).s, 400); assert.equal((await enviar('acabado')).s, 400); assert.equal((await enviar('otro')).s, 400);
  await equipo(1); assert.equal((await enviar('votar')).j.socios, 2); assert.equal((await enviar('votar')).s, 409);
  const [a] = await mine(db, ['u:ana']); assert.deepEqual([a.kind, a.url, a.read], ['calendario', '/calendario-2027/', false]);
  assert.deepEqual([(await mine(db, ['u:leo'])).length, (await mine(db, ['u:eva'])).length, (await mine(db, ['u:edu'])).length], [1, 0, 0]); assert.ok((await go('avisos', 'admin')).j.votar);
});

test('la IA describe la foto para el equipo: no pisa lo escrito, y los socios no lo ven', async (t) => {
  const { go, equipo, env } = await sitio(); await equipo(1);
  assert.equal((await go('describir', 'ana', 'POST', { id: 1 })).s, 403); assert.equal((await go('describir', 'edu', 'POST', { id: 1 })).s, 501);
  const visto = []; let dice = ' «Dos packrafts rojos en un rápido.» ';
  env.AI = { run: async (_, x) => { visto.push(x.messages[0].content[1].image_url.url); if (!dice) throw new Error('cupo'); return { choices: [{ message: { content: dice } }] }; } };
  t.mock.method(globalThis, 'fetch', async () => new Response('jpg', { headers: { 'content-type': 'image/jpeg' } }));
  assert.deepEqual((await go('describir', 'edu', 'POST', { id: 1 })).j, { vista: 'Dos packrafts rojos en un rápido.' }); assert.equal(visto[0], `data:image/jpeg;base64,${btoa('jpg')}`);
  await go('equipo', 'edu', 'PUT', { ids: [1], vista: 'La mía' }); assert.equal((await go('describir', 'edu', 'POST', { id: 1 })).j.vista, 'La mía'); assert.equal(visto.length, 1);
  assert.equal((await go('describir', 'edu', 'POST', { id: 1, otra: true })).j.vista, 'Dos packrafts rojos en un rápido.');
  dice = ''; assert.equal((await go('describir', 'edu', 'POST', { id: 1, otra: true })).s, 502); assert.equal((await go('equipo', 'edu')).j.fotos[0].vista, 'Dos packrafts rojos en un rápido.');
  assert.equal((await go('describir', 'edu', 'POST', { id: 9 })).s, 404); assert.ok(!('vista' in (await go('', 'ana')).j.fotos[0]));
  assert.ok(leerFrase({ response: 'palabra '.repeat(60) }).length <= 220); assert.equal(leerFrase({}), '');
});
test('la descripción se añade a una tabla que ya existía', async () => {
  const { sql, go, equipo } = await sitio();
  sql.exec("CREATE TABLE cal_fotos (id INTEGER PRIMARY KEY AUTOINCREMENT, src TEXT NOT NULL UNIQUE, w INTEGER NOT NULL, h INTEGER NOT NULL, t INTEGER, mes INTEGER NOT NULL, tipo TEXT NOT NULL, album TEXT NOT NULL DEFAULT '', autor TEXT NOT NULL DEFAULT '', pie TEXT NOT NULL DEFAULT '', antes TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL, uid TEXT, created TEXT NOT NULL)");
  await equipo(1); assert.equal((await go('equipo', 'edu')).j.fotos[0].vista, '');
});
test('de quién es la foto: cuentas, socios y compañeros, buscando por principio de palabra', async () => {
  const { go, sql } = await sitio(); sql.exec("CREATE TABLE socios (id TEXT, uid TEXT, name TEXT, accepted TEXT); INSERT INTO socios VALUES ('s1', 'ana', 'ana', '2026')");
  assert.equal((await go('personas', 'ana')).s, 403);
  assert.deepEqual((await go('personas', 'edu')).j.personas.map((p) => p.name), ['ana', 'edu', 'eva', 'leo']);
  assert.ok((await go('personas', 'edu')).j.personas.every((p) => !('socio' in p)), 'quién es socio, solo para responsables'); assert.ok((await go('personas', 'admin')).j.personas.some((p) => p.socio));
  const l = [{ name: 'Andoni Put' }, { name: 'José Pérez', also: ['Pepe'] }, { name: 'Ana Ruiz' }], n = (...a) => buscar(l, ...a).map((p) => p.name);
  assert.deepEqual(n('per jo'), ['José Pérez']); assert.deepEqual(n('pepe'), ['José Pérez']); assert.deepEqual(n('oni'), []); assert.deepEqual(n('an'), ['Ana Ruiz', 'Andoni Put']);
  assert.deepEqual(n('', ['José Pérez', 'Rowild']), ['José Pérez', 'Rowild', 'Ana Ruiz', 'Andoni Put']);
});
test('fotos subidas a la guía: solo las suyas, a tamaño de imprenta; al retirarlas o borrarlas dejan de ser candidatas', async () => {
  const { go, sql, db, env } = await sitio(); await ensureFotos(db);
  const sube = (id, quien, x = {}) => { const f = { ctx: 'calendario', estado: 'ok', w: 6000, h: 4000, ...x }; sql.prepare("INSERT INTO fotos (id, quien, casa, orig, web, w, h, t, ctx, vis, estado, created) VALUES (?, ?, 'socio', 'o', ?, ?, ?, ?, ?, 'si', ?, '2026-12-24')").run(id, `u:${quien}`, `ArchivoDeDrive${id.padStart(12, '0')}`, f.w, f.h, Date.parse('2026-05-10T12:00:00Z'), f.ctx, f.estado); };
  sube('a', 'ana'); sube('b', 'ana', { w: 6001 }); sube('c', 'leo'); sube('d', 'ana', { ctx: 'tramo:x' }); sube('e', 'ana', { w: 900, h: 600 });
  const r = await go('propias', 'ana', 'POST', { subidas: ['a', 'b', 'c', 'd', 'e'], tipo: 'paisajes', autor: 'Ana Ruiz', permiso: true }); assert.deepEqual([r.s, r.j.nuevas, r.j.fuera], [200, 2, 1]);
  const l = (await go('', 'ana')).j.fotos; assert.deepEqual(l.map((f) => [f.mes, f.w, f.estado]), [[5, 4000, 'nueva'], [5, 4000, 'nueva']].slice(0, l.length)); assert.match(l[0].src, /\/d\/ArchivoDeDrive/);
  assert.equal((await go('', 'leo')).j.fotos.length, 0, 'nadie más las ve'); assert.equal((await publicas(db, 'calendario')).status, 404);
  assert.equal((await go(`propias/${l[0].id}`, 'ana', 'DELETE')).s, 200); assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM fotos WHERE estado = 'no'").get().n, 1);
  await retirarSrc(db, 'leo', l[1].src); assert.equal((await go('', 'ana')).j.fotos.length, 1); await retirarSrc(db, 'ana', l[1].src); assert.equal((await go('', 'ana')).j.fotos.length, 0);
});

test('varias versiones: se copian con sus láminas, cada una va por su lado y los socios ven solo las acabadas', async () => {
  const { go, lamina } = await sitio(), nueva = (x) => go('versiones', 'edu', 'POST', { tipo: 'packrafters', nombre: 'Solo rápidos', ...x });
  assert.deepEqual((await go('versiones', 'edu')).j.versiones, [{ clave: 'packrafters', nombre: '', acabado: null }, { clave: 'paisajes', nombre: '', acabado: null }]);
  assert.equal((await go('versiones', 'ana')).s, 403); assert.equal((await go('versiones', 'ana', 'POST', { tipo: 'packrafters', nombre: 'x' })).s, 403);
  await lamina('2027/packrafters/3', 'PUT', { pagina: pagina(3), v: 0 });
  assert.equal((await nueva({ nombre: ' ' })).s, 400); assert.equal((await nueva({ tipo: 'otro' })).s, 400); assert.equal((await nueva({ desde: 'paisajes' })).s, 400); assert.equal((await nueva({ desde: 'packrafters~5' })).s, 400);
  assert.equal((await nueva({ desde: 'packrafters' })).j.clave, 'packrafters~2'); assert.equal((await nueva({ nombre: 'Vacía' })).j.clave, 'packrafters~3');
  assert.equal((await lamina('2027/packrafters~2')).j.paginas[3].fotos[0].src, src(3)); assert.deepEqual((await lamina('2027/packrafters~3')).j.paginas, {});
  await lamina('2027/packrafters~2/3', 'PUT', { pagina: pagina(8), v: 1 }); assert.equal((await lamina('2027/packrafters')).j.paginas[3].fotos[0].src, src(3), 'la original no cambia');
  assert.deepEqual([(await lamina('2027/packrafters~4')).s, (await lamina('2027/packrafters~4/1', 'PUT', { pagina: pagina(1), v: 0 })).s, (await lamina('2027/otro')).s], [404, 404, 404]);
  assert.equal((await go('acabado/packrafters~4', 'edu', 'PUT', entero())).s, 404); assert.equal((await go('acabado/packrafters~2', 'edu', 'PUT', entero())).s, 200);
  await go('versiones', 'edu', 'PUT', { clave: 'packrafters', nombre: 'Clásica' }); await go('acabado/packrafters', 'edu', 'PUT', entero());
  const s = (await go('', 'ana')).j.acabados; assert.deepEqual(s.map((v) => largo(v, s)), ['Packrafters · Clásica', 'Packrafters · Solo rápidos']);
  const { acabados } = (await go('mio', 'ana')).j; assert.deepEqual(Object.keys(acabados), ['packrafters', 'packrafters~2']); assert.equal(acabados['packrafters~2'].nombre, 'Solo rápidos');
});
test('cada socio escoge su versión, al personalizar y al pedir; una escogida no se puede borrar', async () => {
  const { go, sql } = await sitio(), crea = () => go('versiones', 'edu', 'POST', { tipo: 'paisajes', nombre: 'Invierno', desde: 'paisajes' }), borra = (c = 'paisajes~2') => go(`versiones/${c}`, 'edu', 'DELETE'); await crea();
  await go('acabado/paisajes~2', 'edu', 'PUT', entero()); assert.equal((await borra()).s, 409, 'la ven los socios'); await go('acabado/paisajes~2', 'edu', 'DELETE');
  const p = { entrega: 'prisa', paisajes: 2, packrafters: 0, versiones: { paisajes: 'paisajes~2', packrafters: 'packrafters~2' } };
  assert.equal((await go('pedido', 'ana', 'PUT', p)).s, 200); assert.deepEqual((await go('', 'ana')).j.pedido.versiones, { paisajes: 'paisajes~2' });
  const q = (await go('pedidos', 'admin')).j; assert.deepEqual([q.pedidos[0].versiones, q.versiones.length], [{ paisajes: 'paisajes~2' }, 3]);
  assert.equal((await go('pedido', 'leo', 'PUT', { ...p, versiones: { paisajes: 'paisajes~3' } })).s, 400); assert.deepEqual(leerPedido({ ...p, versiones: { paisajes: 'packrafters~2' } }).pedido.versiones, {});
  assert.equal((await borra()).s, 409, 'pedida'); await go('pedido', 'ana', 'PUT', { entrega: 'solo' });
  await go('mio', 'leo', 'PUT', { tipo: 'paisajes~2', titulo: 'El de Leo', paginas: {}, fechas: [], v: 0 }); assert.equal((await borra()).s, 409, 'personalizada'); await go('mio', 'leo', 'DELETE');
  assert.equal((await borra('paisajes')).s, 400); assert.equal((await borra()).s, 200); assert.equal((await borra()).s, 404); assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM laminas WHERE tipo = 'paisajes~2'").get().n, 0);
  for (let i = 0; i < 5; i++) assert.equal((await crea()).s, 200); assert.equal((await crea()).s, 409, 'seis como mucho');
  assert.deepEqual(['paisajes', 'paisajes~6', 'paisajes~1', 'paisajes~7', 'toString', 'paisajes~2x', null].map(esClave), [true, true, false, false, false, false, false]);
});
test('los pedidos de antes de las versiones siguen valiendo', async () => {
  const { go, sql } = await sitio();
  sql.exec("CREATE TABLE cal_pedidos (uid TEXT PRIMARY KEY, paisajes INTEGER NOT NULL, packrafters INTEGER NOT NULL, entrega TEXT NOT NULL, encuentro TEXT NOT NULL DEFAULT '', entregado TEXT, updated TEXT NOT NULL); INSERT INTO cal_pedidos VALUES ('ana', 1, 0, 'prisa', '', NULL, '2026-12-25')");
  assert.deepEqual((await go('', 'ana')).j.pedido.versiones, {}); assert.equal((await go('pedidos', 'admin')).j.pedidos[0].paisajes, 1);
});

test('otras láminas para un mes: el equipo las ofrece una a una y el socio las recibe aparte de las versiones', async () => {
  const { go, lamina } = await sitio(), pone = (t, m, p) => lamina(`2027/${t}/${m}`, 'PUT', { pagina: p, v: 0 });
  assert.equal((await go('opciones', 'ana')).s, 403); assert.deepEqual((await go('opciones', 'edu')).j, { opciones: [] });
  await pone('paisajes', 3, pagina(3)); await pone('paisajes_2', 3, pagina(30)); await pone('packrafters_2', 0, pagina(31, { pie: '' }));
  assert.deepEqual((await go('opciones', 'edu')).j.opciones, [{ clave: 'packrafters_2', mes: 0, acabada: null }, { clave: 'paisajes_2', mes: 3, acabada: null }]);
  assert.deepEqual((await go('mio', 'ana')).j.opciones, [], 'en preparación no se ven');
  assert.equal((await go('opciones/paisajes_2/3', 'ana', 'PUT', { ofrecer: true })).s, 403);
  for (const x of ['packrafters_2/0', 'paisajes_2/4']) assert.equal((await go(`opciones/${x}`, 'edu', 'PUT', { ofrecer: true })).s, 400, x);
  for (const x of ['paisajes/3', 'paisajes~2/3', 'paisajes_7/3', 'paisajes_2/13', 'paisajes_2']) assert.equal((await go(`opciones/${x}`, 'edu', 'PUT', { ofrecer: true })).s, 404, x);
  assert.equal((await go('opciones/paisajes_2/3', 'edu', 'PUT', { ofrecer: true })).s, 200);
  const [o] = (await go('mio', 'ana')).j.opciones; assert.deepEqual([o.clave, o.mes, o.pagina.fotos[0].src], ['paisajes_2', 3, src(30)]); assert.ok(!JSON.stringify(o).includes('privado'));
  await go('mio', 'ana', 'PUT', { tipo: 'paisajes', titulo: '', paginas: { 3: o.pagina }, fechas: [], v: 0 });
  await go('opciones/paisajes_2/3', 'edu', 'DELETE'); assert.deepEqual([(await go('mio', 'ana')).j.opciones, (await go('opciones', 'edu')).j.opciones.length], [[], 1]);
  assert.equal((await go('mio', 'ana')).j.mio.paginas[3].fotos[0].src, src(30), 'quien la había escogido la conserva'); assert.equal((await lamina('2027/paisajes')).j.paginas[3].fotos[0].src, src(3));
  assert.deepEqual([esOpcion('paisajes_2'), esOpcion('paisajes'), esClave('paisajes_2'), tipoDe('paisajes_2')], [true, false, false, 'paisajes']);
});
test('retirar una foto también la quita de las láminas sueltas que se ofrecen', async () => {
  const { go, lamina } = await sitio(); await go('propias', 'ana', 'POST', propia(4)); await lamina('2027/paisajes_2/5', 'PUT', { pagina: pagina(4), v: 0 }); await go('opciones/paisajes_2/5', 'edu', 'PUT', { ofrecer: true });
  assert.equal((await go('propias/1', 'ana', 'DELETE')).s, 200); assert.deepEqual((await go('mio', 'leo')).j.opciones, []);
});
test('el álbum de favoritas lo pone y lo ve el equipo, no los socios', async () => {
  const { go } = await sitio(), u = 'https://photos.app.goo.gl/AlbumDePrueba1234';
  assert.deepEqual((await go('galeria', 'edu')).j, { u: '' }); assert.equal((await go('galeria', 'ana')).s, 403); assert.equal((await go('galeria', 'ana', 'PUT', { u })).s, 403);
  assert.equal((await go('galeria', 'edu', 'PUT', { u: 'https://example.com/x' })).s, 400); assert.equal((await go('galeria', 'edu', 'PUT', { u })).s, 200);
  assert.deepEqual((await go('galeria', 'edu')).j, { u }); assert.ok(!JSON.stringify((await go('', 'ana')).j).includes(u));
});
test('fotón: solo el equipo, sin repetir, y las subidas que dejan de compartirse salen de la lista', async () => {
  const { go, sql } = await sitio(), f = foto(1), l = async () => (await go('foton', 'edu')).j.fotos;
  for (const q of ['ana', null]) { assert.ok((await go('foton', q)).s >= 401); assert.ok((await go('foton', q, 'PUT', { ...f, si: true })).s >= 401); }
  for (let i = 0; i < 2; i++) assert.equal((await go('foton', 'edu', 'PUT', { ...f, si: true, donde: 'Mijares', pagina: '/rios/mijares/t1/' })).s, 200);
  assert.deepEqual(await l(), [{ ...f, album: '', donde: 'Mijares', pagina: '/rios/mijares/t1/' }]);
  assert.equal((await go('foton', 'edu', 'PUT', { src: 'https://example.com/x.jpg', si: true })).s, 400);
  await go('foton', 'edu', 'PUT', { src: f.src, si: false }); assert.equal((await l()).length, 0);
  const web = 'archivo'.repeat(4); sql.prepare("INSERT INTO fotos (id, casa, web, w, h, ctx, vis, estado, created) VALUES ('x', 'app', ?, 10, 10, 'tramo:a', 'si', 'ok', '')").run(web);
  await go('foton', 'edu', 'PUT', { src: `https://lh3.googleusercontent.com/d/${web}`, w: 4000, h: 3000, si: true }); assert.equal((await l()).length, 1);
  sql.prepare("UPDATE fotos SET vis = 'no'").run(); assert.equal((await l()).length, 0);
});
test('fotón sin medidas: las toma del principio del archivo', async () => {
  const { go } = await sitio(), antes = globalThis.fetch;
  globalThis.fetch = async (u) => { assert.match(String(u), /=w16000-rj$/); return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, 0x0b, 0xb8, 0x0f, 0xa0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1])); };
  try { assert.equal((await go('foton', 'edu', 'PUT', { src: src(9), si: true })).s, 200); } finally { globalThis.fetch = antes; }
  const [f] = (await go('foton', 'edu')).j.fotos; assert.deepEqual([f.w, f.h, f.t], [4000, 3000, null]);
});
test('favoritas: nivel, quién sale y calendario; solo cambia lo que viene, y solo el equipo', async () => {
  const { go } = await sitio(), f = foto(1), pon = (x, fotos = [f]) => go('seleccion', 'edu', 'PUT', { fotos, ...x }), ve = async () => (await go('seleccion', 'edu')).j;
  for (const q of ['ana', null]) for (const [r, m, b] of [['seleccion', 'GET'], ['seleccion', 'PUT', { fotos: [f], nivel: 1 }], ['muestras', 'POST', { u: [f.src] }]]) assert.ok((await go(r, q, m, b)).s >= 401);
  assert.equal((await pon({ nivel: 1 })).s, 200); await pon({ quien: ['Ana', ' Leo ', 'Ana'] });
  let r = await ve(); assert.deepEqual([r.fotos.length, r.fotos[0].nivel, r.fotos[0].quien, r.cals], [1, 1, ['Ana', 'Leo'], []]);
  assert.equal((await go('foton', 'edu')).j.fotos.length, 0, 'una favorita no es de la lista Top');
  await pon({ nivel: 3 }); await go('foton', 'edu', 'PUT', { ...f, si: true }); assert.equal((await ve()).fotos[0].nivel, 3, 'el fotón no baja el nivel'); assert.equal((await go('foton', 'edu')).j.fotos.length, 1);
  await pon({ nivel: 0 }); assert.equal((await ve()).fotos.length, 1, 'queda quién sale'); await pon({ quien: [] }); assert.equal((await ve()).fotos.length, 0);
  await pon({ barcos: ['Mekong', 'Mekong', ' '] }); r = await ve(); assert.deepEqual([r.fotos.length, r.fotos[0].barcos, r.fotos[0].nivel], [1, ['Mekong'], 0]); await pon({ barcos: [] }); assert.equal((await ve()).fotos.length, 0); assert.equal((await pon({ barcos: 'Mekong' })).s, 400);
  await pon({ defecto: 'borrosa', nivel: -1 }); r = await ve(); assert.deepEqual([r.fotos[0].defecto, r.fotos[0].nivel], ['borrosa', -1]); await pon({ defecto: '', nivel: 0 }); assert.equal((await ve()).fotos.length, 0); assert.equal((await pon({ defecto: 'fea' })).s, 400);
  await pon({ listas: ['Carnage'] }); assert.deepEqual((await ve()).fotos[0].listas, ['Carnage']); await pon({ listas: [] }); assert.equal((await ve()).fotos.length, 0); assert.equal((await pon({ listas: 'Carnage' })).s, 400);
  await pon({ cal: 'packrafters' }); r = await ve(); assert.deepEqual([r.fotos.length, r.cals.length, r.cals[0].tipo, r.cals[0].mes, r.cals[0].estado], [0, 1, 'packrafters', 5, 'nueva']);
  await pon({ cal: 'paisajes' }); r = await ve(); assert.deepEqual([r.cals.length, r.cals[0].tipo], [1, 'paisajes']);
  await pon({ cal: '' }); assert.equal((await ve()).cals.length, 0); await pon({ cal: 'packrafters' }); assert.equal((await ve()).cals.length, 1);
  await pon({ nivel: -1 }, [foto(2), foto(3)]); assert.deepEqual((await ve()).fotos.map((x) => x.nivel), [-1, -1]);
  for (const x of [{}, { nivel: 9 }, { cal: 'otro' }, { quien: 'Ana' }]) assert.equal((await pon(x)).s, 400);
  assert.equal((await pon({ nivel: 1 }, [{ ...f, src: 'https://example.com/x.jpg' }])).s, 400);
  assert.equal((await pon({ cal: 'packrafters' }, [foto(4, { w: 500, h: 400 })])).s, 409);
});
test('favoritas: un día revisado, para todo el equipo, y se puede quitar', async () => {
  const { go } = await sitio(), pon = (b, q = 'edu') => go('seleccion', q, 'PUT', b), ve = async () => (await go('seleccion', 'edu')).j.dias;
  assert.ok((await pon({ dia: '2026-05-02', revisado: true }, 'ana')).s >= 401);
  await pon({ dia: '2026-05-02', revisado: true, n: 12 }); await pon({ dia: '2026-05-02', revisado: true, n: 14 }); assert.deepEqual((await ve()).map((x) => ({ ...x })), [{ dia: '2026-05-02', n: 14 }]);
  await pon({ dia: '2026-05-02', revisado: false }); assert.deepEqual(await ve(), []);
  for (const b of [{ dia: 'ayer', revisado: true }, { dia: '2026-05-02' }, { dia: null, revisado: true }]) assert.equal((await pon(b)).s, 400);
});
test('favoritas: no toca una candidata aceptada ni la de un socio', async () => {
  const { go, equipo } = await sitio(); await equipo(1); await go('propias', 'ana', 'POST', propia(2));
  for (const n of [1, 2]) { assert.equal((await go('seleccion', 'edu', 'PUT', { fotos: [foto(n)], cal: '' })).s, 409); assert.equal((await go('seleccion', 'edu', 'PUT', { fotos: [foto(n)], cal: 'packrafters' })).s, 200, 'ya lo es'); }
  assert.deepEqual((await go('seleccion', 'edu')).j.cals.map((c) => [c.estado, c.socio]), [['si', 0], ['nueva', 1]]);
});
