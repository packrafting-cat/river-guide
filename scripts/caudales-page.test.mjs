import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import ui3 from '../i18n/ui3.mjs';
import { analyse, disagree, flowMain } from './caudales-page.mjs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const r = (src, min, gmin, gmax, max, on = 'q') => ({ src, on, min, gmin, gmax, max });
const s = (id, x = {}) => ({ id, river: 'Río', section: id, country: 'España', verified: true, kind: 'river', start: [42, 1], end: [42.05, 1], ...x });

test('no coinciden: más del doble en el ideal o en el máximo, y solo entre rangos de la misma magnitud', () => {
  assert.ok(disagree([r('a', 10, 20, 70, 200), r('b', 14, null, null, 25)]));
  assert.ok(!disagree([r('a', 10, 20, 70, 200), r('b', 12, 25, 80, 220)]));
  assert.ok(!disagree([r('a', 10, 20, 70, 200), r('b', 0.4, 0.6, 1, 1.5, 'h')]));
});
test('un caso sale en un solo grupo y desaparece al tener rango', () => {
  const rm = { type: 'section', uuid: 'u', id: 7, p: [42, 1], e: [42.05, 1], url: 'https://rivermap.org/map/?inf=7', flow: { units: 'cm', lw: 30, mw: 50 } };
  const flow = { stations: [{ src: 'hubeau', id: 'x', api: true }] };
  const a = analyse([s('uno', { flow }), s('dos', { start: [40, 1], end: [40.1, 1], flow }), s('tres', { start: [38, 1], flow: { gauge: 'Mínimo 8 m³/s en X.' } })], { candidates: [rm], doubt: { uno: [['RiverApp', '1 / 2 / 3']] } });
  assert.deepEqual([a.rm.length, a.unit.length, a.cited.length, a.none.length, a.live], [1, 0, 1, 1, 2]);
  const b = analyse([s('uno', { flow: { ...flow, ranges: [r('Rivermap', 1, 2, 3, 4)] } })], { candidates: [rm] });
  assert.deepEqual([b.rm.length, b.ours.ok], [0, 1]);
});
test('la página escapa los datos, está en el pie y todos sus textos fijos están traducidos', () => {
  const html = flowMain(analyse([s('x', { river: '<img>', flow: { stations: [{ api: true }] } })]));
  assert.ok(!html.includes('<img>'));
  for (const p of ['guia', 'privacidad', 'caudales']) assert.match(read(`../public/${p}/index.html`), /<footer[\s\S]*href="\/caudales\/"/, p);
  assert.ok(existsSync(new URL('../public/caudales/index.html', import.meta.url)));
  const known = new Set(ui3.map((x) => x[0]));
  for (const t of ['Qué falta por resolver', 'Proponer un rango', 'Cuántos tramos tienen rango', '* Orientativo: compara el medidor con un solo rango.']) assert.ok(known.has(t), t);
});
