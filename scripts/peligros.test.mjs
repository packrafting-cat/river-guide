// Peligros de la ficha: nivel, etiquetas y bloque. node --test scripts/peligros.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeSteps, hazardInfo, hazardBox, hazardLine } from '../public/js/peligros.js';
import { creditsHtml, tramoItems } from './section-pages.mjs';

const h = (highlights, grade) => { const i = hazardInfo({ highlights, grade, gmax: 4 }); if (i) delete i.marks; return i; };

test('lo grave sale en rojo: infranqueables, sifones y prohibiciones', () => {
  assert.equal(h('Hay un infranqueable al final, salir antes').level, 'alert');
  assert.deepEqual(h('Sifón bajo el puente; presa que se portea por la derecha'), { level: 'alert', tags: ['Sifones', 'Presas', 'Porteos'], text: 'Sifón bajo el puente; presa que se portea por la derecha' });
  assert.ok(h('⛔ Tramo no autorizado por la Confederación').tags.includes('Posible prohibición'));
  assert.equal(h('La presa no se puede bajar').level, 'alert');
  assert.deepEqual(h('Rápido de entrada', 'IV (5, X)').tags, ['Infranqueable']);
});
test('presas, troncos y porteos son un aviso', () => {
  assert.deepEqual(h('Azud a mitad: porteo por la izquierda. Troncos.').tags, ['Presas', 'Porteos', 'Árboles']);
  assert.deepEqual(h('Ojo a la entrada; hay un gran hueco'), { level: 'warn', tags: [], text: 'Ojo a la entrada; hay un gran hueco' });
  assert.equal(h('⚠️ Inicio pendiente de revisar').level, 'warn');
});
test('una curiosidad o un «no hay» no se llama peligro', () => {
  for (const t of ['Los suizos son la ostia', 'Ningún rápido ni peligro destacable', 'Porteos: ninguno.', 'Tramo sin sifones', 'La fuente no señala ningún peligro.', 'Gran cascada al lado']) assert.equal(h(t).level, 'info', t);
  assert.equal(hazardInfo({}), null);
  assert.equal(hazardBox({ highlights: 'Foz de Lumbier' }), '');
});
test('«sifones sin situar» sigue siendo grave', () => assert.equal(h('La fuente cita sifones sin decir dónde están').level, 'alert'));
test('el texto sale entero y escapado; en el mapa solo se pliega lo largo que no es grave', () => {
  const long = `Presa <b> ${'y más río '.repeat(30)}`;
  assert.match(hazardBox({ highlights: long }, { compact: true }), /^<details/);
  assert.match(hazardBox({ highlights: `Sifón. ${long}` }, { compact: true }), /^<section class="hz-box hz-alert"/);
  assert.match(hazardBox({ highlights: long }), /id="peligros".*Presa &lt;b&gt; /);
});
test('la lista de tramos del río señala solo lo grave', () => {
  const s = { id: 'a', section: 'Uno', page: '/x/', grade: 'IV (5, X)', gmax: 4, highlights: 'Sifón y presa' };
  assert.match(tramoItems([s]), /tl-hz.*<span>Infranqueable<\/span><span>Sifones<\/span>/);
  assert.equal(hazardLine({ highlights: 'Una presa' }), '');
});
test('los tramos del libro de SUP dicen de dónde salen', () => {
  assert.match(creditsHtml({ links: {}, flow: {}, source: { row: 2 }, dataSource: 'sup-embalses-rios' }), /SUP en embalses y ríos.*aún no los ha comprobado/);
  assert.doesNotMatch(creditsHtml({ links: {}, flow: {}, source: { row: 2 }, dataSource: 'sup-embalses-rios' }), /, de /); // por decisión de Sergi, sin el nombre del autor
  assert.match(creditsHtml({ links: {}, flow: {}, source: { row: 2 }, dataSource: 'al-sur-del-pirineo' }), /Al sur del Pirineo<\/a> \(2013\).*aún no los ha comprobado/);
});
test('la X de cualquier fuente avisa aunque no haya texto ni la ponga la principal', () => {
  const s = { grade: 'IV', gmax: 4, grades: [{ src: 'Packrafting.cat', g: 'IV' }, { src: 'RiverApp', g: 'III-IV (V+, X)' }, { src: 'RiverMap', g: 'III-IV (5,X)' }] };
  assert.deepEqual(gradeSteps(s), { x: ['RiverApp', 'RiverMap'], porteo: false, steps: { g: 'V', src: ['RiverApp', 'RiverMap'] } });
  assert.equal(hazardInfo(s).level, 'alert');
  assert.match(hazardBox(s), /hz-alert.*Infranqueable.*\(RiverApp, RiverMap\).*<b>V<\/b> \(RiverApp, RiverMap\)/);
  assert.match(hazardLine(s), /Infranqueable/);
});
test('se leen «2X», «6 - 1X» y «P, X»; el número de infranqueables no es un grado', () => {
  const g = (grade, gmax = 4) => gradeSteps({ grade, gmax });
  assert.deepEqual(g('IV (V, 2X)'), { x: [], porteo: false, steps: { g: 'V', src: [] } });
  assert.deepEqual(g('IV-V (5X)', 5).steps, null);
  assert.equal(g('IV-V (6 - 1X)', 5).steps.g, 'VI');
  assert.deepEqual(g('V (P, X)', 5), { x: [], porteo: true, steps: null });
  assert.equal(g('III-IV (IV+)').steps, null, 'no pasa del nivel general');
  assert.equal(g('III (IV)', 3).steps.g, 'IV');
});
test('los pasos de más nivel van en una línea, no en un aviso, y solo si la etiqueta no los enseña', () => {
  const s = { grade: 'III', gmax: 3, grades: [{ src: 'Packrafting.cat', g: 'III' }, { src: 'RiverMap', g: 'III (4)' }] };
  assert.equal(hazardInfo(s), null);
  assert.match(hazardBox(s), /^<p class="hz-steps">.*<b>IV<\/b> \(RiverMap\)/);
  assert.equal(hazardBox({ grade: 'III (4)', gmax: 3 }), '');
});
test('sin marcas no hay aviso, y los de RiverMap llevan el suyo', () => {
  assert.equal(hazardInfo({ grade: 'IV', gmax: 4 }), null);
  assert.equal(hazardInfo({ grade: 'IV (X)', gmax: 4, rivermap: { id: 1 } }), null);
});
