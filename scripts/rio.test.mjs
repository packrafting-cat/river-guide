/** Paladas y relanzamientos del Remanso, con la Function real y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/rio/[[path]].js';
import { ensureRio, paddle, readRio, relay, LIMIT } from '../functions/_lib/rio.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { ensureAuth } from '../functions/_lib/auth.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { outings } from '../public/js/el-rio-modelo.js';

const data = async (f) => readFile(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8');
const posts = outings(JSON.parse(await data('calendar')), JSON.parse(await data('companeros')));
function base() {
  const sql = new DatabaseSync(':memory:'), make = (q, a = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...a) ?? null; }, async all() { return { results: sql.prepare(q).all(...a) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...a).changes) } }; } });
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
const env = (db) => ({ DB: db, ASSETS: { fetch: async (u) => new Response(await data(u.pathname.match(/(\w+)\.json$/)[1])) } });
const call = async (db, path, body) => { const r = await onRequest({ request: new Request(`https://x.test/api/rio/${path}`, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'cf-connecting-ip': '192.0.2.1' } } : {}), env: env(db), params: { path: path ? path.split('/') : undefined } }); return { status: r.status, ...(await r.json()) }; };

test('una palada por persona, se quita y solo se publica cuántas hay', async () => {
  const db = base(), id = posts[0].id, a = 'a'.repeat(20), b = 'b'.repeat(20);
  assert.equal((await call(db, 'palada', { id, on: true, cid: a })).n, 1); assert.equal((await call(db, 'palada', { id, on: true, cid: a })).n, 1); assert.equal((await call(db, 'palada', { id, on: true, cid: b })).n, 1, 'sin cuenta, cada cual ve la suya');
  assert.deepEqual((await call(db, '')).paladas, {}, 'y para los demás no cuentan hasta que el equipo las da por buenas'); await db.prepare('UPDATE rio_paladas SET vale = 1').run();
  assert.deepEqual((await call(db, '')).paladas, { [id]: 2 }); assert.ok(!JSON.stringify(await call(db, '')).includes(a)); assert.equal((await call(db, 'palada', { id, on: false, cid: a })).n, 1);
  assert.equal((await call(db, 'palada', { id: '2020-01-01-inventado', on: true, cid: a })).status, 404); assert.equal((await call(db, 'palada', { id, on: true })).status, 400); assert.equal((await call(db, 'palada', { id, on: 'x', cid: a })).status, 404);
});
test('tope de paladas por conexión', async () => {
  const db = base(); await ensureRio(db); for (let i = 0; i < LIMIT.ip; i++) await paddle(db, `p${i}`, true, { cid: 'c', ip: 'z' });
  assert.equal((await paddle(db, 'otra', true, { cid: 'c', ip: 'z' })).status, 429); assert.equal((await paddle(db, 'otra', true, { cid: 'c', ip: 'y' })).n, 1);
});
test('relanzar pide cuenta y ficha pública, y caduca', async () => {
  const db = base(), id = posts[0].id; assert.equal((await call(db, 'relanzar', { id, on: true })).code, 'cuenta');
  await ensureAuth(db); await ensureRio(db); assert.equal((await relay(db, id, true, { uid: 'ana' })).code, 'ficha');
  await db.prepare('INSERT INTO rio_relanzar VALUES (?, ?, ?)').bind(id, 'ana', new Date().toISOString()).run(); assert.deepEqual((await readRio(db)).relanzadas, [], 'sin ficha pública no se ve');
});
test('al borrar la cuenta se va todo', async () => {
  const db = base(); await ensureAuth(db); for (const q of EMAIL_TABLES) await db.prepare(q).run(); await ensureRio(db); await paddle(db, 'p', true, { cid: 'u:ana', ip: '' }); await db.prepare("INSERT INTO rio_relanzar VALUES ('p', 'ana', '2026-12-27')").run(); await deleteAccount(db, 'ana');
  for (const t of ['rio_paladas', 'rio_relanzar']) assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first()).n, 0);
});
