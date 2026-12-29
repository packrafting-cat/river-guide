/** scripts/tramos-repetidos.json: cada nombre alternativo lleva a un tramo que existe en la guía. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')), key = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9|]+/g, ' ').trim();
test('los descensos sin tramo claro van a tramos de la guía', () => {
  const { unir } = read('./tramos-repetidos.json'), known = new Set(read('../public/data/index.json').map((s) => key(`${s.r}|${s.s}`)));
  for (const k of ['Una|Clásico de a Lohovo', 'Neretva|Mostar Bunski Canal', 'Cetina|Lower', 'Drac Blanc|', 'Séveraisse|', 'Ésera|Campo a Silla', 'Esla|Campo eslalom', 'Tara|1', 'Tara|2', 'Drac|', 'Soča|Slap Boka al final eslalom', 'Mijares|Nuevo caos del Mijares despues de la DANA', 'Verdon|Integral Gorgas del Verdón sin precanyon en Verano día 1', 'Verdon|Integral Gorgas del Verdón sin precanyon en Verano día 2']) assert.ok(unir[k] && known.has(key(unir[k])), k);
});
