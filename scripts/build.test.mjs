// Compilación (scripts/build.mjs) sobre una copia pequeña. Necesita `npm install`; sin él, se salta.
import { PLAY_HEAD } from './app-play.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, readdir, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const pub = new URL('../public/', import.meta.url).pathname;
const ready = await import('esbuild').then(() => true, () => false);

test('las páginas pasan a usar archivos con huella y no se toca nada más', { skip: !ready && 'falta npm install' }, async (t) => {
  const { buildSite } = await import('./build.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'guia-'));
  t.after(() => rm(dir, { recursive: true }));
  for (const d of ['js', 'css']) await cp(path.join(pub, d), path.join(dir, d), { recursive: true });
  for (const p of ['', 'tramos', 'rios']) { await mkdir(path.join(dir, p), { recursive: true }); await cp(path.join(pub, p, 'index.html'), path.join(dir, p, 'index.html')); }
  const r = await buildSite(dir);
  assert.equal(r.pages, 3);
  const made = new Set((await readdir(path.join(dir, 'b'))).map((f) => `/b/${f}`));
  for (const p of ['', 'tramos', 'rios']) {
    const was = await readFile(path.join(pub, p, 'index.html'), 'utf8'), now = await readFile(path.join(dir, p, 'index.html'), 'utf8');
    assert.doesNotMatch(now, /type="module" src="\/js\/|rel="stylesheet" href="\/css\//);
    for (const [, url] of now.matchAll(/"(\/b\/[^"]+)"/g)) assert.ok(made.has(url), url);
    assert.equal(now.match(/rg-dentro/g)?.length, 2, 'la pantalla de carga entra una vez');
    assert.equal(now.split(PLAY_HEAD).length, 2, 'lo de la app de Play, una vez');
    const same = (s) => s.replace(PLAY_HEAD, '').replace(/<script>\(function\([\w,]*\)\{try\{(?:(?!<\/script>)[\s\S])*rg-dentro[\s\S]*?<\/script>/, '').replace(/"\/(?:b|js|css)\/[^"]+"/g, '""');
    assert.equal(same(now), same(was));
  }
  // Cada archivo compilado solo pide otros que existen.
  for (const f of made) {
    if (!f.endsWith('.js')) continue;
    const code = await readFile(path.join(dir, f), 'utf8');
    for (const [, ref] of code.matchAll(/(?:from|import)\s*\(?["'](\.\/[^"']+\.js)["']/g)) assert.ok(made.has(`/b/${ref.slice(2)}`), `${f} → ${ref}`);
    for (const [url] of code.matchAll(/\/b\/[\w-]+\.css/g)) assert.ok(made.has(url), url);
    assert.doesNotMatch(code, /["'`]\/(?:js|css)\/[\w-]+\.(?:js|css)/, f);
  }
});

test('/b/ no pasa por functions/ y lo que falta tiene su propio 404', { skip: !ready && 'falta npm install' }, async (t) => {
  // Pasar por functions/ gasta una petición del límite diario de Cloudflare por archivo; sin 404.html, Pages contesta la portada con un 200.
  const names = await readdir(new URL('../functions/', import.meta.url));
  assert.ok(!names.some((n) => n === 'b' || n.startsWith('[') || n.startsWith('_middleware')), 'algo de functions/ atiende /b/');
  const { buildSite } = await import('./build.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'guia-'));
  t.after(() => rm(dir, { recursive: true }));
  for (const d of ['js', 'css']) await cp(path.join(pub, d), path.join(dir, d), { recursive: true });
  await cp(path.join(pub, 'index.html'), path.join(dir, 'index.html'));
  await buildSite(dir);
  assert.match(await readFile(path.join(dir, 'b/404.html'), 'utf8'), /Todavía no está publicado/);
});
