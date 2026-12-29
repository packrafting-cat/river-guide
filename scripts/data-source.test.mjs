// Tramos importados de otra guía con permiso («Fuente de datos» en la hoja).
import test from 'node:test';
import assert from 'node:assert/strict';
import { creditsHtml } from './section-pages.mjs';
import { importDoubt } from './river-tracks.mjs';

const url = 'https://www.mayanwhitewater.com/rivers/chiapas/jatate.html';
const base = { links: { mayanWhitewater: url }, flow: {}, source: { row: 2 } };

test('un tramo importado dice de quién son los datos y que no los hemos comprobado', () => {
  const h = creditsHtml({ ...base, dataSource: 'mayan-whitewater' });
  assert.match(h, /Datos del tramo:<\/b> <a href="https:\/\/www\.mayanwhitewater\.com\/rivers\/chiapas\/jatate\.html"/);
  assert.match(h, /aún no los ha comprobado/);
  assert.doesNotMatch(h, /hoja de rutas de Packrafting\.cat|Solo enlazamos/);
});

test('un tramo nuestro con enlace a Mayan Whitewater sigue siendo nuestro', () => {
  const h = creditsHtml(base);
  assert.match(h, /hoja de rutas de Packrafting\.cat/);
  assert.match(h, /Información enlazada/);
  assert.doesNotMatch(h, /aún no los ha comprobado/);
});

test('el cauce de un tramo importado solo se acepta si cuadra', () => {
  const a = [16.7, -91.6], b = [16.6, -91.5]; // unos 15 km en línea recta
  const ok = { km: 20, snap: [0.1, 0.1], down: 1, matched: false, named: 0 };
  assert.equal(importDoubt(ok, a, b, 22), null, 'sin nombre en OpenStreetMap también vale');
  assert.equal(importDoubt(ok, a, b), null, 'sin km de la guía');
  assert.match(importDoubt(null, a, b), /sin camino/);
  assert.match(importDoubt({ ...ok, snap: [0.1, 0.9] }, a, b), /desembarque está a 0\.9 km/);
  assert.match(importDoubt({ ...ok, down: 0.2 }, a, b), /aguas arriba/);
  assert.match(importDoubt({ ...ok, km: 60 }, a, b), /no plausible/);
  assert.match(importDoubt(ok, a, b, 8), /distinta de la de su guía/);
});

test('un tramo de whitewater.guide cita a su autor y enlaza a su página', () => {
  const h = creditsHtml({ links: { wwGuide: 'https://whitewater.guide/regions/a/sections/b' }, flow: { min: '1' }, source: { row: 2 }, dataSource: 'whitewater-guide' });
  assert.match(h, /href="https:\/\/whitewater\.guide\/regions\/a\/sections\/b"[^>]*>whitewater\.guide<\/a>, de Mike Krutyansky y colaboradores, con permiso/);
  assert.match(h, /Rangos de caudal:<\/b> whitewater\.guide\./);
  assert.doesNotMatch(h, /hoja de rutas de Packrafting\.cat|Solo enlazamos/);
});
