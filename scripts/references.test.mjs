/** Podios, «Juega en casa» y reconocimientos. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { medals, packrafters, podiums, years } from '../public/js/podios-model.js';
import { onRequest } from '../functions/api/referencias/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { ensureDescents } from '../functions/_lib/descents.js';
import { ensureAwards, badgesOf } from '../functions/_lib/awards.js';
import { badgeExtras, cleanContact } from '../functions/_lib/references.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

test('medallas: empates compartidos, sin podio si empatan más de tres, y nada con cero', () => {
  const m = (o) => medals(Object.entries(o)).map((x) => `${x.id}${x.place}`).join(' ');
  assert.equal(m({ a: 5, b: 5, c: 3, d: 2 }), 'a1 b1 c3');
  assert.equal(m({ a: 5, b: 4, c: 3, d: 3, e: 1 }), 'a1 b2 c3 d3');
  assert.equal(m({ a: 2, b: 1, c: 1, d: 1, e: 1 }), 'a1'); assert.equal(m({ a: 0 }), '');
});
test('podios: la clasificación completa sigue donde acaban las medallas, sin repetir ni perder a nadie', () => {
  const people = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id })), out = (n) => {
    const e = Object.entries(n).flatMap(([p, k]) => Array.from({ length: k }, (_, i) => ({ id: `t${i}`, d: '2026-01-02', r: 'Ésera', c: 'España', k: 1, n: 1, p: [p] })));
    const { list, rest } = podiums(e, [], people, 2026).find((x) => x.id === 'descents');
    return [list, rest].map((l) => l.map((x) => `${x.id}${x.place}`).join(' '));
  };
  assert.deepEqual(out({ a: 5, b: 4, c: 3, d: 2, e: 2, f: 1 }), ['a1 b2 c3', 'd4 e4 f6']);
  assert.deepEqual(out({ a: 3, b: 2, c: 2, d: 2, e: 2, f: 1 }), ['a1', 'b2 c2 d2 e2 f6'], 'si empatan más de tres, no hay medalla, pero sí puesto');
  assert.deepEqual(out({ a: 3, b: 2 }), ['a1 b2', '']);
});
test('packrafters del año: puesto medio de todos los podios; desempatan los km y, si no, comparten escalón', () => {
  const b = (id, o) => ({ id, list: [], rest: Object.entries(o).map(([k, [place, v]]) => ({ id: k, place, v })) }), out = (...x) => packrafters(x).map((p) => `${p.id}${p.place} ${p.mean}`);
  assert.deepEqual(out(b('km', { a: [1, 9], b: [2, 8], c: [3, 7], d: [4, 1] }), b('rivers', { b: [1, 5], a: [2, 4], c: [3, 3] }), b('expeditions', {})), ['a1 1.5', 'b2 1.5', 'c3 3'], 'a gana por km; d, sin ríos, cuenta como cuarto');
  assert.deepEqual(out(b('km', { a: [1, 9], b: [1, 9], c: [3, 7], d: [4, 1] })), ['a1 1', 'b1 1', 'c3 3']);
  assert.deepEqual(packrafters([]), []);
});
test('podios: quien administra no compite, las visitas no cuentan y solo salen perfiles públicos', () => {
  const people = [{ id: 'jefe', owner: 1 }, { id: 'ana' }, { id: 'leo' }];
  const e = [
    { id: 't1', d: '2026-01-02', r: 'Ésera', c: 'España', cs: ['España', 'Catalunya'], rg: 'Lleida', k: 10, n: 1, p: ['ana', 'leo', 'sin-ficha'] },
    { id: 't2', d: '2026-02-02', r: 'Sella', c: 'España', rg: 'Asturias', k: 99, kp: 5, n: 2, p: ['ana'] },
    { id: 't3', d: '2026-03-02', r: 'Tara', c: 'Montenegro', k: 9, v: 1, p: ['leo'] }, { id: 't1', d: '2025-01-02', r: 'Ésera', c: 'España', k: 10, p: ['leo'] },
  ];
  const p = Object.fromEntries(podiums(e, [{ status: 'hecha', start: '2026-05-01', companions: ['leo', 'jefe'] }, { status: 'futura', start: '2026-09-01', companions: ['ana'] }], people, 2026).map((x) => [x.id, x.list.map((y) => `${y.id} ${y.v}`)]));
  assert.deepEqual(p, { descents: ['ana 3', 'leo 1'], km: ['ana 15', 'leo 10'], rivers: ['ana 2', 'leo 1'], sections: ['ana 2', 'leo 1'], countries: ['ana 1', 'leo 1'], regions: ['ana 2', 'leo 1'], expeditions: ['leo 1'] });
  assert.deepEqual(years(e), ['2026', '2025']);
});
test('contacto público: Instagram o web, nunca emails, teléfonos ni enlaces raros', () => {
  assert.equal(cleanContact('@marta.rios'), 'https://www.instagram.com/marta.rios/'); assert.equal(cleanContact('marta_rios'), 'https://www.instagram.com/marta_rios/');
  assert.equal(cleanContact('remando.cat/marta'), 'https://remando.cat/marta');
  for (const x of ['', 'a@b.es', 'javascript:alert(1)', 'http://x.es', 'https://u:p@x.es', 'https://wa.me/34600123456', 'https://1.2.3.4/', '<b>', 'hola que tal']) assert.equal(cleanContact(x), '', x);
});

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
test('juega en casa, por descensos: 3 días en 24 meses, con permiso; y los reconocimientos', async () => {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on' }, { sql } = env.DB, cookies = {};
  await ensureAuth(env.DB); await ensureDescents(env.DB); await ensureAwards(env.DB); for (const q of [...EMAIL_TABLES, 'ALTER TABLE descents ADD COLUMN credit TEXT']) sql.exec(q);
  for (const id of ['ana', 'leo']) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id); sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
  }
  const go = async (path, as, method = 'GET', body) => {
    const r = await onRequest({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/referencias/${path}`, { method, headers: { origin: SITE, ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookies[as] } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: await r.json() };
  };
  const add = (cid, sid, date, status = 'ok') => sql.prepare("INSERT INTO descents (sid, date, companions, albums, status, created, cid) VALUES (?, ?, '[]', '[]', ?, '2026-01-01', ?)").run(sid, date, status, cid);
  for (const d of [ago(1), ago(40), ago(400)]) add('u:ana', 'a', d);
  for (const [d, s] of [[ago(1), 'ok'], [ago(1), 'ok'], [ago(2), 'ok'], [ago(3), 'open'], ['2026', 'ok'], [ago(900), 'ok']]) add('u:leo', 'a', d, s);
  assert.deepEqual((await go('', 'ana')).j, { on: false, how: { instagram: '', web: '', wa: '', tel: '' }, sids: ['a'], home: [], river: [] }); assert.deepEqual((await go('', 'leo')).j.sids, []);
  assert.deepEqual((await go('tramo/a')).j.people, [], 'sin permiso no sale nadie');
  assert.equal((await go('', 'ana', 'PUT', { on: true, contact: 'ana@example.com' })).s, 400);
  for (const p of ['ana', 'leo']) assert.equal((await go('', p, 'PUT', { on: true, contact: `@${p}` })).s, 200);
  assert.deepEqual((await go('tramo/a')).j.people, [{ name: 'ana', contact: 'https://www.instagram.com/ana/' }]);
  env.ACCOUNTS = ''; assert.deepEqual((await go('tramo/a')).j.people, []); env.ACCOUNTS = 'on';
  await go('', 'ana', 'PUT', { on: false }); assert.deepEqual((await go('tramo/a')).j.people, []);

  assert.equal((await go('admin', 'ana')).s, 403);
  sql.exec("INSERT INTO awards (kind, ref, cat, points, at) VALUES ('descent', 1, 'descent', 5, '2026-02-01'), ('descent', 4, 'descent', 5, '2026-01-01')");
  assert.deepEqual((await go('admin', 'admin')).j.people.map((x) => x.uid), ['leo', 'ana'], 'por orden de la primera aportación');
  assert.equal((await go('admin', 'admin', 'POST', { uid: 'nadie', kind: 'honor', on: true })).s, 409);
  assert.equal((await go('admin', 'admin', 'POST', { uid: 'ana', kind: 'constructor', on: true })).s, 400);
  assert.equal((await go('admin', 'admin', 'POST', { uid: 'ana', kind: 'pionero', on: true })).s, 200);
  const level = async () => badgesOf([], (await badgeExtras(env.DB, ['u:ana']))['u:ana']).find((x) => x.id === 'pionero').level;
  assert.equal(await level(), 1);
  for (let i = 0; i < 49; i++) sql.prepare("INSERT INTO ref_honors VALUES (?, 'pionero', '')").run(`p${i}`);
  assert.equal((await go('admin', 'admin', 'POST', { uid: 'leo', kind: 'pionero', on: true })).s, 409, 'solo 50');
  await go('admin', 'admin', 'POST', { uid: 'ana', kind: 'pionero', on: false }); assert.equal(await level(), 0);
  await go('admin', 'admin', 'POST', { uid: 'leo', kind: 'honor', on: true }); await deleteAccount(env.DB, 'leo');
  assert.equal(sql.prepare("SELECT (SELECT COUNT(*) FROM ref_people WHERE uid = 'leo') + (SELECT COUNT(*) FROM ref_honors WHERE uid = 'leo') AS n").get().n, 0);
});
