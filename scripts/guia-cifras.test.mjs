// /guia/ sale con las cifras y las listas ya escritas (public/js/guia-modelo.js + scripts/build.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fillGuide, statsHtml } from '../public/js/guia-modelo.js';

const page = await readFile(new URL('../public/guia/index.html', import.meta.url), 'utf8');
const list = [
  { id: 'a', ok: 1, r: 'Ésera', s: 'Uno', c: 'España', rg: 'Aragón', k: 10.4, b: 1, v: 5, g: 'III' },
  { id: 'b', ok: 1, r: 'Ésera', s: 'Dos', c: 'España', rg: 'Aragón', k: 5 },
  { id: 'c', ok: 0, r: 'Borrador', s: 'No sale', c: 'Italia', k: 99 },
];
const rm = [{ id: 'rm-1', r: 'Ésera', s: 'X', c: 'España', k: 2 }, { id: 'rm-2', r: 'Soča', s: 'Y', c: 'Eslovenia', k: 1000 }];

test('la página real tiene todos los huecos y queda sin nada pendiente', () => {
  const out = fillGuide(page, { list, rm, generatedAt: '2026-12-24T10:00:00Z' });
  assert.ok(out);
  assert.doesNotMatch(out, /aria-busy|class="sk"/);
  assert.match(out, /<dd data-k="sections">4<small><span>Guía<\/span> 2<\/small><small><span>RiverMap<\/span> 2<\/small><\/dd>/);
  assert.match(out, /href="\/paises\/espana\/aragon\/"/);
  assert.match(out, /Datos actualizados el 24 de diciembre de 2026\./);
  assert.doesNotMatch(out, /Borrador|No sale/);
});

test('un río o un país de las dos fuentes cuenta una vez; sin importados, solo la cifra', () => {
  const s = statsHtml(list, rm);
  assert.match(s.rivers, /^2<small><span>Guía<\/span> 1</);
  assert.match(s.countries, /^2<small><span>Guía<\/span> 1</);
  assert.match(s.km, /^1\.017</);
  assert.equal(statsHtml(list).sections, '2');
});

test('sin compilar, la página enseña la silueta y no un guion; si falta un hueco, no se escribe a medias', () => {
  assert.match(page, /id="stats" aria-busy="true"/);
  assert.doesNotMatch(page, /<dd data-k="\w+">–/);
  assert.equal(fillGuide(page.replace('id="top"', 'id="otro"'), { list, rm }), null);
});
