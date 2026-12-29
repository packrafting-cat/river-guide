/** Publicar en Instagram y Facebook, con un Meta simulado y SQLite en lugar de D1. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as api } from '../functions/api/redes/[[path]].js';
import { ensureAuth } from '../functions/_lib/auth.js';
import { seal, unseal } from '../functions/_lib/meta.js';
import { ensureRedes, redesDue, redesTick, sweepRedes, textFor } from '../functions/_lib/redes.js';
import { isAt, problem, sectionText, sizeOf } from '../public/admin/redes/redes-modelo.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', TOKEN = 'clave', HOUR = 36e5;
function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v),
    async first() { return sql.prepare(q).get(...args) ?? null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; },
  });
  return { sql, prepare: (q) => make(q), async batch(l) { for (const s of l) await s.run(); } };
}
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
/** Meta de mentira. on(ruta, método, datos) puede devolver una respuesta o lanzar un corte. */
function meta(t, on = () => null) {
  const calls = [], old = globalThis.fetch; let n = 100;
  globalThis.fetch = async (url, o = {}) => {
    const u = new URL(url); assert.equal(u.origin, 'https://graph.facebook.com');
    const path = u.pathname.replace(/^\/v[\d.]+\//, ''), method = o.method || 'GET', body = Object.fromEntries(method === 'GET' ? u.searchParams : o.body);
    calls.push({ path, method, body, auth: o.headers?.authorization, url: String(url) });
    const own = await on(path, method, body, calls); if (own) return own;
    if (method === 'GET') return reply({ status_code: 'FINISHED', permalink: `https://www.instagram.com/p/${path}/`, permalink_url: `https://www.facebook.com/${path}` });
    return reply({ id: String(++n), post_id: `p${n}` });
  };
  t.after(() => { globalThis.fetch = old; });
  return { calls, count: (path) => calls.filter((c) => c.path === path && c.method === 'POST').length };
}
async function site({ connected = true, ig = { id: 'IG', name: 'packrafting_cat' } } = {}) {
  const env = { DB: d1(), ADMIN_TOKEN: TOKEN, META_APP_ID: '1', META_APP_SECRET: 's' };
  await ensureRedes(env.DB); await ensureAuth(env.DB);
  if (connected) env.DB.sql.prepare("INSERT INTO redes_cuenta VALUES (1, ?, '', '')").run(await seal(env, { page: { id: 'PG', name: 'Packrafting.cat' }, ig, token: 'secreto' }));
  const go = async (path = '', method = 'GET', body, token = TOKEN) => {
    const raw = body instanceof Uint8Array, r = await api({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/redes/${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: raw ? body : body && JSON.stringify(body) }) });
    return { s: r.status, type: r.headers.get('content-type'), j: /json/.test(r.headers.get('content-type')) ? await r.json() : null };
  };
  const pic = async (x) => (await go('imagen', 'POST', Uint8Array.from({ length: 200 }, (_, i) => [0xff, 0xd8, 0xff][i] ?? x))).j.id;
  const post = async (o = {}) => ({ kind: 'post', nets: ['instagram', 'facebook'], text: 'Hola', link: '', imgs: [await pic(1)], at: '', action: 'now', ...o });
  /** Llama hasta que no quede nada, adelantando el reloj como si pasaran las llamadas. */
  const run = async (from = Date.now(), step = 3000, times = 60) => { let at = from; for (let i = 0; i < times && await redesTick(env.DB, env, { now: at }); i++) at += step; return at; };
  const get = async (id) => (await go()).j.posts.find((p) => p.id === id);
  return { env, go, pic, post, run, get };
}

test('reglas: hora, medidas, etiquetas y texto de un tramo', () => {
  assert.ok(isAt('2027-01-05T09:30')); for (const x of ['2027-02-30T10:00', '2027-01-05T24:00', '2027-01-05', '']) assert.ok(!isAt(x), x);
  assert.deepEqual(sizeOf('story', 10, 10), [1080, 1920]); assert.deepEqual(sizeOf('post', 1000, 3000), [1080, 1350]); assert.deepEqual(sizeOf('post', 4000, 1000), [1080, 565]);
  const p = { kind: 'post', nets: ['instagram'], imgs: ['a'], text: 'x' };
  assert.equal(problem(p), ''); assert.match(problem({ ...p, imgs: [] }), /foto/); assert.match(problem({ ...p, text: '' }), /texto/); assert.equal(problem({ ...p, kind: 'story', text: '' }), '');
  assert.match(problem({ ...p, text: Array.from({ length: 31 }, (_, i) => `#t${i}`).join(' ') }), /etiquetas/);
  const t = sectionText({ river: 'Ésera', section: 'Campo - Silla', region: 'Aragón', country: 'España', km: 7.5, grade: 'III' });
  assert.match(t, /7,5 km · grado III/); assert.match(t, /#Esera/);
  assert.equal(textFor({ text: 'Hola', link: '/t/x/' }, 'instagram'), 'Hola'); assert.equal(textFor({ text: 'Hola', link: '/t/x/' }, 'facebook'), `Hola\n\n👉 ${SITE}/t/x/?utm_source=facebook`);
});

test('una foto en las dos redes: sale una vez en cada una y guarda los enlaces', async (t) => {
  const m = meta(t), S = await site(), r = await S.go('', 'POST', await S.post({ link: '/t/x/' }));
  assert.equal(r.s, 201); assert.equal(r.j.post.status, 'scheduled'); await S.run();
  const p = await S.get(r.j.post.id);
  assert.equal(p.status, 'done'); assert.deepEqual(p.sends.map((s) => [s.net, s.status, !!s.url]), [['instagram', 'done', true], ['facebook', 'done', true]]);
  assert.equal(m.count('IG/media_publish'), 1); assert.equal(m.count('PG/feed'), 1);
  assert.equal(m.calls.find((c) => c.path === 'IG/media').body.image_url, `${SITE}/api/redes/imagen/${p.imgs[0]}.jpg`);
  assert.match(m.calls.find((c) => c.path === 'PG/feed').body.message, /utm_source=facebook/);
  assert.ok(m.calls.every((c) => c.auth === 'Bearer secreto' && !c.url.includes('secreto'))); // la clave, nunca en la dirección
  assert.ok(!JSON.stringify((await S.go()).j).includes('secreto'));
  await S.run(Date.now() + HOUR); assert.equal(m.count('IG/media_publish'), 1);
});

test('carrusel: una sola publicación con todas las fotos, en orden', async (t) => {
  const m = meta(t), S = await site(), imgs = [await S.pic(1), await S.pic(2), await S.pic(3)], { j } = await S.go('', 'POST', await S.post({ imgs }));
  await S.run(); assert.equal((await S.get(j.post.id)).status, 'done');
  const kids = m.calls.filter((c) => c.body.is_carousel_item), top = m.calls.find((c) => c.body.media_type === 'CAROUSEL');
  assert.deepEqual(kids.map((c) => c.body.image_url.slice(-36, -4)), imgs); assert.equal(top.body.children.split(',').length, 3); assert.equal(top.body.caption, 'Hola');
  assert.ok(m.calls.find((c) => c.path === 'PG/feed').body['attached_media[2]']); assert.equal(m.count('IG/media_publish'), 1);
});

test('historias: una por foto; si una falla, las de detrás esperan y se puede seguir', async (t) => {
  let bad = true, media = 0;
  const m = meta(t, (path) => (path === 'IG/media' && ++media === 2 && bad ? reply({ error: { code: 100, message: 'mala' } }, 400) : null));
  const S = await site(), { j } = await S.go('', 'POST', await S.post({ kind: 'story', text: 'sobra', nets: ['instagram'], imgs: [await S.pic(1), await S.pic(2), await S.pic(3)] })), id = j.post.id;
  assert.equal(j.post.text, ''); await S.run();
  let p = await S.get(id); assert.equal(p.status, 'error'); assert.deepEqual(p.sends.map((s) => s.status), ['done', 'error', 'pending']);
  assert.equal((await S.go(`${id}`, 'PUT', await S.post())).s, 409); // ya ha salido una: no se edita
  bad = false; assert.equal((await S.go(`${id}/reintentar`, 'POST', {})).s, 200); await S.run();
  p = await S.get(id); assert.equal(p.status, 'done'); assert.equal(m.count('IG/media_publish'), 3);
});

test('programada: no sale antes de su hora, se puede cancelar y no sale con horas de retraso', async (t) => {
  const m = meta(t), S = await site(), at = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' }).format(new Date(Date.now() + 26 * HOUR)).replace(' ', 'T');
  const one = (await S.go('', 'POST', await S.post({ at, action: 'schedule' }))).j.post, two = (await S.go('', 'POST', await S.post({ at, action: 'schedule' }))).j.post;
  await S.run(); assert.equal(m.calls.length, 0); assert.equal(await redesDue(S.env.DB, S.env), false);
  assert.equal((await S.go(`${two.id}/cancelar`, 'POST', {})).j.post.status, 'draft');
  assert.equal(await redesDue(S.env.DB, S.env, Date.now() + 26.1 * HOUR), true);
  await S.run(Date.now() + 40 * HOUR); assert.equal((await S.get(one.id)).status, 'late'); assert.equal(m.calls.length, 0);
  await S.go(`${one.id}`, 'PUT', await S.post({ at, action: 'schedule' })); await S.run(Date.now() + 26.1 * HOUR); assert.equal((await S.get(one.id)).status, 'done');
  assert.equal((await S.get(two.id)).status, 'draft'); assert.equal((await S.go('', 'POST', await S.post({ at: '2026-01-01T10:00', action: 'schedule' }))).s, 400);
});

test('Meta no contesta al publicar: no se repite a ciegas', async (t) => {
  let sent = 0, code = 'FINISHED';
  const m = meta(t, (path, method) => { if (/media_publish|\/feed/.test(path)) { sent++; throw TypeError('corte'); } return method === 'GET' ? reply({ status_code: code }) : null; });
  const S = await site(), { j } = await S.go('', 'POST', await S.post()), id = j.post.id, at = await S.run();
  assert.equal(sent, 2); assert.equal((await S.get(id)).status, 'sending');
  code = 'PUBLISHED'; await S.run(at + 2 * 60e3); // Instagram sí lo sabe decir; Facebook, no
  const p = await S.get(id); assert.deepEqual(p.sends.map((s) => s.status), ['done', 'check']); assert.equal(p.status, 'error'); assert.equal(sent, 2);
  assert.equal((await S.go(`${id}/reintentar`, 'POST', {})).s, 409); assert.equal((await S.go(`${id}`, 'PUT', await S.post())).s, 409);
  assert.equal((await S.go(`${id}/aclarar`, 'POST', { net: 'facebook', idx: 0, out: true })).j.post.status, 'done'); assert.equal(m.count('PG/feed'), 1);
});

test('Instagram confirma que no llegó a salir: se publica entonces, una vez', async (t) => {
  let cut = true;
  const m = meta(t, (path) => { if (path === 'IG/media_publish' && cut) { cut = false; return reply({ error: { code: 2, message: 'x' } }, 500); } return null; });
  const S = await site(), { j } = await S.go('', 'POST', await S.post({ nets: ['instagram'] })), at = await S.run();
  await S.run(at + 2 * 60e3); assert.equal((await S.get(j.post.id)).status, 'done'); assert.equal(m.count('IG/media_publish'), 2);
});

test('un corte al preparar se repite solo; dos llamadas a la vez no publican dos veces', async (t) => {
  let cuts = 2;
  const m = meta(t, async (path) => { if (path === 'PG/photos' && cuts-- > 0) throw TypeError('corte'); await new Promise((ok) => setTimeout(ok, 2)); return null; });
  const S = await site(), { j } = await S.go('', 'POST', await S.post({ nets: ['facebook'] })); let at = Date.now();
  for (let i = 0; i < 6; i++) { await Promise.all([1, 2, 3].map(() => redesTick(S.env.DB, S.env, { now: at }))); at += 3 * 60e3; }
  assert.equal((await S.get(j.post.id)).status, 'done'); assert.equal(m.count('PG/feed'), 1);
});

test('conexión cortada: lo dice, y sin Instagram o sin cuenta no deja programar', async (t) => {
  meta(t, () => reply({ error: { code: 190, message: 'x' } }, 400));
  const S = await site(), { j } = await S.go('', 'POST', await S.post({ nets: ['facebook'] })); await S.run();
  assert.match((await S.get(j.post.id)).sends[0].error, /vuelve a conectar/);
  const N = await site({ connected: false }); assert.equal((await N.go('', 'POST', await N.post())).s, 409); assert.equal((await N.go('', 'POST', await N.post({ action: 'draft', text: '', nets: [] }))).s, 201);
  const F = await site({ ig: null }); assert.equal((await F.go('', 'POST', await F.post())).s, 409); assert.equal((await F.go('', 'POST', await F.post({ nets: ['facebook'] }))).s, 201);
});

test('conectar: el permiso vale una vez, la clave se guarda cifrada y se elige página si hay varias', async (t) => {
  let pages = [{ id: 'A', name: 'Otra', access_token: 'ta' }, { id: 'B', name: 'Packrafting.cat', access_token: 'tb', instagram_business_account: { id: 'IG', username: 'packrafting_cat' } }], granted = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'instagram_basic', 'instagram_content_publish'];
  meta(t, (path) => (path === 'oauth/access_token' ? reply({ access_token: 'u' }) : path === 'me/permissions' ? reply({ data: granted.map((permission) => ({ permission, status: 'granted' })) }) : path === 'me/accounts' ? reply({ data: pages }) : null));
  const S = await site({ connected: false }), state = async () => new URL((await S.go('conectar', 'POST', {})).j.url).searchParams.get('state');
  assert.equal((await S.go('vuelta', 'POST', { code: 'c', state: 'inventado' })).s, 400);
  const st = await state(), r = await S.go('vuelta', 'POST', { code: 'c', state: st }); assert.equal(r.j.choose.length, 2); assert.equal((await S.go('vuelta', 'POST', { code: 'c', state: st })).s, 400);
  assert.equal((await S.go()).j.choose[1].instagram, 'packrafting_cat'); assert.equal((await S.go('elegir', 'POST', { page: 'Z' })).s, 400);
  assert.deepEqual((await S.go('elegir', 'POST', { page: 'B' })).j.account, { page: 'Packrafting.cat', instagram: 'packrafting_cat' });
  const { data } = S.env.DB.sql.prepare('SELECT data FROM redes_cuenta').get(); assert.ok(!data.includes('tb')); assert.equal((await unseal(S.env, data)).token, 'tb'); assert.equal(await unseal({ META_APP_SECRET: 'otra' }, data), null);
  granted = ['pages_show_list']; assert.match((await S.go('vuelta', 'POST', { code: 'c', state: await state() })).j.error, /pages_manage_posts/);
  await S.go('conexion', 'DELETE'); assert.equal((await S.go()).j.account, null);
});

test('imágenes: públicas para Meta, solo JPEG, y se limpian cuando sobran', async () => {
  const S = await site(), used = await S.pic(1), loose = await S.pic(2);
  await S.go('', 'POST', await S.post({ imgs: [used], action: 'draft' }));
  assert.equal((await S.go(`imagen/${used}.jpg`, 'GET', undefined, null)).type, 'image/jpeg'); assert.equal((await S.go('', 'GET', undefined, null)).s, 401);
  assert.equal((await S.go('imagen', 'POST', new Uint8Array(200))).s, 400); assert.equal((await S.go('', 'POST', await S.post({ imgs: ['f'.repeat(32)] }))).s, 400);
  await sweepRedes(S.env.DB, Date.now() + 48 * HOUR);
  assert.equal((await S.go(`imagen/${used}.jpg`, 'GET', undefined, null)).s, 200); assert.equal((await S.go(`imagen/${loose}.jpg`, 'GET', undefined, null)).s, 404);
});
