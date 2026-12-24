// Escrituras del caudal en la base de datos: solo lo nuevo, con tope diario, y la ficha funciona aunque no se pueda guardar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/flow/[[path]].js';
import { readPoints, savePoints, thin } from '../functions/_lib/flow-store.js';
import { flowNow } from '../functions/_lib/flow-alerts.js';

const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const LIST = [{ src: 'hubeau', id: 'A1', name: 'Propia', url: 'https://x/a', tramos: ['t1'] }, { src: 'hubeau', id: 'B1', name: 'Referencia', url: 'https://x/b', tramos: [], referenceTramos: ['rm-1'], lazy: true }];

function world(t, start = Date.UTC(2026, 11, 24, 8)) {
  const sql = new DatabaseSync(':memory:'), w = { now: start, blocked: false, asked: 0, writes: [], sql };
  const run = (q, a) => {
    if (w.blocked && !/^\s*CREATE/.test(q)) throw new Error("D1_ERROR: Your account has exceeded D1's free tier daily row write limit.");
    const n = Number(sql.prepare(q).run(...a).changes);
    if (/^\s*(INSERT|DELETE|UPDATE)/.test(q)) w.writes.push([q, n]);
    return { meta: { changes: n, rows_written: /^\s*CREATE/.test(q) ? 0 : n } };
  };
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => run(q, a), all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const env = { DB: { prepare: (q) => st(q), batch: async (l) => { const out = []; for (const x of l) out.push(await x.run()); return out; } }, ASSETS: { fetch: async (u) => Response.json(String(u).includes('flow-alerts') ? [] : LIST) } };
  w.env = env;
  t.mock.method(Date, 'now', () => w.now);
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (u) => {
    w.asked++;
    const url = new URL(u), k = url.searchParams.get('grandeur_hydro') === 'Q' ? 1000 : 500, from = Date.parse(url.searchParams.get('date_debut_obs')), data = [];
    for (let x = Math.ceil(from / (5 * MIN)) * 5 * MIN; x <= w.now - 10 * MIN; x += 5 * MIN) data.push({ date_obs: new Date(x).toISOString(), resultat_obs: k + (x / (5 * MIN)) % 100 });
    return Response.json({ data });
  });
  w.get = async (path) => {
    const url = new URL(`https://x/api/flow/${path}`);
    const r = await onRequest({ request: new Request(url), env, params: { path: url.pathname.split('/').slice(3) } });
    return { s: r.status, ...(await r.json()) };
  };
  w.points = (key) => readPoints(env.DB, key, 0);
  return w;
}

const DAY1 = Date.UTC(2026, 11, 24);
const count = (w, table) => w.writes.filter(([q]) => q.includes(table) && !/flow_meta/.test(q)).reduce((n, [, c]) => n + c, 0);

test('el alta guarda una semana en pocas filas y cada lectura posterior escribe una', async (t) => {
  const w = world(t);
  assert.equal((await w.get('refresh')).refreshed, 1); // la `lazy` no entra en las tandas
  assert.ok((await w.points('hubeau:A1')).length >= 336);
  assert.ok(count(w, 'flow_') <= 8, `${count(w, 'flow_')} filas`); // días anteriores más la estación
  for (let i = 0; i < 3; i++) {
    w.now += HOUR; w.writes = [];
    await w.get('refresh');
    assert.equal(count(w, 'flow_'), 1);
  }
  assert.equal(w.sql.prepare('SELECT COUNT(*) AS n FROM flow_readings').get().n, 0);
});

test('varios días seguidos: no falta ninguna lectura y cada día queda resumido', async (t) => {
  const w = world(t);
  for (const end = w.now + 5 * DAY; w.now < end; w.now += 50 * MIN) await w.get('refresh');
  const pts = await w.points('hubeau:A1');
  assert.deepEqual(pts, thin(pts));
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i].t - pts[i - 1].t <= 30 * MIN, new Date(pts[i].t).toISOString());
  const d = w.sql.prepare('SELECT * FROM flow_daily WHERE d = ?').get(DAY1 + DAY);
  const day = pts.filter((p) => p.t >= DAY1 + DAY && p.t < DAY1 + 2 * DAY);
  assert.equal(d.n, 48); assert.equal(day.length, 48);
  assert.equal(d.qmax, Math.max(...day.map((p) => p.q)));
  assert.equal(JSON.parse(w.sql.prepare('SELECT buf FROM flow_stations').get().buf)[0][0] * 1000 >= DAY1 + 3 * DAY, true);
});

test('las lecturas del formato anterior se siguen viendo y entran en el resumen de su día', async (t) => {
  const w = world(t);
  await w.get('levels'); // crea las tablas
  const from = DAY1 - 5 * DAY, to = w.now - 10 * MIN;
  for (let x = from; x <= to; x += 30 * MIN) w.sql.prepare("INSERT INTO flow_readings VALUES ('hubeau:A1', ?, 7, 0.7)").run(x);
  w.sql.prepare("INSERT INTO flow_stations (key, src, sid, fetched, last_t, last_q, last_h, n_ok) VALUES ('hubeau:A1', 'hubeau', 'A1', ?, ?, 7, 0.7, 1)").run(w.now - HOUR, to);
  assert.equal((await w.get('levels')).tramos.t1.v, 7);
  const x = await w.get('hubeau/A1?days=30');
  assert.ok(x.series.some((p) => p[0] < DAY1 - 4 * DAY)); assert.equal(x.since, from);
  for (const end = w.now + 3 * DAY; w.now < end; w.now += 50 * MIN) await w.get('refresh');
  const d = w.sql.prepare('SELECT * FROM flow_daily WHERE d = ?').get(DAY1);
  assert.ok(d.n >= 48, `${d.n}`); assert.equal(d.qmax, 7); assert.ok(d.qmin < 2 && d.pts); // las antiguas (7) y las nuevas (1,0…)
  const all = await w.get('hubeau/A1?days=all');
  assert.ok(all.series.length >= 8);
});

test('una lectura sin caudal no borra el caudal guardado, y un valor corregido sí se guarda', async (t) => {
  const w = world(t);
  await w.get('refresh');
  const last = (await w.points('hubeau:A1')).at(-1).t, at = new Date(last).toISOString();
  globalThis.fetch.mock.mockImplementation(async (u) => Response.json({ data: String(u).includes('hydro=Q') ? [] : [{ date_obs: at, resultat_obs: 2500 }] }));
  w.now += 30 * MIN;
  await w.get('refresh');
  const r = (await w.points('hubeau:A1')).at(-1);
  assert.equal(r.t, last); assert.ok(r.q > 0); assert.equal(r.h, 2.5);
});

test('caudal con retraso respecto al nivel (SEPA): cada magnitud conserva su última lectura', async (t) => {
  const w = world(t), key = 'hubeau:A1', row = () => w.sql.prepare('SELECT * FROM flow_stations WHERE key = ?').get(key);
  await w.get('levels');
  const save = (points) => savePoints(w.env.DB, { key, src: 'hubeau', sid: 'A1', points, meta: null, row: row(), now: w.now });
  await save([{ t: w.now - 60 * MIN, q: 5, h: 1 }]);
  await save([{ t: w.now - 5 * MIN, q: null, h: 1.2 }]);
  const x = await w.get('hubeau/A1?days=1');
  assert.deepEqual([x.last.q, x.last.tq, x.last.h, x.last.th], [5, w.now - 60 * MIN, 1.2, w.now - 5 * MIN]);
  assert.equal((await flowNow(w.env.DB, { ASSETS: { fetch: async () => Response.json([{ id: 't1', stations: [key], ranges: [{ src: 'x', on: 'q', min: 1, max: 9 }] }]) } }, new Request('https://x/'), 't1')).value, 5);
});

test('una estación `lazy` enseña y guarda la semana entera en pocas filas', async (t) => {
  const w = world(t);
  const x = await w.get('hubeau/B1?days=7');
  assert.equal(x.s, 200); assert.ok(x.series.length >= 336, `${x.series.length} puntos`);
  assert.ok(count(w, 'flow_') <= 8, `${count(w, 'flow_')} filas`);
});

test('al llegar al tope del día se deja de guardar, la ficha sigue y al día siguiente se reanuda', async (t) => {
  const w = world(t);
  await w.get('refresh');
  w.sql.prepare("UPDATE flow_meta SET v = '40000' WHERE k = 'filas:2026-12-24'").run();
  w.now += HOUR;
  const before = (await w.points('hubeau:A1')).length, r = await w.get('refresh');
  assert.equal(r.refreshed, 0); assert.equal(r.pending, 0); assert.ok(r.paused);
  const x = await w.get('hubeau/A1?days=1');
  assert.equal(x.s, 200); assert.equal(x.last.t, w.now - 10 * MIN); assert.equal((await w.points('hubeau:A1')).length, before);
  w.now += DAY;
  assert.equal((await w.get('refresh')).refreshed, 1); assert.ok((await w.points('hubeau:A1')).length > before);
});

test('si la base de datos no deja escribir, la ficha enseña el caudal de la fuente', async (t) => {
  const w = world(t);
  await w.get('refresh');
  w.now += HOUR; w.blocked = true;
  for (const days of [1, 30, 'all']) {
    const x = await w.get(`hubeau/A1?days=${days}`);
    assert.equal(x.s, 200); assert.equal(x.last.t, w.now - 10 * MIN); assert.ok(x.trend.q);
  }
  assert.equal((await w.get('hubeau/B1?days=1')).s, 200); // nunca leída
  assert.equal((await w.get('refresh')).s, 500); // el recolector sí tiene que fallar a la vista
});

test('las `lazy` de RiverMap: solo con «importados», cada 3 h, y salen como orientativas sin contar como atrasadas', async (t) => {
  const w = world(t);
  assert.equal((await w.get('refresh')).stations, 1);
  assert.equal((await w.get('levels')).late, 0);
  w.now += 5 * MIN;
  const r = await w.get('refresh?importados=1');
  assert.deepEqual(r.done.map((x) => x.station), ['hubeau:B1']);
  const x = await w.get('levels');
  assert.equal(x.tramos['rm-1'].l, 'reference'); assert.ok(x.tramos['rm-1'].v > 0); assert.equal(x.tramos['rm-1'].stale, false);
  w.now += HOUR;
  assert.deepEqual((await w.get('refresh?importados=1')).done.map((y) => y.station), ['hubeau:A1']); // la otra aún vale
  w.now += 2 * HOUR; w.writes = [];
  assert.deepEqual((await w.get('refresh?importados=1')).done.map((y) => y.station), ['hubeau:A1', 'hubeau:B1']); // primero las de la hoja
  assert.equal(count(w, 'flow_'), 2);
});
