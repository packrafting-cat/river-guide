/** Pasar descensos a la cuenta de quien los hizo: las gotas van detrás, sin perderse ni duplicarse. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/community/[[path]].js';
import { awardsOf, balance } from '../functions/_lib/awards.js';
import { ensureAuth } from '../functions/_lib/auth.js';
import { ensureLinks } from '../functions/_lib/links.js';

test('pasar, repetir, deshacer y lo que no se permite', async () => {
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const DB = { prepare: (q) => make(q), batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } };
  const env = { DB, ADMIN_TOKEN: 'secreto-de-prueba', ACCOUNTS: 'on', ASSETS: { fetch: async () => Response.json([{ id: 'rio-a', r: 'Ésera', s: 'A' }]) } };
  const req = async (path, body, auth = true) => { const r = await onRequest({ request: new Request(`https://test.example/api/community/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer secreto-de-prueba' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, params: { path: path.split('/') } }); return { status: r.status, j: await r.json() }; };
  await ensureAuth(DB); await ensureLinks(DB); await req('descents/rio-a', null, false);
  for (const id of ['sergi', 'dani']) sql.prepare("INSERT INTO auth_users (id, name, role, status, created) VALUES (?, ?, 'user', 'active', '2026-12-01')").run(id, id);
  sql.prepare("INSERT INTO account_fichas VALUES ('dani', 'daniel-velilla', 'auto', '2026-12-01')").run();
  const c = (id, name, variants = []) => ({ id, name, variants, publish: true });
  sql.prepare("INSERT INTO companions_admin VALUES ('data', ?, '')").run(JSON.stringify({ companions: [c('daniel-velilla', 'Daniel Velilla', ['Dani', 'Dani Velilla']), c('otro-dani', 'Dani Otro', ['Dani']), c('sin-cuenta', 'Sin Cuenta')] }));
  const add = (names, day) => sql.prepare("INSERT INTO descents (sid, date, companions, albums, data, status, created, cid) VALUES ('rio-a', ?, ?, '[]', ?, 'open', '2027-01-01', 'u:sergi')").run(day, JSON.stringify(names), JSON.stringify({ craft: ['packraft'] }));
  add(['Daniel Velilla', 'Sin Cuenta'], '2026-07-11'); add(['dani velilla'], '2026-07-18'); add(['Sin Cuenta'], '2026-07-19'); add(['Dani'], '2026-07-20');
  for (const n of [1, 2, 3, 4]) assert.equal((await req(`admin/descent/${n}`, { status: 'ok', quiet: true })).status, 200);
  const gotas = async () => { const r = await awardsOf(DB, ['u:sergi', 'u:dani']); return [balance(r['u:sergi']).total, balance(r['u:dani']).total]; };
  const move = (ids, ficha = 'daniel-velilla', auth) => req('admin/descents/autor', { ids, ficha }, auth);
  assert.deepEqual(await gotas(), [24, 0]);

  assert.ok((await move([1], undefined, false)).status >= 401, 'sin acceso');
  assert.equal((await move([])).status, 400);
  assert.equal((await req('admin/descents/autor', { ids: [1] })).status, 400, 'sin ficha no es lo mismo que null');
  assert.equal((await move([1, 99])).status, 404);
  assert.equal((await move([1, 3])).status, 409, 'no iba en el 3: no se mueve ninguno');
  assert.equal((await move([4])).status, 409, '«Dani» vale para dos fichas');
  assert.equal((await move([3], 'sin-cuenta')).status, 409);
  assert.deepEqual(await gotas(), [24, 0], 'nada ha cambiado');

  assert.deepEqual((await move([1, 2])).j, { ok: true, n: 2 });
  assert.deepEqual(await gotas(), [12, 12]);
  assert.deepEqual((await move([1, 2])).j, { ok: true, n: 0 }, 'repetirlo no duplica');
  assert.deepEqual(await gotas(), [12, 12]);
  assert.deepEqual((await move([2, 3], null)).j, { ok: true, n: 1 }, 'solo vuelve el que se había pasado');
  assert.deepEqual(await gotas(), [18, 6]);
});
