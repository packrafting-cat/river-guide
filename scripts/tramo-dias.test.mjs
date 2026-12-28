import test from 'node:test';
import assert from 'node:assert/strict';
import { photoDays } from './section-pages.mjs';
import { isNew } from '../public/js/tramo-dias.js';

const A = 'https://photos.app.goo.gl/a', B = 'https://photos.app.goo.gl/b', C = 'https://photos.app.goo.gl/c';
const s = { id: 'x', albums: [A], links: { photos: A } };
const usesOf = (l) => { const m = new Map(); for (const e of l) for (const u of e.f || []) m.set(u, [...(m.get(u) || []), e]); return m; };

test('un descenso con álbum propio sale en la galería; el álbum de la ficha no se repite', () => {
  const l = [{ id: 'x', d: '2024-03-08', f: [A] }, { id: 'x', d: '2025-02-24', f: [C, A] }, { id: 'x', d: '2026-12-27', f: [B] }];
  assert.deepEqual(photoDays(s, l, usesOf(l)), [{ d: '2026-12-27', albums: [B], read: [B], only: true }, { d: '2025-02-24', albums: [C], read: [C], only: true }]);
});
test('un álbum compartido con otro tramo ese día solo se enlaza, y con otro día no vale sin fecha', () => {
  const mine = [{ id: 'x', d: '2026-12-27', f: [B, C] }], l = [...mine, { id: 'y', d: '2026-12-27', f: [B] }, { id: 'y', d: '2026-12-26', f: [C] }];
  assert.deepEqual(photoDays(s, mine, usesOf(l)), [{ d: '2026-12-27', albums: [B, C], read: [C], only: false }]);
});
test('un descenso deja de ser nuevo a los 45 días', () => {
  const now = Date.parse('2026-12-28T22:00:00Z');
  assert.equal(isNew('2026-12-27', now), true);
  assert.equal(isNew('2026-10-01', now), false);
});
