// Lo que evita agotar los límites diarios del plan gratuito de Cloudflare (peticiones a functions/ y filas leídas de la D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/flow/[[path]].js';
import { onRequest as stats } from '../functions/api/stats/[[path]].js';

import { leerRutas } from './gasto-functions.mjs';
import { agentOf, note, routeOf } from '../functions/_lib/uso.js';

const pub = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

/** ¿Puede entrar un robot? Reglas de Google: gana la más larga y, si empatan, Allow. */
function allows(txt, agent, url) {
  const groups = []; let g = null, open = false;
  for (const line of txt.split('\n')) {
    const m = line.match(/^([\w-]+):\s*(.*)$/); if (!m) continue;
    const k = m[1].toLowerCase();
    if (k === 'user-agent') { if (!open) groups.push(g = { ua: [], rules: [] }); g.ua.push(m[2].toLowerCase()); open = true; }
    else { open = false; if (k === 'allow' || k === 'disallow') g.rules.push([k, m[2]]); }
  }
  const pick = groups.filter((x) => x.ua.includes(agent.toLowerCase())), rules = (pick.length ? pick : groups.filter((x) => x.ua.includes('*'))).flatMap((x) => x.rules);
  const hit = rules.filter(([, p]) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}`).test(url)).sort((a, b) => b[1].length - a[1].length || (a[0] === 'allow' ? -1 : 1))[0];
  return hit?.[0] !== 'disallow';
}

test('robots.txt: las páginas sí; la API y las direcciones con «?», no', () => {
  const t = pub('robots.txt');
  for (const u of ['/', '/en/', '/rios/tara/', '/en/rios/tara/', '/b/map-AAAA.js', '/js/i18n-runtime.js?v=2', '/data/index.json', '/i18n/en.json']) assert.ok(allows(t, 'Googlebot', u), u);
  for (const u of ['/api/flow/levels', '/?t=tara', '/en/?t=tara', '/pl/calendario/?dia=2026-01-01', '/admin/']) assert.ok(!allows(t, 'Googlebot', u), u);
  assert.ok(allows(t, 'Twitterbot', '/quedadas/?q=3'), 'la vista previa de una quedada compartida');
});

test('_redirects: sin functions/, una página traducida enseña la misma en castellano; los enlaces antiguos van antes', () => {
  const l = pub('_redirects').trim().split('\n'), langs = ['ca', 'en', 'fr', 'it', 'pl'].map((x) => `/${x}/* /:splat 200`);
  assert.deepEqual(l.slice(-5), langs);
  const sync = readFileSync(new URL('./sync-sheet.mjs', import.meta.url), 'utf8');
  assert.ok(sync.includes('/${l}/* /:splat 200') && sync.includes("+ langs;"), 'la sincronización reescribe el archivo: tiene que ponerlas también');
});

test('/api/flow/levels: muchas visitas leen las estaciones una sola vez', async () => {
  const kept = new Map(), before = globalThis.caches; let scans = 0;
  globalThis.caches = { default: { match: async (k) => kept.get(k)?.clone(), put: async (k, r) => { kept.set(k, r); } } };
  const st = (q) => ({ bind: () => st(q), run: async () => ({ results: [] }), first: async () => null, all: async () => { if (/FROM flow_stations/.test(q)) scans++; return { results: [] }; } });
  const env = { DB: { prepare: st, batch: async () => [] }, ASSETS: { fetch: async () => Response.json([]) } };
  const ask = (q = '') => onRequest({ request: new Request(`https://x/api/flow/levels${q}`), env, params: { path: ['levels'] } });
  try {
    for (let i = 0; i < 5; i++) assert.ok((await (await ask()).json()).tramos);
    assert.equal(scans, 1);
    await ask('?rm=1'); assert.equal(scans, 2, 'con ?rm= se lee de nuevo');
    await ask(); assert.equal(scans, 2);
    assert.match([...kept.values()][0].headers.get('cache-control'), /max-age=120/);
  } finally { if (before) globalThis.caches = before; else delete globalThis.caches; }
});

test('/api/uso: agrupa rutas y robots, y apunta solo una muestra', () => {
  for (const [u, r] of [['/en/rios/tara/x/', '/en/rios/'], ['/pl/?t=tara', '/pl/?t'], ['/api/flow/levels', '/api/flow/levels'], ['/api/flow/hubeau/X1', '/api/flow/…'], ['/api/community/tramo/tara', '/api/community/tramo'], ['/api/mensajes', '/api/mensajes'], ['/fr', '/fr/']]) assert.equal(routeOf(`https://x${u}`), r);
  assert.equal(agentOf('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), 'Googlebot');
  assert.equal(agentOf('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; meta-externalagent/1.1) Chrome/130 Safari/537.36'), 'meta-externalagent');
  assert.equal(agentOf('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile Safari/604.1'), 'navegador');
  assert.equal(agentOf('python-requests/2.32'), 'python-requests');
  let n = 0; const ctx = { request: new Request('https://x/api/mensajes'), env: { DB: { prepare: () => ({ run: async () => {}, bind: () => ({ run: async () => {} }) }) } }, waitUntil: () => { n++; } };
  note(ctx, () => 0.5); assert.equal(n, 0); note(ctx, () => 0.01); assert.equal(n, 1);
  note({ ...ctx, env: {} }, () => 0); assert.equal(n, 1, 'sin base de datos no apunta');
});

test('_routes.json: todo functions/ sigue atendido, menos «editar» y «quedadas» en otros idiomas, que se traducen en el navegador', async () => {
  const { include, exclude } = JSON.parse(pub('_routes.json')), re = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  assert.ok(include.length + exclude.length <= 100);
  const served = (u) => include.some((p) => re(p).test(u)) && !exclude.some((p) => re(p).test(u)), files = await leerRutas();
  const { readdirSync } = await import('node:fs');
  const urls = readdirSync(new URL('../functions/', import.meta.url), { recursive: true }).map(String).filter((f) => f.endsWith('.js') && !f.startsWith('_') && !f.includes('_middleware'))
    .map((f) => `/${f.slice(0, -3).replace(/\[\[.+\]\]$/, 'x').replace(/\[.+\]$/, 'x').replace(/(^|\/)index$/, '$1')}`);
  for (const u of [...urls, '/', '/rios/tara/', '/b/x.js', '/data/index.json', '/editar/', '/en/', '/fr/rios/tara/', '/quedadas/']) assert.equal(served(u), files(u), u);
  for (const u of ['/mcp', '/.well-known/oauth-authorization-server', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) assert.ok(served(u), `conector de Claude: ${u}`);
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) for (const p of ['editar', 'quedadas']) assert.ok(!served(`/${l}/${p}/`), `/${l}/${p}/`);
  for (const p of ['editar', 'quedadas']) assert.match(pub(`${p}/index.html`), /window\.RG_LANG=m\[1\][\s\S]*i18n-runtime\.js[\s\S]*<\/head>/);
});

test('/api/flow/refresh: repasa la tabla de estaciones una vez cada 15 minutos, no en cada tanda', async (t) => {
  const sql = new DatabaseSync(':memory:'); let scans = 0, now = Date.now() + 864e5; const asked = [];
  const list = Array.from({ length: 20 }, (_, i) => ({ src: 'hubeau', id: `Q${i}`, name: `Q${i}`, url: 'https://x', tramos: [`t${i}`] }));
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => { sql.prepare(q).run(...a); return { meta: { rows_written: 1 } }; }, first: async () => sql.prepare(q).get(...a) || null, all: async () => { if (/^SELECT key, fetched FROM flow_stations$/.test(q)) scans++; return { results: sql.prepare(q).all(...a) }; } });
  const env = { DB: { prepare: (q) => st(q), batch: async (l) => { const out = []; for (const x of l) out.push(await x.run()); return out; } }, ASSETS: { fetch: async () => Response.json(list) } };
  t.mock.method(Date, 'now', () => now); t.mock.method(globalThis, 'fetch', async (u) => { asked.push(new URL(u).searchParams.get('code_entite')); return Response.json({ data: [] }); });
  const go = async (path = 'refresh') => { const u = new URL(`https://x/api/flow/${path}`); return (await onRequest({ request: new Request(u), env, params: { path: u.pathname.split('/').slice(3) } })).json(); };

  const a = await go(); assert.deepEqual([a.refreshed, a.pending], [8, 12]);
  now += 3 * 6e4; const b = await go(); assert.deepEqual([b.refreshed, b.pending], [8, 4]);
  now += 3 * 6e4; const c = await go(); assert.deepEqual([c.refreshed, c.pending], [4, 0]);
  assert.equal(new Set([a, b, c].flatMap((r) => r.done.map((x) => x.station))).size, 20, 'todas, sin repetir ninguna');
  now += 3 * 6e4; assert.equal((await go()).refreshed, 0); assert.equal(scans, 1);
  now += 12 * 6e4; const d = await go(); assert.equal(scans, 2); assert.equal(d.refreshed, 8, 'a los 20 minutos vuelven a tocar las primeras');
  assert.deepEqual(d.done.map((x) => x.station).sort(), a.done.map((x) => x.station).sort());
  // Una ficha abierta mientras espera en la cola ya la ha puesto al día: no se pide dos veces.
  now += 3 * 6e4; const due = JSON.parse(sql.prepare("SELECT v FROM flow_meta WHERE k = 'cola'").get().v).keys[0][0];
  sql.prepare('UPDATE flow_stations SET fetched = ? WHERE key = ?').run(now, due);
  assert.ok(!(await go()).done.some((x) => x.station === due));
});

test('hit.js: una ficha cuenta al tocar, desplazar o usar el teclado, no al abrirse', async () => {
  const code = pub('js/hit.js').replace(/import .*\n/, "const openedFrom = () => 'fuera', origin = 'google', send = (p, d) => globalThis.__sent.push(d);\n");
  const on = new Map(), kept = new Map(), before = { a: globalThis.addEventListener, r: globalThis.removeEventListener, s: Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage') };
  globalThis.__sent = []; globalThis.addEventListener = (t, f) => on.set(t, f); globalThis.removeEventListener = (t) => on.delete(t);
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } });
  try {
    const { hit } = await import(`data:text/javascript,${encodeURIComponent(code)}`), sent = globalThis.__sent;
    hit('tara', 'ficha'); hit('tara', 'ficha'); assert.equal(sent.length, 0);
    on.get('wheel')({ isTrusted: false }); assert.equal(sent.length, 0, 'un gesto simulado por código no vale');
    on.get('wheel')({ isTrusted: true }); assert.deepEqual(sent, [{ id: 'tara', via: 'ficha', from: 'fuera', src: 'google' }]); assert.equal(on.size, 0);
    hit('ter', 'mapa'); hit('ter', 'mapa'); assert.equal(sent.length, 2, 'después, al momento y una vez');
  } finally {
    globalThis.addEventListener = before.a; globalThis.removeEventListener = before.r; delete globalThis.__sent;
    if (before.s) Object.defineProperty(globalThis, 'sessionStorage', before.s); else delete globalThis.sessionStorage;
  }
});

test('limpieza del robot: las fichas del 29 al 31/12 pasan a tablas aparte, una sola vez', async () => {
  const sql = new DatabaseSync(':memory:'), make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => { sql.prepare(q).run(...a); return {}; } });
  sql.exec("CREATE TABLE tramo_views (day TEXT, id TEXT, via TEXT, n INTEGER, PRIMARY KEY (day, id, via)); INSERT INTO tramo_views VALUES ('2026-12-28','a','mapa',3),('2026-12-29','a','mapa',900),('2026-12-31','b','ficha',7); CREATE TABLE tramo_sources (day TEXT, id TEXT, how TEXT, src TEXT, n INTEGER, PRIMARY KEY (day, id, how, src)); INSERT INTO tramo_sources VALUES ('2026-12-28','a','mapa','google',3),('2026-12-30','a','fuera','directo',900)");
  const world = () => ({ DB: { prepare: (q) => make(q), batch: async (l) => { for (const x of l) await x.run(); } } });
  const go = (env) => stats({ env, params: { path: ['hit'] }, request: new Request('https://x/api/stats/hit', { method: 'POST', body: JSON.stringify({ id: 'c', via: 'mapa' }), headers: { 'user-agent': 'Mozilla/5.0' } }) });
  const n = (t) => sql.prepare(`SELECT COALESCE(SUM(n), 0) AS n FROM ${t} WHERE id != 'c'`).get().n;
  await go(world());
  assert.deepEqual(['tramo_views', 'tramo_views_robot', 'tramo_sources', 'tramo_sources_robot'].map(n), [3, 907, 3, 900]);
  sql.exec("INSERT INTO tramo_views VALUES ('2026-12-31','d','mapa',5)");
  await go(world()); assert.equal(n('tramo_views'), 8, 'lo que se cuenta después se queda');
});
