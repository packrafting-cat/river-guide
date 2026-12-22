import test from 'node:test';
import assert from 'node:assert/strict';
import { riverAddedDates } from './river-recent.mjs';
const baseline = '2026-12-16T00:00:00.000Z';
const day1 = '2026-12-20T10:00:00.000Z';
const day2 = '2026-12-21T10:00:00.000Z';
test('un río aparece una sola vez con la fecha de su primer tramo', () => {
  const sections = [
    { id: 'a', river: 'Río Nuevo', verified: true },
    { id: 'b', river: 'rio nuevo', verified: true },
    { id: 'c', river: 'Río Antiguo', verified: true },
    { id: 'd', river: 'Río Antiguo', verified: true },
    { id: 'e', river: 'Pendiente', verified: false },
    { id: 'f', river: 'Sin fecha', verified: true },
    { id: 'g', river: 'Sin fecha', verified: true },
  ];
  assert.deepEqual(riverAddedDates(sections, { a: day2, b: day1, c: baseline, d: day2, e: day2, g: day2 }, baseline), { 'rio nuevo': day1 });
});
test('datos vacíos o anteriores a la línea base no generan altas', () => {
  assert.deepEqual(riverAddedDates([], {}, baseline), {});
  assert.deepEqual(riverAddedDates([{ id: 'x', river: 'X', verified: true }], { x: baseline }, baseline), {});
});
