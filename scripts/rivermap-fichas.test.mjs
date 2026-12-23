import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { asRutas, endsOf, ownText } from './rivermap-layer.mjs';
import { riverMapNote } from '../public/js/tramo-info.js';
import { CONFIG, isRm } from '../public/js/config.js';
import { creditsHtml } from './section-pages.mjs';
import { riverMapId, riverMapLink } from '../public/js/rivermap-enlace.js';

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
  assert.match(h, /hinweise\.php\?id=7"/); assert.match(h, /Posible prohibición/); assert.doesNotMatch(h, /<b>V/);
  assert.ok(isRm('rm-7') && !isRm('rm-siete') && !isRm(null));
  assert.equal(CONFIG.sectionUrl('rm-7'), '/data/rivermap/rm-7.json');
  assert.equal(CONFIG.sectionUrl('ara-x'), '/data/sections/ara-x.json');
});

test('los créditos citan RiverMap y la licencia ODbL', () => {
  const h = creditsHtml({ rivermap: { id: 7, date: '2026-12-21' }, links: {}, flow: {}, source: { row: 2 } });
  assert.match(h, /Riverzone/); assert.match(h, /Jonathan Riddell/); assert.match(h, /ODbL/);
});

test('en un tramo de RiverMap no se ofrece editar la ficha ni pedir el artículo', async () => {
  // comunidad.js es del navegador: se prueba solo la botonera, con lo mínimo de su entorno.
  const src = await readFile(new URL('../public/js/comunidad.js', import.meta.url), 'utf8');
  const body = src.match(/export function communityBar\(d[^\n]*\{\n[\s\S]*?\n\}/)[0].replace('export ', '');
  const bar = new Function('favorites', 'wishlist', 'esc', 'goLabel', 'flowWatchable', 'published', `${body}; return communityBar;`)(
    () => new Set(), () => new Set(), String, () => '', () => false, () => false);
  for (const opt of [undefined, { compact: true }]) {
    const rm = bar({ id: 'rm-7' }, opt), own = bar({ id: 'ara-x' }, opt);
    assert.doesNotMatch(rm, /\/editar\/|data-want/); assert.match(rm, /data-fix/);
    assert.match(own, /\/editar\//); assert.match(own, /data-want/);
    // Avisar de un peligro queda siempre a la vista, fuera de «Más».
    assert.match(own.replace(/<details[\s\S]*<\/details>/, ''), /data-danger/);
  }
});

test('los enlaces a tramos van a su página, no al mapa: la app instalada de RiverMap ignora el tramo', () => {
  const page = 'https://rivermap.org/hinweise.php?id=1121';
  for (const u of ['https://rivermap.org/map/?inf=1121', 'https://rivermap.org/map/?inf=1121#qKz---XEmj', 'https://www.rivermap.org/map/?lang=fr&inf=1121', page]) {
    assert.equal(riverMapLink(u), page); assert.equal(riverMapId(u), 1121);
  }
  for (const u of ['https://maps.app.goo.gl/abc?inf=3', 'https://rivermap.org/', null]) { assert.equal(riverMapLink(u), u); assert.equal(riverMapId(u), null); }
});

test('la X de RiverMap sale como aviso, aparte de los grados de los pasos', () => {
  const h = (spots) => riverMapNote({ rivermap: { id: 7, spots } });
  assert.match(h('(X)'), /Un paso marcado con una X/); assert.doesNotMatch(h('(X)'), /Pasos concretos/);
  assert.match(h('(V+,X,X)'), /Pasos concretos:<\/span> V\+/); assert.match(h('(V+,X,X)'), /2 pasos marcados con una X/);
  assert.doesNotMatch(h('(V)'), /marcado/); assert.doesNotMatch(h(null), /marcado|Pasos concretos/);
});
