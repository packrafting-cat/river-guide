import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHARACTER, CHARACTER_KEYS, readTags, cleanTags, tagIds, characterFacts, tagPicker, matchTags, addTags } from '../public/js/caracter.js';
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

test('dudas: solo datos que existen, tramos de la guía y sin repetir lo que ya dice la ficha dos veces', () => {
  const l = JSON.parse(readFileSync(new URL('../public/admin/tipos/dudas.json', import.meta.url), 'utf8')), tags = CHARACTER_KEYS.flatMap((k) => Object.keys(CHARACTER[k].tags));
  assert.equal(new Set(l.map((x) => x.id)).size, l.length);
  for (const x of l) { assert.ok(x.tags.length && x.why && x.tags.every((t) => tags.includes(t)), x.id); assert.match(x.id, /^[a-z0-9-]{1,160}$/); }
});
test('lo confirmado se suma a lo de la hoja sin tocar los demás grupos', () => {
  assert.deepEqual(addTags({ riverType: 'Cañón', boatType: 'Eslalon' }, ['volumen', 'presa', 'canon']), { riverType: 'Gran volumen, Cañón', supply: 'Suelta de presa' });
});
test('API de /admin/tipos/: lectura pública; guardar y deshacer, solo el equipo', async () => {
  const { DatabaseSync } = await import('node:sqlite'); const sql = new DatabaseSync(':memory:');
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => sql.prepare(q).run(...a), all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) ?? null });
  const env = { DB: { prepare: (q) => st(q), batch: async (l) => { for (const x of l) await x.run(); } }, ADMIN_TOKEN: 'clave-de-prueba' }, { onRequest } = await import('../functions/api/tipos/[[path]].js');
  const go = async (method, path = [], body, key = 'clave-de-prueba') => { const r = await onRequest({ env, params: { path }, request: new Request('https://x.test/api/tipos', { method, headers: key ? { authorization: `Bearer ${key}` } : {}, body: body && JSON.stringify(body) }) }); return [r.status, await r.json()]; };
  const items = [{ id: 'lor-a', yes: ['lluvia'], no: ['presa', 'inventado'] }];
  assert.equal((await go('PUT', [], { items }, ''))[0], 401); assert.equal((await go('DELETE', ['lor-a'], null, ''))[0], 401);
  assert.equal((await go('PUT', [], { items }))[0], 200);
  const [, r] = await go('GET', [], null, ''); assert.deepEqual([r.tipos['lor-a'].yes, r.tipos['lor-a'].no], [['lluvia'], ['presa']]);
  assert.equal((await go('PUT', [], { items: [{ id: 'x', yes: ['nada'], no: [] }] }))[0], 400); assert.equal((await go('PUT', [], { items: [{ id: 'x', yes: ['lluvia'], no: ['lluvia'] }] }))[0], 400);
  assert.equal((await go('DELETE', ['lor-a']))[0], 200); assert.deepEqual((await go('GET', [], null, ''))[1].tipos, {});
});
