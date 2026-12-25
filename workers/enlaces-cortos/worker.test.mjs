import test from 'node:test';
import assert from 'node:assert/strict';

const links = { tarn: 'https://blog.packrafting.cat/kayak-packraft-rio-tarn-gorges-del-tarn', 'curueño': 'https://blog.packrafting.cat/curueno', form: 'https://docs.google.com/x?usp=a' };
let n = 0;
// Cada prueba usa un Worker recién cargado: guarda la lista en memoria.
const load = async (fake) => { globalThis.fetch = fake; return (await import('./worker.js?' + ++n)).default; };
const list = () => new Response(JSON.stringify({ links }));
const isList = (r) => typeof r === 'string';
const rebrandly = (to) => new Response(null, { status: 302, headers: { location: to } });
const get = async (w, p) => { const r = await w.fetch(new Request('https://go.packrafting.cat' + p)); return [r.status, r.headers.get('location')]; };

test('enlace de la lista: mayúsculas, barra final, eñe y parámetros', async () => {
  const w = await load(async (r) => { assert.ok(isList(r), 'no debe preguntar a Rebrandly'); return list(); });
  for (const p of ['/tarn', '/Tarn', '/tarn/']) assert.deepEqual(await get(w, p), [302, links.tarn]);
  assert.deepEqual(await get(w, '/curue%C3%B1o'), [302, links['curueño']]);
  assert.deepEqual(await get(w, '/tarn?utm_source=qr'), [302, links.tarn + '?utm_source=qr']);
  assert.deepEqual(await get(w, '/form?usp=b&y=1'), [302, 'https://docs.google.com/x?usp=a&y=1']);
});

test('lo que solo está en Rebrandly sigue funcionando', async () => {
  const w = await load(async (r) => (isList(r) ? list() : rebrandly('https://example.org/viejo')));
  assert.deepEqual(await get(w, '/viejo'), [302, 'https://example.org/viejo']);
});

test('lo que no existe va a la búsqueda de la guía', async () => {
  const w = await load(async (r) => (isList(r) ? list() : rebrandly('https://app.rebrandly.com/broken-links')));
  assert.deepEqual(await get(w, '/noguera_de-tor'), [302, 'https://kayak-whitewater-river-guide.packrafting.cat/?q=noguera+de+tor']);
});

test('sin lista y sin Rebrandly no da error', async () => {
  const w = await load(async () => { throw new Error('caído'); });
  assert.equal((await get(w, '/tarn'))[1], 'https://kayak-whitewater-river-guide.packrafting.cat/?q=tarn');
  assert.equal((await get(w, '/%E0%A4%A'))[0], 302);
});

test('sin lista, Rebrandly contesta como hoy', async () => {
  const w = await load(async (r) => { if (isList(r)) return new Response('', { status: 500 }); return rebrandly(links.tarn); });
  assert.deepEqual(await get(w, '/tarn'), [302, links.tarn]);
});

test('si la guía no se puede leer desde el Worker, usa la copia de GitHub', async () => {
  const w = await load(async (r) => {
    assert.ok(isList(r), 'no debe preguntar a Rebrandly');
    return r.includes('github') ? list() : new Response('', { status: 522 });
  });
  assert.deepEqual(await get(w, '/tarn'), [302, links.tarn]);
});
