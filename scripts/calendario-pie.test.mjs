import test from 'node:test';
import assert from 'node:assert/strict';
import { juntar, piezas, pistas, redactar } from '../public/admin/calendario/pie-propuesto.js';

const A = 'https://photos.app.goo.gl/AlbumUno', B = 'https://photos.app.goo.gl/AlbumDos', t = Date.parse('2026-03-21T11:00:00Z');
const rows = [
  { d: '2026-03-21', r: 'Mijares', s: 'T2 Campuebla.', c: 'España', rg: 'Castellón', p: ['ana', 'leo', 'sin-ficha'], f: [A] },
  { d: '2026-03-21', r: 'Esla', s: 'T1', c: 'España', rg: 'León', p: ['eva'], f: [B] },
  { d: '2026-05-14', r: 'Gyronde', s: '', c: 'Francia', rg: 'Alpes', p: ['eva'] },
];
const n = new Map([['ana', 'Ana'], ['leo', 'Leo'], ['eva', 'Eva']]), de = (p) => redactar(piezas(p), new Set(piezas(p).filter((x) => x.si).map((x) => x.k)));

test('el descenso de ese día y de ese álbum; las personas se ofrecen, no se dan por hechas', () => {
  const p = pistas({ t, album: A, titulo: 'Mijares marzo', autor: 'Ana' }, rows, n);
  assert.deepEqual([p.de, p.lugar, p.tramos, p.personas, p.mas], ['dia', 'Mijares, Castellón', ['T2 Campuebla'], ['Ana', 'Leo'], 1]);
  assert.equal(de(p), 'Mijares, Castellón. Marzo de 2026. Foto: Ana');
  assert.equal(redactar(piezas(p), new Set(['lugar', 'persona-0', 'persona-1'])), 'Mijares, Castellón. Ana y Leo');
  assert.equal(pistas({ t: Date.parse('2026-05-14T09:00:00Z') }, rows, n).lugar, 'Gyronde, Francia', 'fuera de España, el país');
});
test('sin saber el álbum, un día con dos ríos los dice los dos', () => assert.equal(pistas({ t }, rows, n).lugar, 'Mijares y Esla'));
test('sin descenso ese día: el río de su álbum, sin personas; y si no, el título', () => {
  const p = pistas({ t: Date.parse('2026-03-23T10:00:00Z'), album: A }, rows, n); assert.deepEqual([p.de, p.lugar, p.personas], ['album', 'Mijares, Castellón', []]);
  assert.equal(de(pistas({ album: 'https://photos.app.goo.gl/Otro', titulo: 'Top Packrafting' }, rows, n)), 'Top Packrafting');
  assert.deepEqual(piezas(pistas({}, rows, n)), []);
});
test('dos fotos en la lámina', () => {
  assert.equal(juntar(['A', 'A']), 'A'); assert.equal(juntar(['A', 'B']), 'Izquierda: A. Derecha: B'); assert.equal(juntar(['', 'B']), 'B'); assert.equal(juntar([]), '');
  assert.ok(juntar(['palabra '.repeat(60)]).length <= 220);
});
test('quien se ha dicho que sale en la foto entra puesto en el pie; el resto solo se ofrece', () => {
  const p = pistas({ t, album: A, quien: ['Leo', 'Zoe'] }, rows, n); assert.deepEqual([p.personas, p.mas], [['Leo', 'Zoe', 'Ana'], 1]);
  assert.equal(de(p), 'Mijares, Castellón. Leo y Zoe. Marzo de 2026');
});
