import test from 'node:test';
import assert from 'node:assert/strict';
import { rankAlbums, toggle } from '../public/admin/companeros/fotos/albumes.js';
import { normalizePhotoSelection, publicPhotoSelections } from '../functions/_lib/companion-photos.js';

test('primero los álbumes con menos gente y, a igualdad, los recientes', () => {
  const l = rankAlbums([
    { r: 'Segre', d: '2022-04-18', people: 1, albums: ['a', 'b'] },
    { r: 'Noguera', d: '2026-09-26', people: 26, albums: ['c'] },
    { r: 'Ter', d: '2025-11-23', people: 2, albums: ['d'] },
    { r: 'Mar', d: '2023-05-15', people: 1, albums: ['e'] },
    { r: 'Sin álbum', d: '2026-01-01', people: 1 },
  ]);
  assert.deepEqual(l.map((a) => a.url), ['e', 'a', 'b', 'd', 'c']);
  assert.ok(l[4].group && !l[3].group);
});
test('un álbum de varios descensos sale una vez, con el descenso más reciente delante', () => {
  const [a, ...more] = rankAlbums([{ r: 'X', d: '2024-01-01', people: 6, albums: ['a', 'a'] }, { r: 'Y', d: '2025-01-01', people: 2, albums: ['a'] }]);
  assert.equal(more.length, 0); assert.equal(a.people, 2); assert.deepEqual(a.trips.map((t) => t.r), ['Y', 'X']);
});
test('marcar y desmarcar una candidata', () => {
  const p = { url: 'https://x.test/1' };
  assert.deepEqual(toggle(toggle([], p), { url: p.url }), []);
});
test('las candidatas se guardan, con tope, y nunca son públicas', () => {
  const p = { url: 'https://x.test/1', source: 'https://photos.app.goo.gl/x', title: 'Ter' };
  const s = normalizePhotoSelection({ candidates: [p, p] });
  assert.equal(s.candidates.length, 1);
  assert.equal(normalizePhotoSelection({ candidates: Array(41).fill(p) }), null);
  assert.deepEqual(publicPhotoSelections({ ana: s }, [{ id: 'ana', publish: true }]).ana, {});
});
