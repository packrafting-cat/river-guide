import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

/** community-notices.js con un navegador de mentira. */
async function load({ permission = 'default', active = true, state = {}, grant = true, store = {} } = {}) {
  const src = (await readFile(new URL('../public/js/community-notices.js', import.meta.url), 'utf8')).replace(/^import .*$/m, '').replace(/^export /gm, '');
  const log = [], on = new Set();
  const env = {
    Notification: { permission }, navigator: { userActivation: { isActive: active } }, pushSupport: () => 'ok', invalidatePushState() {}, pushState: async () => state,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } },
    enable: async () => { log.push('permiso'); if (!grant) throw new Error('dismissed'); return { endpoint: 'e' }; },
    fetch: async (u, o) => { const b = JSON.parse(o.body); if (b.on === true) { on.add(b.endpoint); log.push('on'); } if (b.on === false) on.delete(b.endpoint); return Response.json({ subscribed: on.has(b.endpoint) }); },
  };
  return { m: new Function(...Object.keys(env), `${src}; return { autoTell, keepOff };`)(...Object.values(env)), log, store };
}
const here = { subscribed: true, endpoint: 'e', kinds: ['aportaciones'] };

test('en un dispositivo con avisos se enciende solo, sin preguntar', async () => {
  const { m, log } = await load({ permission: 'granted', state: here }); assert.equal(await m.autoTell('c'), true); assert.deepEqual(log, ['on']);
});
test('sin permiso: se pide una vez al enviar, y nunca al abrir «Mi guía»', async () => {
  let x = await load(); assert.equal(await x.m.autoTell('c'), false); assert.deepEqual(x.log, []);
  x = await load(); assert.equal(await x.m.autoTell('c', true), true); assert.deepEqual(x.log, ['permiso', 'on']);
  x = await load({ grant: false }); assert.equal(await x.m.autoTell('c', true), false); await x.m.autoTell('c', true); assert.deepEqual(x.log, ['permiso'], 'si dice que no, no se insiste');
  x = await load({ active: false }); await x.m.autoTell('c', true); assert.deepEqual([x.log, x.store], [[], {}], 'sin pulsación reciente se deja para otra vez');
});
test('a quien lo apaga no se le vuelve a encender', async () => {
  const x = await load({ permission: 'granted', state: here }); x.m.keepOff(true); assert.equal(await x.m.autoTell('c', true), false);
  for (const state of [{ ...here, kinds: ['tramos'] }, { subscribed: false }]) { const y = await load({ permission: 'granted', state }); assert.equal(await y.m.autoTell('c', true), false); assert.deepEqual(y.log, []); }
  const z = await load({ permission: 'denied' }); assert.equal(await z.m.autoTell('c', true), false); assert.deepEqual(z.log, []);
});
