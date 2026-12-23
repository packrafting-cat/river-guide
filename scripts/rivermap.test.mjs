import test from 'node:test';
import assert from 'node:assert/strict';
import { candidate, sameRiver, normalize, fingerprint, simplify, gradeRange, countryName } from './external/rivermap-match.mjs';

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const raw = (o = {}) => ({ id: 9, uuid: U(9), river: 'Barrosa', section: 'Parzan - Bielsa', type: 'section', latstart: 42.66, lngstart: 0.2, latend: 42.63, lngend: 0.22, generalGrade: 'IV', country: 'ES',
  calibration: { stationUuid: U(1), units: 'm³/s', lw: 2, mwMin: null, mw: 5, mwMax: null, hw: 9, isIndirect: false }, ...o });
const our = (o = {}) => ({ id: 'x', row: 5, river: 'Barrosa', section: 'T1', country: 'España', start: [42.66, 0.2], end: [42.63, 0.22], map: true, rmId: null, uuid: null, ...o });

test('río nuevo con datos completos: verde', () => {
  const c = candidate(raw(), []);
  assert.deepEqual([c.light, c.kind, c.action, c.c], ['verde', 'rio-nuevo', 'add', 'España']);
});
test('mismo tramo con otro nombre: verde y propone enlazar, no crear', () => {
  const c = candidate(raw(), [our()]);
  assert.deepEqual([c.light, c.action, c.targets[0].id], ['verde', 'same', 'x']);
});
test('dos fichas posibles o sin desembarque: naranja', () => {
  assert.equal(candidate(raw(), [our(), our({ id: 'y' })]).light, 'naranja');
  assert.equal(candidate(raw(), [our({ end: null })]).light, 'naranja');
});
test('fila sin coordenadas del mismo río: naranja, no se duplica a ciegas', () => {
  const c = candidate(raw({ river: 'Leizaran' }), [our({ river: 'Leitzaran', start: null, end: null, map: false })]);
  assert.deepEqual([c.light, c.kind], ['naranja', 'sin-coordenadas']);
});
test('solape parcial: variante; tramos seguidos: tramo nuevo', () => {
  assert.equal(candidate(raw(), [our({ end: [42.60, 0.24] })]).kind, 'variante');
  assert.equal(candidate(raw(), [our({ start: [42.70, 0.15], end: [42.66, 0.2] })]).kind, 'tramo-nuevo');
});
test('ya enlazado: comprueba los extremos', () => {
  assert.equal(candidate(raw(), [our({ rmId: 9 })]).light, 'verde');
  assert.equal(candidate(raw(), [our({ rmId: 9, start: [42.5, 0.2] })]).light, 'naranja');
  assert.equal(candidate(raw(), [our({ rmId: 9 }), our({ id: 'y', rmId: 9, section: 'Otro nombre' })]).light, 'naranja');
  assert.equal(candidate(raw(), [our({ rmId: 9 }), our({ id: 'y', rmId: 9 })]).light, 'verde'); // fila repetida = otro descenso
});
test('prohibido: se puede importar, pero nunca en verde', () => {
  for (const s of ['Upper (Prohibited!)', 'Upper / Illegal', 'Alto / Illegale']) {
    const c = candidate(raw({ section: s }), []);
    assert.deepEqual([c.light, c.prohibited, c.action], ['naranja', true, 'add']);
  }
});
test('coordenadas imposibles: rojo', () => {
  assert.equal(candidate(raw({ latstart: null }), []).light, 'rojo');
  assert.equal(candidate(raw({ latend: 0.22, lngend: 0.22 }), []).light, 'rojo');
});
test('país corregido por coordenadas', () => {
  const c = candidate(raw({ country: 'CZ' }), [], { countryAt: () => ['PL'] });
  assert.deepEqual([c.light, c.c], ['naranja', 'Polonia']);
});
test('caudal: conserva unidades, distingue vacío y avisa si falta la unidad', () => {
  assert.equal(normalize(raw()).flow.units, 'm³/s');
  assert.equal(normalize(raw({ calibration: { units: 'cm', lw: null, mw: null, hw: null } })).flow, null);
  assert.equal(candidate(raw({ calibration: { lw: 1, mw: 2, hw: 3 } }), []).light, 'naranja');
  assert.equal(candidate(raw({ calibration: { units: 'cm', lw: 9, mw: 2, hw: 3 } }), []).light, 'naranja');
});
test('nombres de río', () => {
  assert.equal(sameRiver('Isarco/Eisack', 'Eisack'), 2);
  assert.equal(sameRiver('Río Ésera', 'Esera'), 2);
  assert.equal(sameRiver('Aragón Subordán', 'Subordan'), 1);
  assert.equal(sameRiver('Una', 'Lima'), 0);
  assert.equal(sameRiver('Ara', 'Arga'), 0);
});
test('huella, dificultad, país y simplificación', () => {
  assert.equal(fingerprint(normalize(raw())), fingerprint(normalize(raw())));
  assert.notEqual(fingerprint(normalize(raw())), fingerprint(normalize(raw({ generalGrade: 'V' }))));
  assert.deepEqual(gradeRange('III-IV'), [3, 4]); assert.deepEqual(gradeRange('V+'), [5, 5]); assert.deepEqual(gradeRange(''), [null, null]);
  assert.equal(countryName('BA'), 'Bosnia y Herzegovina');
  assert.equal(simplify([[42, 0], [42.0000001, 0.001], [42, 0.002]]).length, 2);
});
