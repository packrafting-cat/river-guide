import test from 'node:test';
import assert from 'node:assert/strict';
import { asRutas, endsOf, ownText } from './rivermap-layer.mjs';
import { riverMapNote } from '../public/js/tramo-info.js';
import { CONFIG, isRm } from '../public/js/config.js';
import { creditsHtml } from './section-pages.mjs';

test('embarque y desembarque salen del nombre solo si está claro', () => {
  assert.deepEqual(endsOf('Clásico (Parzán - Bielsa)'), ['Parzán', 'Bielsa']);
  assert.deepEqual(endsOf('Parzan - Bielsa'), ['Parzan', 'Bielsa']);
  assert.deepEqual(endsOf('A - B - C'), ['', '']);
  assert.deepEqual(endsOf('Saint-Clément'), ['', '']);
});

test('la fila de RiverMap se lee como una de «Rutas»; sin unidades no hay números de caudal', () => {
  const r = { ID: '5117', 'Río': 'Barrosa', Tramo: 'Parzan - Bielsa', 'Mín': '15', Medio: '35', Unidades: 'm³/s', Dificultad: 'IV' };
  const get = asRutas(r);
  assert.equal(get('Rivermap Min'), '15');
  assert.equal(get('Map'), '1');
  assert.equal(get('Inicio'), 'Parzan');
  assert.equal(get('riverMapUrl'), 'https://rivermap.org/map/?inf=5117');
  assert.equal(get('Compañeros'), '');
  assert.equal(asRutas({ ...r, Unidades: '' })('Rivermap Min'), '');
});

test('la descripción escrita a mano se conserva; las frases automáticas no se repiten', () => {
  assert.equal(ownText('Tramo importado de RiverMap: Packrafting.cat aún no lo ha bajado ni comprobado.'), '');
  assert.equal(ownText('Tramo importado de RiverMap: Packrafting.cat aún no lo ha bajado ni comprobado. Ojo con la presa.'), 'Ojo con la presa.');
});

test('distintivo, prohibición y rutas de ficheros', () => {
  assert.equal(riverMapNote({}), '');
  const h = riverMapNote({ rivermap: { id: 7, spots: '(<b>V</b>)', ban: true } });
  assert.match(h, /inf=7/); assert.match(h, /Posible prohibición/); assert.doesNotMatch(h, /<b>V/);
  assert.ok(isRm('rm-7') && !isRm('rm-siete') && !isRm(null));
  assert.equal(CONFIG.sectionUrl('rm-7'), '/data/rivermap/rm-7.json');
  assert.equal(CONFIG.sectionUrl('ara-x'), '/data/sections/ara-x.json');
});

test('los créditos citan RiverMap y la licencia ODbL', () => {
  const h = creditsHtml({ rivermap: { id: 7, date: '2026-12-21' }, links: {}, flow: {}, source: { row: 2 } });
  assert.match(h, /Riverzone/); assert.match(h, /Jonathan Riddell/); assert.match(h, /ODbL/);
});

test('en un tramo de RiverMap no se ofrece editar la ficha ni pedir el artículo', async () => {
  globalThis.localStorage ||= { getItem: () => null, setItem() {} };
  const { communityBar } = await import('../public/js/comunidad.js');
  const rm = communityBar({ id: 'rm-7', flow: {}, links: {} }), own = communityBar({ id: 'ara-x', flow: {}, links: {} });
  assert.doesNotMatch(rm, /\/editar\/|data-want/); assert.match(rm, /data-fix/);
  assert.match(own, /\/editar\//); assert.match(own, /data-want/);
});
