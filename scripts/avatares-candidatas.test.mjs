import test from 'node:test';
import assert from 'node:assert/strict';
import { daysOf, photosOn, sortDays, toggle } from '../public/admin/companeros/fotos/albumes.js';
import { normalizePhotoSelection, publicPhotoSelections } from '../functions/_lib/companion-photos.js';

const at = (d) => ({ t: Date.parse(d + 'T12:00:00Z') });
test('un elemento por día, con sus tramos y sin repetir el álbum; lo que no tiene fecha, aparte', () => {
  const l = daysOf([
    { row: 1, r: 'Noguera', s: 'A', d: '2026-09-26', people: 26, albums: ['a'] }, { row: 2, r: 'Noguera', s: 'B', d: '2026-09-26', people: 20, albums: ['a', 'b'] },
    { row: 3, r: 'Ter', d: null }, { row: 4, r: 'Ter', d: null },
  ]);
  assert.equal(l.length, 3); assert.deepEqual(l[0].trips.map((t) => t.s), ['A', 'B']); assert.deepEqual(l[0].albums, ['a', 'b']);
  assert.equal(l[0].people, 20); assert.ok(l[0].group);
});
test('orden: menos gente primero y sin álbum al final, o por fecha', () => {
  const l = daysOf([{ d: '2026-01-01', people: 1 }, { d: '2025-01-01', people: 5, albums: ['a'] }, { d: '2024-01-01', people: 2, albums: ['b'] }]);
  assert.deepEqual(sortDays(l, 'gente').map((x) => x.d.slice(0, 4)), ['2024', '2025', '2026']);
  assert.deepEqual(sortDays(l, 'fecha').map((x) => x.d.slice(0, 4)), ['2026', '2025', '2024']);
});
test('el álbum del tramo de otro año no se enseña como si fuera de ese día (Segre, 2022 y 2026)', () => {
  const x = photosOn([at('2022-04-18'), at('2022-04-18')], '2026-12-13', ['2022-04-18', '2026-12-13']);
  assert.deepEqual(x.list, []); assert.deepEqual(x.others, [{ d: '2022-04-18', n: 2 }]);
});
test('de un álbum de varios días, solo las de ese; sin ninguna, las del día de al lado si no es otro descenso', () => {
  const p = [at('2026-09-25'), at('2026-09-26'), {}];
  assert.deepEqual(photosOn(p, '2026-09-26').list, [p[1]]);
  const n = photosOn(p, '2026-09-27', ['2026-09-27']); assert.deepEqual(n.list, [p[1]]); assert.equal(n.near, '2026-09-26');
  assert.deepEqual(photosOn(p, '2026-09-27', ['2026-09-26', '2026-09-27']).list, []);
  assert.deepEqual(photosOn(p, '').list, []);
});
test('un álbum sin fechas se enseña, avisando', () => { const x = photosOn([{}, {}], '2026-09-26'); assert.equal(x.list.length, 2); assert.ok(x.undated); });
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
