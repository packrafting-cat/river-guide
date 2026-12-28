import test from 'node:test';
import assert from 'node:assert/strict';
import { sharePage } from './site-pages.mjs';

const page = (s) => sharePage({ id: 'lor-tramo-alto', river: 'Lor', section: 'Tramo Alto', grade: 'III', km: 15.6, region: 'Galicia', country: 'España', ...s }, 'https://guia.test');

test('el enlace compartido conserva su tarjeta para las redes', () => {
  const h = page();
  assert.match(h, /<meta property="og:title" content="Lor · Tramo Alto">/);
  assert.match(h, /<meta property="og:url" content="https:\/\/guia\.test\/t\/lor-tramo-alto\/">/);
});

test('se pinta algo antes de ir al mapa, sin pedir ningún archivo', () => {
  const h = page(), body = h.slice(h.indexOf('<body>'));
  assert.ok(!h.slice(0, h.indexOf('<body>')).includes('location.replace'), 'ir al mapa desde <head> deja la pantalla de arranque puesta dos cargas');
  assert.match(body, /<h1>Lor<\/h1>[\s\S]*Tramo Alto[\s\S]*Grado III · 15,6 km · Galicia[\s\S]*location\.replace\("\/\?t=lor-tramo-alto"\)[\s\S]*requestAnimationFrame\(function\(\)\{requestAnimationFrame\(g\)/);
  assert.doesNotMatch(h, /<link rel="stylesheet"|<script [^>]*src=|<img /);
});

test('sin datos no quedan huecos, y el texto va escapado', () => {
  const h = page({ river: 'A<b>', grade: '', km: null, region: '', country: '' });
  assert.match(h, /<h1>A&lt;b&gt;<\/h1>\n<p class="s">Tramo Alto<\/p>\n<i><\/i>/);
});
