// Listas de tramos de las páginas de río, cuenca y país, y etiquetas de dificultad. node --test scripts/listas-tramos.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { commonPlace, tramoItems } from './section-pages.mjs';
import { gradeClass } from '../public/js/config.js';

const s = (o) => ({ id: 'a', section: 'Uno', page: '/rios/x/uno/', region: 'Lleida', country: 'España', grade: 'IV', gmax: 4, km: 8, ...o });

test('la clase de dificultad sirve para fichas (gmax) y listas ligeras (g1)', () => {
  assert.deepEqual([{ gmax: 1 }, { g1: 2 }, { gmax: 3 }, { g1: 4 }, { gmax: 5 }, { gmax: 6 }, {}, { gmax: 2, flatwater: true }, { at: 1 }].map(gradeClass),
    ['gr-2', 'gr-2', 'gr-3', 'gr-4', 'gr-5', 'gr-5', 'gr-0', 'gr-at', 'gr-at']);
});
test('cada clase tiene color en claro y en oscuro, con contraste de 4,5:1 o más', async () => {
  const css = await readFile(new URL('../public/css/app.css', import.meta.url), 'utf8');
  const lum = (h) => { const v = (h.length === 4 ? h.slice(1).replace(/./g, '$&$&') : h.slice(1)).match(/../g).map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  for (const c of ['at', 0, 2, 3, 4, 5]) {
    const [, bg, fg] = css.match(new RegExp(`^\\.gr-${c} \\{ background: (#\\w+); color: (#\\w+)`, 'm'));
    const [, dbg, dfg = fg] = css.match(new RegExp(`^\\[data-theme=dark\\] \\.gr-${c} \\{ background: (#\\w+);(?: color: (#\\w+))?`, 'm'));
    for (const [a, b] of [[bg, fg], [dbg, dfg]]) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); assert.ok((x + 0.05) / (y + 0.05) >= 4.5, `gr-${c}: ${a} ${b}`); }
  }
});
test('el lugar solo sale si no lo dice ya la página', () => {
  const list = [s(), s({ id: 'b', region: 'Huesca' })];
  assert.deepEqual(commonPlace(list), ['España']);
  assert.deepEqual(commonPlace([s(), s()]), ['Lleida', 'España']);
  const html = tramoItems(list, { hide: commonPlace(list), days: new Map([['a', 2]]) });
  assert.match(html, /<span>Lleida<\/span> <span>2 descensos<\/span>/);
  assert.match(html, /<span>Huesca<\/span>/);
  assert.doesNotMatch(html, /España/);
});
