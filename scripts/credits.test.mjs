// Agradecimientos de punta a punta con las Functions reales y SQLite en memoria.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as propuestas } from '../functions/api/propuestas/[[path]].js';
import { cleanCredit } from '../functions/_lib/credits.js';

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v),
    async first() { return sql.prepare(q).get(...args) ?? null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; },
  });
  return { prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}

test('cleanCredit: solo nombres', () => {
  assert.equal(cleanCredit('  Ana \n  Río  '), 'Ana Río');
  for (const x of ['', null, '123', 'a@b.es', 'https://x.es', 'www.x.es', 'compra.com', 'Ana 600 123 456', '<b>x</b>']) assert.equal(cleanCredit(x), '', String(x));
  assert.equal([...cleanCredit('ñ'.repeat(60))].length, 40);
});

test('el nombre solo se publica con permiso y mientras la aportación está aprobada', async () => {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ASSETS: { fetch: async (u) => Response.json(String(u.url || u).includes('index.json') ? [{ id: 'rio-a', r: 'Río', s: 'A' }] : []) } };
  const call = async (handler, base, path, body, admin) => {
    const r = await handler({ request: new Request(`https://t.example/api/${base}${path ? `/${path}` : ''}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(admin ? { authorization: 'Bearer fixture' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, params: { path: path ? path.split('?')[0].split('/') : [] }, waitUntil() {} });
    return { status: r.status, j: await r.json() };
  };
  const c = (path, body, admin) => call(community, 'community', path, body, admin);
  const credits = async () => (await c('credits/rio-a')).j.credits;
  const cid = 'fixture-author-123456789';
  assert.deepEqual(await credits(), []);
  assert.equal((await c('correction', { sid: 'rio-a', text: 'El puente está más abajo', cid, credit: 'José' })).status, 200);
  assert.equal((await c('correction', { sid: 'rio-a', text: 'Otra cosa sin nombre', cid })).status, 200);
  assert.equal((await c('descent', { sid: 'rio-a', date: '2024-05-01', cid, credit: 'Jose' })).status, 200);
  const e = await call(propuestas, 'propuestas', '', { kind: 'edit', sid: 'rio-a', fields: { description: 'Texto mejorado' }, orig: {}, contact: { name: 'Nombre privado', email: '' }, credit: 'Marta' });
  assert.equal(e.status, 200, JSON.stringify(e.j));
  assert.deepEqual(await credits(), [], 'nada sin aprobar');

  const a = (await c('admin', null, true)).j;
  assert.equal(a.descents[0].credit, 'Jose');
  for (const x of a.corrections) await c(`admin/correction/${x.id}`, { status: 'done' }, true);
  await c(`admin/descent/${a.descents[0].id}`, { status: 'ok' }, true);
  assert.equal((await call(propuestas, 'propuestas', `${e.j.id}/status`, { status: 'imported', sid: 'rio-a' }, true)).status, 200);
  assert.deepEqual(await credits(), [{ name: 'José', kinds: ['correction', 'descent'] }, { name: 'Marta', kinds: ['proposal'] }]);

  assert.notEqual((await c(`admin/credit/proposal/${e.j.id}`, { credit: '' })).status, 200, 'sin clave no se cambia');
  assert.equal((await c(`admin/credit/proposal/${e.j.id}`, { credit: '' }, true)).status, 200, 'se puede quitar');
  await c(`admin/descent/${a.descents[0].id}`, { status: 'rejected', note: 'Ya estaba en la guía.' }, true);
  assert.deepEqual(await credits(), [{ name: 'José', kinds: ['correction'] }]);
  assert.equal((await c(`mine?cid=${cid}`)).j.descents[0].note, 'Ya estaba en la guía.');
  await c(`admin/descent/${a.descents[0].id}`, { status: 'open' }, true);
  assert.equal((await c(`mine?cid=${cid}`)).j.descents[0].note, null);
});
