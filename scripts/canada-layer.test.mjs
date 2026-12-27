import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { popupHtml } from '../public/js/canada-layer.js';

const d = JSON.parse(await readFile(new URL('../public/data/canada-rivers-guidebook.json', import.meta.url), 'utf8'));
const dist = ([a, b], [c, e]) => 111.2 * Math.hypot(c - a, (e - b) * Math.cos((a * Math.PI) / 180));

test('cada tramo cita la guía, la licencia y su ficha, y avisa de que está sin validar', () => {
  for (const s of d.sections) {
    const h = popupHtml(s, d.source);
    assert.match(h, /CC BY-NC-SA 4\.0/); assert.match(h, /Gwyn Ashcroft/); assert.match(h, /Sin validar/); assert.ok(h.includes(s.url));
  }
});
test('los puntos están en el este de Canadá y la recta no es más larga que el tramo', () => {
  for (const s of d.sections) {
    assert.ok(s.start[0] > 44 && s.start[0] < 53 && s.start[1] > -80 && s.start[1] < -57, s.id);
    if (s.end) assert.ok(dist(s.start, s.end) <= s.km, `${s.id}: ${dist(s.start, s.end).toFixed(1)} km en recta`);
  }
});
