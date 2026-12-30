/** Envíos sin cuenta: nada se publica sin revisar, topes de toda la guía, Turnstile, apartados, bloqueos y avisos agrupados. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequestPost as humano } from '../functions/api/humano.js';
import { TOPES, ensureEscudo, limpiarEscudo } from '../functions/_lib/escudo.js';
import { noticeNew, noticeTick } from '../functions/_lib/avisos-equipo.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { pendingWork } from '../functions/_lib/digest.js';

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; },
  });
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
const HOST = 'https://t.example', today = new Date().toISOString().slice(0, 10);
function site(more = {}) {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ASSETS: { fetch: async () => Response.json([{ id: 'rio-a', r: 'Río', s: 'A' }]) }, ...more };
  let i = 0;
  /** Cada envío, desde otro navegador y otra IP, como un robot. */
  const c = async (path, body, { admin, cid = `robot-navegador-${++i}`, ip = `198.51.100.${i % 250}`, cookie, sin } = {}) => {
    const r = await community({ request: new Request(`${HOST}/api/community/${path}`, { method: body ? 'POST' : 'GET', headers: { 'cf-connecting-ip': ip, origin: HOST, ...(sin ? { 'x-sin-comprobar': '1' } : {}), ...(cookie ? { cookie } : {}), ...(admin ? { authorization: 'Bearer fixture' } : {}) }, ...(body ? { body: JSON.stringify(admin ? body : { sid: 'rio-a', cid, ...body }) } : {}) }), env, params: { path: path.split('?')[0].split('/') } });
    return { s: r.status, j: await r.json() };
  };
  const adm = (path = 'admin', body) => c(path, body, { admin: true });
  return { env, c, adm, db: env.DB };
}
async function session(db, id = 'ana') {
  await ensureAuth(db);
  await db.prepare("INSERT INTO auth_users (id, name, role, status, created) VALUES (?, 'Ana', 'user', 'active', 0)").bind(id).run();
  await db.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, counter, transports, synced, label, created, used) VALUES (?, ?, 'x', 'x', -7, 0, '[]', 0, 'x', 0, 0)").bind(`c-${id}`, id).run();
  return (await openSession(db, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
}

test('estrellas y votos sin cuenta no cuentan hasta que el equipo los da por buenos; con cuenta, al momento', async () => {
  const { c, adm, db } = site(), a = { cid: 'a'.repeat(20) };
  assert.deepEqual((await c('rate', { stars: 1 }, a)).j, { ok: true, pending: true, stars: 'pending' });
  assert.equal((await c('vote', {}, a)).j.votes, 1, 'el suyo lo ve quien lo envía');
  assert.deepEqual((await c('stats')).j, { r: {}, v: {} });
  const { light, comments } = (await adm()).j;
  assert.equal(comments.length, 0, 'sin texto no hay nada que leer');
  assert.deepEqual(light.map((x) => [x.type, x.ref, x.n, x.ips]), [['stars', 'rio-a', 1, 1], ['vote', 'rio-a', 1, 1]]);
  assert.deepEqual((await pendingWork(db)).map((x) => x.one), ['valoración sin cuenta', 'voto sin cuenta']);
  await c('vote', {}, { cid: 'b'.repeat(20) });
  await db.prepare("UPDATE votes SET created = '2999-01-01' WHERE rowid = 2").run();
  assert.equal((await adm('admin/ligero', { items: light.map(({ type, ref, until }) => ({ type, ref, until })), ok: true })).j.n, 2, 'lo que llega después no se cuela');
  assert.deepEqual((await c('stats')).j, { r: { 'rio-a': [1, 1] }, v: { 'rio-a': 1 } });
  assert.equal((await c('rate', { stars: 1 }, a)).j.pending, false, 'repetir lo mismo no lo devuelve a la lista');
  await c('rate', { stars: 5 }, a);
  assert.deepEqual((await c('stats')).j.r, {}, 'cambiar una nota ya aprobada vuelve a revisión');
  const cookie = await session(db);
  assert.equal((await c('rate', { stars: 4 }, { cookie })).j.pending, false);
  assert.deepEqual((await c('stats')).j.r, { 'rio-a': [1, 4] });
  assert.equal((await c('ligero-no-existe')).s, 404);
  assert.equal((await c('admin/ligero', { items: [], ok: true })).s, 401);
});
test('lo que ya contaba antes del cambio sigue contando', async () => {
  const { c, db } = site();
  db.sql.exec("CREATE TABLE ratings (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT, cid TEXT, stars INTEGER, text TEXT, name TEXT, status TEXT, created TEXT, updated TEXT, ip TEXT, UNIQUE (sid, cid)); CREATE TABLE votes (sid TEXT, cid TEXT, created TEXT, ip TEXT, PRIMARY KEY (sid, cid)); INSERT INTO ratings (sid, cid, stars, text, status, created) VALUES ('rio-a', 'x', 5, '', 'ok', '2026-01-01'), ('rio-a', 'y', 3, 'hola', 'pending', '2026-01-01'); INSERT INTO votes VALUES ('rio-a', 'x', '2026-01-01', '')");
  assert.deepEqual((await c('stats')).j, { r: { 'rio-a': [2, 4] }, v: { 'rio-a': 1 } });
});
test('un peligro con cuenta sale al momento, también si alguien sin cuenta ya lo había enviado', async () => {
  const { c, db } = site(), h = { kind: 'tree', place: 'Después del puente', day: today };
  assert.equal((await c('hazard', h)).j.pending, true);
  assert.equal((await c('hazards/rio-a')).j.hazards.length, 0);
  assert.equal((await c('hazard', h, { cookie: await session(db) })).j.pending, false);
  assert.equal((await c('hazards/rio-a')).j.hazards.length, 1);
});
test('un robot que cambia de IP choca con el tope de toda la guía: lo demás se aparta sin llenar la lista, y se puede rescatar', async () => {
  const { c, adm, db } = site(), n = TOPES.texto[0];
  for (let i = 0; i < n + 3; i++) assert.deepEqual((await c('comment', { text: `Compra esto ${i}`, name: 'Bot' })).j, { ok: true, pending: true });
  let a = (await adm()).j;
  assert.deepEqual([a.notes.length, a.shield.held.length], [n, 3]);
  assert.equal(a.shield.held[0].text, `Compra esto ${n}`);
  assert.ok(!db.sql.prepare('SELECT body FROM apartados').all().some((x) => x.body.includes('robot-navegador')), 'el identificador del navegador no se guarda tal cual');
  assert.equal((await c('comment', { text: 'Con mi cuenta sí' }, { cookie: await session(db) })).j.pending, true);
  a = (await adm()).j;
  assert.equal(a.notes.length, n + 1, 'quien entra con su cuenta no choca con el tope');
  assert.equal((await adm('admin/apartados', { ids: [a.shield.held[0].id], do: 'pasar' })).j.n, 1);
  assert.equal((await adm('admin/apartados', { ids: a.shield.held.slice(1).map((x) => x.id), do: 'borrar' })).j.n, 2);
  a = (await adm()).j;
  assert.deepEqual([a.notes.length, a.shield.held.length, a.notes.at(-1).text], [n + 2, 0, `Compra esto ${n}`]);
  for (let i = 0; i < TOPES.ligero[0]; i++) assert.equal((await c('vote', {})).s, 200);
  assert.equal((await c('vote', {})).j.code, 'tope', 'un voto no se aparta: se dice');
});
test('las denuncias tienen los mismos topes que los demás textos y se pueden rescatar', async () => {
  const { db, c, adm } = site(), top = TOPES.texto[0];
  for (let i = 0; i < top + 1; i++) assert.equal((await c('report', { why: 'spam', what: `Comentario ${i}` })).s, 200);
  assert.equal(db.sql.prepare('SELECT COUNT(*) AS n FROM corrections').get().n, top);
  const [x] = (await adm()).j.shield.held; assert.deepEqual([x.type, x.text], ['report', `Publicidad o engaño · Comentario ${top}`]);
  assert.equal((await adm('admin/apartados', { ids: [x.id], do: 'pasar' })).j.n, 1);
  assert.match(db.sql.prepare('SELECT text FROM corrections ORDER BY id DESC').get().text, /DENUNCIA/);
});
test('los peligros tienen su propio tope: un aluvión de comentarios no los deja fuera', async () => {
  const { c, adm } = site();
  for (let i = 0; i < TOPES.texto[0] + 1; i++) await c('comment', { text: `ruido ${i}` });
  await c('hazard', { kind: 'tree', place: 'Punto nuevo', day: today });
  assert.equal((await adm()).j.hazards.length, 1);
});
test('descartar en bloque y bloquear a quien lo envió', async () => {
  const { c, adm, db } = site(), yo = { cid: 'z'.repeat(20), ip: '203.0.113.9' }, cookie = await session(db);
  await c('comment', { text: 'uno' }, yo); await c('correction', { text: 'una corrección cualquiera' }, yo); await c('comment', { text: 'de una cuenta' }, { cookie });
  const a = (await adm()).j, items = [...a.notes.map((x) => ({ type: 'note', id: x.id })), ...a.corrections.map((x) => ({ type: 'correction', id: x.id }))];
  assert.deepEqual(a.notes.map((x) => x.anon), [1, 0]);
  assert.equal((await adm('admin/lote', { items: [{ type: 'constructor', id: 1 }] })).s, 400);
  assert.deepEqual((await adm('admin/lote', { items, block: true })).j, { ok: true, n: 3, blocked: 2 });
  assert.equal((await c('comment', { text: 'otra vez' }, yo)).j.code, 'bloqueado');
  assert.equal((await c('comment', { text: 'otra vez' }, { ...yo, cid: 'y'.repeat(20) })).j.code, 'bloqueado', 'tampoco cambiando de navegador');
  assert.equal((await c('comment', { text: 'sigo aquí' }, { cookie })).s, 200, 'una cuenta no se bloquea');
  await limpiarEscudo(db, Date.now() + 8 * 864e5);
  assert.equal((await c('comment', { text: 'pasada una semana' }, yo)).s, 200);
});
test('en pausa solo se envía con cuenta', async () => {
  const { c, adm, db } = site();
  assert.equal((await adm('admin/pausa', { on: true })).j.paused, true);
  assert.equal((await c('vote', {})).j.code, 'cuenta');
  assert.equal((await c('vote', {}, { cookie: await session(db) })).s, 200);
  await adm('admin/pausa', { on: false });
  assert.equal((await c('vote', {})).s, 200);
});
test('Turnstile: sin pase no se envía; el pase vale para varios envíos y caduca', async (t) => {
  const { c, env, db } = site({ TURNSTILE_SITEKEY: 'publica', TURNSTILE_SECRET: 'secreta' });
  let reply = { success: true, hostname: 't.example', action: 'envio' }, asked;
  t.mock.method(globalThis, 'fetch', async (u, o) => { if (String(u).startsWith('https://push.')) return new Response('', { status: 201 }); asked = JSON.parse(o.body); if (!reply) throw new Error('caído'); return Response.json(reply); });
  const pass = async (token = 'x') => { const r = await humano({ request: new Request(`${HOST}/api/humano`, { method: 'POST', body: JSON.stringify({ token }) }), env }); return { s: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  assert.equal((await c('vote', {})).s, 200, 'hasta que alguien la supera no se exige');
  await pass();
  const r = await c('vote', {});
  assert.deepEqual([r.s, r.j.code, r.j.sitekey], [403, 'humano', 'publica']); assert.ok(!JSON.stringify(r.j).includes('secreta'));
  const ok = await pass();
  assert.deepEqual([ok.s, asked.secret, asked.response], [200, 'secreta', 'x']);
  assert.equal((await c('vote', {}, ok)).s, 200); assert.equal((await c('comment', { text: 'hola' }, ok)).s, 200);
  assert.equal((await c('vote', {}, { cookie: 'rg_pase=00000000-0000-0000-0000-000000000000' })).j.code, 'humano', 'un pase inventado no vale');
  const sin = { sin: true }, n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first().then((x) => x.n), antes = await n('comments');
  assert.equal((await c('vote', {}, sin)).s, 403, 'un voto sin comprobar no entra');
  assert.equal((await c('comment', { text: 'sin comprobar' }, sin)).s, 200); assert.deepEqual([await n('apartados'), await n('comments')], [1, antes], 'el texto queda apartado');
  await noticeTick(db); db.sql.exec("INSERT INTO subs (endpoint, admin) VALUES ('https://push.example/jefe', 1)");
  const titles = () => db.sql.prepare("SELECT title, url FROM messages WHERE title LIKE '⚠️%' ORDER BY id").all();
  assert.equal(titles().length, 0, 'un comentario apartado no avisa');
  const hz = (place) => c('hazard', { kind: 'tree', place, day: new Date().toISOString().slice(0, 10) }, sin);
  for (let i = 0; i < 6; i++) assert.equal((await hz(`puente ${i}`)).s, 200);
  await hz('puente 5');
  assert.deepEqual(titles().map((x) => ({ ...x })), [{ title: '⚠️ Aviso de peligro en «Apartados»', url: '/admin/revision/#held' }], 'seis peligros seguidos, un aviso');
  await noticeTick(db, Date.now() + 3601e3);
  assert.equal(titles()[1].title, '⚠️ 5 avisos de peligro más en «Apartados»');
  assert.equal(await n('hazards'), 0, 'no se publican');
  for (reply of [{ success: false, 'error-codes': ['invalid-input-response'] }, { success: true, hostname: 'otra.example', action: 'envio' }, { success: true, hostname: 't.example', action: 'otra' }]) assert.equal((await pass()).s, 403);
  assert.equal((await pass('')).s, 400);
  reply = null; assert.equal((await pass()).s, 200, 'si Cloudflare no contesta no se cierra la puerta: siguen los topes y la revisión');
  await db.prepare('UPDATE escudo_pases SET hasta = 0').run();
  assert.equal((await c('vote', {}, ok)).j.code, 'humano');
  assert.equal((await c('vote', {}, { cookie: await session(db) })).s, 200, 'con cuenta no se pregunta');
});
test('avisos al equipo: el primero al momento, el resto juntos y cada vez más espaciados', async (t) => {
  const { db, c } = site(), H = 3600e3, t0 = Date.parse('2027-01-10T10:00:00Z'), at = (h) => t0 + h * H;
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 201 }));
  await c('stats'); await noticeTick(db, t0);
  db.sql.exec("INSERT INTO subs (endpoint, admin) VALUES ('https://push.example/jefe', 1)");
  db.sql.exec("INSERT INTO comments (sid, text, status, created) VALUES ('rio-a', 'x', 'pending', '2027-01-10T09:00:00Z')");
  const titles = () => db.sql.prepare('SELECT title FROM messages ORDER BY id').all().map((x) => x.title);
  const m = { title: 'Comentario nuevo', body: 'x', url: '/' };
  assert.equal(await noticeNew(db, m, 'nuevo', t0), 'uno');
  for (let i = 0; i < 50; i++) assert.equal(await noticeNew(db, m, 'nuevo', t0 + i * 1000), 'junto');
  assert.equal(await noticeNew(db, { ...m, title: '⚠️ Aviso de peligro' }, 'peligro', at(0.1)), 'uno', 'los peligros van aparte');
  await noticeTick(db, at(0.5));
  assert.deepEqual(titles(), ['Comentario nuevo', '⚠️ Aviso de peligro']);
  for (let h = 1; h <= 24; h += 0.25) { await noticeNew(db, m, 'nuevo', at(h)); await noticeTick(db, at(h)); }
  assert.equal(titles().length - 2, 5, 'un día entero de ataque: 5 resúmenes');
  assert.equal(titles()[2], '📥 51 envíos más por revisar');
  await noticeTick(db, at(40));
  assert.equal(await noticeNew(db, m, 'nuevo', at(60)), 'uno', 'cuando para, vuelve a avisar al momento');
});
test('limpieza: contadores, pases y apartados con plazo', async () => {
  const { db } = site(); await ensureEscudo(db);
  db.sql.exec("INSERT INTO escudo_uso VALUES ('texto', 1, 5); INSERT INTO apartados (ruta, body, created) VALUES ('comment', '{}', '2026-01-01T00:00:00Z')");
  await limpiarEscudo(db);
  for (const t of ['escudo_uso', 'apartados']) assert.equal(db.sql.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
});

test('GET /api/humano dice si las claves llegan, sin enseñar sus valores', async () => {
  const { onRequestGet } = await import('../functions/api/humano.js');
  const ver = async (env) => { const t = await (await onRequestGet({ env })).text(); assert.ok(!t.includes('0x4')); return JSON.parse(t); };
  assert.deepEqual(await ver({ EMAIL_SECRET: 'x', DB: {} }), { claves: false, activo: false, acaba: '', variables: [] });
  assert.deepEqual(await ver({ TURNSTILE_SITEKEY: '0x4AAAaBBBBBB', 'Secret Key': '0x4AAAb' }), { claves: false, activo: false, acaba: 'BBBBBB', variables: ['TURNSTILE_SITEKEY', 'Secret Key'] });
  assert.equal((await ver({ TURNSTILE_SITEKEY: '0x4AAAa', TURNSTILE_SECRET: '0x4AAAb' })).claves, true);
  assert.equal((await ver({ TURNSTILE_SITE_KEY: '0x4AAAa', TURNSTILE_SECRET: '0x4AAAb' })).claves, true);
  assert.equal((await ver({ TURNSTILE_SITE_KEY: '0x4' + 'A'.repeat(32), TURNSTILE_SECRET: '0x4AAAb' })).claves, false); // cambiadas: la secreta no sale
});
