import test from 'node:test';
import assert from 'node:assert/strict';
import { grade, candidate, licenseOf, wwId, lineOf } from './external/wwguide-tramos.mjs';

const node = (x = {}) => ({ id: '11111111-2222-3333-4444-555555555555', name: 'Classic', difficulty: 2.5, difficultyXtra: 'III+', distance: 6, river: { name: 'Tea' }, region: { id: 'r', name: 'Galicia' },
  putIn: { coordinates: [-8.45, 42.23, 100] }, takeOut: { coordinates: [-8.5, 42.2, 50] }, seasonNumeric: [], tags: [], ...x });
const ours = (x = {}) => ({ id: 'tea-a', row: 5, river: 'Río Tea', section: 'A', start: [42.23, -8.45], end: [42.2, -8.5], map: true, web: true, uuid: null, ...x });

test('grado decimal a romano, con el paréntesis', () => {
  assert.equal(grade(2.5, 'III+'), 'II-III (III+)'); assert.equal(grade(4), 'IV'); assert.equal(grade(4, '(V, X)'), 'IV (V, X)'); assert.equal(grade(0), ''); assert.equal(grade(6), 'VI');
});
test('cruce: río nuevo, el mismo tramo, fila sin coordenadas y ya enlazado', () => {
  assert.deepEqual([candidate(node(), []).kind, candidate(node(), []).light], ['rio-nuevo', 'verde']);
  assert.equal(candidate(node(), [ours()]).kind, 'mismo');
  assert.equal(candidate(node(), [ours({ start: null, end: null })]).kind, 'sin-coordenadas');
  assert.equal(candidate(node(), [ours({ uuid: node().id })]).kind, 'enlazado');
  assert.equal(candidate(node(), []).p[0], 42.23, 'latitud primero');
});
test('datos dudosos: sin embarque, ola, km imposibles', () => {
  assert.equal(candidate(node({ putIn: null }), []).light, 'rojo');
  assert.equal(candidate(node({ takeOut: { coordinates: [-8.45, 42.23] } }), []).light, 'naranja');
  assert.match(candidate(node({ distance: 1 }), []).why.join(), /Dice 1 km/);
});
test('licencia: tramo, región y general; las cerradas y ND quedan señaladas', () => {
  assert.equal(licenseOf(node()).open, true);
  assert.equal(licenseOf(node({ region: { license: { name: 'Copyrighted', url: null } } })).open, false);
  assert.equal(licenseOf(node({ license: { name: 'ND', url: 'https://creativecommons.org/licenses/by-nc-nd/4.0/' } })).open, false);
  assert.equal(candidate(node({ license: { name: 'Copyrighted', url: null } }), []).light, 'naranja');
});
test('no guarda la descripción de sus autores; enlace y trazado', () => {
  assert.ok(!JSON.stringify(candidate(node({ description: 'TEXTO AJENO' }), [])).includes('TEXTO AJENO'));
  assert.equal(wwId('https://whitewater.guide/regions/a/sections/889467EA-c2fa-11ea-a7e6-3b85c63e314c'), '889467ea-c2fa-11ea-a7e6-3b85c63e314c');
  assert.equal(lineOf(node({ shape: [[0, 0], [1, 1]] })), null);
});
