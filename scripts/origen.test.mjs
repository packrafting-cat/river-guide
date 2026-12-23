/** De dónde vienen las visitas: reconocer la fuente, qué cuenta como visita y qué guarda la API. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { isArrival, isSource, nameOf, sourceOf, sourceOfHost } from '../public/js/origen-modelo.js';
import { onRequest } from '../functions/api/stats/[[path]].js';

const G = 'https://kayak-whitewater-river-guide.packrafting.cat/', of = (referrer, url = G, agent = '') => sourceOf({ url, referrer, agent });
test('redes, IA, buscadores y webs nuestras', () => {
  for (const [r, s] of [['https://l.instagram.com/', 'instagram'], ['https://www.instagram.com/', 'instagram'], ['https://chatgpt.com/', 'chatgpt'], ['https://claude.ai/', 'claude'], ['https://www.perplexity.ai/', 'perplexity'],
    ['https://gemini.google.com/', 'gemini'], ['https://www.google.com/', 'google'], ['https://www.google.co.uk/', 'google'], ['android-app://com.google.android.googlequicksearchbox/', 'google'], ['https://mail.google.com/', 'email'], ['https://www.bing.com/', 'bing'],
    ['https://blog.packrafting.cat/x', 'blog'], ['https://packrafting.cat/', 'packrafting'], ['https://lm.facebook.com/', 'facebook'], ['https://foro.ejemplo.org/hilo', 'web:foro.ejemplo.org'], ['', 'directo'], [`${G}rios/`, 'guia']]) assert.equal(of(r), s, r);
  assert.equal(sourceOfHost('noinstagram.com'), 'web:noinstagram.com');
});
test('la etiqueta del enlace manda, y la app de Instagram se reconoce sin página anterior', () => {
  assert.equal(of('https://www.google.com/', `${G}?utm_source=ig`), 'instagram');
  assert.equal(of('', `${G}?utm_source=chatgpt.com`), 'chatgpt');
  assert.equal(of('', `${G}?utm_source=${'<b>'}`), 'directo'); assert.equal(of('', `${G}?utm_source=guia`), 'directo');
  assert.equal(of('', G, 'Mozilla/5.0 (iPhone) Instagram 300.0'), 'instagram');
  assert.equal(of('', `${G}?fbclid=x`), 'facebook'); assert.equal(of('', `${G}?t=x&leido=m1`), 'push');
});
test('moverse por la guía, recargar o volver atrás no es otra visita', () => {
  assert.ok(isArrival({ source: 'directo', saved: '', nav: 'navigate' })); assert.ok(isArrival({ source: 'instagram', saved: 'google', nav: 'navigate' }));
  for (const x of [{ source: 'guia', saved: '', nav: 'navigate' }, { source: 'instagram', saved: 'instagram', nav: 'reload' }, { source: 'google', saved: 'google', nav: 'back_forward' }, { source: 'directo', saved: 'google', nav: 'navigate' }]) assert.ok(!isArrival(x));
});
test('solo valen fuentes con forma de fuente', () => {
  for (const s of ['instagram', 'web:foro.org']) assert.ok(isSource(s), s);
  for (const s of ['', null, 'web:', 'web:<b>', 'web:instagram.com', 'constructor', 'loquesea', `web:${'a'.repeat(80)}.com`]) assert.ok(!isSource(s), String(s));
  assert.equal(nameOf('web:foro.org'), 'foro.org');
});
test('la API cuenta visitas y fichas por fuente, y no guarda nada más', async () => {
  const sql = new DatabaseSync(':memory:'), make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => { sql.prepare(q).run(...a); return {}; } });
  const env = { DB: { prepare: (q) => make(q) }, ADMIN_TOKEN: 'fixture' };
  const go = async (path, body, h = {}) => onRequest({ env, params: { path: path ? [path] : [] }, request: new Request(`https://x.test/api/stats/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { 'user-agent': 'Mozilla/5.0', ...h } }) });
  assert.equal((await go('visit', { src: 'instagram' })).status, 200); await go('visit', { src: 'instagram' }); await go('visit', { src: 'chatgpt' });
  assert.equal((await go('visit', { src: 'loquesea' })).status, 400); assert.equal((await go('visit', { src: 'guia' })).status, 400); assert.equal((await go('visit')).status, 405);
  await go('visit', { src: 'instagram' }, { 'user-agent': 'Googlebot' });
  for (const [from, src] of [['fuera', 'instagram'], ['mapa', 'instagram'], ['guia', 'chatgpt']]) assert.equal((await go('hit', { id: 'ter-x', via: 'ficha', from, src })).status, 200);
  assert.equal((await go('hit', { id: 'ter-x', via: 'mapa' })).status, 200, 'una página guardada de antes sigue contando');
  assert.equal((await go('')).status, 401);
  const r = await (await go('', null, { authorization: 'Bearer fixture' })).json();
  assert.deepEqual(r.sources.visits, [{ src: 'instagram', n: 2 }, { src: 'chatgpt', n: 1 }]);
  assert.deepEqual(r.sources.opened.find((x) => x.src === 'instagram'), { src: 'instagram', n: 2, direct: 1 });
  assert.equal(r.sources.tramos.length, 3); assert.equal(r.tramos.top[0].total, 4);
  for (let i = 0; i < 160; i++) await go('visit', { src: `web:w${i}.org` });
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM visit_sources WHERE src LIKE 'web:%'").get().n, 151, 'con tope');
});
