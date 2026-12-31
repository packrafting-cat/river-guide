// Capa de viento: la hora que se enseña, el rumbo de las flechas y qué archivos sirve la API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heading, nearest } from '../public/js/lluvia.js';
import { onRequestGet } from '../functions/api/lluvia/[file].js';

test('se enseña el mapa más cercano a la hora pedida, aunque la lista empiece hace rato', () => {
  const t0 = Date.parse('2026-12-31T06:00Z'), maps = Array.from({ length: 25 }, (_, i) => ({ t: new Date(t0 + i * 3 * 36e5).toISOString() }));
  assert.equal(nearest(maps, t0 + 7.4 * 36e5), 2); assert.equal(nearest(maps, t0 - 9e9), 0); assert.equal(nearest(maps, t0 + 9e9), 24);
});
test('rumbo: norte arriba, en Mercator, y nada fuera del mapa o en calma', () => {
  const rows = ['ae', 'i.'], lim = [[27, -25], [71.5, 50]];
  assert.equal(heading(rows, lim, 70, -20), 0); assert.equal(heading(rows, lim, 70, 40), 4); assert.equal(heading(rows, lim, 30, -20), 8);
  assert.equal(heading(rows, lim, 30, 40), null); assert.equal(heading(rows, lim, 80, 0), null); assert.equal(heading(rows, lim, 40, -40), null);
  assert.equal(heading(rows, lim, 55.5, -20), 0); assert.equal(heading(rows, lim, 54, -20), 8); // mitad del mapa en Mercator (unos 55°), no en grados (49°)
});
test('la API sirve viento, rachas y flechas, y nada más', async () => {
  const old = globalThis.fetch; globalThis.fetch = async () => new Response('x');
  const go = async (file) => { const r = await onRequestGet({ params: { file }, request: new Request(`https://x/api/lluvia/${file}?v=499633`), env: {} }); return [r.status, r.headers.get('content-type')]; };
  try {
    assert.deepEqual(await go('viento-3.png'), [200, 'image/png']); assert.deepEqual(await go('racha-24.png'), [200, 'image/png']);
    assert.deepEqual(await go('viento-3.txt'), [200, 'text/plain; charset=utf-8']);
    assert.deepEqual(await go('radar-202612311330.png'), [200, 'image/png']); assert.equal((await go('radar.json'))[0], 200);
    for (const f of ['radar-1.png', 'radar-202612311330.txt', 'racha-3.txt', 'viento.txt', 'viento-3.js', '../x.png']) assert.equal((await go(f))[0], 404, f);
  } finally { globalThis.fetch = old; }
});
