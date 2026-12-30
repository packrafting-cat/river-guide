/** El autor siempre puede editar su ruta, también aprobada, y lo que cambia se vuelve a revisar. Functions reales y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as propuestas } from '../functions/api/propuestas/[[path]].js';
import { onRequest as gpx } from '../functions/api/gpx/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', sql = new DatabaseSync(':memory:');
const make = (q, args = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; } });
const db = { prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
// Ninguna ficha publicada: así se prueba también lo que está en la hoja sin sincronizar.
const env = { DB: db, ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
const cookie = {};
await ensureAuth(db);
for (const id of ['ana', 'leo']) {
  sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id);
  sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
  cookie[id] = (await openSession(db, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
}
const call = async (fn, path, as, method = 'GET', body, origin = SITE) => {
  const r = await fn({ env, waitUntil() {}, params: { path: path.split('?')[0].split('/').slice(1) }, request: new Request(`${SITE}/api/${path}`, { method, headers: { origin, ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookie[as] } : {}) }, body: body && JSON.stringify(body) }) });
  return { s: r.status, j: await r.json() };
};
const go = (path, ...x) => call(propuestas, `propuestas${path}`, ...x);
const FIELDS = { river: 'Wind', section: 'Travesía', difficulty: 'II', description: 'Primera parte de una travesía por Alaska.' };
const track = '<gpx><trk><trkseg><trkpt lat="68.1" lon="-150.1"/><trkpt lat="68.2" lon="-150.2"/></trkseg></trk></gpx>';
const send = async (as) => (await go('', as, 'POST', { fields: FIELDS, gpx: track })).j;
const status = (id, s, more = {}) => go(`/${id}/status`, 'admin', 'POST', { status: s, ...more });
const read = async (id) => (await go(`/${id}`, 'admin')).j;

test('aprobada: al editarla con su enlace vuelve a revisión y se guarda lo aprobado', async () => {
  const p = await send(null), url = `/${p.id}?key=${p.key}`;
  await go(`/${p.id}`, 'admin', 'PUT', { fields: { privateNotes: 'solo el equipo' } });
  await status(p.id, 'approved');
  assert.deepEqual((await go(url, null, 'PUT', { fields: FIELDS })).j, { ok: true, status: 'approved' }, 'sin cambios no se vuelve a revisar');
  assert.equal((await go(url, null, 'PUT', { fields: { km: '170', description: '' } })).j.status, 'pending');
  assert.equal((await go(url, null, 'PUT', { fields: { km: '180' } })).j.status, 'pending');
  const x = await read(p.id);
  assert.deepEqual([x.status, x.fields.km, x.fields.description, x.orig.km, x.orig.description, x.fields.privateNotes], ['pending', '180', undefined, undefined, FIELDS.description, 'solo el equipo']);
  assert.ok(!JSON.stringify((await go(url)).j).includes('solo el equipo'), 'las notas del equipo no llegan al autor');
  await status(p.id, 'approved');
  assert.deepEqual((await read(p.id)).orig, {}, 'aprobados los cambios, no queda nada que comparar');
});
test('con su cuenta y sin clave: solo la suya', async () => {
  const p = await send('ana');
  await status(p.id, 'approved');
  assert.deepEqual((await go('/mias', 'ana')).j.proposals.map((x) => [x.id, x.river]), [[p.id, 'Wind']]);
  assert.deepEqual([(await go('/mias', 'leo')).j.proposals, (await go('/mias', null)).j.proposals], [[], []]);
  for (const as of ['leo', null]) assert.deepEqual([(await go(`/${p.id}`, as)).s, (await go(`/${p.id}`, as, 'PUT', { fields: { km: '1' } })).s], [401, 401]);
  assert.equal((await go(`/${p.id}`, 'ana', 'PUT', { fields: { km: '1' } }, 'https://otra.example')).s, 401, 'desde otra web no vale');
  assert.equal((await go(`/${p.id}`, 'ana', 'PUT', { fields: { km: '9' } })).j.status, 'pending');
  assert.deepEqual([(await call(gpx, `gpx/p${p.id}.json`, 'ana')).s, (await call(gpx, `gpx/p${p.id}.json`, 'leo')).s], [200, 404], 'el GPX pendiente solo lo ve su autor');
});
test('el equipo no pisa ni aprueba sin ver lo que el autor cambia mientras tanto', async () => {
  const p = await send(null);
  await status(p.id, 'approved');
  const { updated } = await read(p.id);
  await new Promise((r) => setTimeout(r, 5));
  await go(`/${p.id}?key=${p.key}`, null, 'PUT', { fields: { km: '12' } });
  assert.deepEqual([(await go(`/${p.id}`, 'admin', 'PUT', { fields: { km: '1' }, updated })).s, (await status(p.id, 'imported', { updated })).s], [409, 409]);
  assert.equal((await read(p.id)).fields.km, '12');
});
test('en la hoja sin sincronizar entra como mejora; descartada, no se cambia', async () => {
  const p = await send(null), url = `/${p.id}?key=${p.key}`;
  const better = (sid) => go('', null, 'POST', { kind: 'edit', sid, fields: { km: '12' }, orig: { km: '9' } });
  assert.equal((await better('wind-travesia')).s, 404);
  await status(p.id, 'imported', { sid: 'wind-travesia', ours: true });
  assert.equal((await go(url, null, 'PUT', { fields: { km: '12' } })).s, 409);
  const e = await better('wind-travesia');
  assert.equal(e.s, 200);
  assert.deepEqual([(await read(e.j.id)).kind, (await read(p.id)).status], ['edit', 'imported']);
  const q = await send(null); await status(q.id, 'rejected');
  assert.equal((await go(`/${q.id}?key=${q.key}`, null, 'PUT', { fields: { km: '1' } })).s, 409);
});
