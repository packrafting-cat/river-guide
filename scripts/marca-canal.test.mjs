// Canales de slalom en el mapa: color, cuándo se ven y que la elección se guarda.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { courseColor, courseRadius, showCourse } from '../public/js/marca-canal.js';
import { gradeColor } from '../public/js/config.js';
import { DEFAULTS } from '../public/js/settings.js';
import { KEYS, MAP_KEYS } from '../public/js/guardado-modelo.js';
import { isCourse } from './canales-slalom.mjs';
import rows from '../i18n/canales.mjs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const info = (l) => ({ color: `#${l}` });
test('color: dificultad; con la capa de caudal, su nivel, y gris sin lectura', () => {
  assert.equal(courseColor({ g1: 3 }, null, info), gradeColor(3));
  assert.equal(courseColor({}, null, info), gradeColor(null));
  assert.equal(courseColor({ g1: 3 }, 'good', info), '#good');
  for (const l of ['none', 'stale']) assert.equal(courseColor({ g1: 3 }, l, info), gradeColor(null));
});
test('sin la capa no salen, salvo si se buscan o se filtran', () => {
  const off = { on: false, q: '', tags: new Set(), exp: null };
  assert.equal(showCourse(off), false);
  assert.equal(showCourse({ ...off, on: true }), true);
  assert.equal(showCourse({ ...off, q: 'sort' }), true);
  assert.equal(showCourse({ ...off, tags: new Set(['slalom']) }), true);
});
test('el rombo crece con el zoom y de lejos no tapa los cauces', () => {
  const sizes = Array.from({ length: 17 }, (_, z) => courseRadius(z + 2));
  assert.ok(sizes.every((r, i) => r > 0 && (!i || r >= sizes[i - 1])));
  assert.equal(courseRadius(5), 4);
  assert.ok(courseRadius(8) <= 6, 'no mayor que el punto de un tramo (6)');
  assert.equal(courseRadius(18), 9);
});
test('puesta de entrada y guardada en la cuenta', () => {
  assert.equal(DEFAULTS.slalom, true);
  assert.ok(KEYS.includes('slalom') && MAP_KEYS.includes('slalom'));
});
test('el índice marca los canales con el mismo criterio que la página', () => {
  const marked = JSON.parse(read('../public/data/index.json')).filter((s) => s.sl);
  assert.ok(marked.length > 30);
  assert.ok(marked.every((s) => isCourse({ id: s.id, slalom: true, km: s.k })));
});
test('textos nuevos traducidos', () => {
  const known = new Set(rows.map((r) => r[0]));
  for (const t of ['Canal de slalom', 'Canales de slalom', 'Ver lista', 'Ver la lista de canales de slalom']) assert.ok(known.has(t), t);
});
