// Con la API caída, Cloudflare contesta la portada con un 200: no se puede tomar por «sin sesión» ni por «sin passkeys» (29/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ui3 from '../i18n/ui3.mjs';
import { call } from '../public/js/passkey.js';

const DOWN = 'Ahora mismo no se puede entrar. Prueba más tarde.';
const reply = (body, status = 200) => { globalThis.fetch = async () => new Response(body, { status }); };

test('la portada en vez de JSON es un corte', async () => {
  reply('<!doctype html><title>Mapa</title>');
  await assert.rejects(call('me'), { message: DOWN, code: 'down', status: 503 });
  reply('', 405);
  await assert.rejects(call('login/options', 'POST', {}), { message: DOWN, code: 'down', status: 405 });
});

test('las respuestas de la API siguen igual', async () => {
  reply('{"account":null,"passkeys":true}');
  assert.deepEqual(await call('me'), { account: null, passkeys: true });
  reply('{"error":"No","code":"unknown"}', 401);
  await assert.rejects(call('login/verify', 'POST', {}), { message: 'No', code: 'unknown', status: 401 });
});

test('el aviso está en los seis idiomas', async () => {
  assert.ok((await readFile(new URL('../public/js/passkey.js', import.meta.url), 'utf8')).includes(DOWN));
  const row = ui3.find((r) => r[0] === DOWN);
  assert.ok(row?.length === 6 && row.every(Boolean));
});
