import test from 'node:test';
import assert from 'node:assert/strict';
import { expeditionData } from './expeditions.mjs';
import { expeditionPage, expeditionsPage } from './index-pages.mjs';

const entries = [
  { id: 'ulla', r: 'Ulla', s: 'T3', d: '2026-12-28', n: 1, kp: 7.9, p: ['ana'], f: ['https://a/u1', 'https://a/u1'] },
  { id: 'lor', r: 'Lor', s: 'Bajo', d: '2026-12-27', n: 1, kp: 10, cm: 1, p: ['sergi', 'ana'], f: ['https://a/l1'] },
  { id: 'lor', r: 'Lor', s: 'Bajo', d: '2025-02-24', n: 2, kp: 10, f: ['https://a/viejo'] },
  { id: 'mino', r: 'Miño', s: 'T2', d: '2026-12-29', cm: 1, p: ['ana'] },
  { id: 'deza', r: 'Deza', s: 'Bajo', d: '2026-12-30', v: 1, f: ['https://a/visita'] },
];
const base = { entries, start: '2026-12-27', end: '2026-12-30', has: (id) => id !== 'nada', fix: (id) => id.replace(/-2$/, ''), owner: 'sergi' };

test('día a día: por fecha, con los km y los álbumes de cada descenso', () => {
  assert.deepEqual(expeditionData({ ...base, ids: ['ulla', 'lor', 'deza'] }).log, [
    { d: '2026-12-27', id: 'lor', r: 'Lor', s: 'Bajo', k: 10, f: ['https://a/l1'] },
    { d: '2026-12-28', id: 'ulla', r: 'Ulla', s: 'T3', k: 7.9, f: ['https://a/u1'] },
  ]);
});
test('un descenso aportado desde la web cuenta si iba el titular', () => {
  assert.deepEqual(expeditionData({ ...base, ids: ['lor', 'ulla', 'mino'] }).descents.map((e) => e.id), ['ulla', 'lor']);
});
test('los tramos unidos a otra ficha siguen en su expedición, una sola vez', () => {
  assert.deepEqual(expeditionData({ ...base, ids: ['ulla-2', 'ulla', 'nada'] }).ids, ['ulla']);
});

const T = { head: '<head><title>x</title><link rel="canonical" href="x"></head>', foot: '' };
const mk = (id, start, extra = {}) => ({ id, name: `Viaje ${id}`, status: 'hecha', start, end: start, countries: ['España'], rivers: ['Lor'], days: 1, descents: 1, km: 10, companions: [], image: null, posts: 0, description: '', sections: [{ id: 'lor', r: 'Lor', s: 'Bajo', page: '/rios/lor/bajo/', g: 'III', k: 9, b: 0 }], log: [{ d: start, id: 'lor', k: 10, f: ['https://a/l1'] }], ...extra });
const list = [mk('c', '2026-12-27'), mk('b', '2025-02-01'), mk('a', '2024-03-01')];

test('de la lista a la página y de la página a la lista, con la anterior y la siguiente', () => {
  assert.match(expeditionsPage(list, T, 'https://x'), /href="\/expediciones\/b\/"/);
  const html = expeditionPage(list[1], list, T, 'https://x');
  assert.match(html, /href="\/expediciones\/#b"/);
  assert.match(html, /rel="prev" href="\/expediciones\/a\/"/);
  assert.match(html, /rel="next" href="\/expediciones\/c\/"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/x\/expediciones\/b\/"/);
});
test('la fecha, el tramo y su álbum van en el mismo recuadro', () => {
  const box = expeditionPage(list[0], list, T, 'https://x').match(/<li class="exp-day">.*?<\/li>/s)[0];
  assert.match(box, /27.*diciembre.*Lor.*10 km.*https:\/\/a\/l1/s);
});
