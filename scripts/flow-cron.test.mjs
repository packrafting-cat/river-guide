import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// El Worker es un módulo ES sin package.json propio: se carga como data: para no depender de su extensión.
const code = readFileSync(new URL('../workers/flow-cron/worker.js', import.meta.url), 'utf8');
const worker = (await import(`data:text/javascript,${encodeURIComponent(code)}`)).default;

test('Disparador: pide una tanda de 8 y falla a la vista si la guía no responde', async (t) => {
  const urls = [];
  let status = 200;
  t.mock.method(console, 'log', () => {});
  t.mock.method(globalThis, 'fetch', async (u) => { urls.push(String(u)); return new Response('{"refreshed":8,"pending":3}', { status }); });
  await worker.scheduled({ scheduledTime: 180000 });
  assert.deepEqual(urls, ['https://kayak-whitewater-river-guide.packrafting.cat/api/flow/refresh?max=8&t=180000']);
  status = 500;
  await assert.rejects(worker.scheduled({ scheduledTime: 180000 }), /HTTP 500/);
  assert.equal(worker.fetch().status, 404);
});

test('Disparador: una vez por hora pide el resumen de lo pendiente, y si falla no afecta a los caudales', async (t) => {
  const urls = [];
  t.mock.method(console, 'log', () => {});
  t.mock.method(globalThis, 'fetch', async (u) => { urls.push(String(u)); if (/digest/.test(u)) throw new Error('sin red'); return new Response('{"refreshed":8,"pending":3}'); });
  for (let m = 0; m < 60; m += 3) await worker.scheduled({ scheduledTime: m * 60000 });
  assert.equal(urls.filter((u) => u.endsWith('/api/push/digest')).length, 1);
  assert.equal(urls.filter((u) => /refresh/.test(u)).length, 20);
});
