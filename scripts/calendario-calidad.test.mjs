import test from 'node:test';
import assert from 'node:assert/strict';
import { avisos, medir } from '../public/admin/calendario/calidad.js';

const W = 240, H = 160;
/** Una foto de mentira: cuadros de grises al azar (siempre los mismos), con la luz y el desenfoque que se pidan. */
function foto({ luz = 1, radio = 0, lisa = false } = {}) {
  let n = 7; const azar = () => (n = (n * 16807) % 2147483647) / 2147483647, cuadro = Array.from({ length: 4000 }, azar);
  let g = Float32Array.from({ length: W * H }, (_, i) => (lisa ? 160 : 255 * cuadro[Math.floor((i % W) / 10) + 24 * Math.floor(i / W / 10)] * luz));
  for (const [d, max, de] of radio ? [[1, W, (i) => i % W], [W, H, (i) => Math.floor(i / W)]] : []) g = g.map((_, i, a) => { let s = 0, c = 0; for (let k = -radio; k <= radio; k++) { const p = de(i) + k; if (p >= 0 && p < max) { s += a[i + k * d]; c++; } } return s / c; });
  const px = new Uint8ClampedArray(W * H * 4); g.forEach((v, i) => px.set([v, v, v, 255], i * 4)); return px;
}
const ver = (o) => avisos(medir(foto(o), W, H));

test('calidad: nítida sin aviso, desenfocada borrosa, de noche oscura', () => {
  assert.deepEqual(ver(), []);
  assert.deepEqual(ver({ radio: 6 }), ['borrosa']);
  assert.deepEqual(ver({ luz: 0.15 }), ['oscura']);
});
test('calidad: sin detalle (cielo, niebla, agua lisa) no se dice que esté borrosa; una noche con algo bien iluminado no es oscura', () => {
  assert.equal(medir(foto({ lisa: true }), W, H).borrosa, null); assert.deepEqual(ver({ lisa: true }), []);
  const px = foto({ luz: 0.05 }); for (let i = 0; i < W * 16; i++) px.set([230, 230, 230, 255], i * 4);
  assert.deepEqual(avisos(medir(px, W, H)), []);
});
