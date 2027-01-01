/** La app de Google Play: qué cambia en la guía dentro de ella y lo que pide la tienda (denunciar, bloquear, borrar la cuenta). */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { HIDDEN, PACKAGE, PLAY_HEAD, withPlay } from './app-play.mjs';
import { deleteMain, legalMain, reportMain } from './legal-page.mjs';
import { onRequest as community } from '../functions/api/community/[[path]].js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';

function open(search, referrer, session = {}) {
  const cls = [], sw = [], urls = [];
  const store = { getItem: (k) => session[k] ?? null, setItem: (k, v) => { session[k] = String(v); } };
  const location = new URL(`${SITE}/${search}`);
  vm.runInNewContext(PLAY_HEAD.match(/<script>(.*)<\/script>/s)[1], { document: { referrer, documentElement: { classList: { add: (c) => cls.push(c) } } }, location, sessionStorage: store, URL, history: { state: null, replaceState: (a, b, u) => urls.push(String(u)) }, navigator: { serviceWorker: { register: (u) => sw.push(u) } } });
  return { cls, sw, urls, session };
}
test('la guía sabe que está en la app de Play por la dirección o por quién la abre, y lo recuerda en esa ventana', () => {
  const first = open('?app=play&t=lor', '');
  assert.deepEqual([first.cls, first.sw, first.urls], [['en-play'], ['/sw.js'], [`${SITE}/?t=lor`]]);
  assert.deepEqual(open('', `android-app://${PACKAGE}/`).cls, ['en-play']);
  assert.deepEqual(open('rios/', SITE, first.session).cls, ['en-play']);
  for (const ref of ['', 'android-app://com.whatsapp/', 'https://www.google.com/']) assert.deepEqual([open('', ref).cls, open('', ref).sw], [[], []], ref);
});
test('va en todas las páginas, una vez y antes que otros scripts; esconde los pagos', () => {
  const page = withPlay('<!doctype html><html><head><meta charset="utf-8"><script>1</script></head></html>');
  assert.ok(page.indexOf('rg-play') < page.indexOf('<script>1')); assert.equal(withPlay(page), page);
  for (const f of ['public/index.html', 'public/guia/index.html', 'public/t/lor-tramo-alto/index.html', 'public/borrar-cuenta/index.html']) assert.ok(withPlay(read(f)).includes(PLAY_HEAD), f);
  for (const x of HIDDEN) assert.ok(PLAY_HEAD.includes(`html.en-play a[href*="${x}"]`));
  assert.ok(HIDDEN.some((x) => read('public/index.html').includes(x)));
});
test('la app, la guía y el permiso de Android hablan del mismo paquete', () => {
  const app = JSON.parse(read('android/twa-manifest.json')), links = JSON.parse(read('public/.well-known/assetlinks.json'));
  assert.deepEqual([app.packageId, app.host, app.startUrl], [PACKAGE, new URL(SITE).host, '/?app=play']);
  assert.equal(links[0].target.package_name, PACKAGE);
  for (const x of links[0].target.sha256_cert_fingerprints) assert.match(x, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});
test('sin red, o si el servidor falla, sale «Sin conexión» con un 200 y en el idioma de la página', async () => {
  const on = {}, self = { addEventListener: (k, f) => { on[k] = f; }, skipWaiting() {}, clients: {}, registration: {} };
  let net; vm.runInNewContext(read('public/sw.js'), { self, URL, Response, fetch: () => net(), Promise, console });
  const go = async (url, mode = 'navigate') => { let r; on.fetch({ request: { url, mode, method: 'GET' }, preloadResponse: undefined, respondWith: (p) => { r = p; } }); return r; };
  net = async () => { throw new TypeError('sin red'); };
  const es = await go(`${SITE}/`), en = await go(`${SITE}/en/rios/`);
  assert.equal(es.status, 200); assert.match(await es.text(), /Sin conexión/); assert.match(await en.text(), /<html lang="en">.*No connection/s);
  assert.equal(await go(`${SITE}/data/index.json`, 'cors'), undefined, 'lo demás no pasa por aquí');
  net = async () => new Response('x', { status: 503 }); assert.equal((await go(`${SITE}/`)).status, 200);
  net = async () => new Response('hola', { status: 404 }); assert.equal((await go(`${SITE}/`)).status, 404);
});
test('una denuncia llega al equipo sin guardar quién la envía', async () => {
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...a) ?? null; }, async all() { return { results: sql.prepare(q).all(...a) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...a).changes) } }; } });
  const DB = { prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
  const send = async (b) => (await community({ env: { DB, ASSETS: { fetch: async () => new Response('', { status: 404 }) } }, params: { path: ['report'] }, request: new Request(`${SITE}/api/community/report`, { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json' }, body: JSON.stringify(b) }) })).status;
  assert.equal(await send({ why: 'spam', what: 'Comentario de X\n· Lor', quote: 'Compra ya', url: '/t/lor/', text: 'No es del río', cid: 'a'.repeat(20) }), 200);
  assert.equal(await send({ why: 'toString', what: 'x' }), 400); assert.equal(await send({ why: 'otro' }), 400);
  assert.equal(await send({ why: 'otro', what: 'x', url: 'javascript:alert(1)' }), 200);
  const rows = sql.prepare('SELECT text, status, cid, email FROM corrections ORDER BY id').all().map((x) => ({ ...x }));
  assert.deepEqual(rows[0], { text: '🚩 DENUNCIA · Publicidad o engaño\nComentario de X · Lor\n«Compra ya»\nDice: No es del río\n/t/lor/', status: 'open', cid: '', email: '' });
  assert.doesNotMatch(rows[1].text, /javascript/);
});
test('borrar la cuenta: página propia con el nombre de la app, enlazada, y normas; todo traducido', () => {
  const page = read('public/borrar-cuenta/index.html');
  assert.match(page, /The River Guide, la app de Packrafting\.cat/); assert.match(page, /mailto:info@packrafting\.cat\?subject=Borrar/); assert.match(page, /href="\/mi\/#cuenta"/);
  assert.match(read('public/aviso-legal/index.html'), /id="normas".*href="\/borrar-cuenta\/"/s);
  for (const l of ['en', 'ca', 'fr', 'it', 'pl']) {
    const known = JSON.parse(read(`public/i18n/${l}.json`));
    for (const h of [deleteMain(), ...legalMain().match(/<section class="sect" id="normas">.*?<\/section>/s)]) for (const t of h.split(/<[^>]+>/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) assert.ok(t in known || /^info@/.test(t), `${l}: ${t}`);
  }
});
test('un solo formulario para denunciar cualquier cosa, enlazado en el pie y en las normas, con los mismos motivos', async () => {
  const main = reportMain(), { WHY } = await import('../public/js/denuncia.js');
  for (const [k, t] of WHY) assert.ok(main.includes(`<option value="${k}">${t}</option>`), k);
  for (const f of ['public/guia/index.html', 'public/remanso/index.html']) assert.match(read(f), /<a href="\/denunciar\/">Denunciar contenido<\/a>/);
  assert.match(legalMain(), /id="normas".*href="\/denunciar\/"/s);
  assert.match(read('public/js/quedadas.js'), /reportDialog\(.*block:/s); // en las quedadas se queda: también bloquea
});
