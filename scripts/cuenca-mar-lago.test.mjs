// Mares y lagos no tienen página en /cuencas/: la ficha no los enlaza. Y el buscador encuentra los canales por cualquiera de sus nombres.
import test from 'node:test';
import assert from 'node:assert/strict';
import { basinHtml, basinPath } from '../public/js/basins.js';
import { loadIndex, matches } from '../public/js/data.js';
test('la cuenca «Mar» o «Lago» sale sin enlace; las demás, con el suyo', () => {
  for (const n of ['Mar', 'Lago', 'Lago Siwa']) { assert.equal(basinPath(n), ''); assert.ok(!basinHtml(n).includes('href="/cuencas/')); }
  assert.equal(basinPath('Ebro'), '/cuencas/ebro/');
  assert.equal(basinPath('Marne'), '/cuencas/marne/');
});
test('un canal se encuentra por canal, slalom, eslalom o eslalon', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ r: 'Aude', s: 'Slalom Axat', tg: ['slalom'] }, { r: 'Sella', s: 'Clásico' }] });
  try {
    const [axat, sella] = await loadIndex();
    for (const q of ['canal axat', 'eslalon', 'eslálom', 'slalom']) { assert.ok(matches(axat, q), q); assert.ok(!matches(sella, q), q); }
  } finally { globalThis.fetch = real; }
});
