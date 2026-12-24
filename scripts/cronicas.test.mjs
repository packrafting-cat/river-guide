import test from 'node:test';
import assert from 'node:assert/strict';
import { chronicle, mergeChronicles, chronicleIndex, urlsIn } from './cronicas.mjs';
import { chroniclesHtml } from '../public/js/cronicas.js';

const SOCA = 'https://sobreescalada.com/2023/07/10/packraft-en-el-rio-soca-eslovenia/';
const BLOG = 'https://lavidaessilbar.blogspot.com';

test('el autor sale de la dirección; los demás blogs no son crónicas', () => {
  const c = chronicle(SOCA);
  assert.deepEqual([c.a, c.b, c.y, c.title], ['curro', 'Sobreescalada', 2023, 'Packraft en el río Soca, Eslovenia']);
  assert.equal(chronicle(`${BLOG}/2019/09/rio-cabriel.html`).a, 'carlos-izquierdo');
  for (const u of ['https://www.mekongpackraft.com/x', 'https://sobreescalada.com.malo.com/2023/x/', 'La vida es silbar', '', null, 'javascript:alert(1)', `${BLOG}/`]) assert.equal(chronicle(u), null);
});

test('título desde la dirección si no está en la lista', () => {
  assert.equal(chronicle(`${BLOG}/2020/02/rio-mijares-tramo-los-caballos.html`).title, 'Rio mijares tramo los caballos');
});

test('sin repetidas (comment-page), nuevas primero y la búsqueda al final', () => {
  const l = mergeChronicles([chronicle(`${BLOG}/search?q=mijares`), chronicle(`${BLOG}/2016/07/hoces-del-rio-cabriel.html`)], [chronicle(SOCA), chronicle(`${SOCA}comment-page-1/`)]);
  assert.deepEqual(l.map((c) => c.y || c.q), [2023, 2016, 'mijares']);
  assert.match(chroniclesHtml(l), /Todas sus entradas sobre «Mijares»/);
});

test('índice: junta tramos y deja fuera a quien no tiene ficha pública', () => {
  const c = chronicle(SOCA), k = chronicle(`${BLOG}/2019/09/rio-cabriel.html`);
  const x = chronicleIndex([{ id: 't1', chronicles: [c, k] }, { id: 't2', chronicles: [c] }], [{ id: 'curro' }]);
  assert.deepEqual(x.authors.map((a) => a.id), ['curro']);
  assert.deepEqual(x.items.map((i) => i.secs), [['t1', 't2']]);
});

test('HTML: escapa, pliega el resto y vacío si no hay nada', () => {
  assert.equal(chroniclesHtml([]), '');
  const h = chroniclesHtml([1, 2, 3].map((n) => ({ n: '<b>', url: `https://a.es/${n}`, title: '"x"' })), { max: 2 });
  assert.ok(h.includes('&lt;b&gt;') && h.includes('Ver más crónicas (1)'));
});

test('celda con varias líneas', () => assert.equal(urlsIn(`uno ${SOCA}\ndos ${BLOG}/2019/09/rio-cabriel.html`).length, 2));
