import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/community/[[path]].js';
import { withTexts } from '../functions/_lib/descents.js';

test('withTexts: cambia solo obstáculos y notas; vacío borra y lo no enviado se queda', () => {
  const x = { hazards: 'En Ecoflow', notes: 'Hecho en ecoflow', portage: 'no', flow: { on: 'q', v: 4 } };
  assert.deepEqual(withTexts(x, { hazards: ' ' }), { notes: 'Hecho en ecoflow', portage: 'no', flow: { on: 'q', v: 4 } });
  assert.equal(withTexts(x, { notes: 'a'.repeat(2000) }).notes.length, 1500);
  assert.equal(x.hazards, 'En Ecoflow');
});

test('corregir los textos: solo con acceso, y sale corregido en la ficha', async () => {
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const DB = { prepare: (q) => make(q), batch: async (l) => { for (const s of l) await s.run(); } };
  const env = { DB, ADMIN_TOKEN: 'secreto-de-prueba', ASSETS: { fetch: async () => Response.json([]) } };
  const req = async (path, body, auth) => { const r = await onRequest({ request: new Request(`https://test.example/api/community/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer secreto-de-prueba' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, params: { path: path.split('/') } }); return { status: r.status, j: await r.json() }; };
  await req('descents/rio-prueba'); // crea las tablas
  sql.prepare("INSERT INTO descents (sid, date, companions, albums, data, status, created) VALUES ('rio-prueba', '2026-12-13', '[]', '[]', ?, 'ok', '2026-12-13')").run(JSON.stringify({ hazards: 'En Ecoflow', notes: 'Hecho en ecoflow', portage: 'no' }));
  assert.ok((await req('admin/descent/1/texts', { hazards: '' })).status >= 401);
  assert.equal((await req('admin/descent/1/texts', { hazards: '' }, true)).status, 200);
  const [d] = (await req('descents/rio-prueba')).j.descents;
  assert.equal(d.hazards, undefined);
  assert.equal(d.notes, 'Hecho en ecoflow');
  assert.equal(d.portage, 'no');
  assert.equal((await req('admin/descent/99/texts', { hazards: '' }, true)).status, 404);
});
