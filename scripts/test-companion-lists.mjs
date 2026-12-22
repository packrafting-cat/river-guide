import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { normalizeLists, publicLists, MAX_LIST } from '../functions/_lib/companion-lists.js';
import { normalizeProposal } from '../functions/_lib/companion-proposals.js';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as companions } from '../functions/api/companions/[[path]].js';

test('listas: solo ids de tramo, sin repetir y con tope', () => {
  assert.deepEqual(normalizeLists({ fav: ['a-b', 'a-b', '<x>', 3], go: 'no' }), { fav: ['a-b'], go: [] });
  assert.equal(normalizeLists({ fav: Array.from({ length: 500 }, (_, i) => `t-${i}`) }).fav.length, MAX_LIST);
  assert.ok(normalizeProposal({ id: 'ana', kind: 'lists', lists: {} }).error, 'sin consentimiento');
  assert.deepEqual(normalizeProposal({ id: 'ana', kind: 'lists', permission: true, lists: {} }).data.lists, { fav: [], go: [] });
});
test('listas públicas: solo compañeros publicados', () => {
  const l = { fav: ['a'], go: [] };
  const out = publicLists({ a: l, b: l, c: l }, [{ id: 'a', publish: true }, { id: 'b', publish: false }, { id: 'c', publish: true }], { c: { publish: false } });
  assert.deepEqual(out, { a: l });
});
test('propuesta → aprobación → ficha pública → retirada', async () => {
  const sql = new DatabaseSync(':memory:');
  const stmt = (q, a = []) => ({ bind: (...v) => stmt(q, v), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }), all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const DB = { prepare: (q) => stmt(q), batch: async (l) => { const o = []; for (const s of l) o.push(await s.run()); return o; } };
  const files = { '/data/index.json': [{ id: 'tramo-1', r: 'A', s: 'B' }, { id: 'tramo-2', r: 'C', s: 'D' }], '/data/companeros.json': [{ id: 'ana', name: 'Ana' }] };
  const env = { DB, ADMIN_TOKEN: 'clave', ASSETS: { fetch: async (u) => Response.json(files[new URL(u).pathname]) } };
  const call = async (fn, path, body, token) => {
    const request = new Request(`https://x.test/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const r = await fn({ request, env, params: { path: path.split('/').slice(1) }, waitUntil() {} });
    return [r.status, await r.json()];
  };
  const pub = async () => (await call(companions, 'companions/public-lists'))[1];
  assert.equal((await call(companions, 'companions/data', { companions: [{ id: 'ana', publish: true }], rows: [] }, 'clave'))[0], 200);
  const send = (lists) => call(community, 'community/companion-proposal', { id: 'ana', kind: 'lists', permission: true, lists, cid: 'x'.repeat(20) });
  assert.equal((await send({ fav: ['tramo-1', 'no-existe'], go: ['tramo-2'] }))[0], 200);
  assert.deepEqual(await pub(), {}, 'nada público sin aprobar');
  assert.notEqual((await call(community, 'community/admin/companion/1', { status: 'done' }))[0], 200, 'sin clave no se aprueba');
  assert.equal((await call(community, 'community/admin/companion/1', { status: 'done' }, 'clave'))[0], 200);
  assert.deepEqual(await pub(), { ana: { fav: ['tramo-1'], go: ['tramo-2'] } });
  await send({ fav: [], go: [] });
  assert.equal((await call(community, 'community/admin/companion/2', { status: 'done' }, 'clave'))[0], 200);
  assert.deepEqual(await pub(), {}, 'listas vacías: se retiran');
});
