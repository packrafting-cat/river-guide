// /guia/, /estadisticas/ y /calendario/ salen con las cifras ya escritas (public/js/guia-modelo.js, public/js/cifras.js y scripts/build.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fillGuide, statsHtml, topRivers, topRiversHtml } from '../public/js/guia-modelo.js';

const page = await readFile(new URL('../public/guia/index.html', import.meta.url), 'utf8');
const list = [
  { id: 'a', ok: 1, r: 'Ésera', s: 'Uno', c: 'España', rg: 'Aragón', k: 10.4, b: 1, v: 5, g: 'III' },
  { id: 'b', ok: 1, r: 'Ésera', s: 'Dos', c: 'España', rg: 'Aragón', k: 5 },
  { id: 'c', ok: 0, r: 'Borrador', s: 'No sale', c: 'Italia', k: 99 },
];
const rm = [{ id: 'rm-1', r: 'Ésera', s: 'X', c: 'España', k: 2 }, { id: 'rm-2', r: 'Soča', s: 'Y', c: 'Eslovenia', k: 1000 }, { id: 'ww-1', ww: 1, r: 'Baker', s: 'Z', c: 'Chile', k: 3 }];

test('la página real tiene todos los huecos y queda sin nada pendiente', () => {
  const out = fillGuide(page, { list, rm, generatedAt: '2026-12-24T10:00:00Z' });
  assert.ok(out);
  assert.doesNotMatch(out, /aria-busy|class="sk"/);
  assert.match(out, /<dd data-k="sections">5<\/dd>/);
  assert.match(out, /href="\/paises\/espana\/">\s*<h3>España<\/h3>\s*<span>3 tramos · 1 río</); // un solo total, sin decir de qué fuente
  assert.match(out, /<h3>Chile<\/h3>\s*<span>1 tramo · 1 río</);
  assert.doesNotMatch(out.slice(out.indexOf('id="countries"'), out.indexOf('rm-credit')), /RiverMap|whitewater\.guide|fuente=/);
  assert.match(out, /href="\/paises\/espana\/aragon\/"/);
  assert.match(out, /Datos actualizados el 24 de diciembre de 2026\./);
  assert.doesNotMatch(out, /Borrador|No sale/);
});

test('un río o un país de varias fuentes cuenta una vez, y solo sale el total, sin recuento por fuentes', () => {
  const s = statsHtml(list, rm);
  assert.deepEqual(s, { sections: '5', rivers: '3', countries: '3', km: '1.020' });
  assert.equal(statsHtml(list).sections, '2');
});

test('sin compilar, la página enseña la silueta y no un guion; si falta un hueco, no se escribe a medias', () => {
  assert.match(page, /id="stats" aria-busy="true"/);
  assert.doesNotMatch(page, /<dd data-k="\w+">–/);
  assert.equal(fillGuide(page.replace('id="top"', 'id="otro"'), { list, rm }), null);
});

test('Estadísticas y Calendario: la página y el generador tienen los mismos huecos, sin guiones, y se rellenan enteros', async () => {
  const { fillStats, fillCalendar } = await import('../public/js/cifras.js');
  const read = (f) => readFile(new URL(f, import.meta.url), 'utf8');
  const generator = await read('./index-pages.mjs');
  const days = [
    { d: '2025-05-01', r: 'Sella', c: 'España', n: 2, kp: 20 },
    { d: '2026-03-01', r: 'Ésera', c: 'España', n: 1, kp: 1200.5 },
    { d: '2026-03-01', r: 'ésera', c: 'España, Francia', k: 10 },
    { d: '2026-04-01', r: 'Cinca', c: 'España', v: 1, k: 99 },
  ];
  const figures = (html) => Object.fromEntries([...html.matchAll(/<dd data-k="(\w+)"><span>(.*?)<\/span><\/dd>/g)].map((m) => [m[1], m[2]]));
  for (const [name, fill, want] of [
    ['estadisticas', fillStats, { km: '1231', n: '4', days: '2', rivers: '2', countries: '2' }],
    ['calendario', fillCalendar, { days: '1', n: '2', km: '1210,5', rivers: '1', vis: '1' }],
  ]) {
    const html = await read(`../public/${name}/index.html`), out = fill(html, days);
    assert.ok(out, name);
    assert.deepEqual(figures(out), want);
    assert.doesNotMatch(out, /class="sk"|aria-busy="true"/);
    assert.match(out, /p\.delete\('vista'\)/); // con filtros en la dirección vuelve a la silueta
    for (const [dd] of html.matchAll(/<dd data-k=.*?<\/dd>/g)) assert.ok(generator.includes(dd), dd);
  }
  assert.match(fillCalendar(await read('../public/calendario/index.html'), days), /<h2 id="cal-title"><span>2026<\/span><\/h2>/);
  assert.equal(fillStats('<dl></dl>', days), null);
});

test('la fecha del pie sale entera en todos los idiomas', async () => {
  const { makeTranslator } = await import('../public/js/i18n-core.js');
  for (const [l, want] of Object.entries({ en: 'Data updated on December 24, 2026.', ca: 'Dades actualitzades el 24 de desembre de 2026.', fr: 'Données mises à jour le 24 décembre 2026.', it: 'Dati aggiornati il 24 dicembre 2026.', pl: 'Dane zaktualizowano: 24 grudnia 2026.' })) {
    const dict = JSON.parse(await readFile(new URL(`../public/i18n/${l}.json`, import.meta.url), 'utf8'));
    assert.equal(makeTranslator(dict).text('Datos actualizados el 24 de diciembre de 2026.'), want);
  }
});

test('ríos top por tipo: media con tres tramos o más, sin mar ni borradores', () => {
  const x = (r, vp, vw, o = {}) => ({ id: r + vp + vw, ok: 1, r, c: 'España', t: 'river', vp, vw, ...o });
  const l = [x('Ara', 5, 3), x('Ara', 5, 3), x('Ara', 5, 2), x('Lor', 3, 5), x('Lor', 3, 5), x('Lor', 4, 5), x('Solo', 5, 5), ...[5, 5, 5].map((v) => x('Mar', v, v, { t: 'sea' })), ...[5, 5, 5].map((v) => x('Nada', v, v, { ok: 0 }))];
  assert.deepEqual(topRivers(l, 'vp').map((r) => [r.r, r.mean.toFixed(1)]), [['Ara', '5.0'], ['Lor', '3.3']]);
  assert.equal(topRivers(l, 'vw')[0].r, 'Lor');
  assert.match(topRiversHtml(l), /Por paisaje.*\/rios\/ara\/.*5,0.*Por aguas bravas.*\/rios\/lor\//s);
  assert.equal(topRiversHtml(list), '');
});
