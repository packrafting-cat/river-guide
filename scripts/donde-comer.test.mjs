import test from 'node:test';
import assert from 'node:assert/strict';
import { extraHtml } from '../public/js/tramo-info.js';

const html = (eat) => extraHtml({ extra: { eat }, area: 'Silleda', region: 'Galicia', links: {} });
test('«Dónde comer» admite varios sitios, cada uno con su enlace y su nota', () => {
  const h = html('Refuxio Merza | Pulpería Rubio — Pulpo https://maps.app.goo.gl/a | Bar B https://maps.app.goo.gl/b');
  assert.match(h, /query=Refuxio%20Merza%20Silleda%20Galicia"[^>]*>Refuxio Merza ↗</);
  assert.match(h, /<a href="https:\/\/maps\.app\.goo\.gl\/a"[^>]*>Pulpería Rubio ↗<\/a><br><small>Pulpo<\/small>/);
  assert.match(h, /<a href="https:\/\/maps\.app\.goo\.gl\/b"[^>]*>Bar B ↗<\/a>/);
});
test('un solo sitio sale como siempre', () => {
  assert.match(html('A de Rafael (Casa Lodeiro) - Cociña tradicional'), />A de Rafael \(Casa Lodeiro\) - Cociña tradicional ↗<\/a><\/dd>/);
});
