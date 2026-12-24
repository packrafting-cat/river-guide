// Bienvenida: cuándo sale la invitación, los ríos de ejemplo y que todos sus textos estén traducidos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { asksWelcome, examples, isPlainMap, liveCount, resumeStep } from '../public/js/bienvenida-modelo.js';
import ui3 from '../i18n/ui3.mjs';

const u = (p) => new URL(p, 'https://x');
test('la invitación solo sale en el mapa, sin nada en la dirección', () => {
  for (const p of ['/', '/en/', '/ca/']) assert.ok(isPlainMap(u(p)), p);
  for (const p of ['/?t=sella', '/?pais=Francia', '/#x', '/guia/', '/en/guia/', '/?leido=m1']) assert.ok(!isPlainMap(u(p)), p);
  assert.ok(asksWelcome(u('/fr/?bienvenida=1'))); assert.ok(!asksWelcome(u('/')));
});

test('ríos de ejemplo: ideales ahora, revisados, hasta clase III y sin repetir río', () => {
  const s = (id, o = {}) => ({ id, r: id, ok: 1, t: 'river', c: 'Francia', g1: 2, ...o });
  const index = [s('a'), s('b', { c: 'España', g1: 3 }), s('dificil', { g1: 4 }), s('singrado', { g1: null }), s('pendiente', { ok: 0 }), s('bajo'), s('a2', { r: 'a' }), s('c', { g1: 1 }), s('d', { g1: 3 })];
  const levels = Object.fromEntries(index.map((x) => [x.id, { l: x.id === 'bajo' ? 'low' : 'good' }]));
  assert.deepEqual(examples(index, levels).map((x) => x.id), ['b', 'c', 'a']);
  assert.deepEqual(examples(index, undefined), []);
});

test('solo cuentan como en directo las lecturas recientes del propio medidor', () => {
  assert.equal(liveCount({ a: { l: 'good' }, b: { l: 'norange' }, c: { l: 'stale' }, d: { l: 'reference' } }), 2);
  assert.equal(liveCount(undefined), 0);
});

test('en la app se sigue por la ficha en la que se dejó', () => {
  assert.equal(resumeStep('1', 5), 1); assert.equal(resumeStep('0', 5), 0);
  for (const x of [null, undefined, '', '5', '-1', 'x', '12']) assert.equal(resumeStep(x, 5), null, String(x));
});

test('los textos de las fichas están en todos los idiomas', async () => {
  const src = await readFile(new URL('../public/js/bienvenida.js', import.meta.url), 'utf8');
  const cards = src.slice(src.indexOf('const CARDS'), src.indexOf('/** ready'));
  const texts = [...cards.matchAll(/'([^'\n]*[a-záéíóú]{3}[^'\n]*)'/gi)].map((m) => m[1]).filter((t) => /^[¿🔎🛶👤\p{Lu}]|^(tramos|km de|países|descensos)/u.test(t) && !/^Arrow/.test(t));
  assert.ok(texts.length > 35);
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) {
    const d = JSON.parse(await readFile(new URL(`../public/i18n/${l}.json`, import.meta.url), 'utf8'));
    for (const t of texts) assert.ok(d[t] || ui3.some((r) => r[0] === t && r[['en', 'ca', 'fr', 'it', 'pl'].indexOf(l) + 1]), `${l}: ${t}`);
  }
});
