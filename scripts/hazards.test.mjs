import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/community/[[path]].js';
import { normalizeHazard } from '../functions/_lib/hazards.js';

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
const today = new Date().toISOString().slice(0, 10);
const base = { kind: 'tree', place: 'Después del puente', day: today };

test('normalizeHazard: datos mínimos, fechas y nada de enlaces ni contactos', () => {
  assert.equal(normalizeHazard(base).error, undefined);
  assert.equal(normalizeHazard({ ...base, text: 'Km 4.5, 200 m antes. Porteo por la derecha' }).error, undefined);
  for (const x of [{ kind: 'x' }, { place: '' }, { kind: 'other' }, { day: '' }, { day: '2026-02-31' }, { day: '2999-01-01' }, { day: '2001-01-01' },
    { text: 'mira https://x.es' }, { place: 'www.x.com' }, { text: 'compra en tienda.com' }, { text: 'llama al 600 123 456' }, { place: 'a@b.es' }]) assert.ok(normalizeHazard({ ...base, ...x }).error, JSON.stringify(x));
});

test('sin cuenta no se ve hasta que el equipo lo mira; después lo confirma, retira o cierra', async () => {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ASSETS: { fetch: async () => Response.json([{ id: 'rio-a', r: 'Río', s: 'A' }]) } };
  const c = async (path, body, admin) => {
    const r = await onRequest({ request: new Request(`https://t.example/api/community/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(admin ? { authorization: 'Bearer fixture' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, params: { path: path.split('?')[0].split('/') }, waitUntil() {} });
    return { status: r.status, j: await r.json() };
  };
  const cid = 'fixture-author-123456789', send = (o = {}) => c('hazard', { sid: 'rio-a', cid, ...base, credit: 'Ana', ...o });
  const pub = async () => (await c('hazards/rio-a')).j.hazards;
  assert.deepEqual((await send()).j, { ok: true, pending: true });
  assert.deepEqual(await pub(), [], 'sin cuenta espera a la revisión');
  const first = (await c('admin', null, true)).j.hazards[0];
  assert.deepEqual([first.status, first.anon], ['rev', 1]);
  await c(`admin/hazard/${first.id}`, { status: 'open' }, true);
  assert.deepEqual(await pub(), [{ kind: 'tree', place: 'Después del puente', text: '', day: today, confirmed: false }]);
  assert.deepEqual((await c('credits/rio-a')).j.credits, [], 'sin confirmar no hay agradecimiento');
  await send();
  assert.equal((await pub()).length, 1, 'el mismo aviso no se repite');
  assert.equal((await send({ sid: 'no-existe' })).status, 400);
  assert.equal((await send({ cid: '' })).status, 400);
  await send({ web: 'robot', place: 'robot en el río' });
  assert.equal((await pub()).length, 1, 'los robots no publican');

  const id = (await c('admin', null, true)).j.hazards[0].id;
  assert.equal((await c(`admin/hazard/${id}`, { status: 'ok' })).status, 401);
  assert.equal((await c(`admin/hazard/${id}`, { status: 'x' }, true)).status, 400);
  await c(`admin/hazard/${id}`, { status: 'ok' }, true);
  assert.equal((await pub())[0].confirmed, true);
  assert.deepEqual((await c('credits/rio-a')).j.credits, [{ name: 'Ana', kinds: ['hazard'] }]);
  await c(`admin/hazard/${id}`, { status: 'gone' }, true);
  assert.deepEqual(await pub(), []);
  assert.equal((await c('credits/rio-a')).j.credits.length, 1, 'el agradecimiento sigue');
  await c(`admin/hazard/${id}`, { status: 'rejected', note: 'Es de otro tramo' }, true);
  assert.deepEqual((await c('credits/rio-a')).j.credits, []);
  assert.equal((await c(`mine?cid=${cid}`)).j.hazards[0].note, 'Es de otro tramo');

  for (let i = 0; i < 4; i++) assert.equal((await send({ place: `Punto ${i}` })).status, 200);
  assert.equal((await send({ place: 'Punto 9' })).status, 429, 'cinco al día');
});
