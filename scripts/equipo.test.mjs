/** Visitas del equipo: se cuentan aparte, no se ven salvo que se pidan y no llegan a Cloudflare. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { isRum, muteRum, readMark, withoutMark } from '../public/js/equipo.js';
import { onRequest } from '../functions/api/stats/[[path]].js';

const HOST = 'https://x.test';
function setup(extra = {}) {
  const sql = new DatabaseSync(':memory:'), make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => { sql.prepare(q).run(...a); return {}; } });
  const env = { DB: { prepare: (q) => make(q) }, ADMIN_TOKEN: 'fixture', ...extra };
  const go = (path, body, h = {}) => onRequest({ env, params: { path: path ? [path] : [] }, request: new Request(`${HOST}/api/stats/${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'user-agent': 'Mozilla/5.0 (iPhone) Mobile', ...h } }) });
  const read = async (q = '') => (await onRequest({ env, params: {}, request: new Request(`${HOST}/api/stats?${q}`, { headers: { authorization: 'Bearer fixture' } }) })).json();
  return { sql, env, go, read };
}
const admin = { authorization: 'Bearer fixture' };

test('lo del equipo va aparte: por la marca del dispositivo o por la sesión', async () => {
  const { go, read } = setup();
  await go('visit', { src: 'google' }); await go('hit', { id: 'a', via: 'mapa', from: 'mapa', src: 'google' });
  await go('visit', { src: 'directo', team: true }); await go('hit', { id: 'a', via: 'mapa', from: 'mapa', src: 'directo', team: true });
  await go('hit', { id: 'b', via: 'ficha', from: 'guia', src: 'directo' }, admin);
  await go('visit', { src: 'directo', team: 'si' }); // solo vale true
  const r = await read();
  assert.equal(r.tramos.total, 1); assert.equal(r.tramos.distinct, 1); assert.deepEqual(r.sources.visits.map((x) => x.src).sort(), ['directo', 'google']);
  assert.equal(r.team.shown, false); assert.equal(r.team.opened, 2); assert.ok(r.team.first);
  const all = await read('team=1');
  assert.equal(all.tramos.total, 3); assert.equal(all.tramos.top[0].total, 2); assert.equal(all.tramos.distinct, 2); assert.equal(all.tramos.daily[0].n, 3);
  assert.equal(all.sources.visits.find((x) => x.src === 'directo').n, 2); assert.equal(all.sources.tramos.length, 3);
});
test('las páginas del equipo no las puede apuntar una visita normal', async () => {
  const { sql, go } = setup();
  assert.equal((await go('page', { path: '/guia/', visit: true })).status, 400);
  assert.equal((await go('page', { path: '<b>', team: true })).status, 400);
  for (const visit of [true, false]) assert.equal((await go('page', { path: '/guia/', visit, team: true })).status, 200);
  assert.deepEqual({ ...sql.prepare('SELECT path, country, device, views, visits FROM team_pages').get() }, { path: '/guia/', country: '', device: 'mobile', views: 2, visits: 1 });
});
test('Cloudflare: sin el equipo se quita /admin/; con el equipo se suma lo suyo; si no admite el filtro, se dice', async () => {
  const real = globalThis.fetch, filters = []; let reject = false;
  globalThis.fetch = async (_, o) => {
    const f = JSON.parse(o.body).variables.f; filters.push(f);
    if (reject && f.requestPath_notlike) return Response.json({ errors: [{ message: 'unknown arg' }] });
    const g = (v) => [{ count: 10, sum: { visits: 4 }, dimensions: { v } }];
    return Response.json({ data: { viewer: { accounts: [{ total: g(''), daily: g('2026-01-01'), pages: g('/guia/'), countries: g('ES'), referers: g(''), devices: g('mobile'), browsers: g('Chrome') }] } } });
  };
  try {
    const { go, read } = setup({ CF_API_TOKEN: 'x', CF_ACCOUNT_ID: 'y' });
    await go('page', { path: '/guia/', visit: true, team: true });
    const r = await read('days=7');
    assert.equal(filters[0].requestPath_notlike, '/admin%'); assert.equal(r.web.totals.visits, 4); assert.equal(r.web.admin, false); assert.equal(r.team.visits, 1);
    const all = await read('days=7&team=1');
    assert.ok(!('requestPath_notlike' in filters.at(-1))); assert.deepEqual(all.web.totals, { views: 11, visits: 5 });
    assert.equal(all.web.pages[0].views, 11); assert.equal(all.web.devices[0].visits, 5); assert.equal(all.web.daily.length, 2);
    reject = true;
    const old = await read('days=7'); assert.equal(old.web.totals.visits, 4); assert.equal(old.web.admin, true);
  } finally { globalThis.fetch = real; }
});
test('la marca se lee del enlace y se quita de la dirección', () => {
  assert.equal(readMark(`${HOST}/?interno=1`), true); assert.equal(readMark(`${HOST}/?interno=0`), false); assert.equal(readMark(`${HOST}/?interno=x`), null);
  assert.equal(withoutMark(`${HOST}/guia/?t=ter&interno=1#x`), '/guia/?t=ter#x');
});
test('se calla solo el medidor de Cloudflare', async () => {
  for (const u of ['/cdn-cgi/rum?', 'https://cloudflareinsights.com/cdn-cgi/rum', new URL(`${HOST}/cdn-cgi/rum`)]) assert.ok(isRum(u), String(u));
  for (const u of ['/api/stats/hit', '/cdn-cgi/rumba', undefined]) assert.ok(!isRum(u), String(u));
  const out = [];
  class X { open(m, u) { this.u = u; } send() { out.push(`xhr ${this.u}`); } }
  const w = { Response, XMLHttpRequest: X, fetch: async (u) => { out.push(`fetch ${u}`); }, navigator: { sendBeacon: (u) => { out.push(`beacon ${u}`); return true; } } };
  muteRum(w);
  for (const u of ['/cdn-cgi/rum?', '/api/x']) { w.navigator.sendBeacon(u); await w.fetch(u); const x = new X(); x.open('POST', u); x.send(); }
  assert.deepEqual(out, ['beacon /api/x', 'fetch /api/x', 'xhr /api/x']);
});
test('«Hoy» empieza a las 00:00 UTC y no incluye lo de ayer', async () => {
  const { sql, go, read } = setup(), today = new Date().toISOString().slice(0, 10);
  await go('hit', { id: 'a', via: 'mapa' });
  sql.prepare("INSERT INTO tramo_views VALUES (?, 'a', 'mapa', 9)").run(new Date(Date.now() - 864e5).toISOString().slice(0, 10));
  const r = await read('days=0');
  assert.equal(r.days, 0); assert.equal(r.since, today); assert.equal(r.tramos.total, 1);
  assert.equal((await read('days=1')).tramos.total, 10); assert.equal((await read()).days, 30);
});
