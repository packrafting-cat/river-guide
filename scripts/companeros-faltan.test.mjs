import { test } from 'node:test';
import assert from 'node:assert/strict';
import { around, isMissing, isSolo, mentioned, soloText, suggest } from '../public/admin/companeros/faltan.js';
import { searchPeople } from '../public/admin/companeros/filters.js';

const people = [{ id: 'a', name: 'Ana Río', variants: ['Ana'] }, { id: 'b', name: 'Bru', variants: [] }];
const row = (o) => ({ row: 1, r: 'Río', s: 'T1', d: '2026-05-02', text: '', list: '', ids: [], unknown: [], n: 1, kp: 5, ...o });

test('faltan: solo descensos sin nadie apuntado', () => {
  assert.ok(isMissing(row(), people));
  assert.ok(isMissing(row({ text: 'Grupo del encuentro' }), people));
  assert.ok(!isMissing(row({ text: 'Solitario' }), people));
  assert.ok(isMissing(row({ text: 'Solitario', s: 'Clásico amb Ana' }), people), 'se contradice: hay que revisarlo');
  assert.ok(!isMissing(row({ v: 1 }), people), 'una visita no es un descenso');
  assert.ok(!isMissing(row({ d: null }), people));
  assert.ok(!isMissing(row({ list: 'Ana Río' }), people));
  assert.ok(!isMissing(row({ unknown: ['Zoe'] }), people), 'va en «Nombres sin reconocer»');
});
test('en solitario: conserva lo que ya decía la hoja', () => {
  assert.equal(soloText(''), 'Solitario');
  assert.equal(soloText('Solitario'), 'Solitario (confirmado)');
  assert.equal(soloText('Solitario (confirmado)'), 'Solitario (confirmado)');
  assert.ok(!isMissing(row({ text: 'Solitario (confirmado)', s: 'Clásico amb Ana' }), people), 'confirmado: no se vuelve a preguntar');
  assert.equal(soloText('Soporte en tierra de Ana'), 'Solitario. Soporte en tierra de Ana');
  assert.ok(isSolo(soloText('Soporte en tierra de Ana')));
  assert.ok(!isSolo('Con Ana, no en solitario'));
});
test('propuestas: citados primero y después los días cercanos', () => {
  const r = row({ s: 'Clásico amb Ana' });
  assert.deepEqual(mentioned(r, people).map((c) => c.id), ['a']);
  assert.deepEqual(mentioned(row({ s: 'Banana' }), people), []);
  const rows = [r, row({ row: 2, d: '2026-05-04', names: ['Bru'] }), row({ row: 3, d: '2026-05-02', names: ['Cai'] }), row({ row: 4, d: '2026-05-20', names: ['Lejos'] })];
  assert.deepEqual(suggest(r, rows, people, (x) => x.names || []), ['Ana Río', 'Cai', 'Bru']);
});
test('buscador de «+ añadir»: sin acentos, por variantes y sin los ya puestos', () => {
  const list = [{ name: 'Maxim' }, { name: 'Max', variants: ['El holandes errante'] }, { name: 'Ángel Benedito', variants: ['Angel'] }, { name: 'Miguel Ángel Hernandez' }, { name: 'Edu Porras', variants: ['Porris'] }];
  const names = (q, skip) => searchPeople(list, q, skip).map((x) => x.name);
  assert.deepEqual(names('angel'), ['Ángel Benedito', 'Miguel Ángel Hernandez']);
  assert.deepEqual(names('ÁNG'), ['Ángel Benedito', 'Miguel Ángel Hernandez']);
  assert.deepEqual(names('max'), ['Max', 'Maxim']);
  assert.deepEqual(searchPeople(list, 'porri'), [{ name: 'Edu Porras', rank: 4, via: 'Porris' }]);
  assert.deepEqual(names('max', ['Max']), ['Maxim']);
  assert.deepEqual(names('zzz'), []);
  assert.equal(names('').length, 5);
});
test('contexto: mismo día, antes y después, o salida suelta', () => {
  const r = row({ row: 5, d: '2026-05-10' }), at = (n, d) => row({ row: n, d });
  const c = around(r, [r, at(1, '2026-05-01'), at(2, '2026-05-09'), at(3, '2026-05-09'), at(4, '2026-05-10'), at(6, '2026-06-01'), at(7, null)]);
  assert.deepEqual([c.same.rows.map((x) => x.row), c.prev.rows.map((x) => x.row), c.prev.gap, c.next.gap, c.loose], [[4], [2, 3], 1, 22, false]);
  const s = around(r, [r, at(1, '2026-05-01'), at(6, '2026-06-01')]);
  assert.deepEqual([s.same, s.prev.gap, s.next.gap, s.loose], [null, 9, 22, true]);
  assert.deepEqual(around(r, [r]), { same: null, prev: null, next: null, loose: true });
});
