/** De otras webs, solo la canción de Spotify se incrusta sin pulsar. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { allowed, embedHtml } from '../public/js/incrustado.js';
import { spotifyHtml } from '../public/js/tramo-info.js';

test('Spotify sale directamente; Google y Wikiloc, con un botón y un enlace', () => {
  const h = spotifyHtml({ id: 'abc"<x>', title: 'Río "bravo"' });
  assert.match(h, /<iframe src="https:\/\/open\.spotify\.com\/embed\/track\/abc%22%3Cx%3E[^"]*"[^>]* loading="lazy"/); assert.ok(!/<button/.test(h)); assert.ok(!h.includes('"bravo"'));
  for (const site of ['google', 'wikiloc']) { const x = embedHtml({ site, src: 'https://x.es', href: 'https://x.es', title: 'M' }); assert.ok(!/<iframe/.test(x)); assert.match(x, /<button/); }
  assert.match(embedHtml({ site: 'google', src: 'https://www.google.com/maps/d/embed?mid=a&b=1', href: 'https://x.es', title: 'Mapa' }), /mid=a&amp;b=1/);
});
test('solo se incrustan las webs previstas', () => {
  assert.ok(allowed('spotify', 'https://open.spotify.com/embed/track/1'));
  for (const [s, u] of [['spotify', 'https://www.google.com/'], ['google', 'http://www.google.com/'], ['wikiloc', 'https://www.wikiloc.com.malo.es/'], ['otra', 'https://open.spotify.com/'], ['google', 'javascript:alert(1)']]) assert.ok(!allowed(s, u), u);
});
test('ningún generador ni script escribe iframes por su cuenta (salvo Windy, que se elige, y Spotify)', () => {
  for (const dir of ['../public/js/', '../scripts/']) for (const f of readdirSync(new URL(dir, import.meta.url)).filter((x) => /\.m?js$/.test(x) && !x.includes('.test.'))) {
    const n = (readFileSync(new URL(dir + f, import.meta.url), 'utf8').match(/<iframe/g) || []).length;
    assert.equal(n, ['tramo.js', 'incrustado.js'].includes(f) ? 1 : 0, f);
  }
});
test('las páginas que llevan botones cargan el código que los atiende', () => {
  const src = (f) => readFileSync(new URL(`../public/js/${f}`, import.meta.url), 'utf8');
  for (const f of ['tramo.js', 'rio.js', 'tramo-info.js']) assert.match(src(f), /from '\.\/incrustado\.js'|import '\.\/incrustado\.js'/, f);
  assert.match(src('map.js'), /from '\.\/tramo-info\.js/, 'el mapa lo trae con tramo-info.js');
});
