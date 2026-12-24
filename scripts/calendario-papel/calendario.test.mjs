import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cerca, enPapel, mes, semanaIso, utc } from './modelo.mjs';
import { A3, laminaMes } from './lamina.mjs';
const ev = (x) => ({ id: 'E1', name: 'Encuentro', country: 'ES', start: '2027-05-08', end: '2027-05-09', status: 'confirmed', type: 'encuentro', discipline: 'packraft', featured: true, own: false, ...x });
const medir = (s, z) => s.length * z * 0.55;
const lamina = (M) => laminaMes(M, { fotos: [{ src: 'x.jpg' }], pie: 'Pie' }, medir);
test('semana ISO en los cambios de año', () => {
  assert.equal(semanaIso(utc('2027-01-01')), 53); assert.equal(semanaIso(utc('2027-01-04')), 1); assert.equal(semanaIso(utc('2027-12-31')), 52);
});
test('en papel, solo Europa y lo propio', () => {
  assert.equal(enPapel(ev({ country: 'PL' })), true); assert.equal(enPapel(ev({ country: 'US' })), false); assert.equal(enPapel(ev({ country: 'MX', own: true })), true);
  assert.equal(enPapel(ev({ country: 'PL', featured: false })), false); assert.equal(enPapel(ev({ status: 'cancelled' })), false);
  assert.equal(cerca(ev({ country: null, name: 'Galicia y norte de Portugal' })), 0);
});
test('los de fuera de Europa solo entran en un mes con un evento o ninguno y si son de packraft', () => {
  const nz = ev({ id: 'NZ', country: 'NZ' }), curso = ev({ id: 'C', country: 'NZ', type: 'curso' }), kayak = ev({ id: 'K', country: 'CL', discipline: 'kayak' });
  const ids = (l) => mes(2027, 5, l, {}).semanas.flatMap((s) => s.barras.map((b) => b.e.id));
  assert.deepEqual(ids([nz, curso, kayak]), ['NZ']); assert.deepEqual(ids([nz, ev({})]).sort(), ['E1', 'NZ']); assert.deepEqual(ids([nz, ev({}), ev({ id: 'E2' })]), ['E1', 'E2']);
});
test('un evento a caballo de dos meses se corta en cada uno', () => {
  const M = mes(2027, 5, [ev({ start: '2027-04-29', end: '2027-05-02' })], {}), [b] = M.semanas[0].barras;
  assert.deepEqual([b.a, b.b], [5, 6]);
});
test('por confirmar: raya discontinua si es de aquí', () => {
  const r = lamina(mes(2027, 5, [ev({ status: 'pending' })], {})).filter((e) => e.t === 'rect' && e.raya);
  assert.equal(r.length, 1);
});
test('por confirmar de fuera, o sin día concreto: al pie, sin barra', () => {
  const M = mes(2027, 5, [ev({ status: 'pending', country: 'PL' })], {});
  assert.equal(M.pie.length, 1); assert.equal(M.semanas.flatMap((s) => s.barras).length, 0);
});
test('un festivo sin comunidad pinta el día de rojo; uno autonómico, no', () => {
  const color = (f) => lamina(mes(2027, 5, [], { '2027-05-12': [f] })).find((e) => e.str === '12').fill;
  assert.equal(color({ nombre: 'Fiesta' }), '#d62828'); assert.notEqual(color({ nombre: 'Fiesta', donde: 'CM' }), '#d62828');
});
test('si no caben todos, los que sobran van al pie y nada se pierde', () => {
  const muchos = Array.from({ length: 9 }, (_, i) => ev({ id: 'E' + i, name: 'Encuentro número ' + i })), L = lamina(mes(2027, 5, muchos, {}));
  assert.ok(L.fuera.length > 0); assert.equal(L.filter((e) => /^Encuentro número/.test(e.str || '')).length + L.fuera.length, 9);
});
test('con los eventos de la guía, ninguna barra sale de la cuadrícula', () => {
  const eventos = JSON.parse(readFileSync(new URL('../../public/data/eventos.json', import.meta.url))), festivos = JSON.parse(readFileSync(new URL('festivos-2027.json', import.meta.url)));
  for (let m = 1; m <= 12; m++) {
    const L = lamina(mes(2027, m, eventos, festivos));
    for (const e of L.slice(1)) if (e.t === 'rect') assert.ok(e.x >= 11.9 && e.x + e.w <= A3.w - 11.9 && e.y + e.h <= 407, `mes ${m}`);
  }
});
