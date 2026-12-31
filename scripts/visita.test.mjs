// Visita virtual: pasos que existen, dónde se coloca la ficha, seguir al cambiar de página y textos en todos los idiomas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import ui3 from '../i18n/ui3.mjs';
import { EXAMPLE, STEPS, place, stepFor } from '../public/js/visita-modelo.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('empieza en el mapa, recorre los apartados del menú en orden y cada página existe', () => {
  assert.equal(STEPS[0].page, '/');
  assert.deepEqual([...new Set(STEPS.map((s) => s.page))], ['/', '/guia/', '/rios/', '/tramos/', '/calendario/', '/expediciones/', '/libros/', '/participa/', '/proponer/']);
  for (const s of STEPS) assert.ok(existsSync(new URL(`../public${s.page}index.html`, import.meta.url)), s.page);
  assert.ok(existsSync(new URL(`../public/data/sections/${EXAMPLE}.json`, import.meta.url)), 'la ficha de ejemplo sigue en la guía');
  const map = read('public/index.html');
  for (const s of STEPS.filter((x) => x.page === '/' && x.show[0].startsWith('#'))) assert.ok(map.includes(`id="${s.show[0].slice(1)}"`), s.show[0]);
  assert.ok(read('public/guia/index.html').includes('id="regiones"'));
});
test('al cambiar de página se sigue por el paso guardado; con «atrás», por el último de esa página', () => {
  const rios = STEPS.findIndex((s) => s.page === '/rios/');
  assert.equal(stepFor(String(rios), '/rios/'), rios); assert.equal(stepFor(String(rios), '/en/rios/'), rios);
  assert.equal(stepFor(String(rios), '/guia/'), rios - 1);
  assert.equal(stepFor('0', '/'), 0); assert.equal(stepFor('3', '/pl/'), 3);
  for (const x of [null, '', 'x', '-1']) assert.equal(stepFor(x, '/'), null, String(x));
  assert.equal(stepFor('3', '/mi/'), null, 'fuera de la visita, se acaba');
});
test('la ficha nunca se sale de la pantalla ni tapa lo señalado', () => {
  for (const view of [{ w: 390, h: 844 }, { w: 360, h: 640 }, { w: 844, h: 390 }, { w: 1280, h: 800 }, { w: 1920, h: 1080 }]) {
    const card = { w: Math.min(400, view.w - 24), h: 250 };
    for (const r of [{ x: 0, y: 52, w: view.w, h: view.h - 52 }, { x: 12, y: 64, w: 300, h: 48 }, { x: 8, y: view.h - 70, w: view.w - 16, h: 62 }, { x: view.w - 60, y: 60, w: 48, h: 48 }, { x: 0, y: 60, w: view.w, h: 5000 }]) {
      const p = place(r, card, view), at = JSON.stringify([view, r, p]);
      assert.ok(p.x >= 0 && p.x + card.w <= view.w && p.y >= 0 && p.y + card.h <= view.h, at);
      if (view.h < 500) continue; // en un móvil tumbado no cabe todo: manda la ficha
      const h = p.hole; assert.ok(p.x >= h.x + h.w || p.x + card.w <= h.x || p.y >= h.y + h.h || p.y + card.h <= h.y, `tapado ${at}`);
      assert.ok(h.w > 0 && h.h >= 48, at);
    }
  }
  assert.equal(place(null, { w: 366, h: 250 }, { w: 390, h: 844 }).hole, null);
});
test('la meteo: tras las capas, abre el botón de la nube de verdad y deja ver el mapa', () => {
  const n = STEPS.findIndex((s) => s.open === 'meteo'), rain = read('public/js/lluvia.js');
  assert.equal(STEPS[n - 1].open, 'capas'); assert.ok(STEPS[n].clear && read('public/css/visita.css').includes('.vs-clear'));
  assert.ok(rain.includes("btn.className = 'rain-btn'") && rain.includes("bar.id = 'rain-bar'") && rain.includes("'aria-expanded', String(open)"));
});
test('acaba felicitando, sin señalar nada, con la escena de «¡Gracias!» y los enlaces de apoyo', async () => {
  assert.ok(STEPS.at(-1).party && !STEPS.at(-1).show.length); assert.equal(STEPS.filter((s) => s.party).length, 1);
  const { DROPS, SCENE } = await import('../public/js/gracias.js'), css = read('public/css/escena.css');
  assert.ok(SCENE.includes('gx-trip') && DROPS.includes('gx-drops') && css.includes('@keyframes gx-drop') && css.includes('prefers-reduced-motion'));
  assert.ok(read('public/mi/index.html').includes('/css/escena.css'), '/mi/ también la usa');
});
test('antes del final: la cuenta con su menú abierto, el blog y la web de la asociación', () => {
  const [cuenta, blog, web] = STEPS.slice(-4, -1), page = read('public/proponer/index.html'), head = read('public/js/cabecera.js');
  assert.ok(cuenta.open === 'cuenta' && cuenta.show.includes('.acct-menu') && head.includes("'rg:visita-cuenta'") && read('public/js/visita.js').includes("'rg:visita-cuenta'"));
  assert.equal(blog.out[1], 'https://blog.packrafting.cat'); assert.equal(web.out[1], 'https://packrafting.cat');
  assert.ok(page.includes(`<a href="${blog.out[1]}"`) && page.includes('class="brand-pc"') && page.includes('nav-pc"'), 'los enlaces siguen en la cabecera');
});
test('los textos están en todos los idiomas', () => {
  const extra = ['Visita virtual', 'Empezar la visita virtual', 'Volver al mapa', 'Saltar', 'Cerrar', 'Atrás', 'Siguiente', '🛶 Hazte socio', '☕ Invítanos a un café'];
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) { const d = JSON.parse(read(`public/i18n/${l}.json`)); for (const t of [...extra, 'Así es el menú cuando entras', ...STEPS.flatMap((s) => [s.title, s.text, ...(s.out ? [s.out[0]] : [])]).filter((t) => t !== 'Packrafting.cat')]) assert.ok(d[t] || ui3.some((r) => r[0] === t && r[['en', 'ca', 'fr', 'it', 'pl'].indexOf(l) + 1]), `${l}: ${t}`); }
});
