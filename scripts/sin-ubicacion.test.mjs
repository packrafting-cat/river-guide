import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { previewMain } from './section-pages.mjs';
import { placeEnds } from './auto-coords.mjs';
import { applyZones } from './zonas.mjs';

const wind = () => ({ id: 'wind-alaska', river: 'Wind', section: 'Travesía', country: 'Estados Unidos', region: 'Alaska', area: 'Brooks Range', start: null, end: null, kind: 'river', grade: 'II', gmin: 2, gmax: 2, verified: true, done: false, links: {}, source: { sheet: 'Rutas', row: 9 } });

test('ficha sin embarque: ni mapa, ni previsión, ni perfil; dice por qué y pide el sitio', () => {
  const html = previewMain(wind(), [], { site: 'https://x.test' });
  for (const id of ['tr-map', 'id="meteo"', 'id="perfil"', '#meteo', '#perfil', 'data-to-map']) assert.ok(!html.includes(id), id);
  assert.match(html, /no sale en el mapa/);
  assert.match(html, /\/editar\/\?t=wind-alaska/);
  assert.ok(previewMain({ ...wind(), start: [68, -147] }, [], { site: 'https://x.test' }).includes('id="tr-map"'));
});

test('sin embarque, la región es la escrita en la hoja y no se inventa un desembarque', () => {
  const s = applyZones(wind());
  assert.equal(s.region, 'Alaska');
  assert.equal(placeEnds([s], { raw: { [s.id]: { outPt: [68, -147], outLink: 'u' } } }), 0);
  assert.equal(s.end, null);
});

test('index.json: los tramos sin embarque no llevan ni p ni e, y todos están revisados', async () => {
  const list = JSON.parse(await readFile(new URL('../public/data/index.json', import.meta.url), 'utf8'));
  for (const s of list) if (!s.p) { assert.ok(!('p' in s) && !('e' in s), s.id); assert.equal(s.ok, 1, s.id); }
});
