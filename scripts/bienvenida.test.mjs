// Bienvenida: cuándo sale la invitación, los ríos de ejemplo y que todos sus textos estén traducidos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { aliasOf, asksTour, asksWelcome, currentLayers, examples, ignoreUrlLayers, inviteAgain, isEntry, liveCount, resumeStep, toggleLayer } from '../public/js/bienvenida-modelo.js';
import ui3 from '../i18n/ui3.mjs';

const u = (p) => new URL(p, 'https://x');
test('la guía sale sola en el mapa y en la portada, no sobre algo concreto', () => {
  for (const p of ['/', '/en/', '/guia/', '/en/guia/', '/?fuente=guia', '/?capa=caudales', '/pl/?fuente=guia&capa=puntos']) assert.ok(isEntry(u(p)), p);
  for (const p of ['/?t=sella', '/?pais=Francia', '/?q=ara', '/#x', '/rios/', '/?leido=m1']) assert.ok(!isEntry(u(p)), p);
  assert.ok(asksTour(u('/?tour=1')) && !asksTour(u('/?bienvenida=1')));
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
  assert.deepEqual(resumeStep('guia:3'), { n: 3 });
  for (const x of [null, undefined, '', '1', 'guia:-1', 'x:1', 'guia:12', 'tour:0']) assert.equal(resumeStep(x), null, String(x));
});

test('la guía sale sola hasta tres días distintos, y nunca más si se ha cerrado', () => {
  assert.equal(inviteAgain(null, 'd1'), '1:d1');
  assert.equal(inviteAgain('1:d1', 'd1'), null);
  assert.equal(inviteAgain('1:d1', 'd2'), '2:d2');
  assert.equal(inviteAgain('2:d2', 'd3'), '3:d3');
  assert.equal(inviteAgain('3:d3', 'd4'), null);
  assert.equal(inviteAgain('1', 'd9'), null);
});

test('capas: manda la dirección, luego lo guardado y luego los ajustes; cambiar una respeta las demás', () => {
  const def = ['puntos', 'trazados'];
  assert.deepEqual(currentLayers(null, null, def), def);
  assert.deepEqual(currentLayers(null, 'caudales,estaciones', def), ['caudales', 'estaciones']);
  assert.deepEqual(currentLayers('ninguna', 'puntos', def), []);
  assert.deepEqual(toggleLayer(['puntos', 'estaciones'], 'caudales', true), ['puntos', 'estaciones', 'caudales']);
  assert.deepEqual(toggleLayer(['puntos', 'trazados'], 'puntos', false), ['trazados']);
  assert.equal(toggleLayer(['puntos', 'vueltas'], 'puntos', false), null, 'sin ríos a la vista no se puede quedar');
});

test('el alias sale de lo que va antes de la @', () => {
  assert.equal(aliasOf('ana.garcia@example.com'), 'ana.garcia'); assert.equal(aliasOf('ana+rios@example.com'), 'ana'); assert.equal(aliasOf(''), undefined);
});

test('quien llega nuevo ve las capas de entrada aunque la dirección traiga otras', () => {
  const old = u('/?capa=puntos,trazados');
  assert.ok(ignoreUrlLayers(old, null, null)); assert.ok(ignoreUrlLayers(old, null, '1:2026-12-25'));
  assert.ok(!ignoreUrlLayers(old, 'trazados', null), 'ya ha elegido capas');
  assert.ok(!ignoreUrlLayers(old, null, '1'), 'ya conoce la guía');
  assert.ok(!ignoreUrlLayers(u('/?capa=puntos&pais=Francia'), null, null), 'enlace a algo concreto');
});

test('los textos de las fichas están en todos los idiomas', async () => {
  const src = await readFile(new URL('../public/js/bienvenida.js', import.meta.url), 'utf8');
  const cards = src.slice(src.indexOf('const HELLO'), src.indexOf('/** ready'));
  const map = await readFile(new URL('../public/js/bienvenida-mapa.js', import.meta.url), 'utf8');
  const mapTexts = [...map.matchAll(/'([A-ZÁÉ][^'\n]*[a-záéíóú]{3}[^'\n]*)'/g)].map((m) => m[1]);
  assert.ok(mapTexts.length > 14);
  const texts = [...cards.matchAll(/'([^'\n]*[a-záéíóú]{3}[^'\n]*)'/gi)].map((m) => m[1]).filter((t) => /^[¿🔎🛶👤\p{Lu}]|^(tramos|km de|países|descensos)/u.test(t) && !/^(Arrow|INPUT|PUT$|Responsable: Asoc)/.test(t));
  assert.ok(texts.length > 35);
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) {
    const d = JSON.parse(await readFile(new URL(`../public/i18n/${l}.json`, import.meta.url), 'utf8'));
    for (const t of [...texts, ...mapTexts]) assert.ok(d[t] || ui3.some((r) => r[0] === t && r[['en', 'ca', 'fr', 'it', 'pl'].indexOf(l) + 1]), `${l}: ${t}`);
  }
});
