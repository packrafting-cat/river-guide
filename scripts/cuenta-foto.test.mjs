/** Foto de perfil de la cuenta: quién la ve, y cómo llega a la ficha pública. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as auth } from '../functions/api/auth/[[path]].js';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as companions } from '../functions/api/companions/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { ensureLinks } from '../functions/_lib/links.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...args) ?? null, all: async () => ({ results: sql.prepare(q).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
  });
  return { sql, prepare: (q) => make(q), batch: async (l) => { const out = []; for (const s of l) out.push(await s.run()); return out; } };
}
const jpeg = (n, size = 400) => { const b = new Uint8Array(size).fill(n); b.set([0xff, 0xd8, 0xff]); return b; };
async function site() {
  const roster = [{ id: 'ana', name: 'Ana', publish: true }, { id: 'leo', name: 'Leo', publish: true }];
  const env = { DB: d1(), ACCOUNTS: 'on', ASSETS: { fetch: async () => Response.json(roster) } }, sql = env.DB.sql;
  await ensureAuth(env.DB); await ensureLinks(env.DB);
  sql.prepare('INSERT INTO companions_admin VALUES (?, ?, ?)').run('data', JSON.stringify({ companions: roster, rows: [] }), '');
  const enter = async (id, role = 'user') => {
    sql.prepare("INSERT INTO auth_users (id, name, role, status, created) VALUES (?, ?, ?, 'active', 1)").run(id, id, role);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, counter, transports, synced, label, created, used) VALUES (?, ?, 'packrafting.cat', '', -7, 0, '[]', 0, '', 1, 1)").run(`c-${id}`, id);
    const cookie = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role })).split(';')[0];
    return who(cookie);
  };
  const who = (cookie) => async (url, method = 'GET', body) => {
    const [, base, path] = url.split('?')[0].match(/^\/api\/(\w+)\/(.*)$/);
    const r = await { auth, community, companions }[base]({ env, params: { path: path.split('/') }, waitUntil() {}, request: new Request(SITE + url, { method, body: body && !(body instanceof Uint8Array) ? JSON.stringify(body) : body, headers: { ...(cookie ? { cookie } : {}), origin: SITE } }) });
    return { s: r.status, h: r.headers, b: new Uint8Array(await r.clone().arrayBuffer()), j: await r.json().catch(() => null) };
  };
  const n = (q) => sql.prepare(`SELECT COUNT(*) AS n FROM ${q}`).get().n;
  const link = (uid, c) => sql.prepare("INSERT INTO account_fichas VALUES (?, ?, 'team', '')").run(uid, c);
  return { env, sql, enter, anon: who(''), n, link };
}
const ask = (id) => ({ id, kind: 'avatar', cuenta: true, permission: true, cid: 'navegador-de-prueba-1' });

test('cada cuenta pone, cambia y quita su foto, y nadie más la ve', async () => {
  const { enter, anon, n } = await site(), ana = await enter('ana1'), leo = await enter('leo1', 'owner');
  assert.equal((await ana('/api/auth/me')).j.account.photo, null);
  const { photo } = (await ana('/api/auth/foto', 'PUT', jpeg(1))).j;
  assert.match(photo, /^\/api\/auth\/foto\?v=[0-9a-f]{32}$/);
  assert.equal((await ana('/api/auth/me')).j.account.photo, photo);
  const seen = await ana(photo);
  assert.deepEqual([seen.s, seen.h.get('content-type'), seen.b], [200, 'image/jpeg', jpeg(1)]); assert.match(seen.h.get('cache-control'), /^private/);
  assert.deepEqual([(await leo(photo)).s, (await anon(photo)).s, (await anon('/api/auth/foto', 'PUT', jpeg(1))).s], [404, 401, 401]);
  assert.equal((await leo('/api/auth/foto', 'PUT', jpeg(3))).s, 200, 'el equipo también');
  assert.equal((await ana('/api/auth/me')).j.account.photo, photo);
  assert.notEqual((await ana('/api/auth/foto', 'PUT', jpeg(2))).j.photo, photo); assert.equal(n('account_photos'), 2);
  assert.equal((await ana('/api/auth/foto', 'DELETE')).s, 200);
  assert.equal((await ana('/api/auth/me')).j.account.photo, null);
});
test('no entra lo que no es un JPEG o pesa demasiado', async () => {
  const { enter } = await site(), ana = await enter('ana1');
  assert.deepEqual([(await ana('/api/auth/foto', 'PUT', new Uint8Array(400))).s, (await ana('/api/auth/foto', 'PUT', jpeg(1, 4e5))).s], [400, 413]);
});
test('para la ficha pública hace falta que sea la suya, y la revisa el equipo', async () => {
  const { enter, anon, link, n, sql } = await site(), ana = await enter('ana1'), mod = await enter('mod', 'moderator'), P = '/api/community/companion-proposal';
  assert.equal((await ana(P, 'POST', ask('ana'))).s, 403); link('ana1', 'ana');
  assert.equal((await ana(P, 'POST', ask('leo'))).s, 403); assert.equal((await anon(P, 'POST', ask('ana'))).s, 401);
  assert.equal((await ana(P, 'POST', ask('ana'))).s, 409, 'sin foto');
  for (const x of [1, 2]) { await ana('/api/auth/foto', 'PUT', jpeg(x)); assert.equal((await ana(P, 'POST', ask('ana'))).s, 200); }
  assert.deepEqual([n("companion_proposals WHERE status = 'open'"), n('companion_avatars')], [1, 1], 'vale solo la última');
  const p = sql.prepare("SELECT id, payload FROM companion_proposals WHERE status = 'open'").get(), { url } = JSON.parse(p.payload).photo;
  assert.deepEqual([(await anon(url)).s, (await ana(url)).s, (await mod(url)).s], [404, 404, 200], 'por revisar, solo la ve el equipo');
  assert.equal((await mod(`/api/community/admin/companion/${p.id}`, 'POST', { status: 'done' })).s, 200);
  assert.deepEqual((await anon(url)).b, jpeg(2));
  assert.equal((await anon('/api/companions/public-photos')).j.ana.avatar.url, url);
  // Quitarla de la cuenta no la quita de la ficha.
  await ana('/api/auth/foto', 'DELETE'); assert.equal((await anon(url)).s, 200);
  // La siguiente se descarta: sigue la de antes y no queda copia.
  await ana('/api/auth/foto', 'PUT', jpeg(3)); await ana(P, 'POST', ask('ana'));
  const q = sql.prepare("SELECT id FROM companion_proposals WHERE status = 'open'").get().id;
  assert.equal((await mod(`/api/community/admin/companion/${q}`, 'POST', { status: 'rejected' })).s, 200);
  assert.equal((await anon(url)).s, 200); assert.equal(n('companion_avatars'), 1);
});
test('al borrar la cuenta se van la foto y lo que estaba por revisar', async () => {
  const { enter, link, n } = await site(), ana = await enter('ana1'); link('ana1', 'ana');
  await ana('/api/auth/foto', 'PUT', jpeg(4));
  await ana('/api/auth/foto', 'PUT', jpeg(1)); await ana('/api/community/companion-proposal', 'POST', ask('ana'));
  assert.equal(n('companion_avatars'), 1);
  assert.equal((await ana('/api/auth/account', 'DELETE')).s, 200);
  assert.deepEqual([n('account_photos'), n('account_photo_history'), n('companion_avatars'), n('companion_proposals')], [0, 0, 0, 0]);
});

test('historial privado: conserva originales, restaura y permite eliminar una versión', async () => {
  const { enter, anon, n } = await site(), ana = await enter('ana1'), leo = await enter('leo1');
  const P = '/api/auth/foto', H = P + '?historial=1';
  const first = (await ana(P, 'PUT', jpeg(1))).j.photo, hash = first.split('=')[1];
  const second = (await ana(P, 'PUT', jpeg(2))).j.photo;
  assert.equal((await ana(first)).s, 200);
  assert.deepEqual((await ana(H)).j.photos.map(x => [x.url,x.current]), [[second,true],[first,false]]);
  assert.deepEqual([(await leo(first)).s,(await anon(H)).s,(await leo(P+'?restaurar='+hash,'POST')).s],[404,401,404]);
  assert.equal((await ana(P+'?restaurar='+hash,'POST')).j.photo,first);
  assert.deepEqual((await ana(first)).b,jpeg(1));
  assert.equal((await ana(first,'DELETE')).s,409);
  await ana(P,'DELETE');
  assert.equal((await ana(H)).j.photos.length,2);
  assert.equal((await ana(first,'DELETE')).s,200);
  assert.equal((await ana(first)).s,404);
  assert.equal(n('account_photo_history'),1);
});
test('recupera el avatar de una ficha pública vinculada sin acceder a otras fichas', async () => {
  const { enter, link, sql } = await site(), ana = await enter('ana1'), mod = await enter('mod','moderator'), leo = await enter('leo1');
  link('ana1','ana'); link('leo1','leo');
  const P = '/api/auth/foto';
  const first = (await ana(P,'PUT',jpeg(1))).j.photo, hash = first.split('=')[1];
  await ana('/api/community/companion-proposal','POST',ask('ana'));
  const proposal = sql.prepare("SELECT id FROM companion_proposals WHERE status = 'open'").get();
  assert.equal((await mod('/api/community/admin/companion/'+proposal.id,'POST',{status:'done'})).s,200);
  // Simula un cambio hecho antes de existir el histórico.
  await ana(P,'PUT',jpeg(2));
  sql.prepare('DELETE FROM account_photo_history WHERE uid = ?').run('ana1');
  const photos = (await ana(P+'?historial=1')).j.photos;
  assert.ok(photos.some(x=>x.id===hash && x.public));
  assert.equal((await leo(P+'?restaurar='+hash,'POST')).s,404);
  assert.equal((await ana(P+'?restaurar='+hash,'POST')).j.photo,first);
  assert.deepEqual((await ana(first)).b,jpeg(1));
});
