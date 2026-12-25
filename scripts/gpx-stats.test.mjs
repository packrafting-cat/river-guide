/** Tiempo de un GPX: lo que tarda en movimiento y cómo se escribe en «Duración». */
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStats, durationText } from '../public/js/gpx-stats.js';

const T = Date.parse('2026-12-25T09:00:00Z');
/** Un punto cada 10 s a 4 km/h, con una parada de «stop» minutos a mitad. */
const track = (minutes, stop = 0, timed = true) => { let t = T; return Array.from({ length: minutes * 6 + 1 }, (_, i) => { t += i ? 1e4 : 0; if (i === minutes * 3) t += stop * 6e4; return [40 + (i * 4 / 360) / 111.195, -1, 900, timed ? t : null]; }); };
const stats = (pts) => computeStats({ pts, wpts: [], creator: '', name: '' });

test('con horas: tiempo en movimiento, sin la parada para comer', () => {
  const s = stats(track(150, 40));
  assert.deepEqual([s.dateStart, durationText(s.movingHours), s.hours, s.speed], ['2026-12-25', '2 h 30 min', 3.2, 4]);
});
test('sin horas, o todas iguales: no se inventa nada', () => {
  assert.deepEqual([stats(track(60, 0, false)).movingHours, stats(track(60).map((p) => [...p.slice(0, 3), T])).movingHours], [null, null]);
});
test('cómo se escribe', () => {
  assert.deepEqual([null, 0, 0.02, 0.4, 0.9, 0.97, 1.1, 1.95, 2.4, 5.5].map(durationText), ['', '', '5 min', '25 min', '55 min', '1 h', '1 h', '2 h', '2 h 30 min', '5 h 30 min']);
});
