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
  await worker.scheduled({ scheduledTime: 1 });
  assert.deepEqual(urls, ['https://kayak-whitewater-river-guide.packrafting.cat/api/flow/refresh?max=8&t=1']);
  status = 500;
  await assert.rejects(worker.scheduled({ scheduledTime: 2 }), /HTTP 500/);
  assert.equal(worker.fetch().status, 404);
});
