import test from 'node:test';
import assert from 'node:assert/strict';
import { descentInfo, descentInfoHtml, publicNote, dropCopiedNotes, shownAlbums } from './descent-info.mjs';
const card = { section: 'Tramo clásico', km: 5, grade: 'III-IV', putIn: 'Puente', takeOut: 'Playa', transport: 'Dos coches', rating: 4, description: 'La ficha', links: { wikiloc: 'https://www.wikiloc.com/x/ruta-123456', blog: 'https://blog.packrafting.cat/a' }, videos: [{ url: 'https://youtu.be/aaaaaaaaaaa' }] };
const same = { section: 'Tramo clasico', km: 5.2, grade: 'III-IV', putIn: 'Puente', takeOut: 'playa', transport: 'Dos coches', rating: 4, description: 'La ficha', wikiloc: 'https://es.wikiloc.com/y/ruta-123456', blog: 'https://blog.packrafting.cat/a/', videos: [{ url: 'https://youtu.be/aaaaaaaaaaa' }] };
test('un descenso igual que la ficha no añade nada', () => assert.equal(descentInfo(same, card), null));
test('solo se guarda lo que cambia', () => {
  assert.deepEqual(descentInfo({ ...same, section: 'Clásico más superior', km: 9, grade: 'IV', wikiloc: 'https://es.wikiloc.com/y/ruta-999999', rating: 5 }, card),
    { nm: 'Clásico más superior', k: 9, g: 'IV', s: 5, w: 'https://es.wikiloc.com/y/ruta-999999' });
});
test('una celda vacía no es una diferencia', () => assert.equal(descentInfo({ section: '', km: null, grade: null, videos: [] }, card), null));
test('se publican los nombres de personas y las notas', () => {
  assert.equal(descentInfo({ ...same, section: 'Bajada con Luis' }, card).nm, 'Bajada con Luis');
  assert.equal(descentInfo({ ...same, notes: 'Borja nos hace de guia' }, card).o, 'Borja nos hace de guia');
  assert.match(descentInfoHtml({ o: 'Amb <Laia>' }), /Amb &lt;Laia&gt;/);
});
test('de las notas se quitan las frases de gestión', () => {
  assert.equal(publicNote('Descenso realizado el 10/12/2026 con Raquel. Mismo tramo que el 23/11/2025. Sin nuevo Wikiloc ni publicación; se reutilizan los enlaces existentes.'), 'Descenso realizado el 10/12/2026 con Raquel. Mismo tramo que el 23/11/2025.');
  assert.equal(publicNote('Descenso personal confirmado por Sergi; 14,9 km personales.'), null);
  assert.equal(publicNote('Llamar al 600 123 456'), null);
});
test('una nota copiada solo vale para su primer día', () => {
  const e = [['2025-06-29', 'b'], ['2023-06-24', 'b'], ['2023-06-25', 'c'], ['2023-06-26', 'b']].map(([d, id]) => ({ d, id, x: { o: 'Primer día con Carlos' } }));
  dropCopiedNotes(e);
  assert.deepEqual(e.map((q) => !!q.x), [false, true, true, false]);
});
test('el HTML escapa y no sale vacío', () => {
  assert.equal(descentInfoHtml(null), '');
  const h = descentInfoHtml({ nm: '<b>', k: 9.5, s: 4 });
  assert.match(h, /&lt;b&gt;/); assert.match(h, /9,5 km/); assert.match(h, /4 de 5/);
});
test('sin artículo propio, solo salen los álbumes que la ficha ya enseña', () => {
  const links = { photos: 'https://photos.app.goo.gl/A', photos2: 'https://photos.app.goo.gl/B' };
  assert.deepEqual(shownAlbums(['https://photos.app.goo.gl/B', 'https://photos.app.goo.gl/B', 'https://photos.app.goo.gl/C'], links), ['https://photos.app.goo.gl/B']);
  assert.deepEqual(shownAlbums(['https://photos.app.goo.gl/B'], {}), []);
  assert.deepEqual(shownAlbums(undefined, undefined), []);
});
