// Mensajes destacados: qué flota, qué se da por leído y qué deja publicar la API (con SQLite en lugar de D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest, today } from '../functions/api/mensajes/[[path]].js';
import { allRead, closed, inLang, plan, safeUrl } from '../public/js/mensajes-modelo.js';

const M = (id, o = {}) => ({ id, kind: 'novedad', live: true, pop: true, ...o });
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
  assert.deepEqual(plan(list, allRead(list, st)).unread, []);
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
  await go('', 'POST', msg({ title: 'D', starts: '2025-01-01', ends: '2025-01-02' }));
  const r = await go('', 'GET', null, '');
  assert.deepEqual(r.messages.map((m) => [m.title, m.live]), [['A', true], ['D', false]]);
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
