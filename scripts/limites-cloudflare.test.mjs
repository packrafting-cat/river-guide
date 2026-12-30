// Lo que evita agotar los límites diarios del plan gratuito de Cloudflare (peticiones a functions/ y filas leídas de la D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequest } from '../functions/api/flow/[[path]].js';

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
