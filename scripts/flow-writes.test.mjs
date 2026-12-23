// Escrituras del caudal en la base de datos: solo lo nuevo, con tope diario, y la ficha funciona aunque no se pueda guardar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/flow/[[path]].js';

const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const LIST = [{ src: 'hubeau', id: 'A1', name: 'Propia', url: 'https://x/a', tramos: ['t1'] }, { src: 'hubeau', id: 'B1', name: 'Referencia', url: 'https://x/b', tramos: [], lazy: true }];

function world(t, start = Date.UTC(2026, 11, 24, 8)) {
  const sql = new DatabaseSync(':memory:'), w = { now: start, blocked: false, asked: 0, writes: [], sql };
  const run = (q, a) => {
    if (w.blocked && !/^\s*CREATE/.test(q)) throw new Error("D1_ERROR: Your account has exceeded D1's free tier daily row write limit.");
    const n = Number(sql.prepare(q).run(...a).changes);
    if (/^\s*(INSERT|DELETE|UPDATE)/.test(q)) w.writes.push([q, n]);
    return { meta: { changes: n, rows_written: /^\s*CREATE/.test(q) ? 0 : n } };
  };
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => run(q, a), all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const env = { DB: { prepare: (q) => st(q), batch: async (l) => { const out = []; for (const x of l) out.push(await x.run()); return out; } }, ASSETS: { fetch: async () => Response.json(LIST) } };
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
  w.rows = (key) => sql.prepare('SELECT COUNT(*) AS n FROM flow_readings WHERE key = ?').get(key).n;
  return w;
}

test('una lectura posterior solo escribe lo nuevo', async (t) => {
  const w = world(t);
  assert.equal((await w.get('refresh')).refreshed, 1); // la `lazy` no entra en las tandas
  assert.ok(w.rows('hubeau:A1') >= 336);
  w.now += HOUR; w.writes = [];
  await w.get('refresh');
  const readings = w.writes.filter(([q]) => /flow_readings/.test(q) && /INSERT/.test(q)).reduce((n, [, c]) => n + c, 0);
  assert.ok(readings >= 2 && readings <= 3, `${readings} filas`);
});

test('una lectura sin caudal no borra el caudal guardado, y un valor corregido sí se guarda', async (t) => {
  const w = world(t);
  await w.get('refresh');
  const last = w.sql.prepare('SELECT t FROM flow_readings ORDER BY t DESC LIMIT 1').get().t;
  const at = new Date(last).toISOString();
  globalThis.fetch.mock.mockImplementation(async (u) => Response.json({ data: String(u).includes('hydro=Q') ? [] : [{ date_obs: at, resultat_obs: 2500 }] }));
  w.now += 30 * MIN;
  await w.get('refresh');
  const r = w.sql.prepare('SELECT q, h FROM flow_readings WHERE t = ?').get(last);
  assert.ok(r.q > 0); assert.equal(r.h, 2.5);
});

test('una estación `lazy` guarda poco y enseña la semana entera', async (t) => {
  const w = world(t);
  const x = await w.get('hubeau/B1?days=7');
  assert.equal(x.s, 200);
  assert.ok(x.series.length >= 336, `${x.series.length} puntos`);
  assert.ok(w.rows('hubeau:B1') <= 58, `${w.rows('hubeau:B1')} filas`);
});

test('al llegar al tope del día se deja de guardar, la ficha sigue y al día siguiente se reanuda', async (t) => {
  const w = world(t);
  await w.get('refresh');
  w.sql.prepare("UPDATE flow_meta SET v = '40000' WHERE k = 'filas:2026-12-24'").run();
  w.now += HOUR;
  const before = w.rows('hubeau:A1'), r = await w.get('refresh');
  assert.equal(r.refreshed, 0); assert.equal(r.pending, 0); assert.ok(r.paused);
  const x = await w.get('hubeau/A1?days=1');
  assert.equal(x.s, 200); assert.equal(x.last.t, w.now - 10 * MIN); assert.equal(w.rows('hubeau:A1'), before);
  w.now += DAY;
  assert.equal((await w.get('refresh')).refreshed, 1); assert.ok(w.rows('hubeau:A1') > before);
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
