// Peligros de la ficha: nivel, etiquetas y bloque. node --test scripts/peligros.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { hazardInfo, hazardBox, hazardLine } from '../public/js/peligros.js';
import { creditsHtml, tramoItems } from './section-pages.mjs';

const h = (highlights, grade) => hazardInfo({ highlights, grade });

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
