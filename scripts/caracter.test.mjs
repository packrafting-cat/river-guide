import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHARACTER, CHARACTER_KEYS, readTags, cleanTags, tagIds, characterFacts, tagPicker, matchTags } from '../public/js/caracter.js';
import { sectionOf } from '../public/js/propuesta-seccion.js';
import rows from '../i18n/caracter.mjs';

test('lee nombres, ids y los nombres en inglés de las guías, en orden y sin repetir', () => {
  assert.equal(cleanTags('riverType', 'continuous; Cañon, canon | Pool drop'), 'Cañón, Continuo, Rápido y poza');
  assert.deepEqual(readTags('supply', 'Deshielo, Marea'), { ids: ['deshielo'], otros: ['Marea'] });
  assert.equal(cleanTags('supply', ''), '');
});
test('los id no se repiten entre grupos y todo tiene traducción a los seis idiomas', () => {
  const ids = CHARACTER_KEYS.flatMap((k) => Object.keys(CHARACTER[k].tags)); assert.equal(new Set(ids).size, ids.length);
  const es = new Map(rows.map((r) => [r[0], r]));
  for (const k of CHARACTER_KEYS) for (const t of [CHARACTER[k].label, ...Object.values(CHARACTER[k].tags).flatMap(([n, h]) => [n, h])]) { assert.equal(es.get(t)?.length, 6, t); assert.ok(es.get(t).every(Boolean), t); }
});
test('ficha, formulario y filtro', () => {
  const s = { riverType: 'Cañón, Continuo', supply: 'Lluvia' };
  assert.deepEqual(tagIds(s), ['canon', 'continuo', 'lluvia']);
  assert.deepEqual(characterFacts(s).map(([l]) => l), ['Tipo de río', 'De dónde viene el agua']); assert.deepEqual(characterFacts({}), []);
  assert.equal(tagPicker('riverType', s.riverType, '').match(/ checked/g).length, 2);
  assert.ok(matchTags(new Set(['canon', 'cascadas']), tagIds(s)), 'en un grupo basta con uno');
  assert.ok(!matchTags(new Set(['canon', 'presa']), tagIds(s)), 'entre grupos hacen falta todos');
  assert.ok(matchTags(new Set(), undefined)); assert.ok(!matchTags(new Set(['canon']), undefined));
});
test('una mejora los cambia, los vacía o los deja como estaban', () => {
  const sec = { id: 'a', river: 'R', section: 'S', riverType: 'Cañón', supply: 'Lluvia', links: {} }, p = { id: 1, fields: { riverType: 'Continuo', supply: '(vacío)' } }, { s } = sectionOf(p, { sec });
  assert.equal(s.riverType, 'Continuo'); assert.equal(s.supply, null); assert.equal(s.boatType, undefined);
});
test('la API y la hoja conocen los tres campos', () => {
  const api = readFileSync(new URL('../functions/api/propuestas/[[path]].js', import.meta.url), 'utf8'), adm = readFileSync(new URL('../public/admin/propuestas/propuestas.js', import.meta.url), 'utf8');
  for (const k of CHARACTER_KEYS) { assert.ok(api.includes(`'${k}'`), k); assert.ok(adm.includes(`'${CHARACTER[k].header}': f.${k}`), k); }
});
