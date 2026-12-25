// Elegir avatar publica la ficha, y se puede retirar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/companions/[[path]].js';
import { applyPanel, companionIndex } from './companions.mjs';

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...args) ?? null, all: async () => ({ results: sql.prepare(q).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
  });
  return { sql, prepare: (q) => make(q) };
}
const KEY = 'fixture', jpeg = (n) => { const b = new Uint8Array(400).fill(n); b.set([0xff, 0xd8, 0xff]); return b; };
const start = async () => {
  const env = { DB: d1(), ADMIN_TOKEN: KEY };
  const go = async (path, method = 'GET', body, admin = true) => { const r = await onRequest({ env, params: { path: path.split('/') }, request: new Request(`https://x.test/api/companions/${path}`, { method, body: body && JSON.stringify(body), headers: admin ? { authorization: `Bearer ${KEY}` } : {} }) }); return { status: r.status, ...(await r.json()) }; };
  // La hoja («s» o no) pasa por la misma función que usa la sincronización.
  const sync = async (sheet) => { const ix = applyPanel(companionIndex(Object.entries(sheet).map(([id, p]) => ({ id, Nombre: id, Publicar: p }))), (await go('publicar')).ids); await go('data', 'POST', { companions: ix.list.map(({ id, publish, panel }) => ({ id, publish, ...(panel ? { panel } : {}) })), rows: [] }); return ix.find('ivo').publish; };
  const avatar = (id) => go('photos', 'PUT', { id, selection: { avatar: { url: 'https://x.test/a.jpg' } } });
  return { go, sync, avatar, ids: async () => (await go('publicar')).ids };
};
test('guardar un avatar publica la ficha en la siguiente sincronización', async () => {
  const { go, sync, avatar, ids } = await start();
  assert.equal(await sync({ ana: 's', ivo: 'n' }), false);
  assert.equal((await avatar('ana')).published, false, 'ya era pública');
  assert.equal((await avatar('ivo')).published, true);
  assert.deepEqual(await ids(), ['ivo']);
  assert.equal(await sync({ ana: 's', ivo: 'n' }), true);
  assert.ok((await go('public-photos', 'GET', null, false)).ivo.avatar);
  assert.deepEqual(await ids(), ['ivo'], 'sigue hasta que lo diga la hoja');
});
test('cuando la hoja dice «s», vuelve a mandar la hoja', async () => {
  const { sync, avatar, ids } = await start();
  await sync({ ivo: '' }); await avatar('ivo'); await sync({ ivo: 's' });
  assert.deepEqual(await ids(), []);
  assert.equal(await sync({ ivo: 'n' }), false);
});
test('desmarcar «Publicar» en el panel la retira; elegir avatar otra vez la vuelve a publicar', async () => {
  const { go, sync, avatar, ids } = await start();
  await sync({ ivo: 'n' }); await avatar('ivo'); await sync({ ivo: 'n' });
  await go('decisions', 'PUT', { comp: { ivo: { publish: false } }, rows: {} });
  assert.deepEqual(await ids(), []);
  assert.equal((await go('public-photos', 'GET', null, false)).ivo, undefined, 'la foto se retira al momento');
  assert.equal(await sync({ ivo: 'n' }), false);
  assert.equal((await avatar('ivo')).published, true);
  assert.equal((await go('decisions')).comp.ivo.publish, true);
});
test('quitar el avatar o guardar candidatas no publica nada, y la lista es privada', async () => {
  const { go, sync, ids } = await start();
  await sync({ ivo: 'n' });
  await go('photos', 'PUT', { id: 'ivo', selection: { avatar: null } });
  await go('photos', 'PUT', { id: 'ivo', selection: { candidates: [{ url: 'https://x.test/b.jpg' }] } });
  assert.deepEqual(await ids(), []);
  assert.equal((await go('publicar', 'GET', null, false)).status, 401);
});
