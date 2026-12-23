// Tramos importados de otra guía con permiso («Fuente de datos» en la hoja).
import test from 'node:test';
import assert from 'node:assert/strict';
import { creditsHtml } from './section-pages.mjs';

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
