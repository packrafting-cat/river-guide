/** Regalos y canjes con la Function real y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as regalos } from '../functions/api/regalos/[[path]].js';
import { balance, ensureAwards } from '../functions/_lib/awards.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { normalizeGift, redeem } from '../functions/_lib/gifts.js';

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
/** ganado: { persona: gotas } */
async function site(earned) {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on' }, { sql } = env.DB, cookies = {};
  await ensureAuth(env.DB); await ensureAwards(env.DB);
  sql.exec('CREATE TABLE corrections (id INTEGER PRIMARY KEY, sid TEXT, status TEXT, created TEXT, cid TEXT, email TEXT, credit TEXT, ip TEXT)');
  for (const q of EMAIL_TABLES) sql.exec(q);
  let n = 0;
  for (const [id, points] of Object.entries(earned)) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
    sql.prepare("INSERT INTO corrections (id, sid, status, created, cid) VALUES (?, 'a', 'done', '2026-01-01', ?)").run(++n, `u:${id}`);
    sql.prepare("INSERT INTO awards (kind, ref, cat, points, sid, at) VALUES ('correction', ?, 'correction', ?, 'a', ?)").run(n, points, new Date(Date.now() - 864e5).toISOString());
  }
  const go = async (path, as, method = 'GET', body) => {
    const r = await regalos({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/regalos/${path}`, { method, headers: { origin: SITE, ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookies[as] } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: await r.json() };
  };
  const add = async (g) => (await go('admin/regalo', 'admin', 'POST', { about: '', units: '', active: true, physical: false, ...g })).j.id;
  return { env, go, add };
}

test('saldo: canjear resta, cancelar devuelve, y nunca sale negativo', () => {
  const at = (d) => `${d}T10:00:00.000Z`, r = (o) => ({ kind: 'correction', ref: 1, cat: 'correction', points: 100, sid: 'a', at: at('2026-01-01'), ...o });
  const spent = [{ price: 60, name: 'Pegatinas', at: at('2026-02-01') }];
  const b = balance([r()], at('2026-03-01'), spent);
  assert.equal(b.total, 40); assert.deepEqual(b.history[0], { cat: 'gift', name: 'Pegatinas', at: at('2026-02-01'), points: -60 });
  assert.equal(balance([], at('2026-03-01'), spent).total, 0);
  assert.equal(balance([r({ at: at('2024-01-01') }), r({ ref: 2, points: 30, at: at('2026-02-01') })], at('2026-03-01'), [{ price: 100, name: 'x', at: at('2024-02-01') }]).total, 30, 'lo gastado antes de caducar no resta después');
  assert.equal(balance([r({ at: at('2024-01-01') })], at('2026-02-01'), [{ price: 10, name: 'x', at: at('2025-12-01') }]).total, 0, 'canjear no renueva');
});
test('regalos: nadie ve los borradores; canjear aparta gotas y da un código', async () => {
  const { go, add, env } = await site({ ana: 300, leo: 50 });
  assert.equal((await go('')).s, 401);
  assert.deepEqual((await go('', 'ana')).j, { gotas: 300, gifts: [], orders: [], physicalFrom: null });
  assert.equal((await go('admin', 'admin')).j.gifts.length, 5);
  assert.equal((await go('admin', 'ana')).s, 403);
  const id = await add({ name: 'Pegatinas', price: 100, physical: true });
  assert.equal((await go('canjear', 'ana', 'POST', { gift: 1 })).s, 404, 'un borrador no se puede canjear');
  assert.equal((await go('canjear', 'leo', 'POST', { gift: id })).s, 409, 'sin gotas suficientes');
  const o = await go('canjear', 'ana', 'POST', { gift: id });
  assert.equal(o.s, 201); assert.match(o.j.order.code, /^RG-[2-9A-HJ-NP-Z]{6}$/);
  let me = (await go('', 'ana')).j;
  assert.deepEqual([me.gotas, me.orders.length, !!me.physicalFrom], [200, 1, true]);
  assert.equal((await go('canjear', 'ana', 'POST', { gift: id })).s, 409, 'un regalo físico cada tres meses');
  // Cambiar el precio no toca lo ya canjeado.
  await go(`admin/regalo/${id}`, 'admin', 'PUT', { name: 'Pegatinas', price: 250, physical: true, active: true });
  assert.equal((await go('', 'ana')).j.gotas, 200);
  assert.equal((await go(`cancelar/${o.j.order.id}`, 'leo', 'POST', {})).s, 409, 'nadie cancela lo de otra persona');
  assert.equal((await go(`cancelar/${o.j.order.id}`, 'ana', 'POST', {})).s, 200);
  me = (await go('', 'ana')).j; assert.deepEqual([me.gotas, me.physicalFrom], [300, null]);
  assert.equal((await go(`admin/canje/${o.j.order.id}`, 'admin', 'POST', { status: 'open' })).s, 409, 'cancelado no se reabre');
  assert.ok(env);
});
test('unidades limitadas y dos peticiones a la vez', async () => {
  const { go, add, env } = await site({ ana: 100, leo: 100 });
  const id = await add({ name: 'Calendario', price: 100, units: 1 });
  assert.equal((await go('', 'ana')).j.gifts[0].left, 1);
  assert.equal((await go('canjear', 'ana', 'POST', { gift: id })).s, 201);
  assert.equal((await go('canjear', 'leo', 'POST', { gift: id })).s, 409);
  const two = await add({ name: 'Otro', price: 100 }), now = new Date().toISOString();
  const r = await Promise.all([redeem(env.DB, 'leo', two, now), redeem(env.DB, 'leo', two, now), redeem(env.DB, 'leo', two, now)]);
  assert.equal(r.filter((x) => x.order).length, 1, 'las mismas gotas no se gastan dos veces');
});
test('entrega, nota para la persona y borrado de la cuenta', async () => {
  const { go, add, env } = await site({ ana: 500 });
  const id = await add({ name: 'Cuota', price: 100 });
  const [a, b] = [(await go('canjear', 'ana', 'POST', { gift: id })).j.order, (await go('canjear', 'ana', 'POST', { gift: id })).j.order];
  const count = async () => { const g = (await go('admin', 'admin')).j.gifts.find((x) => x.id === id); return [g.used, g.pending]; };
  assert.deepEqual(await count(), [2, 2]);
  await go(`admin/canje/${a.id}`, 'admin', 'POST', { status: 'ready', note: 'En el próximo encuentro' });
  assert.equal((await go(`cancelar/${a.id}`, 'ana', 'POST', {})).s, 409, 'ya preparado');
  assert.equal((await go('', 'ana')).j.orders.find((x) => x.id === a.id).note, 'En el próximo encuentro');
  await go(`admin/canje/${a.id}`, 'admin', 'POST', { status: 'done' });
  assert.deepEqual(await count(), [2, 1], 'lo entregado cuenta como canjeado, pero ya no está por entregar');
  assert.equal((await go('', 'ana')).j.gifts[0].pending, undefined, 'solo para administración');
  assert.equal((await go('admin', 'admin')).j.orders[0].person, 'ana');
  await deleteAccount(env.DB, 'ana');
  assert.deepEqual(env.DB.sql.prepare('SELECT uid, status FROM gift_orders ORDER BY id').all().map((x) => [x.uid, x.status]), [['', 'done'], ['', 'cancelled']]);
  assert.ok(b);
});
test('río común: suma de todos, sin decir de quién, y cerrado antes del lanzamiento', async () => {
  const { go, env } = await site({ ana: 300, leo: 50 });
  assert.deepEqual((await go('rio')).j, { total: 350, n: 2, goals: [1000, 5000, 10000] });
  env.ACCOUNTS = ''; assert.equal((await go('rio')).s, 404); assert.equal((await go('rio', 'ana')).s, 200);
});
test('normalizeGift', () => {
  assert.deepEqual(normalizeGift({ name: ' Topo ', price: 5, units: '3', physical: true }), { name: 'Topo', about: '', price: 5, physical: 1, units: 3, active: 0 });
  for (const x of [{ price: 5 }, { name: 'x', price: 0 }, { name: 'x', price: 1.5 }, { name: 'x', price: null }, { name: 'x', price: 5, units: -1 }]) assert.ok(normalizeGift(x).error);
});
test('precio de socio: un 20 % menos al canjear; ganar, igual', async () => {
  const { ensureReferences, setHonor } = await import('../functions/_lib/references.js'), { priceFor } = await import('../functions/_lib/gifts.js');
  assert.deepEqual([priceFor(100, true), priceFor(99, true), priceFor(1, true), priceFor(100, false)], [80, 80, 1, 100]);
  const { go, add, env } = await site({ ana: 85, leo: 85, pau: 85 }), t = new Date().toISOString(); await ensureReferences(env.DB);
  const id = await add({ name: 'Pegatinas', price: 100 });
  await setHonor(env.DB, 'ana', 'socio', true, t); await setHonor(env.DB, 'pau', 'honor', true, t);
  assert.deepEqual((await go('', 'ana')).j.gifts.map((g) => [g.price, g.full]), [[80, 100]]); assert.deepEqual((await go('', 'leo')).j.gifts.map((g) => [g.price, g.full]), [[100, undefined]]);
  assert.equal((await go('canjear', 'leo', 'POST', { gift: id })).s, 409);
  assert.equal((await go('canjear', 'pau', 'POST', { gift: id })).s, 201, 'socio de honor también');
  const o = (await go('canjear', 'ana', 'POST', { gift: id })).j.order; assert.equal((await go('', 'ana')).j.gotas, 5);
  await setHonor(env.DB, 'ana', 'socio', false, t);
  assert.equal((await go('', 'ana')).j.gotas, 5, 'dejar de ser socio no cambia lo ya canjeado');
  await go(`cancelar/${o.id}`, 'ana', 'POST', {}); assert.equal((await go('', 'ana')).j.gotas, 85, 'se devuelve lo que se pagó');
  assert.equal((await go('admin', 'admin')).j.gifts.find((g) => g.id === id).price, 100);
});
