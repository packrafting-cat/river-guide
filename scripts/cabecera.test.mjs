// Cuenta en la cabecera: iniciales, foto pública y cuándo se pregunta por la sesión.
import test from 'node:test';
import ui3 from '../i18n/ui3.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initials, needsCheck, photoOf } from '../public/js/cabecera-modelo.js';

test('iniciales', () => {
  for (const [n, i] of [['Sergi Tur', 'ST'], ['nuria', 'N'], ['  Ana  María Pérez', 'AM'], ['(Àlex) riu', 'ÀR'], ['🛶 Pat', '🛶P'], ['', '?'], ['...', '?']]) assert.equal(initials(n), i, n);
});

test('la foto sale de la ficha pública y se respeta si se ha quitado', () => {
  const roster = [{ id: 'a', avatar: 'https://lh3.googleusercontent.com/x=w200' }, { id: 'b' }];
  assert.equal(photoOf('a', roster, {}), 'https://lh3.googleusercontent.com/x=w80-h80-p');
  assert.equal(photoOf('a', roster, { a: { avatar: null } }), '');
  assert.equal(photoOf('b', roster, { b: { avatar: { url: 'https://x.org/b.jpg' } } }), 'https://x.org/b.jpg');
  assert.equal(photoOf('b', roster, { b: { avatar: { url: 'javascript:alert(1)' } } }), '');
  assert.equal(photoOf('oculta', roster, { oculta: { avatar: { url: 'https://x.org/o.jpg' } } }), '');
});

test('la sesión se comprueba de vez en cuando, no en cada página', () => {
  const now = 1e10;
  assert.ok(needsCheck({ flag: false, name: '', seen: 0, now }));
  assert.ok(!needsCheck({ flag: false, name: '', seen: now - 6e5, now }));
  assert.ok(!needsCheck({ flag: true, name: 'Ana', seen: now - 6e4, now }));
  assert.ok(needsCheck({ flag: true, name: 'Ana', seen: now - 13e4, now }));
  assert.ok(needsCheck({ flag: true, name: '', seen: now, now }));
});

test('los textos de la cabecera están en todos los idiomas', async () => {
  const texts = ['Entrar', 'Tu cuenta', 'Mi guía', 'Ajustes', 'Más apartados', 'Estadísticas', 'Compañeros', 'Podios', 'Gotas y regalos', 'Compras conjuntas', 'Notificaciones push', 'Guía de inicio', 'Visita virtual', 'Cerrar sesión', 'Has entrado como', 'Abrir Mi guía sin cuenta'];
  const src = await readFile(new URL('../public/js/cabecera.js', import.meta.url), 'utf8');
  for (const t of texts) assert.ok(src.includes(t), t);
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) {
    const d = JSON.parse(await readFile(new URL(`../public/i18n/${l}.json`, import.meta.url), 'utf8'));
    for (const t of texts) assert.ok((d.ui || d)[t] || d[t] || ui3.some((r) => r[0] === t && r[['en', 'ca', 'fr', 'it', 'pl'].indexOf(l) + 1]), `${l}: ${t}`); // igual que en castellano no se guarda
  }
});

test('la pantalla de «Entrar» está en todos los idiomas y no pregunta el alias', async () => {
  const src = (await readFile(new URL('../public/js/entrar.js', import.meta.url), 'utf8')).replace(/^.*(?:DEMO|'unknown').*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const texts = [...new Set([...src.matchAll(/>([A-ZÁ¿¡][^<>$`{}]{4,})</g), ...src.matchAll(/(?:Error|say|H)\('([^']+)'/g), ...src.matchAll(/\['([^']+)', '([^']*)'\]/g)].flatMap((m) => m.slice(1)).map((t) => t?.trim()).filter((t) => t && !t.startsWith('Responsable') && t !== 'NotAllowedError'))];
  assert.ok(texts.length >= 25 && !texts.some((t) => /alias/.test(t)), String(texts.length));
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) { const d = JSON.parse(await readFile(new URL(`../public/i18n/${l}.json`, import.meta.url), 'utf8')); for (const t of texts) assert.ok(d[t] || ui3.some((r) => r[0] === t), `${l}: ${t}`); }
});
test('la passkey se prueba sin ventana de error, y solo si el navegador sabe hacerlo', async () => {
  const src = await readFile(new URL('../public/js/passkey.js', import.meta.url), 'utf8');
  assert.match(src, /immediateGet\) return false;/); assert.match(src, /uiMode: 'immediate'/);
});

test('la derecha de la cabecera va en el HTML, en la portada, en la plantilla y en las compras', async () => {
  const { withHeader } = await import('./cabecera-html.mjs');
  for (const p of ['index.html', 'guia/index.html', 'compra/index.html', 'compras/index.html', 'mi/index.html', 'companeros/index.html']) {
    const html = await readFile(new URL(`../public/${p}`, import.meta.url), 'utf8');
    assert.ok(html.includes('<div class="nav-end">'), p);
    assert.equal(withHeader(html) === html, true, `${p}: falta node scripts/cabecera-html.mjs`);
  }
});

// El menú principal no se cambia sin preguntar antes a Sergi: «Aporta» se perdió una vez al añadir «Participa».
test('«Participa» y «Aporta» van juntos y destacados en el menú principal', async () => {
  for (const p of ['index.html', 'guia/index.html', 'rios/index.html', 'proponer/index.html', 'participa/index.html']) {
    const html = await readFile(new URL(`../public/${p}`, import.meta.url), 'utf8');
    const nav = html.slice(html.indexOf('<nav class="mainnav"'), html.indexOf('</nav>'));
    assert.match(nav, /<a href="\/participa\/"[^>]*nav-cta[^>]*>🙌 Participa<\/a>\s*<a href="\/proponer\/"[^>]*nav-cta[^>]*>➕ Aporta<\/a>/, p);
  }
});
