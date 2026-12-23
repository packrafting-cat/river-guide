/** Compras conjuntas con la Function real y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/compras/[[path]].js';
import { ensureBuys, shortNames, today, webUrl } from '../functions/_lib/compras.js';
import { grouped, groupMessage, supplierOrder } from '../public/js/compra-textos.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v),
    async first() { return sql.prepare(q).get(...args) ?? null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; },
  });
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
/** Una compra abierta con Ana Ruiz, Leo Vila y Pau Mas propuestos. */
async function site() {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture' };
  const go = async (path, method = 'GET', body, headers = {}) => {
    const r = await onRequest({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/compras/${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: await r.json() };
  };
  const admin = (path = '', method, body) => go(`admin/${path}`, method, body, { authorization: 'Bearer fixture' });
  const buy = { supplier: 1, title: 'Bolsas', intro: 'Hola', status: 'open' };
  const id = (await admin('compra', 'POST', buy)).j.id;
  await admin(`compra/${id}/gente`, 'POST', { people: [{ id: 'ana', name: 'Ana Ruiz' }, { id: 'leo', name: 'Leo Vila' }, { id: 'pau', name: 'Pau Mas' }] });
  const read = async () => (await admin(`compra/${id}`)).j;
  const { token } = (await read()).buy, who = Object.fromEntries((await read()).people.map((p) => [p.companion, p.id]));
  const as = (key) => (path = '', method, body) => go(`p/${token}/${path}`, method, body, key ? { 'x-buy-key': key } : {});
  const enter = async (n) => as((await as()('entrar', 'POST', { member: who[n] })).j.key);
  return { env, go, admin, id, buy, read, token, who, as, enter };
}

test('de partida: tres proveedores y la compra de Current Raft en borrador, cerrada para los invitados', async () => {
  const { admin, go } = await site(), { suppliers, buys } = (await admin()).j;
  assert.deepEqual(suppliers.map((s) => s.name), ['Current Raft', 'Mekong', 'Prokayaker']);
  const first = buys.find((b) => b.id === 1);
  assert.equal(first.status, 'draft'); assert.match(first.token, /^[\w-]{24}$/);
  assert.equal((await go(`p/${first.token}`)).s, 403);
  assert.equal((await go('p/inventado-inventado-inventado')).s, 404);
  assert.equal((await go('admin')).s, 401);
});
test('los proveedores enlazan a su tienda; lo cambiado a mano se respeta', async () => {
  const { env, admin } = await site(), { sql } = env.DB;
  sql.exec("UPDATE buy_suppliers SET web = 'https://currentraft.com/' WHERE id = 1; UPDATE buy_suppliers SET web = 'https://otra.example/' WHERE id = 2");
  await ensureBuys({ ...env.DB }); // otra instancia de la Function
  const web = Object.fromEntries((await admin()).j.suppliers.map((s) => [s.id, s.web]));
  assert.deepEqual(web, { 1: 'https://currentraft.com/es/collections/all', 2: 'https://otra.example/', 3: 'https://www.prokayaker.es/shop/' });
});
test('sin decir quién eres solo se ven la presentación y los nombres abreviados', async () => {
  const { as, enter, env } = await site(), ana = await enter('ana');
  env.DB.sql.exec("UPDATE buy_suppliers SET phone = '600111222', note = 'secreto'");
  await ana('pedido', 'POST', { qty: 2, what: 'Bolsa 40 L' });
  const { j } = await as()();
  assert.equal(j.me, null); assert.equal(j.items, undefined);
  assert.deepEqual(j.people.map((p) => [p.name, p.taken]), [['Ana R.', true], ['Leo V.', false], ['Pau M.', false]]);
  assert.doesNotMatch(JSON.stringify([j, (await ana()).j]), /600111222|secreto|Ruiz|keyhash/);
  assert.equal((await as()('pedido', 'POST', { qty: 1, what: 'x' })).s, 401);
});
test('un nombre solo lo puede elegir un navegador, hasta que se libera; los pedidos se conservan', async () => {
  const { as, enter, who, admin, read } = await site(), ana = await enter('ana');
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' });
  assert.equal((await as()('entrar', 'POST', { member: who.ana })).s, 409);
  assert.equal((await ana('salir', 'POST', {})).s, 409);
  await admin(`persona/${who.ana}`, 'POST', { action: 'release' });
  assert.equal((await ana()).j.me, null);
  assert.equal((await (await enter('ana'))()).j.items[0].mine, true);
  const leo = await enter('leo');
  assert.equal((await leo('salir', 'POST', {})).s, 200);
  assert.equal((await read()).people.find((p) => p.companion === 'leo').linked, 0);
  assert.equal((await as()('entrar', 'POST', { member: 999 })).s, 409);
});
test('todos ven quién pide cada cosa, salvo quien elige no salir; la donación solo la ve la administración', async () => {
  const { enter, read } = await site(), ana = await enter('ana'), leo = await enter('leo');
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa 25 L', variant: 'rojo' });
  assert.equal((await leo()).j.items[0].who, 'Ana R.');
  await ana('yo', 'PUT', { hidden: true, donate: true });
  const seen = (await leo()).j;
  assert.equal(seen.items[0].who, 'Alguien del grupo'); assert.doesNotMatch(JSON.stringify(seen), /Ana/);
  assert.equal(seen.me.donate, false); assert.equal((await ana()).j.items[0].who, 'Ana R.');
  assert.equal((await read()).people.find((p) => p.companion === 'ana').donate, 1);
});
test('cada uno solo cambia lo suyo, y con la compra cerrada nadie', async () => {
  const { enter, admin, id, buy, read } = await site(), ana = await enter('ana'), leo = await enter('leo');
  const item = (await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' })).j.id;
  assert.equal((await leo(`pedido/${item}`, 'PUT', { qty: 9, what: 'x' })).s, 404);
  assert.equal((await leo(`pedido/${item}`, 'DELETE')).s, 404);
  assert.equal((await ana(`pedido/${item}`, 'PUT', { qty: 3, what: 'Bolsa', url: 'currentraft.com/x' })).s, 200);
  assert.equal((await ana()).j.items[0].url, 'https://currentraft.com/x');
  for (const bad of [{ qty: 0, what: 'x' }, { qty: 1.5, what: 'x' }, { qty: 1, what: ' ' }, { qty: 1, what: 'x', url: 'javascript:alert(1)' }]) assert.equal((await ana('pedido', 'POST', bad)).s, 400);
  for (const shut of [{ status: 'closed' }, { deadline: '2020-01-01' }]) {
    await admin(`compra/${id}`, 'PUT', { ...buy, ...shut });
    assert.equal((await ana()).j.buy.open, false);
    assert.equal((await ana('pedido', 'POST', { qty: 1, what: 'x' })).s, 409);
    assert.equal((await ana(`pedido/${item}`, 'DELETE')).s, 409);
  }
  assert.equal((await admin(`pedido/${item}`, 'PUT', { qty: 4, what: 'Bolsa' })).s, 200);
  assert.equal((await read()).items[0].qty, 4);
  await admin(`compra/${id}`, 'PUT', { ...buy, deadline: today() });
  assert.equal((await ana()).j.buy.open, true, 'el día límite aún se puede pedir');
});
test('quien no está en la lista pide acceso y no ve nada hasta que se aprueba', async () => {
  const { as, admin, read, id } = await site(), r = await as()('acceso', 'POST', { name: '  Nuria   Sol ' });
  const nuria = as(r.j.key), p = (await read()).people[0];
  assert.equal(p.name, 'Nuria Sol'); assert.equal((await admin()).j.buys.find((b) => b.id === id).pending, 1);
  assert.equal((await nuria()).j.me.status, 'pending'); assert.equal((await nuria()).j.items, undefined);
  assert.equal((await nuria('pedido', 'POST', { qty: 1, what: 'x' })).s, 401);
  await admin(`persona/${p.id}`, 'POST', { action: 'approve' });
  assert.equal((await nuria('pedido', 'POST', { qty: 1, what: 'x' })).s, 201);
  await admin(`persona/${p.id}`, 'POST', { action: 'remove' });
  assert.equal((await read()).items.length, 0); assert.equal((await nuria()).j.me, null);
});
test('administración: apunta pedidos por otros y puede cambiar el enlace', async () => {
  const { admin, who, read, id, go, token } = await site();
  assert.equal((await admin('pedido', 'POST', { member: who.pau, qty: 2, what: 'Bolsa' })).s, 201);
  assert.equal((await admin('pedido', 'POST', { member: 999, qty: 2, what: 'Bolsa' })).s, 404);
  assert.equal((await read()).items[0].member, who.pau);
  await admin(`compra/${id}/gente`, 'POST', { people: [{ id: 'ana', name: 'Ana Ruiz' }] });
  assert.equal((await read()).people.length, 3);
  await admin(`compra/${id}/enlace`, 'POST', {});
  assert.equal((await go(`p/${token}`)).s, 404);
  assert.equal((await admin('compra', 'POST', { title: 'x', supplier: 99 })).s, 400);
  assert.equal((await admin('proveedor', 'POST', { name: 'X', web: 'javascript:1' })).s, 400);
});
test('textos: la lista del proveedor suma lo igual y no lleva nombres', () => {
  const items = [{ qty: 1, what: 'Bolsa 40 L', variant: 'Rojo', url: '', note: '' }, { qty: 2, what: 'bolsa  40 l', variant: 'rojo', url: '', note: '' }, { qty: 1, what: 'Bolsa 40 L', variant: 'Azul', url: '', note: '' }];
  assert.deepEqual(grouped(items).map((x) => [x.variant, x.qty]), [['Azul', 1], ['Rojo', 3]]);
  assert.match(supplierOrder(items, 'en'), /Total units: 4/);
  assert.match(groupMessage('open', { title: 'Bolsas', supplier: 'X', deadline: '2027-01-10', link: 'https://a/b' }), /domingo, 10 de enero/);
  assert.deepEqual(shortNames([{ id: 1, name: 'Ana Ruiz' }, { id: 2, name: 'Ana Roca' }, { id: 3, name: 'Dani de Zaragoza' }]), { 1: 'Ana Ruiz', 2: 'Ana Roca', 3: 'Dani de Zaragoza' });
  assert.equal(webUrl('data:text/html,x'), null);
});
