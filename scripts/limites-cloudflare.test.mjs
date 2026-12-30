// Lo que evita agotar los límites diarios del plan gratuito de Cloudflare (peticiones a functions/ y filas leídas de la D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequest } from '../functions/api/flow/[[path]].js';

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
