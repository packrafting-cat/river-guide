/** Insignias de actividad, top de los más activos y gotas por activar los push. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as actividad } from '../functions/api/actividad/[[path]].js';
import { onRequest as stats } from '../functions/api/stats/[[path]].js';
import { onRequest as push } from '../functions/api/push/[[path]].js';
import { onRequest as mensajes } from '../functions/api/mensajes/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { awardsOf, balance, badgesOf } from '../functions/_lib/awards.js';
import { badgeExtras } from '../functions/_lib/references.js';
import { commonRiver } from '../functions/_lib/gifts.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { DAY_CAP, activityOf, seenDay, seenSection, today } from '../functions/_lib/activity.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';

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
async function setup() {
  const rivers = { '/data/sections/a1.json': 'Ésera', '/data/sections/a2.json': 'Ésera', '/data/rivermap/rm-7.json': 'Thur' };
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', ASSETS: { fetch: async (u) => { const r = rivers[new URL(u).pathname]; return r ? Response.json({ river: r }) : new Response('', { status: 404 }); } } };
  const { sql } = env.DB, cookies = {};
  await ensureAuth(env.DB); for (const q of EMAIL_TABLES) sql.exec(q);
  for (const [id, role] of [['ana', 'user'], ['leo', 'user'], ['mar', 'user'], ['jefe', 'owner']]) {
    sql.prepare('INSERT INTO auth_users VALUES (?, ?, ?, ?, 1, NULL)').run(id, id, role, 'active'); sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role })).split(';')[0];
  }
  const go = async (fn, path, as, method = 'GET', body) => {
    const r = await fn({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/x/${path}`, { method, headers: { origin: SITE, 'user-agent': 'Firefox', ...(as ? { cookie: cookies[as] } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: await r.json() };
  };
  /** Contar es voluntario: sin esto no se apunta nada. */
  const count = async (...uids) => { for (const u of uids) await go(actividad, '', u, 'PUT', { on: true, show: false }); };
  return { env, sql, go, count };
}

test('se cuentan tramos y ríos distintos, solo con cuenta y de tramos que existen', async () => {
  const { env, sql, go, count } = await setup();
  await go(stats, 'hit', 'ana', 'POST', { id: 'a1', via: 'ficha' }); await go(mensajes, 'mios', 'ana', 'POST', {});
  assert.deepEqual((await activityOf(env.DB, ['ana'])).ana, { rios: 0, tramos: 0, dias: 0 }, 'por defecto no se cuenta');
  sql.exec("DELETE FROM tramo_views"); await count('ana');
  for (const [id, as] of [['a1', 'ana'], ['a1', 'ana'], ['a2', 'ana'], ['rm-7', 'ana'], ['inventado', 'ana'], ['a1', null]]) assert.equal((await go(stats, 'hit', as, 'POST', { id, via: 'ficha' })).s, 200);
  await go(mensajes, 'mios', 'ana', 'POST', {}); await go(mensajes, 'mios', 'ana', 'POST', {});
  assert.deepEqual((await activityOf(env.DB, ['ana'])).ana, { rios: 2, tramos: 3, dias: 1 });
  assert.equal(sql.prepare('SELECT COUNT(DISTINCT uid) AS n FROM act_views').get().n, 1);
  assert.equal(sql.prepare("SELECT n FROM tramo_views WHERE id = 'a1'").get().n, 3, 'el contador anónimo sigue igual');
  // Otro año: suma en el top, no en las insignias.
  await seenSection(env.DB, 'ana', 'a1', async () => 'Ésera', '2030-01-01');
  assert.equal((await activityOf(env.DB, ['ana'])).ana.tramos, 3);
});
test('tope diario e insignias por niveles, sin gotas', async () => {
  const { env, count } = await setup(); await count('ana');
  for (let i = 0; i < DAY_CAP + 5; i++) await seenSection(env.DB, 'ana', `t${i}`, async () => `Río ${i % 12}`, '2027-01-01');
  for (let i = 1; i <= 9; i++) await seenDay(env.DB, 'ana', `2027-01-0${i}`);
  const rows = (await awardsOf(env.DB, ['u:ana']))['u:ana'], b = Object.fromEntries(badgesOf(rows, (await badgeExtras(env.DB, ['u:ana']))['u:ana']).map((x) => [x.id, [x.level, x.n, x.next]]));
  assert.deepEqual([b.rastreador, b.lector, b.habitual], [[1, 12, 50], [1, DAY_CAP, 100], [0, 9, 10]]);
  assert.equal(balance(rows).total, 0);
});
test('top: solo quien acepta, con tres personas como mínimo, y sin quien administra', async () => {
  const { env, go, count } = await setup(), d = today();
  assert.deepEqual((await go(actividad, '', 'ana')).j, { on: false, public: false, show: true, initial: true, owner: false, name: 'ana' });
  await count('ana', 'leo', 'mar', 'jefe');
  for (const [u, n] of [['ana', 3], ['leo', 3], ['mar', 1], ['jefe', 9]]) for (let i = 0; i < n; i++) await seenSection(env.DB, u, `t${i}`, async () => `R${i}`, d);
  assert.equal((await go(actividad, '', null)).s, 401);
  assert.deepEqual((await go(actividad, '', 'ana')).j, { on: true, public: false, show: false, initial: false, owner: false, name: 'ana' });
  for (const u of ['ana', 'leo', 'jefe']) await go(actividad, '', u, 'PUT', { on: true, show: true });
  let t = (await go(actividad, 'top')).j; assert.deepEqual([t.people, t.lists], [2, null]);
  await go(actividad, '', 'mar', 'PUT', { on: true, show: true });
  t = (await go(actividad, 'top')).j;
  assert.deepEqual(t.lists.tramos, [{ name: 'ana', n: 3, place: 1 }, { name: 'leo', n: 3, place: 1 }, { name: 'mar', n: 1, place: 3 }]);
  assert.ok(!/jefe|"t0"|uid/.test(JSON.stringify(t)), 'ni quien administra, ni qué se ha consultado');
  // Dejar de contar borra lo contado, quita del top y no vuelve a apuntar.
  assert.deepEqual((await go(actividad, '', 'mar', 'PUT', { on: false, show: true })).j, { on: false, public: false, show: true });
  await seenSection(env.DB, 'mar', 't5', async () => 'R'); await seenDay(env.DB, 'mar');
  assert.deepEqual((await activityOf(env.DB, ['mar'])).mar, { rios: 0, tramos: 0, dias: 0 });
  assert.equal((await go(actividad, 'top')).j.lists, null);
  assert.equal((await go(actividad, '', 'ana', 'PUT', { on: 'si' })).s, 400);
});
test('push: 20 gotas una vez por cuenta y por dispositivo; nada sin cuenta ni a quien administra', async () => {
  const { env, sql, go } = await setup(), sub = (n) => ({ subscription: { endpoint: `https://push.example/${n}`, keys: {} } });
  const on = async (as, n) => (await go(push, 'subscribe', as, 'POST', sub(n))).j.gotas, total = async (u) => balance((await awardsOf(env.DB, [`u:${u}`]))[`u:${u}`]).total;
  assert.deepEqual([await on('ana', 1), await on('ana', 1), await on('ana', 2), await on('leo', 1), await on(null, 3), await on('jefe', 4)], [20, 0, 0, 0, 0, 0]);
  // Quien los activó antes de entrar en su cuenta las recibe al volver; una dirección que no está activada, no.
  await go(mensajes, 'mios', 'leo', 'POST', { endpoint: 'https://push.example/nada' }); assert.equal(await total('leo'), 0);
  await go(mensajes, 'mios', 'leo', 'POST', { endpoint: 'https://push.example/3' });
  assert.deepEqual([await total('ana'), await total('leo'), await total('jefe')], [20, 20, 0]);
  await go(push, 'unsubscribe', 'ana', 'POST', { endpoint: 'https://push.example/1' }); assert.equal(await total('ana'), 20, 'no se quitan al desactivar');
  assert.equal((await commonRiver(env.DB)).total, 0);
  await go(actividad, '', 'ana', 'PUT', { on: true, show: false }); await seenDay(env.DB, 'ana'); await deleteAccount(env.DB, 'ana');
  for (const t of ['push_gotas', 'act_days', 'act_views', 'act_people']) assert.equal(sql.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE uid = 'ana'`).get().n, 0, t);
});
test('las gotas de los push no alargan la caducidad', () => {
  const at = (d) => `${d}T10:00:00.000Z`, a = { kind: 'hazard', ref: 1, cat: 'hazard', points: 50, at: at('2026-01-01') }, p = { kind: 'push', ref: 0, cat: 'push', points: 20, bonus: true, at: at('2027-06-01') };
  assert.deepEqual([balance([a, p], at('2027-12-01')).total, balance([a, p], at('2028-01-02')).total], [70, 0]);
  assert.equal(balance([p], at('2027-07-01')).expires.slice(0, 10), '2029-06-01');
  // Si lo anterior ya había caducado, empiezan un plazo propio.
  assert.equal(balance([a, { ...p, at: at('2028-06-01') }], at('2028-07-01')).total, 20);
});

test('preferencia pública por defecto, exclusión persistente y cifras privadas del responsable', async () => {
  const { env, go } = await setup();
  const day = today();
  assert.equal((await go(actividad, '', 'ana')).j.show, true);
  assert.equal((await go(actividad, '', 'ana')).j.initial, true);
  await go(actividad, '', 'ana', 'PUT', { on: true, show: false });
  await seenSection(env.DB, 'ana', 't-privado', async () => 'Río privado', day);
  await seenDay(env.DB, 'ana', day);
  const r = await go(actividad, 'admin', 'jefe');
  assert.equal(r.s, 200);
  assert.deepEqual(r.j.people.find(x => x.name === 'ana'), { name:'ana', counting:true, public:false, rios:1, tramos:1, dias:1 });
  assert.equal(r.j.people.find(x => x.name === 'leo').rios, null);
  assert.ok(!JSON.stringify(r.j).includes('t-privado') && !JSON.stringify(r.j).includes('Río privado'));
  assert.equal((await go(actividad, 'admin', 'ana')).s, 403);
  assert.equal((await go(actividad, 'admin', null)).s, 401);
  assert.equal((await go(actividad, 'top')).j.people, 0);
  await go(actividad, '', 'ana', 'PUT', { on: false, show: false });
  assert.equal((await go(actividad, '', 'ana')).j.show, false);
  assert.equal((await go(actividad, '', 'ana')).j.initial, false);
  assert.equal((await go(actividad, 'admin', 'jefe')).j.people.find(x => x.name === 'ana').tramos, null);
});
