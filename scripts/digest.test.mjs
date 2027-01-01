import { ensureMeets } from '../functions/_lib/quedadas.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { digestMessage, pendingWork, sendDigest } from '../functions/_lib/digest.js';
import { onRequest as push } from '../functions/api/push/[[path]].js';
import { ensureDucks } from '../functions/_lib/ducks.js';
import { ensureGifts } from '../functions/_lib/gifts.js';
import { ensureBuys } from '../functions/_lib/compras.js';
import { ensureFotos } from '../functions/_lib/fotos.js';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as proposals } from '../functions/api/propuestas/[[path]].js';

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v),
    async first() { return sql.prepare(q).get(...args) ?? null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; },
  });
  sql.exec('CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT)'); // schema() solo prepara la primera base de cada proceso
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
const at = (s) => Date.parse(s);
const MORNING = at('2027-01-10T08:30:00Z'); // 9:30 en Madrid
const hazards = (db, ...rows) => { db.sql.exec('CREATE TABLE hazards (status TEXT, created TEXT)'); for (const r of rows) db.sql.prepare('INSERT INTO hazards VALUES (?, ?)').run(...r); };
const outbox = (reply = { sent: 1 }) => { const list = []; return { list, notify: async (_, m) => { list.push(m); return typeof reply === 'function' ? reply(list.length) : reply; } }; };

test('con los avisos de verdad: llega solo a administración, y pedirlo desde fuera no dice qué hay pendiente', async (t) => {
  const db = d1Open(), env = { DB: db }, sent = [];
  const call = async (path, method = 'GET') => (await push({ request: new Request(`https://t.example/api/push/${path}`, { method }), env, params: { path: [path.split('?')[0]] } })).json();
  await call('key');
  db.sql.exec("INSERT INTO subs (endpoint, admin) VALUES ('https://push.example/jefe', 1), ('https://push.example/otra', 0)");
  t.mock.method(globalThis, 'fetch', async (u) => { sent.push(String(u)); return new Response('', { status: 201 }); });
  assert.equal((await sendDigest(db, MORNING)).result, 'enviado');
  assert.deepEqual(sent, ['https://push.example/jefe']);
  const m = await call('latest?endpoint=https://push.example/jefe');
  assert.deepEqual([m.title, m.url], ['📋 1 cosa pendiente de ti', '/admin/revision/']);
  assert.notEqual((await call('latest?endpoint=https://push.example/otra')).title, m.title);
  assert.deepEqual(await call('digest', 'POST'), { ok: true });
});

test('texto: por importancia, con singulares y lo que lleva esperando', () => {
  const now = at('2027-01-10T09:00:00Z');
  const h = { n: 1, one: 'aviso de peligro', many: 'avisos de peligro', oldest: '2027-01-10T01:00:00Z', url: '/a/' }, d = { n: 2, one: 'descenso', many: 'descensos', oldest: '2027-01-01T01:00:00Z', url: '/b/' };
  assert.deepEqual(digestMessage([h], now), { title: '📋 1 cosa pendiente de ti', body: '1 aviso de peligro.', url: '/a/' });
  assert.deepEqual(digestMessage([h, d], now), { title: '📋 3 cosas pendientes de ti', body: '1 aviso de peligro y 2 descensos. La más antigua espera desde hace 9 días.', url: '/a/' });
});

test('una vez al día y en horario de Madrid, en invierno y en verano', async () => {
  const db = d1(), o = outbox();
  hazards(db, ['open', '2027-01-09T10:00:00Z'], ['ok', '2027-01-01T10:00:00Z']);
  const run = async (t) => (await sendDigest(db, at(t), o.notify)).result;
  assert.equal(await run('2027-01-10T06:59:00Z'), 'hora');
  assert.equal(await run('2027-01-10T07:01:00Z'), 'enviado');
  assert.equal(await run('2027-01-10T15:00:00Z'), 'hecho');
  assert.equal(await run('2027-01-10T20:30:00Z'), 'hora');
  assert.equal(await run('2027-07-11T05:59:00Z'), 'hora');
  assert.equal(await run('2027-07-11T06:01:00Z'), 'enviado');
  assert.equal(o.list.length, 2);
  assert.match(o.list[0].body, /^1 aviso de peligro\./);
});

test('sin nada pendiente no se envía, y si falla el envío se vuelve a intentar', async () => {
  const none = outbox();
  assert.equal((await sendDigest(d1(), MORNING, none.notify)).result, 'nada');
  assert.equal(none.list.length, 0);
  const db = d1(); hazards(db, ['open', '2027-01-09T10:00:00Z']);
  const o = outbox((n) => (n === 1 ? { sent: 0, failed: 1 } : { sent: 1 }));
  assert.equal((await sendDigest(db, MORNING, o.notify)).result, 'fallo');
  assert.equal((await sendDigest(db, MORNING, o.notify)).result, 'enviado');
  const bad = d1(); hazards(bad, ['open', '2027-01-09T10:00:00Z']);
  await assert.rejects(sendDigest(bad, MORNING, async () => { throw new Error('x'); }));
  assert.equal((await sendDigest(bad, MORNING, outbox().notify)).result, 'enviado');
  assert.equal((await sendDigest(d1Open(), MORNING, async () => ({ sent: 0 }))).result, 'sin-dispositivos');
});
function d1Open() { const db = d1(); hazards(db, ['open', '2027-01-09T10:00:00Z']); return db; }

test('dos peticiones a la vez: un solo aviso', async () => {
  const db = d1Open(), o = outbox();
  const r = await Promise.all([1, 2, 3].map(() => sendDigest(db, MORNING, o.notify)));
  assert.deepEqual(r.map((x) => x.result).sort(), ['enviado', 'hecho', 'hecho']);
  assert.equal(o.list.length, 1);
});

test('las consultas valen con las tablas reales', async () => {
  const db = d1(), env = { DB: db, ADMIN_TOKEN: 'fixture', ASSETS: { fetch: async () => Response.json([]) } };
  const get = (fn, path) => fn({ request: new Request(`https://t.example/api/${path}`, { headers: { authorization: 'Bearer fixture' } }), env, params: { path: path.split('/').slice(1) } });
  assert.equal((await get(community, 'community/admin')).status, 200);
  assert.equal((await get(proposals, 'propuestas')).status, 200);
  await ensureDucks(db); await ensureGifts(db); await ensureBuys(db); await ensureFotos(db); await ensureMeets(db);
  const tables = new Set(db.sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((x) => x.name));
  const src = readFileSync(new URL('../functions/_lib/digest.js', import.meta.url), 'utf8');
  for (const [, t] of src.matchAll(/table: '(\w+)'/g)) assert.ok(tables.has(t), `falta la tabla ${t}`);
  assert.deepEqual(await pendingWork(db), []);
  db.sql.exec("INSERT INTO duck_outings (uid, sid, day, code, status, created) VALUES ('a', 's', '2027-01-01', 'c', 'open', '2027-01-02T00:00:00Z')");
  assert.deepEqual(await pendingWork(db), [], 'sin nadie que la confirme no se puede aprobar');
  db.sql.exec("INSERT INTO duck_people (outing, uid, created) VALUES (1, 'b', '2027-01-03T00:00:00Z')");
  assert.deepEqual((await pendingWork(db)).map((x) => [x.table, x.n]), [['duck_outings', 1]]);
});
