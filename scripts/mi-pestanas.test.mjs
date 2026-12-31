/** /mi/ va en pestañas: cada enlace a un apartado (/mi/#regalos, desde avisos y emails) tiene que encontrar el suyo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
test('cada enlace a un apartado de /mi/ tiene su sitio en la página', () => {
  const page = ['mi', 'gotas', 'cuenta'].map((f) => read(`public/js/${f}.js`)).join('\n');
  const ids = new Set([...page.matchAll(/id="([a-z-]+)"/g), ...page.matchAll(/(?:section\(|\[)'([a-z-]+)', '/g)].map((m) => m[1]));
  const found = new Set();
  for (const dir of ['public/js', 'functions']) for (const f of readdirSync(new URL(`${dir}/`, root), { recursive: true })) {
    if (f.endsWith('.js')) for (const m of read(`${dir}/${f}`).matchAll(/\/mi\/#([a-z-]+)(?![a-z=-])/g)) found.add(m[1]);
  }
  assert.ok(found.size > 5);
  for (const id of found) if (id !== 'gracias') assert.ok(ids.has(id), `/mi/#${id} no lleva a ningún apartado`); // #gracias abre la ventana del «¡Gracias!»
});
