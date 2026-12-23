import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { normalizeDescent, resolveFlow } from '../functions/_lib/descents.js';
import { dayFlow, compareFlow, localMs, summarize } from '../functions/_lib/flow-day.js';

const now = Date.UTC(2026, 11, 22, 12);
const n = (b) => normalizeDescent(b, now);

test('fecha: día, mes, año o no recordada', () => {
  assert.equal(n({ date: '2026-05-03' }).date, '2026-05-03');
  assert.equal(n({ date: '2024-05' }).date, '2024-05');
  assert.equal(n({ date: '2019' }).date, '2019');
  assert.equal(n({ unknown: true }).date, '');
  for (const date of ['', undefined, '2025-02-30', '2025-13', '1890', 'ayer', '2027', '2027-01', '2026-12-25']) assert.ok(n({ date }).error, String(date));
});
test('compañeros, caudal, notas y enlaces', () => {
  const d = n({ date: '2026-05-03', time: '10:30', companions: ['Ana', 'ana ', 'Pere  Roig'], flow: { on: 'q', v: 12.34567 }, feel: 'ok', notes: 'Una\n\n\n\npresa', albums: 'https://youtu.be/x\nphotos.app.goo.gl/y' });
  assert.deepEqual(d.companions, ['Ana', 'Pere Roig']);
  assert.deepEqual(d.extra, { time: '10:30', feel: 'ok', notes: 'Una\n\npresa', flow: { on: 'q', v: 12.346 } });
  assert.equal(d.albums.length, 2);
  assert.deepEqual(n({ date: '2026-05-03', companions: 'Ana, Pere' }).companions, ['Ana', 'Pere']); // formulario antiguo
  assert.ok(n({ date: '2026-05-03', flow: { on: 'q', v: 'mucho' } }).error);
  assert.ok(n({ date: '2026-05-03', albums: 'javascript:alert(1)' }).error);
  assert.equal(n({ date: '2026', flow: { station: 'hubeau:X' }, time: '10:00' }).extra.flow, undefined);
});
test('porteos, obstáculos, duración y embarcación, todo opcional', () => {
  assert.deepEqual(n({ date: '2026' }).extra, {});
  assert.deepEqual(n({ date: '2026', portage: '', portages: null, hazards: '', minutes: null, craft: [] }).extra, {});
  assert.deepEqual(n({ date: '2026', portage: 'yes', portages: 2, hazards: 'Árbol', minutes: 210, craft: ['kayak', 'packraft', 'x'] }).extra, { portage: 'yes', portages: 2, hazards: 'Árbol', minutes: 210, craft: ['packraft', 'kayak'] });
  assert.deepEqual(n({ date: '2026', portage: 'no', portages: 3, minutes: -5 }).extra, { portage: 'no' });
});
test('día local del río y lectura más cercana', () => {
  assert.equal(localMs('2026-07-01', '00:00', 'Europe/Madrid'), Date.UTC(2026, 5, 30, 22));
  assert.equal(localMs('2026-12-01', '10:30', 'Asia/Kolkata'), Date.UTC(2026, 11, 1, 5));
  const rows = [{ t: 0, q: 10, h: null }, { t: 36e5, q: 20, h: null }];
  assert.deepEqual(summarize(rows).q, { v: 15, min: 10, max: 20 });
  assert.equal(summarize(rows, 35e5).q.v, 20);
  assert.equal(summarize(rows, 1e8).q.v, 15);
});

function setup() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('CREATE TABLE flow_readings (key TEXT, t INTEGER, q REAL, h REAL); CREATE TABLE flow_daily (key TEXT, d INTEGER, q REAL, h REAL, qmin REAL, qmax REAL, hmin REAL, hmax REAL, n INTEGER, pts TEXT); CREATE TABLE flow_stations (key TEXT, buf TEXT)');
  const db = { prepare: (q) => ({ bind: (...a) => ({ all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) ?? null }) }) };
  const files = { '/data/flow-stations.json': [{ src: 'hubeau', id: 'H1', name: 'Allier', tramos: ['a'] }, { src: 'aca', id: 'C/1', name: null, tramos: ['a'] }],
    '/data/sections/a.json': { country: 'Francia', flow: { stations: [{ src: 'aca', id: 'C/1', reference: true, label: 'Ref' }, { src: 'hubeau', id: 'H1' }] } } };
  const env = { ASSETS: { fetch: async (u) => Response.json(files[u.pathname] ?? null, { status: files[u.pathname] ? 200 : 404 }) } };
  return { sql, ctx: { db, env, request: { url: 'https://x.test/' }, sid: 'a' } };
}
test('histórico: propio, de la fuente y comparación', async (t) => {
  const { sql, ctx } = setup(), real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  const urls = [];
  globalThis.fetch = async (u) => { urls.push(String(u)); return Response.json({ data: [{ date_obs_elab: '2024-05-10', resultat_obs_elab: 68353 }] }); };
  sql.prepare('INSERT INTO flow_readings VALUES (?,?,?,?)').run('aca:C/1', Date.UTC(2024, 4, 10, 10), 5, 1);
  const { stations, readings } = await dayFlow({ ...ctx, day: '2024-05-10' });
  assert.equal(stations, 2);
  assert.deepEqual(readings.map((x) => [x.key, x.reference, x.q.v]), [['hubeau:H1', false, 68.353], ['aca:C/1', true, 5]]);
  assert.equal(urls.length, 1); assert.match(urls[0], /date_debut_obs_elab=2024-05-10&date_fin_obs_elab=2024-05-10/);
  assert.equal(compareFlow({ on: 'q', v: 60 }, readings).ok, true);
  assert.equal(compareFlow({ on: 'q', v: 5 }, readings).ok, false); // no se compara con el orientativo
  // El servidor pone el valor del histórico aunque el navegador mande otro.
  const a = await resolveFlow(normalizeDescent({ date: '2024-05-10', flow: { station: 'hubeau:H1', on: 'q', v: 999 } }), ctx);
  assert.equal(a.extra.flow.v, 68.353); assert.equal(a.extra.flow.src, 'hist');
  const b = await resolveFlow(normalizeDescent({ date: '2024-05-10', flow: { on: 'q', v: 5 } }), ctx);
  assert.equal(b.extra.flow.src, 'own'); assert.equal(b.extra.flow.check.ok, false);
  const c = await resolveFlow(normalizeDescent({ date: '2024-05-10', flow: { station: 'hubeau:OTRA', on: 'q' } }), ctx);
  assert.equal(c.extra.flow, undefined);
});
