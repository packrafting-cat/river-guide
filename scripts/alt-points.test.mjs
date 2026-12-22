import test from 'node:test';
import assert from 'node:assert/strict';
import { altFix, fixEndNames } from './alt-points.mjs';

// Track recto hacia el norte: 0,1° ≈ 11,1 km.
const track = Array.from({ length: 101 }, (_, i) => [40 + i * 0.001, 1]);
const S = (o) => ({ kind: 'river', start: [40.01, 1], end: null, km: 11, putIn: 'Puente', takeOut: 'Club', ...o });

test('puntos en el río: extremos del GPX principales y alternativos con PK, confianza alta', () => {
  const f = altFix(S({}), track, { inPt: [40.01, 1], inName: 'Puente', inLink: 'a', outPt: [40.07, 1.001], outName: 'Club', outLink: 'b' });
  assert.equal(f.conf, 'alta');
  assert.deepEqual(f.start, [40, 1]);
  assert.deepEqual(f.end, [40.1, 1]);
  assert.deepEqual(f.alts.map((a) => [a.type, a.name, Math.round(a.pk)]), [['putin', 'Puente', 1], ['takeout', 'Club', 8]]);
});
test('GPX compartido, circular, slalom o lago: sin propuesta', () => {
  assert.equal(altFix(S({}), track, null, { shared: 2 }), null);
  assert.equal(altFix(S({}), track, null, { loop: true }), null);
  assert.equal(altFix(S({ slalom: true }), track), null);
  assert.equal(altFix(S({ kind: 'lake' }), track), null);
});
test('puntos en los extremos: nada que proponer', () => {
  assert.equal(altFix(S({ start: [40.001, 1], end: [40.1, 1] }), track), null);
});
test('un punto fuera del río o sitio distinto de la coordenada: confianza media', () => {
  assert.equal(altFix(S({ end: [40.05, 1.2] }), track).conf, 'media');
  assert.equal(altFix(S({ start: [40, 1], end: [40.05, 1] }), track, { outPt: [40.1, 1], outLink: 'b' }).conf, 'media');
});
test('km de la hoja = distancia entre sus puntos: el GPX es más largo, confianza media', () => {
  const f = altFix(S({ start: [40, 1], end: [40.05, 1], km: 5.5 }), track);
  assert.equal(f.conf, 'media');
  assert.match(f.why, /más largo/);
});
test('ya guardado en «Puntos»: no se repite y el nombre deja de ser el del principal', () => {
  const s = S({ start: [40, 1], end: [40.1, 1], points: [{ src: 'hoja', type: 'takeout', name: 'Club', lat: 40.07, lon: 1 }] });
  assert.equal(altFix(s, track, { outPt: [40.07, 1], outName: 'Club', outLink: 'b' }), null);
  fixEndNames([s]);
  assert.equal(s.takeOut, 'Final del track GPS');
  assert.equal(s.putIn, 'Puente');
});
test('desembarque casi al principio: confianza media', () => {
  assert.equal(altFix(S({ start: [40, 1], end: [40.01, 1] }), track).conf, 'media');
});
