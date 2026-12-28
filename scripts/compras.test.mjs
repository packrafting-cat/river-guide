/** Compras conjuntas con la Function real y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/compras/[[path]].js';
import { onRequest as messages } from '../functions/api/mensajes/[[path]].js';
import { ensureBuys, shortNames, today, webUrl } from '../functions/_lib/compras.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { buyTick, buyVisit } from '../functions/_lib/compras-avisos.js';
import { mine } from '../functions/_lib/avisos.js';
import { schema as pushSchema } from '../functions/_lib/push.js';
import { ensureLinks } from '../functions/_lib/links.js';
import { alike } from '../public/js/nombres-ficha.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { productLink } from '../functions/_lib/compras-tienda.js';
import { phone, showPhone, waLink } from '../public/js/telefono.js';
import { sealPhone } from '../functions/_lib/phones.js';
import { ensureMembers } from '../functions/_lib/members.js';
import { nudge } from '../functions/_lib/compras-falta.js';
import { accounts, cents, grouped, groupMessage, missing, personMessage, supplierOrder } from '../public/js/compra-textos.js';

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
test('Mekong pasa de la lista de packrafts a la de accesorios', async () => {
  const { env, admin } = await site();
  env.DB.sql.exec("UPDATE buy_suppliers SET web = 'https://www.mekongpackraft.com/nos-packrafts/' WHERE id = 2");
  await ensureBuys({ ...env.DB });
  assert.equal((await admin()).j.suppliers.find((s) => s.id === 2).web, 'https://www.mekongpackraft.com/accessoires/');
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
  assert.equal((await read()).items.length, 0); assert.equal((await nuria()).j.me.status, 'archived', 'con un pedido no se borra');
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
/** Cuentas: jefe (responsable), ed (editor), soci (socio) y nadie (cuenta sin más). */
async function team() {
  const x = await site(), { env, go } = x, { sql } = env.DB, cookie = {};
  await ensureAuth(env.DB);
  for (const [i, [id, role]] of [['jefe', 'owner'], ['ed', 'editor'], ['soci', 'user'], ['nadie', 'user']].entries()) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, ?, 'active', ?, NULL)").run(id, id, role, i);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookie[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role })).split(';')[0];
  }
  sql.exec("INSERT INTO ref_honors VALUES ('soci', 'socio', '')");
  await ensureBuys({ ...env.DB }); // las compras sin organizador pasan a jefe
  const by = (id) => (path = '', method, body) => go(path, method, body, { cookie: cookie[id], origin: SITE });
  by.cookie = cookie;
  return { ...x, by };
}
const plan = { supplier: 2, title: 'Palas', intro: 'Hola' };
test('proponer: solo socios y equipo; no se abre hasta que se valida, y después la gestiona quien la propuso', async () => {
  const { by, go, env } = await team(), soci = by('soci'), jefe = by('jefe');
  assert.equal((await go('mias')).s, 401);
  assert.equal((await by('nadie')('mias/compra', 'POST', plan)).s, 403);
  assert.equal((await by('nadie')('mias')).j.can, false);
  const id = (await soci('mias/compra', 'POST', { ...plan, status: 'open', organizer: 'jefe' })).j.id;
  const read = async () => (await soci(`mias/compra/${id}`)).j.buy;
  let b = await read(); assert.equal(b.status, 'proposed'); assert.equal(b.organizer, 'soci');
  await soci(`mias/compra/${id}`, 'PUT', { ...b, status: 'open' });
  assert.equal((await read()).status, 'proposed'); assert.equal((await go(`p/${b.token}`)).s, 403);
  assert.equal((await soci(`mias/compra/${id}/validar`, 'POST', { ok: true })).s, 404);
  assert.equal((await by('ed')(`admin/compra/${id}/validar`, 'POST', { ok: true })).s, 403);
  await jefe(`admin/compra/${id}/validar`, 'POST', { ok: false, note: 'Falta la fecha' });
  b = await read(); assert.deepEqual([b.status, b.review], ['rejected', 'Falta la fecha']);
  await soci(`mias/compra/${id}`, 'PUT', { ...b, resend: true });
  await jefe(`admin/compra/${id}/validar`, 'POST', { ok: true });
  assert.equal((await read()).status, 'draft');
  await soci(`mias/compra/${id}`, 'PUT', { ...plan, status: 'open' });
  assert.equal((await go(`p/${b.token}`)).j.buy.organizer, 'soci');
  assert.equal((await soci(`mias/compra/${id}`, 'PUT', { ...plan, status: 'proposed' })).s, 400);
  assert.equal((await jefe(`admin/compra/${id}/validar`, 'POST', { ok: false })).s, 409);
  assert.equal(env.DB.sql.prepare("SELECT organizer FROM buys WHERE id = 1").get().organizer, 'jefe');
});
test('quien organiza solo ve y cambia sus compras, sin teléfonos ni notas de proveedores', async () => {
  const { by, id, buy, who, admin, enter } = await team(), soci = by('soci');
  const item = (await (await enter('ana'))('pedido', 'POST', { qty: 1, what: 'Bolsa' })).j.id;
  const calls = [[`compra/${id}`], [`compra/${id}`, 'PUT', buy], [`compra/${id}/enlace`, 'POST', {}], [`compra/${id}/gente`, 'POST', { people: [{ name: 'Eva Mar' }] }],
    [`persona/${who.ana}`, 'POST', { action: 'remove' }], [`persona/${who.ana}`, 'POST', { action: 'pay', method: 'bizum' }], [`pedido/${item}`, 'PUT', { qty: 1, what: 'x' }], [`pedido/${item}`, 'DELETE'], ['pedido', 'POST', { member: who.ana, qty: 1, what: 'x' }], ['proveedor', 'POST', { name: 'X' }]];
  for (const [path, ...r] of calls) assert.equal((await soci(`mias/${path}`, ...r)).s, 404, path);
  assert.equal((await soci(`vista/${id}`)).s, 404);
  assert.equal((await by('ed')('admin')).s, 403);
  await admin('proveedor/1', 'PUT', { name: 'Current Raft', phone: '600111222', note: 'secreto' });
  const list = (await soci('mias')).j;
  assert.deepEqual(list.buys, []); assert.doesNotMatch(JSON.stringify(list), /600111222|secreto|companions/);
  await admin(`compra/${id}`, 'PUT', { ...buy, organizer: 'soci' });
  assert.equal((await soci(`mias/compra/${id}`)).s, 200);
  assert.equal((await admin(`compra/${id}`, 'PUT', { ...buy, organizer: 'nadie' })).s, 400);
});
test('un proveedor nuevo no sale para los demás hasta que se valida la compra', async () => {
  const { by } = await team(), soci = by('soci');
  const id = (await soci('mias/compra', 'POST', { ...plan, supplier: 'new', newSupplier: { name: 'Remos', web: 'remos.example' } })).j.id;
  const names = async (a) => (await by(a)('mias')).j.suppliers.map((s) => s.name);
  assert.ok(!(await names('ed')).includes('Remos')); assert.ok((await names('soci')).includes('Remos'));
  await by('jefe')(`admin/compra/${id}/validar`, 'POST', { ok: true });
  assert.ok((await names('ed')).includes('Remos'));
});
test('pagos y entregas: persona a persona; cada una solo ve lo suyo', async () => {
  const { admin, who, read, enter } = await site(), ana = await enter('ana'), leo = await enter('leo');
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' });
  const row = async () => (await read()).people.find((p) => p.companion === 'ana');
  assert.equal((await admin(`persona/${who.ana}`, 'POST', { action: 'pay', method: 'efectivo' })).s, 400);
  await admin(`persona/${who.ana}`, 'POST', { action: 'pay', method: 'organizer' });
  await admin(`persona/${who.ana}`, 'POST', { action: 'deliver', on: true });
  assert.equal((await row()).paid, 'organizer'); assert.ok((await row()).paid_at && (await row()).delivered_at);
  const seen = (await ana()).j.me; assert.equal(seen.paid, 'organizer'); assert.ok(seen.delivered);
  assert.doesNotMatch(JSON.stringify((await leo()).j), /"organizer","delivered|paid_at/); assert.equal((await leo()).j.me.paid, '');
  await admin(`persona/${who.ana}`, 'POST', { action: 'pay', method: '' });
  await admin(`persona/${who.ana}`, 'POST', { action: 'deliver', on: false });
  assert.deepEqual([(await row()).paid, (await row()).paid_at, (await row()).delivered_at], ['', null, null]);
});
test('vista previa: también en borrador, sin guardar nada; cómo pagar solo se ve dentro', async () => {
  const { by, admin, go, env } = await team();
  await admin('compra/1', 'PUT', { supplier: 1, title: 'Bolsas', intro: 'Hola', payinfo: 'Bizum 123' });
  const n = env.DB.sql.prepare('SELECT COUNT(*) AS n FROM buy_members').get().n, { j } = await by('jefe')('vista/1');
  assert.equal(j.before.buy.open, true); assert.equal(j.before.buy.payinfo, undefined); assert.equal(j.before.me, null);
  assert.equal(j.inside.buy.payinfo, 'Bizum 123'); assert.deepEqual(j.inside.items, []);
  assert.equal((await go('vista/1')).s, 401);
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) AS n FROM buy_members').get().n, n);
});
test('las presentaciones ya guardadas pierden la frase de «no te compromete»', async () => {
  const { env } = await site(), { sql } = env.DB, line = '\n\nApuntarte no te compromete: te confirmaremos el precio final antes de hacer el pedido.';
  sql.prepare('UPDATE buys SET intro = ? WHERE id = 1').run(`Uno${line}\n\nDos`);
  await ensureBuys({ ...env.DB });
  assert.equal(sql.prepare('SELECT intro FROM buys WHERE id = 1').get().intro, 'Uno\n\nDos');
  assert.doesNotMatch(groupMessage('open', { title: 'a', supplier: 'b', deadline: '', link: 'c' }), /compromete/);
});
test('precio opcional: se guarda en céntimos, se quita y los totales salen sin perder céntimos', async () => {
  for (const [v, c] of [['59,99', 5999], ['1.299,50 €', 129950], ['12', 1200], ['', null], [null, null]]) assert.equal(cents(v), c);
  for (const v of ['gratis', '-5', '1,234', '1e3']) assert.ok(Number.isNaN(cents(v)), v);
  const { enter, admin, id, buy, read } = await site(), ana = await enter('ana'), leo = await enter('leo'), pau = await enter('pau');
  assert.equal((await ana('pedido', 'POST', { qty: 1, what: 'x', price: 'gratis' })).s, 400);
  await ana('pedido', 'POST', { qty: 2, what: 'Bolsa', price: '50' });
  await leo('pedido', 'POST', { qty: 1, what: 'Bolsa', price: '20,01' });
  const last = (await pau('pedido', 'POST', { qty: 1, what: 'Parche' })).j.id;
  let t = (await ana()).j.totals;
  assert.deepEqual([t.people, t.units, t.missing, t.sum, t.discount, t.shipping, t.total], [3, 4, 1, 12001, null, null, 12001]);
  await admin(`compra/${id}`, 'PUT', { ...buy, ship: '10', disc: '10' });
  t = (await ana()).j.totals;
  assert.deepEqual([t.discount, t.shipping, t.total], [1200, 1000, 11801]);
  assert.deepEqual(t.mine, { sum: 10000, missing: 0, shipping: 334, off: 1000, discount: 1000, total: 9334 });
  await ana('yo', 'PUT', { donate: true });
  assert.equal((await ana()).j.totals.mine.total, 10334); assert.equal((await ana()).j.totals.total, 11801);
  assert.equal((await ana()).j.totals.mine.off, 1000);
  assert.equal((await leo()).j.totals.donated, undefined);
  await admin(`compra/${id}`, 'PUT', { ...buy, status: 'closed' }); // cambiar el estado no borra portes ni descuento
  assert.deepEqual([(await read()).buy.ship_cents, (await read()).buy.disc], [1000, 10]);
  assert.equal((await admin(`compra/${id}`, 'PUT', { ...buy, disc: '120' })).s, 400);
  assert.equal((await admin(`pedido/${last}`, 'PUT', { qty: 1, what: 'Parche', price: '' })).s, 200);
  const a = accounts([{ member: 1, qty: 1, price: 100 }, { member: 2, qty: 1, price: 100 }, { member: 3, qty: 1, price: 100 }], { ship_cents: 1000, disc: null });
  assert.equal(Object.values(a.each).reduce((n, e) => n + e.shipping, 0), 1000);
});
test('productos para la asociación: solo los toca la administración y nadie puede entrar con ese nombre', async () => {
  const { by, admin, id, buy, read, as, enter } = await team(), soci = by('soci'), ana = await enter('ana');
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa', price: '10' });
  const item = (await admin(`compra/${id}/asociacion`, 'POST', { qty: 3, what: 'Cordinos', price: '5' })).j.id;
  await admin(`compra/${id}`, 'PUT', { ...buy, organizer: 'soci', ship: '9' });
  const club = (await read()).people.find((p) => p.companion === '@asociacion');
  for (const [path, ...r] of [[`pedido/${item}`, 'PUT', { qty: 1, what: 'x' }], [`pedido/${item}`, 'DELETE'], ['pedido', 'POST', { member: club.id, qty: 1, what: 'x' }], [`persona/${club.id}`, 'POST', { action: 'remove' }]]) assert.equal((await soci(`mias/${path}`, ...r)).s, 403, path);
  assert.equal((await soci(`mias/compra/${id}/asociacion`, 'POST', { qty: 1, what: 'x' })).s, 404);
  assert.equal((await as()('entrar', 'POST', { member: club.id })).s, 409);
  assert.ok(!(await as()()).j.people.some((p) => p.id === club.id));
  const { items, totals } = (await ana()).j;
  assert.deepEqual([items[1].who, items[1].club, totals.people, totals.club, totals.total, totals.mine.shipping], ['Packrafting.cat', true, 1, true, 3400, 900]);
  assert.equal((await admin(`pedido/${item}`, 'DELETE')).s, 200);
  assert.equal((await ana()).j.totals.club, false);
});
test('quien organiza puede cambiar los pedidos de los demás desde la lista; los demás no', async () => {
  const { by, admin, id, buy, token, as, enter, go } = await team(), ana = await enter('ana');
  const item = (await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' })).j.id;
  await ana('yo', 'PUT', { hidden: true });
  await admin(`compra/${id}`, 'PUT', { ...buy, organizer: 'soci', status: 'closed' });
  const key = (await (async () => { await admin(`compra/${id}`, 'PUT', { ...buy, status: 'open' }); return as()('entrar', 'POST', { member: (await as()()).j.people.find((p) => p.name === 'Leo V.').id }); })()).j.key;
  const view = async (who) => (await go(`p/${token}`, 'GET', undefined, { 'x-buy-key': key, ...(who ? { cookie: by.cookie[who] } : {}) })).j;
  let v = await view('soci'); assert.deepEqual([v.manage, v.items[0].who, v.items[0].secret], ['mias', 'Ana R.', true]);
  assert.equal((await view('jefe')).manage, 'admin');
  await by('soci')(`mias/persona/${v.items[0].person}`, 'POST', { action: 'pay', method: 'bizum' });
  assert.equal((await view('soci')).items[0].paid, 'bizum');
  for (const who of ['nadie', 'ed', null]) { v = await view(who); assert.equal(v.items[0].paid, undefined); assert.equal(v.items[0].person, undefined); assert.equal(v.manage, undefined); assert.equal(v.items[0].who, 'Alguien del grupo'); }
  assert.equal((await by('soci')(`mias/pedido/${item}`, 'PUT', { qty: 2, what: 'Bolsa', price: '9' })).s, 200);
  assert.equal((await by('nadie')(`mias/pedido/${item}`, 'PUT', { qty: 5, what: 'x' })).s, 404);
  assert.equal((await ana()).j.items[0].qty, 2);
});
test('enlace de un producto: solo de la tienda del proveedor', () => {
  const shop = 'https://currentraft.com/es/collections/all', at = (u) => productLink(u, shop);
  assert.deepEqual(at('https://www.currentraft.com/es/products/bolsa-60?variant=12&x=1'), { api: 'https://www.currentraft.com/products/bolsa-60.json', page: 'https://www.currentraft.com/es/products/bolsa-60', variant: '12' });
  assert.equal(at('https://currentraft.com/collections/x/products/bolsa').api, 'https://currentraft.com/products/bolsa.json');
  for (const u of ['https://otra.example/products/a', 'https://currentraft.com.otra.example/products/a', 'https://currentraft.com:8080/products/a', 'https://currentraft.com/pages/a', 'http://169.254.169.254/products/a', 'x', '']) assert.equal(at(u), null, u);
});
test('la tienda pone nombre y referencia en la lista del proveedor, sin precios; si falla, se reintenta', async (t) => {
  const { enter, read, admin, id, as } = await site(), ana = await enter('ana'), leo = await enter('leo'), real = globalThis.fetch;
  let up = false; const asked = [];
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (u) => { asked.push(String(u)); return up ? Response.json({ product: { title: 'Bugtasche', variants: [{ id: 1, title: '60l / schwarz', sku: 'B-60', price: '99.99', price_currency: 'EUR' }, { id: 2, title: '25l / rot', sku: 'B-25', price: '59.99', price_currency: 'USD' }] } }) : new Response('', { status: 503 }); };
  const url = 'https://currentraft.com/es/products/bolsa?variant=1';
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa negra', url, price: '99,99' });
  up = true;
  await leo('pedido', 'POST', { qty: 2, what: 'Bolsa de proa 60', variant: 'Negra', url });
  await leo('pedido', 'POST', { qty: 1, what: 'Parche', url: 'https://otra.example/products/parche' });
  const { items } = await read(); // aquí se vuelve a mirar el de Ana
  assert.deepEqual(items.map((x) => x.ref?.sku), ['B-60', 'B-60', undefined]);
  assert.ok(asked.every((u) => u === 'https://currentraft.com/products/bolsa.json'));
  for (const kind of ['quote', 'order']) {
    const m = supplierOrder(items, { lang: 'en', kind, contact: 'Tim Eggen', from: 'Sergi' });
    assert.match(m, /^Hello Tim,/); assert.match(m, /Bugtasche\n- 3 × 60l \/ schwarz \(ref\. B-60\)/); assert.match(m, /- 1 × Parche\n {2}https:\/\/otra/); assert.match(m, /Total units: 4/);
    assert.doesNotMatch(m, /€|EUR|99|Ana|Leo|Negra/);
  }
  for (const [lang, hi] of [['es', /Hola[^]*Total de unidades/], ['ca', /Hola[^]*comanda conjunta/], ['fr', /Bonjour[^]*commande groupée/]]) for (const kind of ['quote', 'order']) { const m = supplierOrder(items, { lang, kind }); assert.match(m, hi); assert.doesNotMatch(m, /€|99/); }
  assert.equal((await admin('proveedor/3', 'PUT', { name: 'Prokayaker', lang: 'ca' })).s, 200);
  assert.equal((await admin()).j.suppliers.find((x) => x.id === 3).lang, 'ca');
  const p = (await ana(`producto`)).j; assert.equal(p.product, null);
  assert.equal((await as()('producto')).s, 401);
  assert.equal((await admin(`compra/${id}/producto`)).s, 200);
});
test('portes: solo entre las personas; la asociación paga si es la única que pide', () => {
  const items = [1, 2, 9].map((member) => ({ member, qty: 1, price: 1000 })), ship = (a) => Object.fromEntries(Object.entries(a.each).map(([k, e]) => [k, e.shipping]));
  const a = accounts(items, { ship_cents: 1001 }, new Set(), 9);
  assert.deepEqual(ship(a), { 1: 501, 2: 500, 9: 0 }); assert.equal(a.total, 4001);
  assert.deepEqual(ship(accounts(items.slice(2), { ship_cents: 1001 }, new Set(), 9)), { 9: 1001 });
});
test('avatares: solo de quien tiene ficha pública y enseña su nombre', async () => {
  const { env, enter } = await site(), { sql } = env.DB, url = 'https://img.example/ana.jpg';
  sql.exec('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)');
  const put = (k, v) => sql.prepare('INSERT INTO companions_admin VALUES (?, ?, ?)').run(k, JSON.stringify(v), '');
  put('data', { companions: [{ id: 'ana', name: 'Ana Ruiz', publish: true }, { id: 'leo', name: 'Leo Vila', publish: false }] });
  for (const k of ['ana', 'leo']) put(`photo:${k}`, { avatar: { url: `https://img.example/${k}.jpg` } });
  const ana = await enter('ana'), leo = await enter('leo');
  await ana('pedido', 'POST', { qty: 1, what: 'a' }); await leo('pedido', 'POST', { qty: 1, what: 'b' });
  assert.deepEqual((await leo()).j.items.map((x) => x.avatar), [url, '']);
  await ana('yo', 'PUT', { hidden: true });
  assert.doesNotMatch(JSON.stringify((await leo()).j), /ana\.jpg/);
});
test('textos: la lista del proveedor suma lo igual y no lleva nombres', () => {
  const items = [{ qty: 1, what: 'Bolsa 40 L', variant: 'Rojo', url: '', note: '' }, { qty: 2, what: 'bolsa  40 l', variant: 'rojo', url: '', note: '' }, { qty: 1, what: 'Bolsa 40 L', variant: 'Azul', url: '', note: '' }];
  assert.deepEqual(grouped(items).map((x) => [x.variant, x.qty]), [['Azul', 1], ['Rojo', 3]]);
  assert.match(supplierOrder(items, { lang: 'en' }), /Total units: 4/);
  assert.match(groupMessage('open', { title: 'Bolsas', supplier: 'X', deadline: '2027-01-10', link: 'https://a/b' }), /domingo, 10 de enero/);
  assert.deepEqual(shortNames([{ id: 1, name: 'Ana Ruiz' }, { id: 2, name: 'Ana Roca' }, { id: 3, name: 'Dani de Zaragoza' }]), { 1: 'Ana Ruiz', 2: 'Ana Roca', 3: 'Dani de Zaragoza' });
  assert.equal(webUrl('data:text/html,x'), null);
});

/* ---------- avisos ---------- */
/** Compra con cuentas: Olga organiza, Ana y Leo piden. Los push se cuentan en «sent». */
async function noticed(t, opts = {}) {
  const s = await site(), { env, go, id, token, who } = s, sent = [];
  const real = globalThis.fetch; globalThis.fetch = async (u) => { sent.push(String(u)); return new Response('', { status: 201 }); }; t.after(() => { globalThis.fetch = real; });
  await ensureAuth(env.DB); await pushSchema(env.DB);
  const cookies = {};
  for (const [u, role] of [['olga', opts.role || 'user'], ['ana', 'user'], ['leo', 'user']]) {
    env.DB.sql.prepare('INSERT INTO auth_users VALUES (?, ?, ?, ?, 1, NULL)').run(u, u, role, 'active');
    env.DB.sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c${u}`, u);
    cookies[u] = (await openSession(env.DB, { userId: u, credentialId: `c${u}`, role })).split(';')[0];
    env.DB.sql.prepare("INSERT INTO subs (endpoint, keys, created, general, kinds, uid) VALUES (?, '{}', '', 0, 'compras', ?)").run(`https://push.example/${u}`, u);
  }
  env.DB.sql.prepare('UPDATE buys SET organizer = ? WHERE id = ?').run('olga', id);
  const as = async (n, signed = true) => {
    const h = signed ? { cookie: cookies[n], origin: SITE } : {}, key = (await go(`p/${token}/entrar`, 'POST', { member: who[n] }, h)).j.key;
    return (path = '', method, body) => go(`p/${token}/${path}`, method, body, { 'x-buy-key': key, ...h });
  };
  const olga = (path, method, body) => go(`mias/${path}`, method, body, { cookie: cookies.olga, origin: SITE });
  const bell = async (u) => (await mine(env.DB, [`u:${u}`])).reverse();
  const at = (h, days = 0) => new Date(Date.parse(`${today()}T${h}:00Z`) + days * 864e5);
  return { ...s, sent, as, olga, bell, at };
}
const later = (env, days) => env.DB.sql.exec(`UPDATE buy_notices SET at = strftime('%Y-%m-%dT%H:%M:%fZ', at, '-${days} days'); UPDATE buy_news SET at = strftime('%Y-%m-%dT%H:%M:%fZ', at, '-${days} days')`);

test('avisos: los cambios en los pedidos llegan juntos a quien organiza, y no de noche', async (t) => {
  const { env, as, bell, sent, at, id } = await noticed(t), ana = await as('ana'), leo = await as('leo', false);
  const item = (await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' })).j.id;
  await ana('pedido', 'POST', { qty: 1, what: 'Pala' }); await ana(`pedido/${item}`, 'PUT', { qty: 2, what: 'Bolsa' });
  await leo('pedido', 'POST', { qty: 1, what: 'Casco' });
  // Con hora fija: si no, el resultado depende de a qué hora se pase la prueba.
  env.DB.sql.prepare('UPDATE buy_news SET at = ?').run(at('10:55').toISOString());
  await buyTick(env.DB, at('11:00'));
  assert.equal((await bell('olga')).length, 0, 'recién hecho, espera por si hay más');
  later(env, 1);
  await buyTick(env.DB, at('02:00')); assert.equal((await bell('olga')).length, 0);
  await buyTick(env.DB, at('11:00')); await buyTick(env.DB, at('11:15'));
  const [n, ...rest] = await bell('olga');
  assert.equal(rest.length, 0);
  assert.deepEqual([n.kind, n.title, n.body, n.url], ['compras', '🛒 4 cambios en los pedidos: Bolsas', 'Ana Ruiz: 2 añadidos, 1 cambiado · Leo Vila: 1 añadido', `/compras/#${id}`]);
  assert.deepEqual(sent, ['https://push.example/olga']);
});
test('avisos: el estado llega una vez, solo a quien ha pedido con su cuenta y no a quien lo cambia', async (t) => {
  const { env, as, bell, olga, buy, id, token, sent } = await noticed(t), ana = await as('ana'), leo = await as('leo', false);
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' }); await leo('pedido', 'POST', { qty: 1, what: 'Bolsa' });
  assert.deepEqual([(await ana()).j.me.account, (await leo()).j.me.account], [true, false]);
  for (const status of ['closed', 'open', 'closed', 'ordered', 'received', 'done']) assert.equal((await olga(`compra/${id}`, 'PUT', { ...buy, status })).s, 200);
  await olga(`compra/${id}`, 'PUT', { ...buy, status: 'done', title: 'Otro nombre' });
  const list = await bell('ana');
  assert.deepEqual(list.map((n) => n.title), ['✅ Compra cerrada: Bolsas', '🧾 Pedido hecho: Bolsas', '📦 Ya puedes recoger tu pedido: Bolsas']);
  assert.equal(list[0].url, `/compra/#${token}`);
  assert.deepEqual([(await bell('leo')).length, (await bell('olga')).length, sent.length], [0, 0, 3]);
  env.DB.sql.exec("UPDATE subs SET kinds = 'tramos'");
  await olga(`compra/${id}`, 'PUT', { ...buy, status: 'cancelled' });
  assert.deepEqual([(await bell('ana')).length, sent.length], [4, 3], 'sin ese tipo activado, solo campana');
});
test('avisos: pago apuntado una vez; al liberar el nombre, la cuenta se separa', async (t) => {
  const { as, bell, olga, who, env } = await noticed(t), ana = await as('ana'); await ana(); // al abrirla con la sesión, queda unida
  for (const method of ['bizum', '', 'deposit']) await olga(`persona/${who.ana}`, 'POST', { action: 'pay', method });
  assert.deepEqual((await bell('ana')).map((n) => n.title), ['💶 Pago recibido: Bolsas']);
  assert.doesNotMatch(JSON.stringify(await bell('ana')), /€|\d,\d\d/);
  await olga(`persona/${who.ana}`, 'POST', { action: 'release' });
  assert.equal(env.DB.sql.prepare('SELECT uid FROM buy_members WHERE id = ?').get(who.ana).uid, null);
});
test('avisos: plazo, pagos y entregas pendientes, una vez cada uno', async (t) => {
  const { env, as, bell, olga, buy, id, at } = await noticed(t), ana = await as('ana');
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' }); env.DB.sql.exec('DELETE FROM buy_news');
  const titles = async () => (await bell('olga')).map((n) => n.title.replace(': Bolsas', ''));
  const run = async (days = 0) => { await buyTick(env.DB, at('11:00', days)); await buyTick(env.DB, at('12:00', days)); };
  await olga(`compra/${id}`, 'PUT', { ...buy, deadline: at('11:00', 5).toISOString().slice(0, 10) });
  await run(); assert.deepEqual(await titles(), []);
  await olga(`compra/${id}`, 'PUT', { ...buy, deadline: at('11:00', 1).toISOString().slice(0, 10) });
  await run(); assert.deepEqual(await titles(), ['⏰ Se acaba el plazo']);
  assert.match((await bell('olga'))[0].body, /Ha pedido 1 persona\./);
  await run(2); assert.deepEqual(await titles(), ['⏰ Se acaba el plazo', '⏰ Ha terminado el plazo']);
  await olga(`compra/${id}`, 'PUT', { ...buy, status: 'closed' }); await run(1); assert.equal((await titles()).length, 2);
  await run(4); assert.equal((await titles()).at(-1), '💶 Pagos pendientes');
  await olga(`compra/${id}`, 'PUT', { ...buy, status: 'received' }); await run(8); await run(9);
  assert.deepEqual((await titles()).slice(2), ['💶 Pagos pendientes', '📦 Entregas pendientes']);
});
test('avisos: quien pide acceso llega al momento, y a la responsable también en sus dispositivos de administración', async (t) => {
  const { env, as, go, token, bell, sent } = await noticed(t, { role: 'owner' });
  env.DB.sql.exec("INSERT INTO subs (endpoint, keys, created, admin) VALUES ('https://push.example/admin', '{}', '', 1)");
  await go(`p/${token}/acceso`, 'POST', { name: 'Nil Ferrer' });
  assert.deepEqual((await bell('olga')).map((n) => n.title), ['🛒 Nil Ferrer pide acceso']);
  assert.match((await bell('olga'))[0].url, /^\/admin\/compras\/#/);
  assert.deepEqual(sent.sort(), ['https://push.example/admin', 'https://push.example/olga']);
  assert.ok(await as('ana'));
});
test('avisos: si el proveedor de push falla, el pedido se guarda igual; al borrar la cuenta se separa la compra', async (t) => {
  const { env, as, olga, id, buy } = await noticed(t), ana = await as('ana');
  globalThis.fetch = async () => { throw new Error('caído'); };
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' });
  assert.equal((await olga(`compra/${id}`, 'PUT', { ...buy, status: 'closed' })).s, 200);
  env.DB.sql.exec('DROP TABLE buy_news');
  assert.equal((await olga(`compra/${id}`, 'PUT', { ...buy, status: 'open' })).s, 200);
  assert.equal((await ana('pedido', 'POST', { qty: 1, what: 'Pala' })).s, 201);
  for (const q of EMAIL_TABLES) env.DB.sql.exec(q);
  await deleteAccount(env.DB, 'ana');
  assert.equal(env.DB.sql.prepare("SELECT COUNT(*) AS n FROM buy_members WHERE uid = 'ana'").get().n, 0);
});

test('avisos: una visita a la guía lanza los que van con reloj, sin repetirlos aunque coincidan varias', async (t) => {
  const { env, as, bell, at, sent } = await noticed(t), ana = await as('ana');
  await ana('pedido', 'POST', { qty: 1, what: 'Bolsa' }); later(env, 1);
  const visit = async () => { const run = []; const r = await messages({ env, params: { path: [] }, request: new Request(`${SITE}/api/mensajes`), waitUntil: (p) => run.push(p) }); assert.equal(r.status, 200); await Promise.all(run); };
  await visit(); // a la hora real: de noche no sale
  await Promise.all([buyVisit({ ...env.DB }, at('11:00')), buyVisit({ ...env.DB }, at('11:00'))]);
  await buyVisit({ ...env.DB }, at('11:10'));
  assert.deepEqual([(await bell('olga')).length, sent.length], [1, 1]);
  await ana('pedido', 'POST', { qty: 1, what: 'Pala' }); later(env, 1);
  const db = { ...env.DB }; await buyVisit(db, at('12:00')); assert.equal((await bell('olga')).length, 2);
  await ana('pedido', 'POST', { qty: 1, what: 'Casco' }); later(env, 1);
  await buyVisit(db, at('12:04')); assert.equal((await bell('olga')).length, 2, 'antes de cinco minutos no se vuelve a mirar');
  await buyVisit(db, at('12:05')); assert.equal((await bell('olga')).length, 3);
});

/** La compra de site() con sesiones de cuentas; fichas: { cuenta: ficha }. */
async function withAccounts(fichas = {}) {
  const x = await site(), { env, go, token } = x, { sql } = env.DB;
  await ensureLinks(env.DB); await ensureAuth(env.DB);
  sql.prepare("INSERT OR REPLACE INTO companions_admin VALUES ('data', ?, '')").run(JSON.stringify({ companions: [['ana', 'Ana Ruiz'], ['leo', 'Leo Vila'], ['pau', 'Pau Mas'], ['mar', 'Mar Gil']].map(([id, name]) => ({ id, name, publish: true })) }));
  const user = async (id) => {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    if (fichas[id]) sql.prepare("INSERT INTO account_fichas VALUES (?, ?, 'auto', '')").run(id, fichas[id]);
    const cookie = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
    return (path = '', method = 'GET', body, key) => go(`p/${token}/${path}`, method, body, { cookie, origin: SITE, ...(key ? { 'x-buy-key': key } : {}) });
  };
  const ficha = (id, companion) => x.admin(`persona/${id}`, 'POST', { action: 'ficha', companion }), row = async (name) => (await x.read()).people.find((p) => p.name === name);
  return { ...x, user, ficha, row, sql };
}
test('con la ficha enlazada se entra sin elegir nombre, en cualquier dispositivo; no se puede coger el de otra cuenta', async () => {
  const x = await withAccounts({ u1: 'ana', u2: 'ana2' }), u1 = await x.user('u1');
  let { j } = await u1(); assert.deepEqual([j.me.name, j.me.status, j.me.sure], ['Ana R.', 'joined', true]);
  assert.equal((await u1('pedido', 'POST', { qty: 1, what: 'Bolsa' })).s, 201); assert.equal((await u1()).j.items[0].mine, true);
  assert.deepEqual((await x.as()()).j.people.find((p) => p.name === 'Ana R.').taken, true);
  assert.equal((await x.as()('entrar', 'POST', { member: x.who.ana })).s, 409);
  const u3 = await x.user('u3'); assert.equal((await u3()).j.me, null, 'una cuenta sin ficha tiene que elegir');
  const { key } = (await u3('entrar', 'POST', { member: x.who.leo })).j; await u3('', 'GET', undefined, key);
  assert.equal((await u3()).j.me.name, 'Leo V.', 'ya unida, vale sin la clave de aquel navegador'); assert.equal((await u3()).j.me.sure, undefined);
  await x.admin(`compra/${x.id}`, 'PUT', { ...x.buy, status: 'closed' }); x.sql.exec("INSERT INTO account_fichas VALUES ('u9', 'pau', 'auto', '')"); const u9 = await x.user('u9');
  assert.equal((await u9()).j.me, null, 'cerrada: no entra gente nueva');
});
test('quien entró suelto y tiene su ficha enlazada se une solo a su nombre, con sus pedidos', async () => {
  const x = await withAccounts(), u1 = await x.user('u1');
  x.sql.prepare("INSERT INTO buy_members (id, buy, name, status, keyhash, uid, created) VALUES (99, ?, 'ana ruiz', 'joined', 'h', 'u1', '')").run(x.id);
  await u1('pedido', 'POST', { qty: 2, what: 'Bolsa' });
  x.sql.exec("INSERT INTO account_fichas VALUES ('u1', 'ana', 'auto', '')");
  const { j } = await u1(); assert.deepEqual([j.me.id, j.me.name, j.items.length, j.items[0].mine], [x.who.ana, 'Ana R.', 1, true]);
  assert.equal((await x.read()).people.length, 3);
});
test('«Es esta persona»: junta las dos filas sin perder pedidos ni pago, o solo enlaza si no estaba', async () => {
  const x = await withAccounts(), b = x.as((await x.as()('acceso', 'POST', { name: 'Anita' })).j.key), id = (await x.row('Anita')).id;
  await x.admin(`persona/${id}`, 'POST', { action: 'approve' }); await b('pedido', 'POST', { qty: 1, what: 'Bolsa' }); await b('yo', 'PUT', { hidden: true, donate: true });
  await x.admin(`persona/${id}`, 'POST', { action: 'pay', method: 'bizum' });
  assert.equal((await x.ficha(id, 'nadie')).s, 400); assert.equal((await x.ficha(id, 'ana')).s, 200);
  const { people, items } = await x.read(), ana = people.find((p) => p.companion === 'ana');
  assert.deepEqual([people.length, ana.id, ana.name, ana.paid, ana.hidden, ana.donate, ana.linked, items[0].member], [3, x.who.ana, 'Ana Ruiz', 'bizum', 1, 1, 1, x.who.ana]);
  assert.equal((await b()).j.me.name, 'Ana R.', 'su navegador sigue dentro');
  // Pagos distintos: no se junta nada.
  const c = x.as((await x.as()('acceso', 'POST', { name: 'Otra' })).j.key), other = (await x.row('Otra')).id;
  await x.admin(`persona/${other}`, 'POST', { action: 'approve' }); await c('pedido', 'POST', { qty: 1, what: 'Remo' });
  assert.equal((await x.ficha(other, 'ana')).s, 409); assert.equal((await x.read()).items.length, 2);
  assert.equal((await x.ficha(other, 'mar')).s, 200); assert.equal((await x.row('Mar Gil')).companion, 'mar');
  assert.equal((await x.ficha(other, 'leo')).s, 409, 'ya es de otra ficha');
  await x.admin(`compra/${x.id}/gente`, 'POST', { people: [{ name: 'mar  gil' }] }); assert.equal((await x.read()).people.length, 5);
});
test('pedir acceso con un nombre que está libre en la lista lleva a elegirlo; proponer a quien ya entró suelto no lo repite', async () => {
  const x = await withAccounts(), ask = (name) => x.as()('acceso', 'POST', { name });
  const r = await ask('leo vila'); assert.equal(r.s, 409); assert.match(r.j.error, /«Leo V\.»/); assert.equal((await ask('Leo Vila Mas')).s, 409);
  await x.enter('leo'); assert.equal((await ask('Leo Vila')).s, 201, 'ya elegido: se puede pedir'); assert.equal((await ask('Mar Gil')).s, 201);
  await x.admin(`compra/${x.id}/gente`, 'POST', { people: [{ id: 'mar', name: 'Mar Gil' }] });
  assert.deepEqual((await x.read()).people.filter((p) => p.name === 'Mar Gil').map((p) => [p.companion, p.status]), [['mar', 'pending']]);
});

test('nombres parecidos: erratas, iniciales, solo el nombre o al revés; no cualquiera que comparta el nombre de pila', () => {
  for (const n of ['josep vilella', 'Josep', 'Josep V.', 'Josep Vilela', 'Vilella Josep', 'Pep Vilella', 'Josep Vilella Puig', 'Jospe Vilella']) assert.ok(alike(n, 'Josep Vilella') > 0, n);
  for (const n of ['Josep Garcia', 'Ana Ruiz', 'Marta', 'J', '']) assert.equal(alike(n, 'Josep Vilella'), 0, n);
  assert.ok(alike('Dani Velilla', 'Daniel Velilla')); assert.ok(alike('Luis Mora', 'Luis')); assert.equal(alike('Juan de la Cruz', 'Pere de la Torre'), 0);
});
test('un nombre parecido se pregunta antes de pedir acceso, sin crear otra fila; quien dice que no es, sigue', async () => {
  const x = await withAccounts(), ask = (name, other) => x.as()('acceso', 'POST', { name, ...(other ? { other } : {}) });
  for (const n of ['Leo', 'Leo V.', 'Vila Leo', 'Leo Vial']) { const r = await ask(n); assert.equal(r.s, 409, n); assert.deepEqual(r.j.like, [{ id: x.who.leo, name: 'Leo V.' }], n); }
  assert.equal((await x.read()).people.length, 3);
  assert.equal((await ask('Leo Vila', true)).s, 201); assert.equal((await x.read()).people.length, 4);
});
/** Dos navegadores: uno eligió «Ana R.» y otro entró suelto. Los dos han pedido. */
async function twice() {
  const x = await withAccounts(), a = await x.enter('ana'), b = x.as((await x.as()('acceso', 'POST', { name: 'Anita', other: true })).j.key), id = (await x.row('Anita')).id;
  await x.admin(`persona/${id}`, 'POST', { action: 'approve' }); await a('pedido', 'POST', { qty: 1, what: 'Remo' }); await b('pedido', 'POST', { qty: 2, what: 'Bolsa', note: 'azul' });
  const what = async () => (await x.read()).items.map((i) => [i.member, i.what, i.qty, i.note]), undo = () => x.admin(`persona/${x.who.ana}`, 'POST', { action: 'undo' });
  return { ...x, a, b, loose: id, what, undo };
}
test('unir y deshacer: los dos navegadores siguen dentro y cada fila recupera lo suyo', async () => {
  const x = await twice(), before = await x.what(), rows = () => x.sql.prepare('SELECT * FROM buy_members ORDER BY id').all(), old = rows();
  assert.equal((await x.ficha(x.loose, 'ana')).s, 200);
  for (const go of [x.a, x.b]) { const { j } = await go(); assert.deepEqual([j.me.id, j.items.filter((i) => i.mine).length], [x.who.ana, 2]); }
  assert.equal((await x.row('Ana Ruiz')).joined.name, 'Anita');
  assert.equal((await x.undo()).s, 200); assert.deepEqual(await x.what(), before); assert.deepEqual(rows(), old, 'las filas quedan igual');
  assert.equal((await x.a()).j.me.id, x.who.ana); assert.equal((await x.b()).j.me.id, x.loose);
  assert.equal((await x.undo()).s, 404, 'no hay más que deshacer');
  // Se puede volver a unir. Lo pedido después se queda en la fila que se conserva.
  await x.ficha(x.loose, 'ana'); await x.b('pedido', 'POST', { qty: 1, what: 'Casco' }); await x.undo();
  assert.deepEqual((await x.what()).filter((i) => i[1] === 'Casco')[0][0], x.who.ana); assert.equal((await x.read()).items.length, 3);
});
test('deshacer no pisa un pago posterior ni devuelve un nombre liberado', async () => {
  const x = await twice(); await x.ficha(x.loose, 'ana');
  await x.admin(`persona/${x.who.ana}`, 'POST', { action: 'pay', method: 'bizum' }); assert.equal((await x.undo()).s, 409); assert.equal((await x.read()).items.length, 2);
  await x.admin(`persona/${x.who.ana}`, 'POST', { action: 'pay', method: '' });
  await x.admin(`persona/${x.who.ana}`, 'POST', { action: 'release' }); assert.equal((await x.a()).j.me, null); assert.equal((await x.b()).j.me, null, 'liberar vale para todos sus navegadores');
  assert.equal((await x.undo()).s, 200); assert.equal((await x.b()).j.me, null); assert.equal((await x.read()).items.length, 2);
});
test('una unión deshecha a mano no se repite sola; enlazar con una ficha también se deshace', async () => {
  const x = await withAccounts(), u1 = await x.user('u1');
  x.sql.prepare("INSERT INTO buy_members (id, buy, name, status, keyhash, uid, created) VALUES (99, ?, 'ana ruiz', 'joined', 'h', 'u1', '')").run(x.id);
  x.sql.exec("INSERT INTO account_fichas VALUES ('u1', 'ana', 'auto', '')");
  assert.equal((await u1()).j.me.id, x.who.ana); assert.equal((await x.admin(`persona/${x.who.ana}`, 'POST', { action: 'undo' })).s, 200);
  assert.equal((await u1()).j.me.id, 99); assert.equal((await x.read()).people.length, 4);
  await x.ficha(99, 'mar'); assert.equal((await x.row('Mar Gil')).joined.link, true); await x.admin('persona/99', 'POST', { action: 'undo' });
  assert.equal((await x.row('ana ruiz')).companion, null);
});
test('dos filas sueltas de la misma persona también se unen; quien pide acceso no entra por eso', async () => {
  const x = await withAccounts(), ask = () => x.as()('acceso', 'POST', { name: 'Zoe Luz' }); await ask(); await ask();
  const [p, q] = (await x.read()).people.filter((r) => r.name === 'Zoe Luz');
  assert.equal((await x.admin(`persona/${q.id}`, 'POST', { action: 'join', with: p.id })).s, 200);
  const left = (await x.read()).people.filter((r) => r.name === 'Zoe Luz'); assert.deepEqual(left.map((r) => r.status), ['pending']);
  assert.equal((await x.admin(`persona/${p.id}`, 'POST', { action: 'join', with: p.id })).s, 404);
});
test('quitar a quien ha pedido o pagado lo archiva: fuera de los totales, y se recupera entero o se borra a propósito', async () => {
  const x = await twice(), act = (action) => x.admin(`persona/${x.loose}`, 'POST', { action });
  await x.admin(`persona/${x.loose}`, 'POST', { action: 'pay', method: 'bizum' });
  assert.equal((await act('remove')).j.archived, true);
  let r = await x.read(); assert.deepEqual([r.items.length, r.people.find((p) => p.id === x.loose).status, r.people.find((p) => p.id === x.loose).things], [1, 'archived', 1]);
  assert.deepEqual((await x.a()).j.items.map((i) => i.what), ['Remo']); assert.equal((await x.admin()).j.buys.find((b) => b.id === x.id).units, 1);
  assert.equal((await x.b()).j.me.status, 'archived'); assert.equal((await x.b('pedido', 'POST', { qty: 1, what: 'x' })).s, 401); assert.equal((await x.ficha(x.loose, 'ana')).s, 409);
  await act('restore'); r = await x.read(); assert.deepEqual([r.items.length, r.people.find((p) => p.id === x.loose).paid], [2, 'bizum']); assert.equal((await x.b()).j.me.status, 'joined');
  await act('purge'); assert.equal((await x.read()).items.length, 2, 'solo se borra lo archivado');
  await act('remove'); await act('purge'); r = await x.read(); assert.deepEqual([r.items.length, r.people.length], [1, 3]);
  assert.equal((await x.admin(`persona/${x.who.leo}`, 'POST', { action: 'remove' })).j.archived, false); assert.equal((await x.read()).people.length, 2);
});
test('quien está archivado y entra con su cuenta enlazada no sale otra vez en la lista', async () => {
  const x = await withAccounts({ u1: 'ana' }), u1 = await x.user('u1');
  await x.admin('pedido', 'POST', { member: x.who.ana, qty: 1, what: 'Remo' }); await x.admin(`persona/${x.who.ana}`, 'POST', { action: 'remove' });
  assert.equal((await u1()).j.me.status, 'archived'); assert.equal((await u1('acceso', 'POST', { name: 'Ana Ruiz' })).s, 409);
});

/* ---------- quién falta ---------- */
const crowd = (...l) => l.map(([id, linked, x = {}]) => ({ id, name: `P${id} Mar`, status: linked ? 'joined' : 'invited', linked, paid: '', delivered_at: null, ...x }));
test('quién falta depende del estado; no se reclama un pago sin saber el importe', () => {
  const who = crowd([1, false], [2, true], [3, true], [4, true], [5, true, { paid: 'bizum' }], [6, true, { status: 'pending' }]), items = [{ member: 3, qty: 1, price: null }, { member: 4, qty: 1, price: 1000 }, { member: 5, qty: 1, price: 1000 }];
  const of = (buy) => Object.fromEntries(missing({ buy: { ship_cents: 300, disc: 10, ...buy }, people: who, items }).map((x) => [x.id, x.needs.join('+')]));
  assert.deepEqual(of({ status: 'open', open: true }), { 1: 'join', 2: 'order', 3: 'price' }); assert.deepEqual(of({ status: 'open', open: false }), {});
  assert.deepEqual(of({ status: 'closed' }), { 4: 'pay' }); assert.deepEqual(of({ status: 'closed', ship_cents: null }), {}); assert.deepEqual(of({ status: 'shipped', disc: null }), {});
  assert.deepEqual(of({ status: 'received' }), { 3: 'pick', 4: 'pay+pick', 5: 'pick' }); assert.deepEqual(of({ status: 'cancelled' }), {});
  const x = missing({ buy: { status: 'received', ship_cents: 300, disc: 10 }, people: who, items }).find((p) => p.id === 4), t = personMessage(x, { title: 'Bolsas', supplier: 'S', link: 'L', payinfo: 'Bizum 1' });
  assert.equal(x.total, 1000); assert.match(t, /^Hola, P4 👋/); assert.match(t, /10,00/); assert.match(t, /Bizum 1/); assert.doesNotMatch(t, /undefined|null/);
});
test('teléfonos: con y sin prefijo; el enlace lleva el mensaje', () => {
  for (const v of ['600 11 22 33', '600.11.22.33', '+34 600112233', '0034600112233', '34600112233']) assert.equal(phone(v), '34600112233', v);
  assert.equal(phone('+33 6 12 34 56 78'), '33612345678'); for (const v of ['', '123', 'no tengo', '12345678Z', null]) assert.equal(phone(v), '');
  assert.equal(showPhone('34600112233'), '+34 600 11 22 33'); assert.equal(waLink('34600112233', 'Hola & ya'), 'https://wa.me/34600112233?text=Hola%20%26%20ya'); assert.match(waLink('', 'x'), /^https:\/\/wa\.me\/\?text=x$/);
});
/** Compra con cuentas: Ana tiene cuenta enlazada y Leo no. Organiza «jefe». */
async function lackers() {
  const x = await withAccounts({ u1: 'ana' }); await x.user('u1'); await x.user('jefe'); x.env.EMAIL_SECRET = '1:una-frase-secreta-de-prueba-muy-larga';
  x.sql.prepare("UPDATE buys SET organizer = 'jefe' WHERE id = ?").run(x.id); await pushSchema(x.env.DB); await ensureMembers(x.env.DB);
  const bell = async (uid) => (await mine(x.env.DB, uid)), call = (sub, body) => x.admin(`compra/${x.id}/${sub}`, 'POST', body), ids = Object.values(x.who);
  return { ...x, bell, call, ids };
}
const notes = (x) => x.sql.prepare('SELECT member, via, need FROM buy_nudges ORDER BY id').all().map((r) => Object.values(r).join(' '));
test('avisar por la guía: solo a quien le falta algo y tiene cuenta, y no dos veces seguidas', async () => {
  const x = await lackers();
  assert.deepEqual((await x.call('avisar', { ids: x.ids })).j, { sent: 1, recent: 0, off: 2 }); assert.deepEqual(notes(x), [`${x.who.ana} app join`]);
  assert.deepEqual((await x.call('avisar', { ids: [x.who.ana] })).j, { sent: 0, recent: 1, off: 0 }); assert.ok((await x.row('Ana Ruiz')).told.app);
  assert.equal((await x.row('Ana Ruiz')).account, true); assert.equal((await x.row('Leo Vila')).account, false); assert.equal((await x.row('Ana Ruiz')).uid, undefined);
  await x.admin(`persona/${x.who.leo}`, 'POST', { action: 'wa' }); assert.ok((await x.row('Leo Vila')).told.wa);
  await x.admin(`compra/${x.id}`, 'PUT', { ...x.buy, status: 'draft' }); assert.equal((await x.call('avisar', { ids: x.ids })).s, 409);
});
test('el teléfono sale cifrado de la lista de socios, solo para quien administra y solo si no hay dudas', async () => {
  const x = await lackers(), add = async (id, uid, name, tel) => x.sql.prepare("INSERT INTO socios (id, uid, name, lang, enc, idx, created, accepted, tel) VALUES (?, ?, ?, 'es', '', ?, 1, ?, ?)").run(id, uid, name, id, uid ? 1 : null, await sealPhone(x.env, tel, id));
  await add('s1', 'u1', 'Ana Ruiz Gil', '34600000001'); await add('s2', null, 'Leo Vila Pons', '34600000002'); await add('s3', null, 'Pau Mas Uno', '34600000003'); await add('s4', null, 'Pau Mas Dos', '34600000004');
  assert.ok(!JSON.stringify(x.sql.prepare('SELECT * FROM socios').all()).includes('6000000'));
  const tel = Object.fromEntries((await x.read()).people.map((p) => [p.companion, p.tel])); assert.deepEqual(tel, { ana: '34600000001', leo: '34600000002', pau: '' });
  const cookie = (await openSession(x.env.DB, { userId: 'jefe', credentialId: 'c-jefe', role: 'user' })).split(';')[0], r = await x.go(`mias/compra/${x.id}`, 'GET', undefined, { cookie, origin: SITE });
  assert.equal(r.s, 200); assert.doesNotMatch(JSON.stringify(r.j), /6000000|"tel"/);
});
test('recordar solo: apagado por defecto; a los tres días, cada semana y tres veces como mucho', async () => {
  const x = await lackers(), db = x.env.DB, day = (n) => new Date(Date.parse('2027-02-01T11:00:00Z') + n * 864e5), auto = () => notes(x).filter((n) => n.includes('auto')).length;
  await x.admin('pedido', 'POST', { member: x.who.ana, qty: 1, what: 'Remo', price: '10' }); await x.admin(`compra/${x.id}`, 'PUT', { ...x.buy, status: 'closed', ship: '3', disc: '0' });
  x.sql.prepare("UPDATE buy_notices SET at = ? WHERE what = 'in:closed'").run(day(0).toISOString());
  await buyTick(db, day(4)); assert.equal(auto(), 0, 'apagado'); await x.call('auto', { on: true });
  await buyTick(db, day(2)); assert.equal(auto(), 0); await buyTick(db, day(4)); await buyTick(db, day(5)); assert.equal(auto(), 1);
  await Promise.all([buyTick(db, day(11.1)), buyTick(db, day(11.1))]); assert.equal(auto(), 2, 'dos a la vez, un aviso');
  for (const n of [19, 27, 35]) await buyTick(db, day(n)); assert.equal(auto(), 3);
  await x.admin(`persona/${x.who.ana}`, 'POST', { action: 'pay', method: 'bizum' }); assert.deepEqual(missing(await x.read()), []);
});
test('recordar solo, abierta: una vez, dos días antes del cierre; quien organiza no recibe el suyo', async () => {
  const x = await lackers(), db = x.env.DB; await x.call('auto', { on: true }); await x.admin(`compra/${x.id}`, 'PUT', { ...x.buy, deadline: today(new Date(Date.now() + 2 * 864e5)) });
  const noon = new Date(`${today()}T11:00:00Z`); await buyTick(db, noon); await buyTick(db, new Date(+noon + 36e5)); assert.deepEqual(notes(x), [`${x.who.ana} auto join`]);
  x.sql.prepare("UPDATE buys SET organizer = 'u1' WHERE id = ?").run(x.id); const buy = x.sql.prepare('SELECT * FROM buys WHERE id = ?').get(x.id);
  assert.deepEqual(await nudge(db, { ...buy, open: true }, x.ids, new Date(+noon + 9 * 864e5)), { sent: 0, recent: 0, off: 2 });
});
