/**
 * Cuánto gasta una visita del límite diario de Cloudflare (100.000 peticiones a functions/ en el plan gratis).
 * Compila una copia, abre las páginas principales en un navegador, como quien entra por primera vez, y cuenta las peticiones
 * que atendería functions/. Falla si alguna página pasa de su tope (TOPES). Lo pasa .github/workflows/pruebas.yml en cada PR.
 * Si una subida es a propósito, se cambia el tope aquí, para que quede a la vista en el PR.
 * No ve: las repeticiones con datos reales (la API contesta vacío), los robots ni las tareas programadas.
 * En local: npm i --no-save playwright-core && node scripts/gasto-functions.mjs   (CHROME=<ruta> si no hay Google Chrome)
 */
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname;
const FICHA = '/rios/tara/de-hotel-porto-tara-radovan-luka-a-camping-grab/';
export const LIMITE = 100000;
/** Peticiones a functions/ como mucho, en una primera visita que entra por esa página. */
export const TOPES = { '/': 7, [FICHA]: 14, '/guia/': 5, '/rios/': 5, '/en/': 8, [`/en${FICHA}`]: 15 };

/** Archivos de functions/ → función que dice si una dirección pasa por ellos (mismas reglas que Cloudflare Pages). */
export function rutas(files) {
  const list = files.filter((f) => f.endsWith('.js') && !f.startsWith('_lib/')).map((f) => {
    const parts = f.slice(0, -3).split('/');
    if (parts.at(-1) === '_middleware') return new RegExp(`^/${parts.slice(0, -1).join('/')}`);
    if (parts.at(-1) === 'index') parts.pop();
    const re = parts.map((p) => (/^\[\[.+\]\]$/.test(p) ? '(?:/.*)?' : /^\[.+\]$/.test(p) ? '/[^/]+' : `/${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)).join('');
    return new RegExp(`^${re}/?$`);
  });
  return (pathname) => list.some((r) => r.test(pathname));
}

export const leerRutas = async () => rutas((await readdir(path.join(root, 'functions'), { recursive: true })).map((f) => f.replaceAll(path.sep, '/')));

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };

async function main() {
  const { chromium } = await import('playwright-core');
  const { buildSite } = await import('./build.mjs');
  const pasa = await leerRutas(), dir = await mkdtemp(path.join(tmpdir(), 'gasto-'));
  await cp(path.join(root, 'public'), dir, { recursive: true });
  await buildSite(dir);
  const server = createServer(async (req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); return; }
    const file = path.join(dir, url.replace(/^\/(en|ca|fr|it|pl)\//, '/'), url.endsWith('/') ? 'index.html' : '');
    const body = file.startsWith(dir) && await readFile(file).catch(() => null);
    res.writeHead(body ? 200 : 404, { 'content-type': TYPES[file.split('.').pop()] || 'application/octet-stream' }); res.end(body || '');
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
  let mal = 0;
  try {
    for (const [page, max] of Object.entries(TOPES)) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' }), tab = await ctx.newPage(), hits = [];
      await ctx.route((u) => u.origin !== base, (r) => r.abort()); // mapas, fotos y otras webs: no cuentan
      tab.on('request', (r) => { const u = new URL(r.url()); if (u.origin === base && pasa(u.pathname)) hits.push(u.pathname); });
      const r = await tab.goto(base + page, { waitUntil: 'load' });
      await tab.waitForTimeout(5000);
      const vacia = !r.ok() || !hits.length, ok = !vacia && hits.length <= max;
      if (!ok) mal++;
      console.log(`${ok ? '✓' : '✗'} ${page}: ${hits.length} de ${max} como mucho · ${hits.length ? Math.floor(LIMITE / hits.length).toLocaleString('es-ES') : '—'} visitas así agotan el día`);
      if (vacia) console.log('   La página no ha cargado: no se puede medir.');
      else if (!ok) for (const [u, n] of Object.entries(Object.groupBy(hits, (x) => x)).map(([u, l]) => [u, l.length])) console.log(`   ${n} × ${u}`);
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); await rm(dir, { recursive: true, force: true }); }
  if (mal) { console.log(`\n${mal} página(s) gastan más de lo previsto del límite diario de Cloudflare. Si es a propósito, sube su tope en scripts/gasto-functions.mjs.`); process.exitCode = 1; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
