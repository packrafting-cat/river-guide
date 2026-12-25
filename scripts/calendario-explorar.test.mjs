import test from 'node:test';
import assert from 'node:assert/strict';
import { anyos, cabe, delMes, filas, misma, pasa, poner, uso } from '../public/admin/calendario/explorar/explorar-modelo.js';
import { leerPagina } from '../public/admin/calendario/paginas.js';

test('para qué sirve cada foto: horizontal, vertical, pequeña o demasiado alargada', () => {
  const u = (w, h) => uso({ w, h });
  assert.equal(u(4000, 3000).forma, 'una'); assert.equal(u(4000, 2250).forma, 'una');
  assert.equal(u(3000, 4000).forma, 'columnas'); assert.equal(u(1840, 4080).forma, 'columnas'); assert.ok(u(1840, 4080).corta);
  assert.deepEqual([u(1600, 1200).forma, u(1600, 1200).motivo], ['', 'pequeña']);
  assert.deepEqual([u(8000, 2000).forma, u(8000, 2000).motivo], ['', 'muy alargada']);
  assert.ok(u(1900, 1400).justa && !u(4000, 3000).justa);
  assert.equal(uso({ w: 3000, h: 4000 }, 0).forma, 'una', 'la portada es vertical');
  assert.ok(cabe({ w: 3000, h: 4000 }, 'una').queda < 0.6);
});
test('filtros', () => {
  const l = [[4000, 3000], [3000, 4000], [800, 600]].map(([w, h]) => uso({ w, h })), n = (f) => l.filter((u) => pasa(u, f)).length;
  assert.deepEqual(['sirven', 'una', 'columnas', 'todas'].map(n), [2, 1, 1, 3]);
});
test('descensos del mes: sin visitas, un elemento por día, y los álbumes privados mandan', () => {
  const pub = [{ d: '2026-01-14', r: 'A', s: 'T1', f: ['x'], p: ['ana'], id: 'a' }, { d: '2026-01-14', r: 'A', s: 'T2' }, { d: '2026-01-20', r: 'V', v: 1 }, { d: '2025-01-03', r: 'B' }, { d: '2026-02', r: 'C' }], n = new Map([['ana', 'Ana'], ['leo', 'Leo']]);
  const l = delMes(filas(pub, null, n), '2026', 1);
  assert.equal(l.length, 1); assert.equal(l[0].trips.length, 2); assert.deepEqual(l[0].quien, ['Ana']); assert.deepEqual(anyos(filas(pub, null, n)), ['2026', '2025']);
  const priv = filas(pub, [{ d: '2026-01-14', r: 'A', s: 'T1', ids: ['leo'], albums: ['y'] }, { d: '2026-01-15', v: 1 }], n);
  assert.deepEqual(delMes(priv, '2026', 1).map((x) => [x.albums, x.quien]), [[['y'], ['Leo']]]);
});
test('probar en la lámina: la vertical abre dos al lado, la horizontal una, y tocarla otra vez la quita', () => {
  const f = (n) => ({ src: n, w: 1, h: 1 }), v = { forma: 'una', fotos: [] };
  let m = poner(v, f('a'), 'columnas'); assert.deepEqual([m.forma, m.fotos.length], ['columnas', 1]);
  m = poner(m, f('b'), 'columnas'); assert.deepEqual(m.fotos.map((x) => x.src), ['a', 'b']);
  assert.deepEqual(poner(m, f('c'), 'columnas').fotos.map((x) => x.src), ['a', 'c']);
  assert.deepEqual(poner(m, f('a'), 'columnas').fotos, [null, f('b')]);
  assert.deepEqual(poner(m, f('d'), 'una'), { forma: 'una', fotos: [f('d')] });
  const src = 'https://lh3.googleusercontent.com/pw/' + 'a'.repeat(30); assert.ok(leerPagina({ forma: 'columnas', fotos: [{ src, w: 3000, h: 4000, fx: 0.5, fy: 0.5, fz: 1 }], pie: '' }).pagina);
});
test('la misma foto en otro álbum', () => { assert.ok(misma({ src: 'a', t: 5, w: 2, h: 3 }, { src: 'b', t: 5, w: 2, h: 3 })); assert.ok(!misma({ src: 'a', w: 2, h: 3 }, { src: 'b', w: 2, h: 3 })); });
