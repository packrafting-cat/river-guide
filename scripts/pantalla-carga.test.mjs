import test from 'node:test';
import assert from 'node:assert/strict';
import { loaderMarkup, loaderScript, withLoader } from './pantalla-carga.mjs';

const script = await loaderScript();

test('va delante de la primera hoja de estilo, con el manifiesto y los títulos antes', () => {
  const h = withLoader('<html><head><title>x</title><link rel="manifest" href="/m"><link rel="stylesheet" href="/a.css"><style>b{}</style></head><body></body></html>', '[C]');
  assert.equal(h, '<html><head><title>x</title><link rel="manifest" href="/m">[C]<link rel="stylesheet" href="/a.css"><style>b{}</style></head><body></body></html>');
  assert.equal(withLoader('<head><style>b{}</style></head>', '[C]'), '<head>[C]<style>b{}</style></head>');
  assert.equal(withLoader('<head></head>', '[C]'), '<head>[C]</head>');
});

test('no se pone dos veces', () => {
  const h = `<head><style></style></head><body>${loaderMarkup({ title: 'Lor' })}</body>`;
  assert.equal(withLoader(h, script), h);
});

test('es un solo script, con el lema en los seis idiomas', () => {
  assert.equal(script.match(/<\/script/g).length, 1);
  for (const t of ['contadas por quienes las reman', 'told by the people who paddle them', 'explicades per qui les rema', 'Wczytywanie…']) assert.ok(script.includes(t), t);
});

/** Ejecuta el script con un navegador de mentira y devuelve lo que escribe. */
const run = ({ app = false, store = {}, search = '', pathname = '/', title = '', desc = '' }) => {
  const out = [], node = { style: {}, remove() {} };
  const el = { style: {}, parts: {}, remove() {}, querySelector(c) { return (this.parts[c] ||= { ...node }); } };
  const s = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
  const win = { addEventListener() {} };
  const document = { title, querySelector: () => ({ content: desc }), write: (x) => out.push(x), getElementById: () => el, documentElement: { lang: 'ca' }, addEventListener() {} };
  new Function('document', 'window', 'sessionStorage', 'location', 'navigator', 'matchMedia', 'setTimeout', 'requestAnimationFrame', script.replace(/^<script>|<\/script>$/g, ''))(document, win, s, { search, pathname }, {}, () => ({ matches: app }), () => 0, () => 0);
  return { shown: out.length > 0, el, store };
};

test('sale solo en la app y en la primera página de cada arranque', () => {
  assert.equal(run({}).shown, false);
  assert.equal(run({ app: true }).shown, true);
  assert.equal(run({ app: true, store: { 'rg-dentro': '1' } }).shown, false);
  assert.equal(run({ search: '?carga=1' }).shown, true);
});

test('sigue con el tramo que dejó /t/<id>/, en el idioma de la página', () => {
  const { el, store } = run({ app: true, store: { 'rg-tramo': 'Lor · Tramo Alto\nGrado III' } });
  assert.equal(el.parts['.t'].textContent, 'Lor · Tramo Alto');
  assert.equal(el.parts['.d'].textContent, 'Grado III');
  assert.match(el.parts.em.textContent, /explicades per qui les rema/);
  assert.equal(store['rg-tramo'], undefined);
});

test('dice qué se abre: el tramo con sus datos, o el título de la página', () => {
  const t = (o) => { const { el } = run({ app: true, ...o }); return [el.parts['.t'].textContent, el.parts['.d'].textContent]; };
  const desc = 'Grado II (III) · 19,7 km · Comunitat Valenciana, España. Un tramo bonito.';
  assert.deepEqual(t({ pathname: '/rios/turia/zagra/', title: 'Turia · Zagra · The River Guide', desc }), ['Turia · Zagra', 'Grado II (III) · 19,7 km · Comunitat Valenciana, España']);
  assert.deepEqual(t({ pathname: '/en/rios/turia/zagra/', title: 'Turia · Zagra · The River Guide', desc }), ['Turia · Zagra', 'Grado II (III) · 19,7 km · Comunitat Valenciana, España']);
  assert.deepEqual(t({ pathname: '/remanso/', title: 'Remanso · The River Guide by Packrafting.cat', desc }), ['Remanso', '']);
  assert.deepEqual(t({ title: 'The River Guide by Packrafting.cat' }), ['', '']); // el mapa: solo la marca
  assert.deepEqual(t({ pathname: '/admin/', title: 'Panel · The River Guide' }), ['', '']);
});
