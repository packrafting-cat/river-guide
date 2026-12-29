import test from 'node:test';
import assert from 'node:assert/strict';
import { agrupar, anyos, anyosDe, captura, cabe, deGaleria, delMes, filas, misma, pasa, poner, uso } from '../public/admin/calendario/explorar/explorar-modelo.js';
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
  const larga = uso({ w: 1472, h: 3264 }); assert.deepEqual([pasa(larga, 'sirven'), pasa(larga, 'sirven', true), pasa(larga, 'una', true), pasa(larga, 'todas')], [false, true, false, true]);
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
test('capturas de pantalla: fuera; las fotos alargadas de cámara, no', () => {
  assert.ok(captura({ w: 1080, h: 2340 }) && captura({ w: 2532, h: 1170 })); assert.equal(uso({ w: 1440, h: 3088 }).motivo, 'captura');
  for (const [w, h] of [[1472, 3264], [1840, 4080], [1080, 1920], [1440, 1920]]) assert.ok(!captura({ w, h }), `${w}x${h}`);
});
test('casi iguales: seguidas, de la misma cámara y sin pasar de la ráfaga', () => {
  const f = (s, w = 4000) => ({ t: s * 1000, w, h: 3000, s }), v = (l) => agrupar(l).map((g) => g.map((x) => x.s));
  assert.deepEqual(v([f(0), f(3), f(6), f(20), f(21, 3000), f(23)]), [[0, 3, 6], [20, 23], [21]]);
  assert.deepEqual(v([0, 4, 8, 12, 16, 20].map((s) => f(s))), [[0, 4, 8, 12], [16, 20]]);
  assert.deepEqual(v([f(50), f(1), f(52)]), [[50, 52], [1]], 'sigue el orden del álbum');
  assert.equal(agrupar([{ w: 1, h: 1 }, { w: 1, h: 1 }]).length, 2, 'sin hora no se agrupan');
});
test('galería de favoritas: por año y por mes, de la más nueva a la más antigua', () => {
  const f = (d) => ({ src: d || 'sin', ...(d ? { t: Date.parse(`${d}T23:30:00Z`) } : {}) }), l = ['2025-03-31', '2026-03-02', '', '2026-07-01', '2026-03-31'].map(f), v = (...a) => deGaleria(l, ...a).map((x) => x.src);
  assert.deepEqual(v('2026', 3), ['2026-03-31', '2026-03-02']); assert.deepEqual(v('', 3), ['2026-03-31', '2026-03-02', '2025-03-31']);
  assert.deepEqual(v('2026'), ['2026-07-01', '2026-03-31', '2026-03-02'], 'portada: el año entero'); assert.equal(v().at(-1), 'sin'); assert.equal(v().length, 5);
  assert.deepEqual(anyosDe(l), ['2026', '2025']);
});

test('cribar: esconde capturas, justas, muy recortadas y repetidas, y deja una de cada ráfaga', async () => {
  const { cribar } = await import('../public/admin/calendario/explorar/explorar-modelo.js');
  const f = (n, w, h, t) => ({ n, w, h, t }), l = cribar([
    f(330, 4000, 3000, 0), f(330, 4000, 3000, 2000), f(330, 4000, 3000, 4000), // ráfaga: queda la del medio
    f(170, 2048, 1536, 60000), f(250, 3000, 4000, 120000), f(210, 2400, 1080, 180000), f(330, 4000, 3000),
  ], 303, 213);
  assert.deepEqual(l.map((x) => x.pega), ['repetida', '', 'repetida', 'justa', 'recorte', 'captura', '']);
  // La vertical que se recorta en una lámina entera sí vale para «Dos al lado».
  assert.equal(cribar([f(330, 3000, 4000)], 151, 213)[0].pega, '');
});
