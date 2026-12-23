// Mensajes destacados: qué flota, qué se da por leído y qué deja publicar la API (con SQLite en lugar de D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest, today } from '../functions/api/mensajes/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { closed, inLang, plan, readSome, safeUrl } from '../public/js/mensajes-modelo.js';

const M = (id, o = {}) => ({ id, kind: 'novedad', live: true, pop: true, ...o });
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const TOKEN = 'clave-de-prueba';
function client() {
  const db = new DatabaseSync(':memory:');
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), run: async () => db.prepare(sql).run(...a), all: async () => ({ results: db.prepare(sql).all(...a) }), first: async () => db.prepare(sql).get(...a) || null });
  const env = { DB: { prepare: (s) => st(s) }, ADMIN_TOKEN: TOKEN };
  return async (path = '', method = 'GET', body, token = TOKEN) => {
    const r = await onRequest({ request: new Request(`https://x/api/mensajes/${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: body && JSON.stringify(body) }), env, params: { path: path ? path.split('/') : [] } });
    return { s: r.status, cache: r.headers.get('cache-control'), ...(await r.json()) };
  };
}
const msg = (o = {}) => ({ title: 'Hola', body: 'Texto', kind: 'novedad', mode: 'flotante', status: 'published', starts: '2026-01-01', ends: '2099-01-01', url: '', cta: '', tr: {}, ...o });

test('primera visita: un solo mensaje, y los antiguos ya cuentan como leídos', () => {
  const p = plan([M(3), M(2), M(1)], null);
  assert.equal(p.show.id, 3); assert.deepEqual(p.unread, [3]); assert.deepEqual(p.state.r, [2, 1]);
  assert.equal(plan([M(3), M(2), M(1)], p.state).show.id, 3); // sin cerrarlo, sigue saliendo
});
test('al cerrar no vuelve a flotar ninguno de los que esperaban, pero siguen sin leer en la campana', () => {
  const list = [M(5), M(4), M(3)], st = closed(list, plan(list, { r: [3], f: [] }).state, 5), p = plan(list, st);
  assert.equal(p.show, null); assert.deepEqual(p.unread, [4]);
  assert.equal(plan([M(6), ...list], st).show.id, 6); // uno nuevo sí
});
test('lo importante va primero; lo terminado y lo de solo lista no flota', () => {
  assert.equal(plan([M(2), M(1, { kind: 'importante' })], { r: [], f: [] }).show.id, 1);
  const p = plan([M(2, { live: false }), M(1, { pop: false })], { r: [], f: [] });
  assert.equal(p.show, null); assert.deepEqual(p.unread, [1]);
});
test('enlaces: solo https o páginas de la guía; idiomas: lo que falta sale en castellano', () => {
  assert.deepEqual(['/reto/', 'https://a.es/x', 'javascript:alert(1)', '//malo.es', '/\\malo.es', 'http://a.es', ''].map(safeUrl), ['/reto/', 'https://a.es/x', '', '', '', '', '']);
  const m = inLang({ title: 'Hola', body: 'Texto', cta: '', tr: { ca: { title: 'Hola!' } } }, 'ca');
  assert.deepEqual([m.title, m.body], ['Hola!', 'Texto']);
});
test('la API pública solo enseña lo publicado y ya empezado, sin datos internos', async () => {
  const go = client();
  assert.deepEqual((await go('', 'GET', null, '')).messages, []);
  await go('', 'POST', msg({ title: 'A' })); await go('', 'POST', msg({ title: 'B', status: 'draft' })); await go('', 'POST', msg({ title: 'C', starts: '2098-01-01' }));
  await go('', 'POST', msg({ title: 'D', starts: ago(40), ends: ago(30) }));
  const r = await go('', 'GET', null, '');
  assert.deepEqual(r.messages.map((m) => [m.title, m.live]), [['D', false], ['A', true]]);
  assert.deepEqual([r.cache, 'by' in r.messages[0], (await go('admin')).messages.length], ['public, max-age=300', false, 4]);
  for (const [p, m] of [['admin', 'GET'], ['', 'POST'], ['1', 'PUT'], ['1', 'DELETE']]) assert.equal((await go(p, m, m[0] === 'P' ? msg() : null, '')).s, 401);
});
test('valida, edita y borra', async () => {
  const go = client();
  for (const bad of [{ title: ' ' }, { ends: '2025-01-01' }, { starts: '2026-02-31' }, { url: 'javascript:x' }, { kind: 'constructor' }]) assert.equal((await go('', 'POST', msg(bad))).s, 400);
  const { message } = await go('', 'POST', msg({ tr: { ca: { title: 'Ei' }, xx: { title: 'no' }, en: { title: '' } } }));
  assert.deepEqual(message.tr, { ca: { title: 'Ei' } });
  assert.equal((await go(String(message.id), 'PUT', msg({ title: 'Otro' }))).message.title, 'Otro');
  assert.equal((await go(String(message.id), 'DELETE')).s, 200); assert.equal((await go(String(message.id), 'DELETE')).s, 404);
});
test('el día cambia a medianoche en España', () => assert.deepEqual([today(new Date('2026-12-23T22:59:00Z')), today(new Date('2026-12-23T23:01:00Z'))], ['2026-12-23', '2026-12-24']));
test('las correcciones solo salen en la lista, y lo de hace más de un año ya no', async () => {
  const p = plan([M(1, { kind: 'correccion', pop: false })], { r: [], f: [] });
  assert.deepEqual([p.show, p.unread], [null, []]);
  const go = client();
  assert.equal((await go('', 'POST', msg({ kind: 'correccion' }))).message.mode, 'lista');
  await go('', 'POST', msg({ title: 'Vieja', starts: '2020-01-01', ends: '2020-02-01' }));
  assert.equal((await go('', 'GET', null, '')).messages.length, 1); assert.equal((await go('admin')).messages.length, 2);
});
test('abrir una descuenta solo esa', () => {
  const list = [M(3), M(2), M(1)];
  assert.deepEqual(plan(list, readSome({ r: [], f: [] }, [2])).unread, [3, 1]);
});
test('con cuenta, lo leído se comparte entre dispositivos, cada uno ve lo suyo y se borra con la cuenta', async () => {
  const sql = new DatabaseSync(':memory:');
  const st = (q, a = []) => ({ q, a, bind: (...b) => st(q, b), run: async () => sql.prepare(q).run(...a), all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const DB = { prepare: (q) => st(q), batch: async (l) => { for (const x of l) await x.run(); } }, env = { DB, ADMIN_TOKEN: TOKEN };
  await ensureAuth(DB); for (const q of EMAIL_TABLES) await DB.prepare(q).run();
  const device = async (uid, dev) => {
    sql.prepare("INSERT OR IGNORE INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(uid, uid);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'k', -7, 1)").run(dev, uid);
    return (await openSession(DB, { userId: uid, credentialId: dev, role: 'user' })).split(';')[0];
  };
  const go = async (cookie, method = 'GET', ids, origin = 'https://x', path = ['leidos']) => {
    const r = await onRequest({ request: new Request('https://x/api/mensajes/leidos', { method, headers: { ...(cookie ? { cookie } : { authorization: `Bearer ${path[0] ? '' : TOKEN}` }), origin }, body: ids && JSON.stringify(path[0] ? { ids } : ids) }), env, params: { path } });
    return { s: r.status, ...(await r.json()) };
  };
  await go('', 'POST', msg(), 'https://x', []); await go('', 'POST', msg(), 'https://x', []);
  const movil = await device('ana', 'a1'), pc = await device('ana', 'a2'), leo = await device('leo', 'l1');
  assert.equal((await go('')).ids, null); assert.equal((await go('', 'POST', [1])).s, 401);
  assert.equal((await go(movil, 'POST', [1, 99, 'x', 1])).s, 200);
  assert.deepEqual([(await go(pc)).ids, (await go(leo)).ids], [[1], []]);
  assert.equal((await go(pc, 'POST', [2], 'https://blog.packrafting.cat')).s, 401); // desde otra web, no
  await deleteAccount(DB, 'ana');
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM mensajes_leidos').get().n, 0);
});
