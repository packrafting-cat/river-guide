// Wrapped del año (/wrapped/): cifras, lugares, aventuras y lo que se puede cambiar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { FLAGS, wrapped, placesOf, communityOf, defaultYear, slidesFor, cleanDesign, photosFor, isOwnPhoto, yearsOf, rowsOf } from '../public/js/wrapped-modelo.js';
import { traerFoto } from '../functions/_lib/laminas.js';

const people = [{ id: 'ana', name: 'Ana', owner: 1, km: 900, descents: 50, first: '2010-05-01' }, { id: 'leo', name: 'Leo' }, { id: 'mar', name: 'Mar' }];
const row = (d, r, kp, x = {}) => ({ d, r, c: 'España', kp, n: 1, ...x });
const cal = [
  row('2026-05-02', 'Segre', 10, { cs: ['España', 'Catalunya'], rg: 'Lleida', p: ['leo'], po: 2 }), row('2026-05-02', 'Segre', 5.25, { cs: ['España', 'Catalunya'], rg: 'Lleida', p: ['leo'] }),
  row('2026-09-03', 'Tay', 20, { c: 'Reino Unido', cs: ['Reino Unido', 'Escocia'], rg: 'Escocia', id: 'tay', p: ['leo', 'mar'] }),
  row('2026-10-01', 'Ésera', 7, { rg: 'Huesca', p: ['leo'], cm: 1 }), row('2026-11-01', 'Pindar', 99, { c: 'India', v: 1, p: ['leo'] }), row('2025-03-01', 'Sil', 8, { rg: 'Galicia', n: 2 }),
];
const trips = [{ id: 'esc', status: 'hecha', name: 'Escocia 2026: Tay', start: '2026-09-01', end: '2026-09-06', countries: ['Reino Unido'], sections: [{ id: 'tay' }] }];

test('las cifras son las del registro: sin visitas, y sin contar dos veces el día', () => {
  const w = wrapped(cal, people[1], people, trips, '2026');
  assert.deepEqual([w.km, w.n, w.days, w.rivers, w.active], [42.25, 4, 3, 3, 3]);
  assert.equal(w.months[4], 15.25);
  assert.deepEqual(w.crew.map((c) => [c.id, c.days]), [['ana', 2], ['mar', 1]]); // la titular no iba en el de la comunidad
});
test('España y Reino Unido llevan todo lo suyo; Catalunya y Escocia salen además aparte', () => {
  const w = wrapped(cal, people[1], people, trips, '2026');
  assert.deepEqual(w.places.map((p) => [p.name, p.km]), [['España', 22.25], ['Reino Unido', 20], ['Escocia', 20], ['Catalunya', 15.25]]);
  assert.equal(Math.round(w.abroad * 1000), Math.round(20 / 42.25 * 1000));
  assert.deepEqual(placesOf({ c: 'Suiza-Francia', cs: ['Suiza-Francia', 'Suiza', 'Francia'] }), ['Suiza', 'Francia']);
  assert.equal(communityOf({ c: 'España', rg: 'Pirineos Lleida' }), 'Catalunya'); assert.equal(communityOf({ c: 'España', rg: 'Castellón' }), 'Comunitat Valenciana'); assert.equal(communityOf({ c: 'Francia', rg: 'Pais Vasco Frances' }), '');
});
test('las aventuras juntan expediciones y ríos, por fecha', () => {
  assert.deepEqual(wrapped(cal, people[1], people, trips, '2026').adventures.map((a) => [a.name, a.trip]), [['Segre', false], ['Escocia', true], ['Ésera', false]]);
});
test('año sin descensos, año propuesto y lo de siempre', () => {
  assert.equal(wrapped(cal, people[2], people, trips, '2024'), null);
  assert.deepEqual(yearsOf(rowsOf(cal, people[0])), ['2026', '2025']);
  assert.equal(defaultYear(['2027', '2026'], new Date(2027, 0, 3)), '2026'); assert.equal(defaultYear(['2026', '2025'], new Date(2026, 11, 27)), '2026');
  const w = wrapped(cal, people[0], people, trips, '2026'); assert.equal(w.ever.km, 900); assert.equal(w.ever.since, '2010');
  assert.ok(!slidesFor(wrapped(cal, people[2], people, trips, '2026')).some((s) => ['rios', 'siempre'].includes(s.id)));
});
test('solo se proponen fotos de los álbumes de la guía', () => {
  const lh = 'https://lh3.googleusercontent.com/pw/abc';
  assert.deepEqual(photosFor([{ im: 'https://www.eauxvives.org/img/x.jpg' }, { im: `${lh}=w200`, d: '', r: '' }]).map((p) => p.src), [lh]);
  assert.ok(!isOwnPhoto('https://lh3.googleusercontent.com.evil.com/pw/abc'));
});
test('lo guardado no puede cambiar cifras ni traer fotos de fuera', () => {
  const d = cleanDesign({ km: 9999, titles: { portada: 'x'.repeat(41), meses: 'Hola' }, hidden: ['meses', 'nada'], photos: { 'portada-0': { src: 'https://otra.com/a.jpg', x: 0, y: 0, z: 1 } }, persona: 'inventada' });
  assert.equal(d.km, undefined); assert.deepEqual([d.titles, d.hidden, d.photos, d.persona], [{ meses: 'Hola' }, ['meses'], {}, '']);
});
test('cada país tiene su bandera y el servicio de fotos no abre otras webs', async () => {
  for (const c of Object.values(FLAGS)) assert.ok(existsSync(new URL(`../public/img/banderas/${c}.png`, import.meta.url)), c);
  assert.equal((await traerFoto('https://otra.com/a.jpg', 1440)).status, 400);
});
