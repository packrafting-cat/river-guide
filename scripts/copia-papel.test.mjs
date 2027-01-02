/** Copia en papel de «Mis descensos»: tiene que salir todo, una sola vez, y lo escrito por otros sin poder inyectar HTML. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { copiaHtml, juntar } from '../public/js/copia-papel.js';

const log = [{ d: '2025-05-01', id: 'a', r: 'Ter', s: 'Uno', k: 5, p: ['yo', 'ana'] }, { d: '2026-05-01', id: 'b', r: 'Lor', s: 'Dos', k: 7.5, g: 'III', p: ['yo'], f: ['https://f/1'] }];
const sent = [{ sid: 'b', day: '2026-05-01', status: 'ok', companions: ['Pere'], albums: ['https://f/1'], extra: { notes: '<img src=x>', minutes: 65 } }, { sid: 'a', day: '2024', status: 'open', companions: [], albums: [], extra: {} }, { sid: 'x', day: '', status: 'rejected' }];
const data = { name: 'Yo', me: 'yo', log, sent, people: new Map([['ana', { name: 'Ana' }]]), index: new Map([['a', { r: 'Ter', s: 'Uno' }]]), today: '2027-01-02' };
test('une lo enviado con su descenso y deja aparte lo que no está', () => {
  const { rows, rest } = juntar(log, sent);
  assert.deepEqual(rows.map((e) => [e.id, !!e.own]), [['b', true], ['a', false]]);
  assert.deepEqual(rest.map((x) => x.sid), ['a', 'x']);
});
test('la hoja lleva todos los descensos, sin HTML ajeno ni enlaces repetidos', () => {
  const h = copiaHtml(data);
  assert.equal(h.match(/<li>/g).length, 4);
  for (const t of ['Ana', 'Pere', '1 h 05 min', '12,5 km', '01/05/2026', 'pendiente de revisar', 'no publicado']) assert.ok(h.includes(t), t);
  assert.ok(!h.includes('<img')); assert.equal(h.split('https://f/1').length, 2);
});
test('sin ficha, solo lo enviado', () => assert.equal(copiaHtml({ ...data, me: undefined, log: [] }).match(/<li>/g).length, 3));
