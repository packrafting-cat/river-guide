import test from 'node:test';
import assert from 'node:assert/strict';
import { grade, gradeLabel, gradesOf } from './grades.mjs';
import { gradeHtml } from '../public/js/grades.js';

const row = (o) => (k) => o[k] || '';

test('grado: se escribe como lo da la fuente, sin restos de su página', () => {
  for (const [v, want] of [['II-III(IV)  zoom-selected-section', 'II-III (IV)'], ['III+(4)', 'III+ (4)'], ['III.IV', 'III-IV'], ['II-II', 'II'], ['II–III (+)', 'II-III (+)'],
    ['IV- 1X', 'IV- (1X)'], ['IV(V,X)', 'IV (V,X)'], ['I & II (I &a ...', 'I-II'], ['I - II', 'I-II'], ['II (?)', 'II'], ['IV / V+', 'IV-V+'], ['III-III+', 'III-III+'], ['?', null], ['⭐⭐⭐', null], ['Kayak', null], ['', null]]) assert.equal(gradeLabel(v), want, v);
});

test('fuentes: la nuestra la primera; sin dos fuentes no hay nada que elegir', () => {
  const r = { 'Categoría': 'Packraft WW III-IV', WW: '⭐⭐⭐⭐', 'RiverApp Class': 'IV', 'WW level': 'II-III(IV)' };
  const list = gradesOf(row(r), grade(r['Categoría']), 'III (4+)');
  assert.deepEqual(list, [{ src: 'Packrafting.cat', g: 'III-IV', max: 4 }, { src: 'RiverApp', g: 'IV', max: 4 }, { src: 'whitewater.guide', g: 'II-III (IV)', max: 3 }, { src: 'Eaux-Vives', g: 'III (4+)', max: 3 }]);
  assert.equal(gradesOf(row({ 'Categoría': 'Packraft WW II' }), grade('II')), undefined);
  assert.equal(gradesOf(row({}), { min: 1, max: 1, label: 'I' }), undefined);
});

test('fuentes: el grado de un libro lleva su título, no el nuestro', () => {
  const r = { WW: 'IV(5) 2X', 'WW level': 'IV (V, 2X)', Libro1: 'Al sur del Pirineo (2013), recorrido 1, p. 57' };
  assert.deepEqual(gradesOf(row(r), grade(r.WW)).map((x) => x.src), ['Al sur del Pirineo', 'whitewater.guide']);
});

test('ficha: por defecto la primera, las demás en el desplegable; sin datos por fuente queda como estaba', () => {
  const s = { grade: 'III-IV', gmax: 4, grades: [{ src: 'Packrafting.cat', g: 'III-IV', max: 4 }, { src: 'RiverMap', g: 'V "<', max: 5 }] };
  const h = gradeHtml(s);
  assert.match(gradeHtml(s, '<b>E1</b>'), /III-IV<\/span><b>E1<\/b><span class="grade-src"/);
  assert.match(h, /<span class="grade gr-4">III-IV<\/span><span class="grade-src">Packrafting\.cat<\/span>/);
  assert.match(h, /<option value="V &quot;&lt;" data-src="RiverMap" data-cls="gr-5">RiverMap: V &quot;&lt;<\/option>/);
  assert.equal(gradeHtml({ grade: 'III-IV', gmax: 4 }), '<span class="grade gr-4">III-IV</span>');
  assert.equal(gradeHtml({ ...s, flatwater: true }), '<span class="grade gr-at">AT · aguas tranquilas</span>');
});

test('los infranqueables escritos fuera del paréntesis no se pierden', () => {
  for (const [v, label] of [['IV 1X', 'IV (1X)'], ['IV(5) 2X', 'IV (5, 2X)'], ['II+(3)1X', 'II (3, 1X)'], ['IV +X', 'IV (X)'], ['IV (V, X)', 'IV (V, X)'], ['III', 'III']]) assert.equal(grade(v).label, label, v);
  assert.equal(gradeLabel('IV+(5) 2X'), 'IV+ (5, 2X)');
  assert.equal(gradeLabel('II+ 1X'), 'II+ (1X)');
  assert.equal(gradeLabel('III-IV (5 or X)'), 'III-IV (5 o X)');
  assert.equal(gradeLabel('IV-V (6 ou X)  zoom'), 'IV-V (6 o X)');
});
