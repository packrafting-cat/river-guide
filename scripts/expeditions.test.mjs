import test from 'node:test';
import assert from 'node:assert/strict';
import { expeditionData } from './expeditions.mjs';

const entries = [
  { id: 'ulla', d: '2026-12-28', n: 1, kp: 7.9, p: ['ana'], f: ['u1', 'u1'] },
  { id: 'lor', d: '2026-12-27', n: 1, kp: 10, cm: 1, p: ['sergi', 'ana'], f: ['l1'] },
  { id: 'lor', d: '2025-02-24', n: 2, kp: 10, f: ['viejo'] },
  { id: 'mino', d: '2026-12-29', cm: 1, p: ['ana'] },
  { id: 'deza', d: '2026-12-30', v: 1, f: ['visita'] },
];
const base = { entries, start: '2026-12-27', end: '2026-12-30', has: (id) => id !== 'nada', fix: (id) => id.replace(/-2$/, ''), owner: 'sergi' };

test('solo los álbumes de los días de la expedición, sin repetir', () => {
  const r = expeditionData({ ...base, ids: ['lor', 'ulla', 'deza'] });
  assert.deepEqual([...r.albums], [['lor', [{ d: '2026-12-27', u: 'l1' }]], ['ulla', [{ d: '2026-12-28', u: 'u1' }]]]);
});
test('un descenso aportado desde la web cuenta si iba el titular', () => {
  assert.deepEqual(expeditionData({ ...base, ids: ['lor', 'ulla', 'mino'] }).descents.map((e) => e.id), ['ulla', 'lor']);
});
test('los tramos unidos a otra ficha siguen en su expedición, una sola vez', () => {
  assert.deepEqual(expeditionData({ ...base, ids: ['ulla-2', 'ulla', 'nada'] }).ids, ['ulla']);
});
