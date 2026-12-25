// La guía como app: qué se ofrece en cada dispositivo, los dos manifiestos y las traducciones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deviceOf, installWay, showsBack, stepsFor } from '../public/js/instalar-modelo.js';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  chrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
  firefox: 'Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
};

test('dispositivo', () => {
  assert.equal(deviceOf({ ua: UA.iphone }), 'ios');
  assert.equal(deviceOf({ ua: UA.mac, platform: 'MacIntel', touch: 5 }), 'ios');
  assert.equal(deviceOf({ ua: UA.mac, platform: 'MacIntel', touch: 0 }), 'ordenador');
  assert.equal(deviceOf({ ua: UA.chrome }), 'android');
  assert.equal(deviceOf({ ua: UA.windows, touch: 10 }), 'ordenador');
});

test('solo se ofrece en el móvil y sin instalar', () => {
  assert.equal(installWay({ device: 'ordenador', installed: false, canPrompt: true }), '');
  assert.equal(installWay({ device: 'android', installed: true, canPrompt: true }), '');
  assert.equal(installWay({ device: 'android', installed: false, canPrompt: true }), 'ventana');
  assert.equal(installWay({ device: 'ios', installed: false, canPrompt: false }), 'pasos');
});

test('‹ no sale en el mapa', () => {
  for (const p of ['/', '/en/', '/ca']) assert.ok(!showsBack(p), p);
  for (const p of ['/guia/', '/en/rios/', '/rios/sella/']) assert.ok(showsBack(p), p);
});

test('los dos manifiestos son la misma app y solo cambia la ventana', async () => {
  const [a, b] = await Promise.all(['manifest', 'manifest-ordenador'].map(async (f) => JSON.parse(await readFile(new URL(`../public/${f}.webmanifest`, import.meta.url)))));
  assert.equal(a.id, '/'); assert.equal(a.display, 'standalone'); assert.equal(b.display, 'minimal-ui');
  assert.deepEqual({ ...a, display: '' }, { ...b, display: '' });
});

test('los textos están en todos los idiomas', async () => {
  const texts = ['Instalar la app', 'Compartir esta página', 'Recargar', 'Volver', 'Enlace copiado ✓', 'Es esta misma web, con su icono y sin la barra del navegador. No ocupa casi nada y se actualiza sola.',
    ...Object.values(UA).flatMap((ua) => stepsFor({ device: deviceOf({ ua }), ua }))];
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) {
    const d = JSON.parse(await readFile(new URL(`../public/i18n/${l}.json`, import.meta.url)));
    for (const t of texts) assert.ok(d[t], `${l}: ${t}`);
  }
});
