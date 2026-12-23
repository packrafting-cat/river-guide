/** Salidas acompañadas y reto «Pon nivel a tu río». */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as patos } from '../functions/api/patos/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { duckCounts, validDay } from '../functions/_lib/ducks.js';
import { badgesOf } from '../functions/_lib/awards.js';
import { challengeData } from './challenge.mjs';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', today = new Date().toISOString().slice(0, 10), ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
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
async function site(names) {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', ASSETS: { fetch: async (u) => new Response('{}', { status: u.pathname.endsWith('/rio-a.json') ? 200 : 404 }) } }, cookies = {};
  await ensureAuth(env.DB); for (const q of EMAIL_TABLES) env.DB.sql.exec(q);
  for (const id of names) {
    env.DB.sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id.toUpperCase());
    env.DB.sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
  }
  const go = async (path, as, method = 'GET', body) => {
    const r = await patos({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/patos/${path}`, { method, headers: { origin: SITE, ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookies[as] } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: await r.json() };
  };
  return { env, go };
}
test('salida: el grupo confirma, el equipo aprueba y entonces cuentan las insignias', async () => {
  const { env, go } = await site(['ana', 'leo', 'pau', 'eva']);
  assert.equal((await go('', null, 'POST', { sid: 'rio-a', day: today })).s, 401);
  assert.equal((await go('', 'ana', 'POST', { sid: 'no-existe', day: today })).s, 400);
  const { s, j: { code } } = await go('', 'ana', 'POST', { sid: 'rio-a', day: today });
  assert.equal(s, 201); assert.equal((await go('', 'ana', 'POST', { sid: 'rio-a', day: today })).s, 409, 'repetida');
  assert.deepEqual((await go(`ver/${code}`)).j, { leader: 'ANA', sid: 'rio-a', day: today });
  assert.equal((await go('ver/AAAAAAAAAAAAAAAA')).s, 410);
  assert.equal((await go('confirmar', null, 'POST', { code })).s, 401);
  assert.equal((await go('confirmar', 'ana', 'POST', { code })).s, 409, 'nadie se confirma a sí mismo');
  for (const p of ['leo', 'pau', 'leo', 'eva']) assert.equal((await go('confirmar', p, 'POST', { code })).s, 200);
  assert.deepEqual((await go('', 'ana')).j.led[0].people, ['LEO', 'PAU', 'EVA']);
  assert.equal((await duckCounts(env.DB, ['u:ana']))['u:ana'].led, 0, 'sin aprobar no cuenta');
  assert.equal((await go('admin', 'leo')).s, 403);
  const id = (await go('admin', 'admin')).j.outings[0].id;
  assert.equal((await go(`${id}`, 'leo', 'DELETE')).s, 409, 'solo la borra quien la creó');
  assert.equal((await go(`admin/${id}`, 'admin', 'POST', { status: 'ok' })).s, 200);
  assert.equal((await go(`${id}`, 'ana', 'DELETE')).s, 409); assert.equal((await go(`ver/${code}`)).s, 410, 'el enlace se cierra al aprobar');
  const c = await duckCounts(env.DB, ['u:ana', 'u:leo', 'huella-de-navegador']), level = (id2, b) => badgesOf([], c[id2]).find((x) => x.id === b).level;
  assert.deepEqual([level('u:ana', 'mamapato'), level('u:ana', 'patito'), level('u:leo', 'patito'), level('u:leo', 'mamapato')], [1, 0, 1, 0]);

  // La misma gente en otra salida no suma dos veces.
  const two = (await go('', 'ana', 'POST', { sid: 'rio-a', day: ago(1) })).j.code; await go('confirmar', 'leo', 'POST', { code: two });
  await go(`admin/${(await go('admin', 'admin')).j.outings[0].id}`, 'admin', 'POST', { status: 'ok' });
  assert.equal((await duckCounts(env.DB, ['u:ana']))['u:ana'].led, 3);
  await deleteAccount(env.DB, 'pau');
  assert.equal((await duckCounts(env.DB, ['u:ana']))['u:ana'].led, 3, 'si alguien borra su cuenta, la insignia no se pierde');
  assert.ok(!JSON.stringify(env.DB.sql.prepare('SELECT * FROM duck_people').all()).includes('pau'));
  await deleteAccount(env.DB, 'ana');
  assert.equal(env.DB.sql.prepare("SELECT COUNT(*) AS n FROM duck_outings WHERE uid = 'ana'").get().n, 0);
  assert.equal((await duckCounts(env.DB, ['u:leo']))['u:leo'].followed, 2);
});
test('límites, rechazo y cierre antes del lanzamiento', async () => {
  const { env, go } = await site(['ana', 'leo']); const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await go('', 'ana', 'POST', { sid: 'rio-a', day: ago(i) })).j.code);
  assert.equal((await go('', 'ana', 'POST', { sid: 'rio-a', day: ago(6) })).s, 429);
  await go('admin/1', 'admin', 'POST', { status: 'rejected', note: 'Repetida' });
  assert.equal((await go('', 'ana')).j.led.find((x) => x.id === 1).note, 'Repetida'); assert.equal((await go('confirmar', 'leo', 'POST', { code: codes[0] })).s, 410);
  await go('confirmar', 'leo', 'POST', { code: codes[1] }); assert.equal((await go('2', 'ana', 'DELETE')).s, 200);
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) AS n FROM duck_people').get().n, 0);
  env.DB.sql.exec("UPDATE duck_outings SET created = '2020-01-01'"); assert.equal((await go(`ver/${codes[2]}`)).s, 410, 'el enlace caduca');
  env.ACCOUNTS = ''; assert.equal((await go(`ver/${codes[3]}`)).s, 404);
  assert.equal(validDay(today), ''); for (const d of ['', '2026-02-31', ago(-3), ago(80)]) assert.ok(validDay(d), d);
});
test('reto: qué tramos entran, y el progreso no se pierde', () => {
  const s = (id, o = {}, f = {}) => ({ id, verified: true, kind: 'river', flow: { ranges: [], stations: [{ api: true }], ...f }, ...o });
  const all = [s('a'), s('b'), s('con-rango', {}, { ranges: [{}] }), s('sin-medidor', {}, { stations: [{}] }), s('orientativo', {}, { stations: [{ api: true, reference: true }] }), s('mar', { kind: 'sea' }), s('oculto', { verified: false }), { id: 'nada', verified: true }];
  const first = challengeData(all); assert.deepEqual(first, { ids: ['a', 'b'], left: ['a', 'b'] });
  const later = challengeData([s('a', {}, { ranges: [{}] }), s('b'), s('c')], first); assert.deepEqual(later, { ids: ['a', 'b', 'c'], left: ['b', 'c'] });
  assert.deepEqual(challengeData([s('b')], later).ids, ['b'], 'un tramo que deja la guía deja el reto');
});
