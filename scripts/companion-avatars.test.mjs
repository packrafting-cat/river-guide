/** Avatares recortados: encuadre, guardado y quién puede ver la imagen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/companions/[[path]].js';
import { fetchSource } from '../functions/_lib/companion-avatars.js';
import { normalizePhoto, publicPhotoSelections } from '../functions/_lib/companion-photos.js';
import { drag, square, zoomTo } from '../public/admin/companeros/fotos/encuadre-modelo.js';

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...args) ?? null, all: async () => ({ results: sql.prepare(q).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
  });
  return { sql, prepare: (q) => make(q) };
}
const KEY = 'fixture', jpeg = (n) => { const b = new Uint8Array(400).fill(n); b.set([0xff, 0xd8, 0xff]); return b; };
const setup = async (decisions = {}) => {
  const env = { DB: d1(), ADMIN_TOKEN: KEY };
  const go = (path, { method = 'GET', body, admin = true } = {}) => onRequest({ env, params: { path: path.split('?')[0].split('/') }, request: new Request(`https://x.test/api/companions/${path}`, { method, body, headers: admin ? { authorization: `Bearer ${KEY}` } : {} }) });
  assert.equal((await go('data', { method: 'POST', body: JSON.stringify({ companions: [{ id: 'ana', publish: true }, { id: 'ivo', publish: false }], rows: [] }) })).status, 200);
  await go('decisions', { method: 'PUT', body: JSON.stringify({ comp: decisions }) });
  const put = async (id, n) => {
    const up = await (await go(`avatar/${id}`, { method: 'POST', body: jpeg(n) })).json();
    const r = await go('photos', { method: 'PUT', body: JSON.stringify({ id, selection: { avatar: { url: up.url, original: 'https://lh3.googleusercontent.com/pw/x', crop: { x: 0.2, y: 0, z: 1.5 }, source: 'https://photos.app.goo.gl/privado' } } }) });
    assert.equal(r.status, 200);
    return up.url;
  };
  return { env, go, put, see: async (url, admin = false) => (await go(url.replace('/api/companions/', ''), { admin })).status };
};

test('el encuadre es un cuadrado dentro de la foto, y el zoom no mueve el centro', () => {
  assert.deepEqual(square(1000, 600, { x: 0.5, y: 0.5, z: 1 }), { sx: 200, sy: 0, side: 600 });
  assert.deepEqual(square(1000, 600, { x: 1, y: 1, z: 2 }), { sx: 700, sy: 300, side: 300 });
  const a = square(1000, 600, { x: 0.3, y: 0.5, z: 1.2 }), z = zoomTo(1000, 600, { x: 0.3, y: 0.5, z: 1.2 }, 2.4), b = square(1000, 600, z);
  assert.ok(Math.abs(a.sx + a.side / 2 - (b.sx + b.side / 2)) < 1e-6 && Math.abs(a.sy + a.side / 2 - (b.sy + b.side / 2)) < 1e-6);
  assert.equal(zoomTo(1000, 600, { x: 0, y: 0, z: 1 }, 99).z, 5);
});
test('arrastrar a la derecha enseña lo de la izquierda, sin salirse', () => {
  const at = { x: 0.5, y: 0.5, z: 1 };
  assert.ok(drag(1000, 600, at, 50, 0, 270).x < 0.5);
  assert.equal(drag(1000, 600, at, 9999, 0, 270).x, 0);
  assert.equal(drag(1000, 600, at, 0, 80, 270).y, 0.5, 'encaja justa en vertical: no se mueve');
});
test('el avatar se guarda, se ve si la ficha es pública y el anterior se borra', async () => {
  const { env, put, see } = await setup(), first = await put('ana', 1);
  assert.equal(await see(first), 200);
  const second = await put('ana', 2);
  assert.equal(await see(first), 404); assert.equal(await see(second), 200);
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) AS n FROM companion_avatars').get().n, 1);
});
test('sin ficha pública, o con la retirada pendiente, solo lo ve administración', async () => {
  const a = await setup(), ivo = await a.put('ivo', 1);
  assert.equal(await a.see(ivo), 404); assert.equal(await a.see(ivo, true), 200);
  for (const d of [{ publish: false }, { deleted: true }, { mergeInto: 'ivo' }]) { const s = await setup(), u = await s.put('ana', 1); await s.go('decisions', { method: 'PUT', body: JSON.stringify({ comp: { ana: d } }) }); assert.equal(await s.see(u), 404); }
  const ok = await setup({ ana: { name: 'Ana B.' } }); assert.equal(await ok.see(await ok.put('ana', 1)), 200);
});
test('no entra lo que no es un JPEG ni un compañero desconocido', async () => {
  const { go } = await setup();
  assert.equal((await go('avatar/ana', { method: 'POST', body: '<svg></svg>'.repeat(40) })).status, 400);
  assert.equal((await go('avatar/ana', { method: 'POST', body: new Uint8Array(400e3) })).status, 413);
  assert.equal((await go('avatar/nadie', { method: 'POST', body: jpeg(1) })).status, 404);
  assert.equal((await go('avatar/ana', { method: 'POST', body: jpeg(1), admin: false })).status, 401);
});
test('la foto original y su encuadre no salen en público', () => {
  const p = { url: `/api/companions/avatar/ana/${'a'.repeat(32)}`, original: 'https://lh3.googleusercontent.com/pw/x', crop: { x: 0, y: 1, z: 2 }, source: 'https://photos.app.goo.gl/x' };
  assert.deepEqual(normalizePhoto(p).crop, p.crop);
  assert.deepEqual(publicPhotoSelections({ ana: { avatar: p } }, [{ id: 'ana', publish: true }]).ana.avatar, { url: p.url, title: '', credit: '' });
  assert.equal(normalizePhoto({ ...p, url: '/api/otra/cosa' }), null);
  assert.equal(normalizePhoto({ ...p, crop: { x: 9, y: 0, z: 1 } }).crop, undefined);
});
test('solo se traen fotos de los sitios conocidos', async (t) => {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (u) => { asked.push(u); return new Response('x', { headers: { 'content-type': u.includes('html') ? 'text/html' : 'image/jpeg' } }); });
  for (const u of ['http://lh3.googleusercontent.com/a', 'https://127.0.0.1/a', 'https://lh3.googleusercontent.com.malo.test/a', 'https://yo@lh3.googleusercontent.com/a', 'no']) assert.equal((await fetchSource(u)).status, 400, u);
  assert.equal(asked.length, 0);
  assert.equal((await fetchSource('https://lh3.googleusercontent.com/pw/abc=w200')).type, 'image/jpeg');
  assert.equal(asked[0], 'https://lh3.googleusercontent.com/pw/abc=w4096-h4096');
  await fetchSource('https://exposure.accelerator.net/a/original.jpg;resize(1400,_).jpg?auto=webp');
  assert.equal(asked[1], 'https://exposure.accelerator.net/a/original.jpg?auto=webp', 'sin ampliar');
  assert.equal((await fetchSource('https://exposure.accelerator.net/html')).status, 502);
});
test('las páginas de administración no usan la clave antigua', () => {
  assert.ok(!/headers\(\)/.test(readFileSync(new URL('../public/admin/companeros/fotos/fotos.js', import.meta.url), 'utf8')));
});
test('las candidatas y el avatar se guardan por separado, sin pisarse', async () => {
  const { go, put } = await setup(), p = { url: 'https://lh3.googleusercontent.com/pw/x' };
  const save = async (selection) => (await (await go('photos', { method: 'PUT', body: JSON.stringify({ id: 'ana', selection }) })).json()).selection;
  assert.equal((await save({ candidates: [p] })).candidates.length, 1);
  const url = await put('ana', 1);
  assert.deepEqual([(await save({ gallery: [p] })).avatar.url, (await save({ candidates: [] })).gallery.length], [url, 1]);
  const s = await save({ avatar: null });
  assert.equal(s.avatar, null); assert.equal(s.gallery.length, 1); assert.deepEqual(s.candidates, []);
});
test('foto subida: la entera es privada, se conserva para reencuadrar y se borra al cambiar de avatar', async () => {
  const { env, go, put, see } = await setup(), up = async (q, n, size = 400) => { const b = new Uint8Array(size).fill(n); b.set([0xff, 0xd8, 0xff]); return go(`avatar/ana${q}`, { method: 'POST', body: b }); };
  // El ayudante «go» quita la consulta de la ruta, pero la petición la lleva.
  const original = (await (await up('?entera=1', 7, 900e3)).json()).url, url = (await (await up('', 8)).json()).url;
  assert.equal((await up('', 9, 900e3)).status, 413, 'el recorte sigue con su tope');
  const r = await (await go('photos', { method: 'PUT', body: JSON.stringify({ id: 'ana', selection: { avatar: { url, original, crop: { x: 0, y: 0.5, z: 2 } } } }) })).json();
  assert.equal(r.selection.avatar.original, original);
  assert.deepEqual([await see(url), await see(original), await see(original, true)], [200, 404, 200]);
  assert.ok(!JSON.stringify(await (await go('public-photos', { admin: false })).json()).includes(original));
  await put('ana', 1);
  assert.equal(await see(original, true), 404);
  assert.equal(env.DB.sql.prepare('SELECT count(*) n FROM companion_avatars').get().n, 1);
});
