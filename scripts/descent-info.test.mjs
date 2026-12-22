import test from 'node:test';
import assert from 'node:assert/strict';
import { descentInfo, descentInfoHtml, namesIn, safeName, safeText } from './descent-info.mjs';
const card = { section: 'Tramo clásico', km: 5, grade: 'III-IV', putIn: 'Puente', takeOut: 'Playa', transport: 'Dos coches', rating: 4, description: 'La ficha', links: { wikiloc: 'https://www.wikiloc.com/x/ruta-123456', blog: 'https://blog.packrafting.cat/a' }, videos: [{ url: 'https://youtu.be/aaaaaaaaaaa' }] };
const same = { section: 'Tramo clasico', km: 5.2, grade: 'III-IV', putIn: 'Puente', takeOut: 'playa', transport: 'Dos coches', rating: 4, description: 'La ficha', wikiloc: 'https://es.wikiloc.com/y/ruta-123456', blog: 'https://blog.packrafting.cat/a/', videos: [{ url: 'https://youtu.be/aaaaaaaaaaa' }] };
test('un descenso igual que la ficha no añade nada', () => assert.equal(descentInfo(same, card), null));
test('solo se guarda lo que cambia', () => {
  assert.deepEqual(descentInfo({ ...same, section: 'Clásico más superior', km: 9, grade: 'IV', wikiloc: 'https://es.wikiloc.com/y/ruta-999999', rating: 5 }, card),
    { nm: 'Clásico más superior', k: 9, g: 'IV', s: 5, w: 'https://es.wikiloc.com/y/ruta-999999' });
});
test('una celda vacía no es una diferencia', () => assert.equal(descentInfo({ section: '', km: null, grade: null, videos: [] }, card), null));
test('no se publican textos que nombran a personas', () => {
  for (const t of ['Bajada con Luis', 'Clasico amb Cathy', "T1 amb la gent d'Espemo", 'Tramo facil con Dell Simancas y pareja']) assert.equal(safeName(t), null, t);
  for (const t of ['De Sort a Rialp', 'T5 Otona. Sota una tormenta forta', 'Tramo con presa']) assert.equal(safeName(t), t);
  assert.equal(safeText('Bajamos Fredy y Jose'), null);
});
test('el HTML escapa y no sale vacío', () => {
  assert.equal(descentInfoHtml(null), '');
  const h = descentInfoHtml({ nm: '<b>', k: 9.5, s: 4 });
  assert.match(h, /&lt;b&gt;/); assert.match(h, /9,5 km/); assert.match(h, /4 de 5/);
});
test('un texto con el nombre de un compañero no se publica', () => {
  const names = namesIn('Carlos Izquierdo, Pablo');
  assert.equal(descentInfo({ ...same, description: 'Carlos nos hace un master del tramo clásico' }, card, names), null);
  assert.ok(descentInfo({ ...same, description: 'Bajamos dos veces este tramo, mañana y tarde' }, card, names).x);
});
