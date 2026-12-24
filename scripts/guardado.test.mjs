/** Favoritos, seguidos y ajustes en la cuenta: reglas y API, con las Functions reales y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as api } from '../functions/api/guardado/[[path]].js';
import { onRequest as push } from '../functions/api/push/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { accountContents, deleteAccount } from '../functions/_lib/accounts.js';
import { KEYS, changes, clean, empty, idsOf, isEmpty, merge } from '../public/js/guardado-modelo.js';
import { DEFAULTS } from '../public/js/settings.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; } });
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
async function site(...people) {
  const env = { DB: d1(), ACCOUNTS: 'on', EMAIL_SECRET: `1:${'x'.repeat(40)}` }, { sql } = env.DB, cookies = {};
  await ensureAuth(env.DB); for (const q of EMAIL_TABLES) sql.exec(q);
  for (const id of people) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
  }
  const call = (fn, base) => async (path, as, body) => {
    const r = await fn({ env, params: { path: path.split('/').filter(Boolean) }, waitUntil() {}, request: new Request(`${SITE}/api/${base}/${path}`, { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', ...(as ? { cookie: cookies[as] } : {}) }, body: JSON.stringify(body) }) });
    return { s: r.status, ...(await r.json()) };
  };
  const p = call(push, 'push'), sub = (n) => `https://push.example/${n}`;
  return { env, sql, save: (as, b) => call(api, 'guardado')('', as, b), p, sub, on: (n, as) => p('subscribe', as, { subscription: { endpoint: sub(n), keys: {} }, general: false }) };
}
const L = (o = {}) => ({ favs: [], go: [], set: {}, ...o });

test('de cada cosa manda el cambio más reciente, y lo quitado no vuelve', () => {
  const a = { ...empty(), favs: { x: 10, y: -20 }, set: { base: ['sat', 5] } }, b = { ...empty(), favs: { x: -15, y: 12, z: 3 }, set: { base: ['osm', 9], fade: [50, 1] } };
  assert.deepEqual(merge(a, b), merge(b, a));
  assert.deepEqual(idsOf(merge(a, b).favs), ['z']); assert.equal(merge(a, b).set.base[0], 'osm');
});
test('primera vez: las listas se suman y los ajustes de la cuenta mandan', () => {
  const c = changes(L({ favs: ['a'], set: { base: 'osm', fade: 40 } }), null, 1000), acc = { ...empty(), favs: { b: 5 }, set: { base: ['sat', 500] } }, m = merge(acc, c);
  assert.deepEqual(idsOf(m.favs), ['b', 'a']); assert.equal(m.set.base[0], 'sat'); assert.equal(m.set.fade[0], 40);
});
test('después solo sale lo que ha cambiado', () => {
  const snap = { ...empty(), favs: { a: 5, b: 6 }, set: { base: ['sat', 5], capa: ['puntos', 5] } };
  assert.ok(isEmpty(changes(L({ favs: ['a', 'b'], set: { base: 'sat', capa: 'puntos' } }), snap, 100)));
  const c = changes(L({ favs: ['b'], go: ['z'], set: { base: 'sat' } }), snap, 100);
  assert.deepEqual([c.favs, c.go, c.set], [{ a: -100 }, { z: 100 }, { capa: [null, 100] }]);
});
test('se limpia lo que no vale: ids, ajustes desconocidos, fechas del futuro y lo quitado hace más de un año', () => {
  const now = 1e12, c = clean({ favs: { 'Bad id': 5, ok: now * 2, viejo: -(now - 400 * 864e5) }, set: { alias: ['Ana', 5], base: ['x'.repeat(2000), 5], fade: [50, 5] }, otro: 1 }, now);
  assert.deepEqual(c.favs, { ok: now }); assert.deepEqual(Object.keys(c.set), ['fade']); assert.ok(!('otro' in c));
  assert.deepEqual(clean(null, now), empty());
  for (const k of KEYS) assert.ok(k === 'capa' || k in DEFAULTS, k);
  assert.ok(!KEYS.includes('alias'));
});

test('dos dispositivos de la misma cuenta, otra cuenta aparte, y cifrado en la base de datos', async () => {
  const { save, sql } = await site('ana', 'leo'), now = Date.now();
  assert.equal((await save('', { doc: {} })).s, 401);
  const a = await save('ana', { doc: { favs: { sella: now }, set: { base: ['sat', now] }, sig: { colado: now } } });
  assert.deepEqual(idsOf(a.doc.sig), [], 'los seguidos no los dice el navegador');
  const b = await save('ana', { doc: { favs: { ara: now } } });
  assert.deepEqual(idsOf(b.doc.favs).sort(), ['ara', 'sella']); assert.equal(b.doc.set.base[0], 'sat');
  const l = await save('leo', { owner: a.owner, doc: { favs: { intruso: now } } });
  assert.ok(l.other && l.owner !== a.owner); assert.deepEqual(l.doc, empty());
  assert.deepEqual((await save('leo', { owner: l.owner, doc: {} })).doc, empty(), 'no se ha guardado nada en la otra cuenta');
  assert.ok(!sql.prepare('SELECT enc FROM guardado').all().some((r) => r.enc.includes('sella')));
  const rev = () => sql.prepare("SELECT rev FROM guardado WHERE uid = 'ana'").get().rev, r0 = rev();
  await save('ana', { owner: a.owner, doc: {} }); assert.equal(rev(), r0, 'sin cambios no se escribe');
});

test('tramos seguidos: pasan a la cuenta, a los demás dispositivos y se quitan en todos', async () => {
  const { p, sub, on, save, sql } = await site('ana', 'leo'), rows = (n) => sql.prepare('SELECT sid, flow FROM follows WHERE endpoint = ? ORDER BY sid').all(sub(n)).map((r) => `${r.sid}${r.flow ? '~' : ''}`);
  await on('movil'); await p('follow', '', { endpoint: sub('movil'), sid: 'sella', on: true, flow: true }); // antes de tener cuenta
  assert.equal((await save('ana', { doc: {}, endpoint: sub('movil') })).s, 200);
  await on('casa', 'ana'); assert.deepEqual(rows('casa'), ['sella~'], 'el nuevo empieza con los de la cuenta');
  await p('follow', 'ana', { endpoint: sub('casa'), sid: 'ara', on: true }); assert.deepEqual(rows('movil'), ['ara', 'sella~']);
  await p('follow', 'ana', { endpoint: sub('casa'), sid: 'sella', on: true, flow: false }); assert.deepEqual(rows('movil'), ['ara', 'sella']);
  const st = await p('state', 'ana', {}); assert.deepEqual([st.follows.sort(), st.account, st.subscribed], [['ara', 'sella'], true, false]);
  assert.equal((await p('follow', '', { sid: 'ara', on: false })).s, 400);
  await p('follow', 'ana', { sid: 'ara', on: false }); assert.deepEqual([rows('movil'), rows('casa')], [['sella'], ['sella']]);
  await p('state', 'ana', { endpoint: sub('movil') }); assert.deepEqual(rows('movil'), ['sella'], 'lo quitado no vuelve');
  // El móvil pasa a otra persona: no se lleva los tramos de Ana.
  await save('leo', { doc: {}, endpoint: sub('movil') }); assert.deepEqual([rows('movil'), rows('casa')], [[], ['sella']]);
  // Quitar los avisos de un dispositivo no quita los tramos de la cuenta.
  await p('unsubscribe', 'ana', { endpoint: sub('casa') }); assert.deepEqual((await p('state', 'ana', {})).follows, ['sella']);
});
test('sin la clave no se guarda, y seguir un tramo sigue funcionando', async () => {
  const { env, save, on, p, sub } = await site('ana'); delete env.EMAIL_SECRET;
  assert.equal((await save('ana', { doc: {} })).s, 503);
  await on('x', 'ana'); assert.equal((await p('follow', 'ana', { endpoint: sub('x'), sid: 'ara', on: true })).following, true);
  assert.deepEqual((await p('state', 'ana', { endpoint: sub('x') })).follows, ['ara']);
});
test('se borra con la cuenta', async () => {
  const { env, sql, save } = await site('ana'); await save('ana', { doc: { favs: { a: 5 } } });
  assert.ok((await accountContents(env.DB, 'ana')).groups.some((g) => /ajustes/.test(g.label)));
  await deleteAccount(env.DB, 'ana'); assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM guardado').get().n, 0);
});
