import test from 'node:test';
import assert from 'node:assert/strict';
import { apilar, contar, crearMarcas, distancia, entra, huella, medirBien, mejor, ofrecer, pega, plegado, vecina, verBarcos } from '../public/admin/favoritas/modelo.js';

const t0 = Date.parse('2026-05-10T10:00:00Z'), f = (n, s, x) => ({ src: `f${n}`, w: 4000, h: 3000, t: t0 + s * 1000, ...x });
const A = 'ffffffffffffffff', B = 'fffffffffffffff0', C = '0000000000000000';
const con = (m) => (x) => m[x.src];

test('apilar: por parecido y cercanía; sin huella, solo las ráfagas; vertical y horizontal, aparte', () => {
  const l = [f(1, 0), f(2, 60), f(3, 70), f(4, 400), f(5, 75, { w: 3000, h: 4000 })];
  const m = { f1: { h: A }, f2: { h: B }, f3: { h: C }, f4: { h: C }, f5: { h: C } };
  assert.deepEqual(apilar(l, con(m)).map((g) => g.map((x) => x.src).join()), ['f1,f2', 'f3', 'f5', 'f4']);
  assert.deepEqual(apilar([f(1, 0), f(2, 3), f(3, 60), f(9, 0, { t: null })]).map((g) => g.length), [2, 1, 1]);
});
test('de una pila se enseña la de más nivel y, si no hay, la más nítida', () => {
  const p = [f(1, 0), f(2, 1), f(3, 2)], m = con({ f1: { b: 0.4 }, f2: { b: 0.2 }, f3: { b: 0.6 } });
  assert.equal(mejor(p, m, () => 0).src, 'f2'); assert.equal(mejor(p, m, (x) => (x.src === 'f3' ? 1 : 0)).src, 'f3'); assert.equal(mejor(p, m, (x) => (x.src === 'f2' ? -1 : 0)).src, 'f1');
});
test('lo que se esconde y por qué, y se puede apagar', () => {
  const m = con({ f1: { a: 'borrosa' } });
  assert.equal(pega(f(1, 0), m), 'borrosa'); assert.equal(pega(f(1, 0), m, { borrosas: false }), ''); assert.equal(pega(f(2, 0), m), '');
  assert.equal(pega(f(2, 0, { w: 800, h: 600 }), m), 'pequeña'); assert.equal(pega(f(2, 0, { w: 1080, h: 2340 }), m), 'captura'); assert.equal(pega(f(2, 0, { w: 800, h: 600 }), m, { imprenta: false }), '');
  assert.equal(contar(['borrosa', 'borrosa', 'captura']), '2 borrosas · 1 captura');
});
test('huella: la misma escena más clara es igual; otra, no', () => {
  const W = 90, H = 80, px = (g) => { const p = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) p.fill(g(i % W, Math.floor(i / W)), i * 4, i * 4 + 3); return p; };
  const a = huella(px((x) => 200 - x), W, H), b = huella(px((x) => 230 - x), W, H), c = huella(px((x) => 50 + x), W, H);
  assert.match(a, /^[0-9a-f]{16}$/); assert.equal(distancia(a, b), 0); assert.equal(distancia(a, c), 64);
});
test('marcas: la misma foto en otro álbum, y qué entra en cada vista', () => {
  const m = crearMarcas({ fotos: [{ ...f(1, 0), nivel: 2, quien: ['Ana'] }, { ...f(2, 9), nivel: -1, quien: [] }], cals: [{ ...f(8, 0), tipo: 'packrafters', estado: 'nueva' }, { ...f(3, 20), tipo: 'paisajes', estado: 'si' }] });
  const r = m.de({ ...f(1, 0), src: 'otro' }); assert.deepEqual([r.nivel, r.cal, r.fija, r.src, m.lista().length], [2, 'packrafters', false, 'f1', 3]);
  assert.equal(m.de(f(3, 20)).fija, true); assert.equal(m.de(f(99, 99)), null);
  const v = (ver) => m.lista().filter((x) => entra(x, ver)).length; assert.deepEqual(['', 'nuevas', '1', '2', '3', 'packrafters', 'paisajes', '-1'].map(v), [2, 0, 1, 1, 0, 1, 1, 1]);
  assert.equal(entra(null, 'nuevas'), true); assert.equal(entra(null, '1'), false);
});
test('día revisado: plegado al repasar, salvo que se abra', () => { const r = new Map([['2026-05-02', 9]]), x = { d: '2026-05-02' }; assert.ok(plegado(x, r, '') && plegado(x, r, 'nuevas')); for (const [y, ver] of [[x, 'propuestas'], [x, '2'], [{ ...x, abierto: true }, ''], [{ d: '' }, ''], [{ d: '2026-05-03' }, '']]) assert.ok(!plegado(y, r, ver)); });
test('a quién se ofrece: quien iba y los ya puestos, sin repetir', () => assert.deepEqual(ofrecer(['Ana', 'Leo'], ['Leo', 'Eva']), ['Ana', 'Leo', 'Eva']));
test('una foto muy desenfocada está borrosa; un cielo liso o en degradado, no', () => {
  const W = 480, H = 320, px = (g) => { const p = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) p.fill(g(i % W, Math.floor(i / W)), i * 4, i * 4 + 3); return p; };
  // Ondas anchas por toda la foto: manchas sin ningún borde.
  const m = medirBien(px((x, y) => 128 + 90 * Math.sin(x / 14) * Math.cos(y / 14)), W, H); assert.ok(m.borrosa > 0.5, String(m.borrosa));
  for (const g of [() => 160, (x, y) => 60 + y / 2]) assert.equal(medirBien(px(g), W, H).borrosa, null);
});
test('arriba y abajo: la más cercana de la fila de al lado', () => {
  const c = [{ x: 50, y: 50 }, { x: 200, y: 50 }, { x: 80, y: 150 }, { x: 300, y: 150 }, { x: 60, y: 250 }];
  assert.deepEqual([vecina(c, 1, 1), vecina(c, 0, 1), vecina(c, 3, -1), vecina(c, 4, -1), vecina(c, 0, -1), vecina(c, 4, 1)], [3, 2, 1, 2, -1, -1]);
});
test('packraft: vista por marca, con Mekong siempre', () => {
  const m = crearMarcas({ fotos: [{ ...f(1, 0), nivel: 0, quien: [], barcos: ['Mekong', 'Rowild'] }, { ...f(2, 9), nivel: 1, quien: [] }] }), l = m.lista();
  assert.deepEqual(verBarcos([]).map(([k]) => k), ['barco:Mekong']); assert.deepEqual(verBarcos(l), [['barco:Mekong', 'Packraft Mekong'], ['barco:Rowild', 'Packraft Rowild']]);
  assert.deepEqual(['barco:Mekong', 'barco:Rowild', 'barco:MRS'].map((v) => l.filter((r) => entra(r, v)).length), [1, 1, 0]); assert.equal(entra(null, 'barco:Mekong'), false);
});
