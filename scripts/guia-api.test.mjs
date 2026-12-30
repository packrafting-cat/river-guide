import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { causa, pedir } from './guia-api.mjs';
import { enviar } from './enviar-programados.mjs';
import { recoger } from './recoger-caudales.mjs';
import { refreshTrackAudit } from './audit.mjs';

const json = (d, status = 200) => () => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
const html = (status) => () => new Response('<!doctype html>', { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
/** Contesta con lo de la lista, en orden; lo último se repite. */
const falso = (...rs) => { const f = async (url, o) => { f.n++; f.urls.push(`${o.method || 'GET'} ${new URL(url).pathname}`); return (rs.length > 1 ? rs.shift() : rs[0])(); }; f.n = 0; f.urls = []; return f; };
const rapido = { espera: 0, pausa: 0 };

test('con el cupo agotado se dice la causa: portada con 200, 405 sin API y 500 de D1', () => {
  assert.match(causa(200, 'text/html'), /límite diario de peticiones/);
  assert.match(causa(405, 'text/html'), /límite diario de peticiones/);
  assert.match(causa(500, 'application/json', '{"error":"D1_ERROR: Your account has exceeded D1\'s free tier daily row read limit."}'), /base de datos/);
  assert.equal(causa(500, 'text/html'), 'HTTP 500'); assert.equal(causa(403, 'application/json'), 'HTTP 403'); assert.equal(causa(200, 'application/json'), '');
});
test('lo pasajero se reintenta; el cupo agotado, no', async () => {
  const f = falso(html(500), json({ ok: 1 })); assert.deepEqual(await pedir('https://g/x', { fetch: f, espera: 0 }), { ok: 1 }); assert.equal(f.n, 2);
  const g = falso(html(405)); await assert.rejects(pedir('https://g/x', { fetch: g, espera: 0 }), /límite diario/); assert.equal(g.n, 1);
  const h = falso(html(500)); await assert.rejects(pedir('https://g/x', { fetch: h, espera: 0 }), /HTTP 500/); assert.equal(h.n, 3);
});
test('mensajes programados: sigue mientras quede algo y falla si la guía no contesta', async () => {
  const f = falso(json({ pending: true }), json({ pending: true }), json({ pending: false })); await enviar('https://g', { fetch: f, ...rapido });
  assert.deepEqual(f.urls, Array(3).fill('POST /api/mensajes/enviar'));
  await assert.rejects(enviar('https://g', { fetch: falso(html(405)), ...rapido }), /límite diario/);
});
test('caudales: acaba cuando no queda ninguna, aguanta un fallo suelto y se para tras tres seguidos', async () => {
  const st = json({ stations: [{ key: 'a', name: 'A', adapter: true, error: null, last: {} }] });
  const f = falso(json({}), json({}), html(500), json({ pending: 8 }), json({ pending: 0 }), st); await recoger('https://g', { fetch: f, ...rapido }); assert.equal(f.n, 6);
  const g = falso(html(500)); await assert.rejects(recoger('https://g', { fetch: g, ...rapido }), /HTTP 500/); assert.equal(g.n, 5);
  const h = falso(html(200)); await assert.rejects(recoger('https://g', { fetch: h, ...rapido }), /límite diario/); assert.equal(h.n, 5);
});
test('auditoría: un trazado calculado sin leer la hoja deja de salir como pendiente', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'aud-')); await mkdir(path.join(dir, 'tracks'));
  await writeFile(path.join(dir, 'tracks', 'a.json'), '{"source":"osm"}'); await writeFile(path.join(dir, 'tracks', 'b.json'), '{"source":"GPX"}');
  await writeFile(path.join(dir, 'auditoria.json'), JSON.stringify({ counts: { total: 3, track: 1, gps: 1, osm: 0, missing: 2, issues: 4, review: 3 }, missing: [{ id: 'a' }, { id: 'c' }], issues: [], review: [{ id: 'a', kind: 'sinTrazado' }, { id: 'a', kind: 'pendiente' }, { id: 'c', kind: 'sinFin' }] }) + '\n');
  const s = [{ id: 'a', track: {} }, { id: 'b', track: {} }, { id: 'c' }];
  assert.equal(await refreshTrackAudit(s, { dataDir: dir }), true);
  const a = JSON.parse(await readFile(path.join(dir, 'auditoria.json'), 'utf8'));
  assert.deepEqual(a.counts, { total: 3, track: 2, gps: 1, osm: 1, missing: 1, issues: 4, review: 2 }); assert.deepEqual(a.missing, [{ id: 'c' }]);
  assert.equal(await refreshTrackAudit(s, { dataDir: dir }), false);
});
