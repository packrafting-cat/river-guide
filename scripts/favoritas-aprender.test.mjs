import test from 'node:test';
import assert from 'node:assert/strict';
import { ACIERTO, acierto, aprender, ejemplos, progreso, puntuar, toca, vector } from '../public/admin/favoritas/aprender.js';

const m = (si, no, cal = 0) => [...Array(si).fill({ nivel: 1 }), ...Array(no).fill({ nivel: -1 }), ...Array(cal).fill({ nivel: 0, cal: 'paisajes' })];
let s = 11; const azar = () => (s = (s * 16807) % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(azar())) * Math.cos(2 * Math.PI * azar());
/** 1.280 rasgos de mentira: ruido, y unos pocos que van con el gusto. */
const una = (si, i, senal) => ({ si, dia: `d${i % 23}`, v: vector(Float32Array.from({ length: 1280 }, (_, k) => Math.max(0, 20 + 14 * gauss() + (k < 60 ? (si ? senal : -senal) : 0))), { w: 4000, h: 3000 }) });
const muchas = (n, senal, parte = 0.35) => Array.from({ length: n }, (_, i) => una(i % 100 < parte * 100, i * 7, senal));

test('cuántas faltan: 200 y al menos 40 de cada; las candidatas a calendario no cuentan', () => {
  assert.equal(progreso([]).faltan, 200); assert.equal(progreso(m(0, 0, 130)).faltan, 200); assert.equal(ejemplos(m(2, 3, 9)).length, 5);
  assert.deepEqual([progreso(m(100, 60)).faltan, progreso(m(100, 100)).faltan, progreso(m(195, 5)).faltan, progreso(m(190, 5)).faltan], [40, 0, 35, 35]);
  assert.match(progreso(m(195, 5)).texto, /faltan 35 fotos; entre ellas, al menos 35 descartadas\.$/); assert.match(progreso(m(100, 99)).texto, /falta 1 foto\.$/); assert.equal(progreso(m(100, 100)).texto, '');
});
test('una descartada por borrosa o por otro defecto no enseña nada; con nivel, sí', () => assert.equal(ejemplos([{ nivel: -1 }, { nivel: -1, defecto: 'borrosa' }, { nivel: 0, defecto: 'otro' }, { nivel: 2, defecto: 'otro' }]).length, 2));
test('aprende un gusto y lo aplica a fotos que no ha visto', async () => {
  const x = await aprender(muchas(220, 5)); assert.ok(x.acierto > 0.8, `acierto ${x.acierto}`);
  const l = muchas(200, 5), p = l.map((e) => puntuar(x, e.v)); assert.ok(acierto(p, l.map((e) => e.si)) > 0.8);
  const de = (si) => l.filter((e) => e.si === si), pasan = (a) => a.filter((e) => puntuar(x, e.v) >= x.umbral).length / a.length; assert.ok(pasan(de(true)) > 0.3 && pasan(de(false)) < 0.2, `${pasan(de(true))} ${pasan(de(false))}`);
});
test('si no hay ningún criterio que aprender, lo dice en vez de proponer', async () => { const x = await aprender(muchas(220, 0)); assert.ok(x.acierto < ACIERTO, `acierto ${x.acierto}`); });
test('acierto por parejas, y cuándo volver a aprender', () => {
  assert.equal(acierto([0.9, 0.2, 0.5], [1, 0, 0]), 1); assert.equal(acierto([0.1, 0.2], [1, 0]), 0); assert.equal(acierto([0.5, 0.5], [1, 0]), 0.5);
  assert.deepEqual([toca(null, 200), toca({ n: 200 }, 210), toca({ n: 200 }, 220)], [true, false, true]);
});
