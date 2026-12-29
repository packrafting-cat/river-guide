/** «Cómo es remar aquí»: textos por país y región, en los seis idiomas, y la página a la que van. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import rows, { REGIONES } from '../i18n/regiones.mjs';
import { aboutPlace } from './section-pages.mjs';
const at = (p) => new URL(`../public${p}`, import.meta.url);
test('cada texto está en los seis idiomas y llega a los diccionarios', () => {
  for (const r of rows) { assert.equal(r.length, 6, r[0]); assert.ok(r.every((x) => x.trim() && x.length <= 600), r[0]); }
  for (const [i, l] of ['en', 'ca', 'fr', 'it', 'pl'].entries()) { const d = JSON.parse(readFileSync(at(`/i18n/${l}.json`), 'utf8')); for (const r of rows) if (r[i + 1] !== r[0]) assert.equal(d[r[0]], r[i + 1], `${l}: ${r[0].slice(0, 40)}`); }
});
test('la página existe, y la norma y la práctica van siempre juntas', () => {
  for (const [p, r] of Object.entries(REGIONES)) {
    assert.ok(existsSync(at(`${p}index.html`)), p); assert.match(aboutPlace(p), /id="como-es"/);
    for (const [h, ...ps] of r.blocks) if (/la norma y la práctica/.test(h[0])) assert.deepEqual(ps.map((x) => x[0].split(':')[0]), ['La norma', 'La práctica'], h[0]);
  }
  assert.equal(aboutPlace('/paises/andorra/'), '');
  const h = aboutPlace('/paises/espana/galicia/', JSON.parse(readFileSync(at('/data/libros.json'), 'utf8')));
  assert.equal(h.match(/href="\/libros\/#kayak-en-galicia"/g).length, 3); assert.match(h, /src="\/img\/libros\/al-sur-del-pirineo\.jpg"/);
});
