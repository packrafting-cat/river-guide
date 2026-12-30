/** Conector de Claude: permiso, tokens, límites y llamadas. SQLite en memoria (adaptador D1). Node >=22.13. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as mcp } from '../functions/mcp.js';
import { onRequest as conector } from '../functions/api/conector/[[path]].js';
import { onRequest as mensajes } from '../functions/api/mensajes/[[path]].js';
import { onRequestGet as resource } from '../functions/.well-known/oauth-protected-resource/[[path]].js';
import { onRequestGet as server } from '../functions/.well-known/oauth-authorization-server/[[path]].js';
import { READ_ONLY, ROUTES } from '../functions/_lib/conector-api.js';
import { ensureAuth, now, openSession, sha } from '../functions/_lib/auth.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', BACK = 'https://claude.ai/api/mcp/auth_callback';
function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...args) ?? null, all: async () => ({ results: sql.prepare(q).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
  });
  return { sql, prepare: (q) => make(q), batch: async (l) => { const out = []; for (const s of l) out.push(await s.run()); return out; } };
}
async function setup(role = 'owner') {
  const env = { DB: d1(), ADMIN_TOKEN: 'clave' };
  await ensureAuth(env.DB);
  env.DB.sql.exec(`INSERT INTO auth_users (id, name, role, status, created) VALUES ('u1', 'Eva', '${role}', 'active', 1); INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES ('c1', 'u1', 'x', 'x', -7, 1)`);
  env.cookie = (await openSession(env.DB, { userId: 'u1', credentialId: 'c1', role })).split(';')[0];
  return env;
}
const api = async (env, path, method = 'GET', body, headers = {}) => {
  const r = await conector({ env, request: new Request(`${SITE}/api/conector/${path}`, { method, headers: { origin: SITE, ...headers }, body }), params: path ? { path: path.split('/') } : {} });
  return { s: r.status, j: await r.json() };
};
const VERIFIER = 'v'.repeat(50);
const wish = async (more) => JSON.stringify({ client_id: 'claude', redirect_uri: BACK, response_type: 'code', code_challenge: await sha(VERIFIER), code_challenge_method: 'S256', resource: `${SITE}/mcp`, state: 'abc', ...more });
const token = (env, f) => api(env, 'token', 'POST', new URLSearchParams(f).toString(), { origin: 'https://otra.example' });
async function connect(env) {
  const r = await api(env, 'permitir', 'POST', await wish(), { cookie: env.cookie });
  assert.equal(r.s, 200, r.j.error);
  const u = new URL(r.j.url);
  assert.equal(u.origin + u.pathname, BACK); assert.equal(u.searchParams.get('state'), 'abc');
  const f = { grant_type: 'authorization_code', client_id: 'claude', code: u.searchParams.get('code'), redirect_uri: BACK, code_verifier: VERIFIER };
  return { f, t: await token(env, f) };
}
const rpc = async (env, access, method, params, id = 1) => {
  const r = await mcp({ env, request: new Request(`${SITE}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${access}` }, body: JSON.stringify({ jsonrpc: '2.0', ...(id && { id }), method, params }) }), params: {}, waitUntil: () => {} });
  return { s: r.status, h: r.headers, j: await r.json().catch(() => null) };
};
const tool = async (env, a, name, args) => (await rpc(env, a, 'tools/call', { name, arguments: args })).j.result;

test('Claude encuentra dónde pedir permiso', async () => {
  const env = await setup(), r = await rpc(env, 'nada', 'tools/list');
  assert.equal(r.s, 401); assert.match(r.h.get('www-authenticate'), /resource_metadata="https:\/\/kayak.*oauth-protected-resource\/mcp"/);
  const request = new Request(SITE);
  assert.equal((await resource({ request }).json()).resource, `${SITE}/mcp`);
  assert.equal((await server({ request }).json()).issuer, SITE);
});
test('solo se puede conectar Claude, y darse de alta no guarda nada', async () => {
  const env = await setup();
  assert.equal((await api(env, 'alta', 'POST', JSON.stringify({ redirect_uris: [BACK] }))).s, 201);
  assert.equal((await api(env, 'alta', 'POST', JSON.stringify({ redirect_uris: ['https://malo.example/x'] }))).s, 400);
  for (const more of [{ redirect_uri: 'https://malo.example/x' }, { code_challenge_method: 'plain' }, { code_challenge: '' }, { resource: 'https://malo.example/mcp' }, { client_id: 'otro' }]) assert.equal((await api(env, 'permitir', 'POST', await wish(more), { cookie: env.cookie })).s, 400);
});
test('Claude también puede presentarse con su identidad publicada', async () => {
  const env = await setup(), id = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
  assert.equal((await server({ request: new Request(SITE) }).json()).client_id_metadata_document_supported, true);
  const u = new URL((await api(env, 'permitir', 'POST', await wish({ client_id: id }), { cookie: env.cookie })).j.url);
  assert.equal((await token(env, { grant_type: 'authorization_code', client_id: id, code: u.searchParams.get('code'), redirect_uri: BACK, code_verifier: VERIFIER })).s, 200);
});
test('el permiso lo da la persona responsable, con la passkey reciente y desde la guía', async () => {
  const env = await setup(), ed = await setup('editor');
  assert.equal((await api(env, 'permitir', 'POST', await wish())).s, 401);
  assert.equal((await api(env, 'permitir', 'POST', await wish(), { authorization: 'Bearer clave' })).s, 403);
  assert.equal((await api(env, 'permitir', 'POST', await wish(), { cookie: env.cookie, origin: 'https://blog.packrafting.cat' })).s, 401);
  assert.equal((await api(ed, 'permitir', 'POST', await wish(), { cookie: ed.cookie })).s, 403);
  env.DB.sql.exec(`UPDATE auth_sessions SET verified = ${now() - 3600}`);
  assert.equal((await api(env, 'permitir', 'POST', await wish(), { cookie: env.cookie })).j.code, 'verify');
});
test('el código vale una vez y con su comprobante; en la base de datos no queda nada con lo que entrar', async () => {
  const env = await setup(), { f, t } = await connect(env);
  assert.equal(t.s, 200); assert.equal((await token(env, f)).j.error, 'invalid_grant');
  const u = new URL((await api(env, 'permitir', 'POST', await wish(), { cookie: env.cookie })).j.url);
  assert.equal((await token(env, { ...f, code: u.searchParams.get('code'), code_verifier: 'x'.repeat(50) })).j.error, 'invalid_grant');
  const all = JSON.stringify(env.DB.sql.prepare('SELECT * FROM conector_tokens').all());
  assert.ok(!all.includes(t.j.access_token) && !all.includes(t.j.refresh_token));
});
test('renovar cambia el token; el anterior caduca enseguida; el de renovar no sirve para entrar', async () => {
  const env = await setup(), { t } = await connect(env), again = (r) => token(env, { grant_type: 'refresh_token', refresh_token: r, client_id: 'claude' });
  assert.equal((await rpc(env, t.j.refresh_token, 'ping')).s, 401);
  const b = await again(t.j.refresh_token); assert.equal(b.s, 200); assert.notEqual(b.j.refresh_token, t.j.refresh_token);
  assert.equal((await rpc(env, b.j.access_token, 'ping')).s, 200);
  assert.ok(env.DB.sql.prepare('SELECT expires FROM conector_tokens WHERE hash = ?').get(await sha(t.j.refresh_token)).expires <= now() + 600);
  env.DB.sql.prepare('UPDATE conector_tokens SET expires = 1 WHERE hash = ?').run(await sha(t.j.refresh_token));
  assert.equal((await again(t.j.refresh_token)).j.error, 'invalid_grant'); assert.equal((await again('x')).j.error, 'invalid_grant');
});
test('publica un mensaje como la web, y queda apuntado sin su contenido', async () => {
  const env = await setup(), a = (await connect(env)).t.j.access_token;
  assert.equal((await rpc(env, a, 'initialize', { protocolVersion: '2025-06-18' })).j.result.protocolVersion, '2025-06-18');
  assert.equal((await rpc(env, a, 'notifications/initialized', {}, null)).s, 202);
  assert.deepEqual((await rpc(env, a, 'tools/list')).j.result.tools.map((x) => x.name), ['ayuda', 'consultar', 'cambiar']);
  const r = await tool(env, a, 'cambiar', { metodo: 'POST', ruta: '/api/mensajes', datos: { kind: 'importante', mode: 'lista', status: 'published', starts: '2026-01-01', ends: '2099-01-01', title: 'Hola', body: 'Texto secreto' } });
  assert.match(r.content[0].text, /^201\n/); assert.ok(!r.isError);
  assert.match((await tool(env, a, 'consultar', { ruta: '/api/mensajes/admin' })).content[0].text, /"title":"Hola".*"by":"Eva"|"by":"Eva".*"title":"Hola"/s);
  const seen = (await api(env, '', 'GET', undefined, { cookie: env.cookie })).j;
  assert.deepEqual([seen.connections.length, seen.log.length, seen.log[0].method, seen.log[0].path, seen.log[0].status], [1, 1, 'POST', '/api/mensajes', 201]);
  assert.ok(!JSON.stringify(seen).includes('secreto'));
});
test('no llega a los accesos ni sale de /api/', async () => {
  const env = await setup(), a = (await connect(env)).t.j.access_token;
  for (const ruta of ['/api/auth/users', '/api/conector', '/api/mensajes/../auth/users', '/api/%61uth/users', 'https://malo.example/api/mensajes', '//malo.example/api/mensajes', '/admin/', '/api/constructor', '/api/socios-import', '', '/api/%ZZ']) {
    for (const [n, x] of [['consultar', {}], ['cambiar', { metodo: 'POST' }]]) assert.equal((await tool(env, a, n, { ruta, ...x })).isError, true, ruta);
  }
  for (const ruta of ['/api/fotos/cuenta', '/api/fotos/llave', '/api/propuestas/personas']) assert.match((await tool(env, a, 'consultar', { ruta })).content[0].text, /^403/, ruta);
  assert.equal((await rpc(env, a, 'tools/call', { name: 'otra' })).j.error.code, -32602);
  // Fuera de /mcp el token no es nadie.
  assert.equal((await mensajes({ env, request: new Request(`${SITE}/api/mensajes/admin`, { headers: { authorization: `Bearer ${a}` } }), params: { path: ['admin'] } })).status, 401);
});
test('desconectar, o perder el papel de responsable, lo corta al momento', async () => {
  const env = await setup(), { t } = await connect(env), a = t.j.access_token;
  env.DB.sql.exec("UPDATE auth_users SET role = 'editor'"); assert.equal((await rpc(env, a, 'ping')).s, 401);
  env.DB.sql.exec("UPDATE auth_users SET role = 'owner'"); assert.equal((await rpc(env, a, 'ping')).s, 200);
  const { id } = (await api(env, '', 'GET', undefined, { cookie: env.cookie })).j.connections[0];
  assert.equal((await api(env, id, 'DELETE')).s, 401);
  assert.equal((await api(env, id, 'DELETE', undefined, { cookie: env.cookie })).s, 200);
  assert.equal((await rpc(env, a, 'ping')).s, 401);
  assert.equal((await token(env, { grant_type: 'refresh_token', refresh_token: t.j.refresh_token })).j.error, 'invalid_grant');
});
test('cada API está en el conector o fuera a propósito', () => {
  const out = ['_middleware', 'auth', 'conector', 'humano', 'socios-import', 'lluvia', 'resumen'];
  const all = readdirSync(new URL('../functions/api', import.meta.url)).map((f) => f.replace(/\.js$/, ''));
  assert.deepEqual(all.filter((x) => !out.includes(x)).sort(), [...Object.keys(ROUTES), ...Object.keys(READ_ONLY)].sort());
});
