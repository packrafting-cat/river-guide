/** Duración de los tramos que comparten un GPX más largo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { sectionReach, sectionDuration } from './track-split.mjs';

// Track recto hacia el sur: 41 puntos, unos 1,11 km entre cada dos, bajando 5 m por punto.
const coords = Array.from({ length: 41 }, (_, i) => [42 - i * 0.01, 1]);
const t = { coords, ele: coords.map((_, i) => 800 - i * 5) };
const base = { kind: 'river', gmin: 3, gmax: 3, track: { km: 44.5 }, split: null, duration: null, profile: { grad: 4.5 } };

test('embarque y desembarque en el track: solo cuenta esa parte', () => {
  const s = { ...base, km: 12, start: coords[5], end: coords[15] };
  const r = sectionReach(s, t);
  assert.ok(Math.abs(r.km - 11.1) < 0.2 && Math.abs(r.grad - 4.5) < 0.2);
  assert.ok(sectionDuration(s, t).max < 4);
});
test('desembarque fuera de un track mucho más largo: manda la hoja', () => {
  assert.deepEqual(sectionReach({ ...base, km: 12, start: coords[0], end: [41, 2] }, t), { km: 12, grad: null });
});
test('vale todo el track si es el del tramo, si es circular o si la hoja da esa distancia', () => {
  assert.equal(sectionReach({ ...base, km: 44, start: coords[0], end: coords[40] }, t), null);
  assert.equal(sectionReach({ ...base, km: 44, start: coords[0], end: coords[10] }, t), null);
  assert.equal(sectionReach({ ...base, km: 20, start: coords[0], end: coords[40] }, t), null);
  assert.equal(sectionReach({ ...base, km: 12, track: { km: 44.5, loop: true }, start: coords[5], end: coords[15] }, t), null);
});
test('la duración de la hoja no se toca', () => assert.equal(sectionDuration({ ...base, km: 12, duration: '3 h' }, t), null));
