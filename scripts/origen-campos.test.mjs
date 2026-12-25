/** De dónde sale cada dato de una propuesta y qué conviene mirar antes de aprobarla. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { alertsOf, inferOrigin, isLoop, originOf, originView } from '../public/js/origen-campos.js';

const stats = { km: 9.1, loop: true, start: [40.364672, -1.207047], end: [40.363765, -1.206907], movingHours: null, dateStart: null };
const lake = { river: 'Arquillo', country: 'España', putIn: 'Teruel', takeOut: 'Teruel', km: '9,1', difficulty: 'I', water: 'lake', date: '2026-12-25', startLat: '40.364672', startLon: '-1.207047', endLat: '40.363765', endLon: '-1.206907', story: 'suunto' };
const texts = (p, level) => alertsOf(p).filter((a) => !level || a.level === level).map((a) => a.text).join('\n');

test('lo rellenado solo conserva su origen hasta que el autor lo cambia', () => {
  const auto = { km: { v: '9,1', s: 'gpx' }, putIn: { v: 'Teruel', s: 'mapa' }, difficulty: { v: 'II', s: 'ia' } };
  assert.deepEqual(originOf({ km: '9,1', putIn: 'Presa', difficulty: 'II', description: 'Bonito', story: 'x', _ext: {}, food: '' }, auto), { km: 'gpx', putIn: 'autor', difficulty: 'ia', description: 'autor' });
});
test('una propuesta antigua: se deduce del GPX, y lo que no se sabe se dice', () => {
  const o = inferOrigin({ fields: lake, stats });
  assert.deepEqual([o.km, o.startLat, o.endLon, o.putIn, o.river, o.difficulty, o.water, o.date], ['gpx', 'gpx', 'gpx', 'duda', 'duda', 'autor', 'autor', 'autor']);
  assert.equal(inferOrigin({ fields: { difficulty: 'III' }, ai: true }).difficulty, 'duda');
  assert.equal(originView({ fields: lake, stats, origin: { putIn: 'mapa', km: 'nada' } }).putIn, 'mapa');
  assert.equal(originView({ fields: lake, stats, origin: { km: 'nada' } }).km, 'gpx');
});
test('circular: manda lo que diga la ficha', () => {
  assert.deepEqual([isLoop({}, stats), isLoop({ loop: 'n' }, stats), isLoop({ loop: 's' }, null), isLoop({}, null)], [true, false, true, false]);
});
test('avisos: embalse circular', () => {
  assert.match(texts({ fields: lake, stats, gpx: 'p11' }, 'info'), /Ruta circular por el agua\. El GPX empieza y acaba a 102 m\.[\s\S]*«AT»[\s\S]*estimación/);
  assert.match(texts({ fields: lake, stats, gpx: 'p11' }, 'warn'), /Falta el nombre del tramo[\s\S]*se llaman igual/);
  assert.doesNotMatch(texts({ fields: lake, stats, gpx: 'p11' }), /cómo se vuelve/);
});
test('avisos: río circular sin decir cómo se vuelve, y datos que no cuadran', () => {
  const f = { ...lake, water: 'river', section: 'A – B', takeOut: 'Otro', km: '12', startLat: '40.40' };
  assert.match(texts({ fields: f, stats }, 'warn'), /cómo se vuelve[\s\S]*12 km y el GPX mide 9,1 km[\s\S]*embarque está a 3,9 km/);
  assert.match(texts({ fields: { ...f, loop: 'n' }, stats }, 'warn'), /dice que no es circular/);
  assert.equal(texts({ fields: { section: 'A – B', river: 'Ésera', putIn: 'A', takeOut: 'B', km: '9' }, stats: { km: 9.1 } }, 'warn'), '');
});
