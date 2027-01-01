/** Un GPX sin altitud (todo a cero, como el del Souloise) no da un perfil plano: la ficha pide la del terreno. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasEle } from '../public/js/profile-clean.js';
import { trackProfile } from './track-split.mjs';

const coords = Array.from({ length: 30 }, (_, i) => [44.757 + i * 0.001, 5.887]), s = { track: {}, kind: 'river' };
test('todo a cero, o con centímetros, no es altitud', () => {
  assert.equal(hasEle(coords.map(() => 0)), false); assert.equal(hasEle(coords.map((_, i) => i / 100)), false); assert.equal(hasEle(null), false);
  assert.equal(hasEle(coords.map((_, i) => 800 - i)), true);
});
test('la ficha no dice «desnivel 0» con un GPX sin altitud', () => {
  assert.equal(trackProfile(s, { source: 'GPX', coords, ele: coords.map(() => 0) }), null);
  assert.ok(trackProfile(s, { source: 'GPX', coords, ele: coords.map((_, i) => 800 - i) }).drop > 20);
});
