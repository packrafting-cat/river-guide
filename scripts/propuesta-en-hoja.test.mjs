// Aviso antes de marcar una propuesta como añadida a la hoja. node --test scripts/propuesta-en-hoja.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { findInSheet, markQuestion } from '../public/js/propuesta-en-hoja.js';

const index = [{ id: 't4', r: 'Alberche', s: 'T4 Burgohondo - Navaluenga', c: 'España', p: [40.398733, -4.77005], e: [40.408017, -4.708233] },
  { id: 'lago', r: 'Lago', s: 'Sanabria', c: 'España', p: [42.1, -6.7], e: [42.1, -6.7] }];
const rows = [{ r: 'Esca', s: 'Burgui - Sigues', row: 387 }, { r: 'Alberche', s: 'T1 El Inefable', row: 831 }];

test('tramo que no está en la hoja', () => {
  assert.equal(findInSheet({ river: 'Lago Verde', startLat: '-2.499537', startLon: '-54.95135', endLat: '-2.502507', endLon: '-54.955502' }, index, rows), null);
  assert.equal(findInSheet({ river: 'Alberche', section: 'T9 Otro' }, index, rows), null);
  assert.equal(findInSheet({}, index, rows), null);
});
test('por el nombre, también si uno es más largo', () => {
  assert.equal(findInSheet({ river: 'Río Esca', section: 'Burgui - Sigues' }, index, rows).row, 387);
  assert.equal(findInSheet({ river: 'Alberche', section: 'T1 El Inefable. Navalosa a garganta Fernandina' }, index, rows).row, 831);
});
test('por los puntos, aunque el río esté mal puesto', () => {
  const f = findInSheet({ river: 'Burgohondo', section: 'Burgohondo – Navaluenga', startLat: '40.398733', startLon: '-4.77005', endLat: '40.408017', endLon: '-4.708233' }, index, rows);
  assert.equal(f.name, 'Alberche · T4 Burgohondo - Navaluenga');
});
test('la pregunta siempre dice que no escribe en la hoja', () => {
  for (const q of [markQuestion(null), markQuestion(null, false), markQuestion({ name: 'X', row: 3 })]) assert.match(q, /NO escribe en la hoja/);
  assert.match(markQuestion(null), /no aparece en la hoja/);
});
