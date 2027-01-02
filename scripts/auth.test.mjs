/** Acceso con passkeys: autenticador simulado + SQLite en memoria (adaptador D1). Node >=22.13. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as authApi } from '../functions/api/auth/[[path]].js';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as propuestas } from '../functions/api/propuestas/[[path]].js';
import { AREAS, COOKIE, canRole, ensureAuth, personName } from '../functions/_lib/auth.js';
import { schema as pushSchema } from '../functions/_lib/push.js';
import { relyingParty } from '../functions/_lib/webauthn.js';
import { CAPS, compose, inviteText, sendMail } from '../functions/_lib/mail.js';
import { purgeMembers, sendDue } from '../functions/_lib/members.js';
import { LATE, due } from '../functions/_lib/invitaciones-programadas.js';
import { onRequest as flow } from '../functions/api/flow/[[path]].js';
import { googleAddress } from '../functions/_lib/cuentas-google.js';
import { groupOf, readAccounts, unlinked } from '../public/admin/socios/cuentas.js';
import { fichasFor } from '../public/js/nombres-ficha.js';
import { readMembers } from '../public/admin/socios/leer.js';
import { indexes, normalizeEmail, open as openEmail, seal } from '../functions/_lib/emails.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', KEY = 'clave-de-prueba';
const b64u = (b) => Buffer.from(b).toString('base64url');
const utf = (s) => new TextEncoder().encode(s);
const digest = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v),
    first: async () => sql.prepare(q).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(q).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...args).changes) } }),
  });
  return { sql, prepare: (q) => make(q), batch: async (l) => { for (const s of l) await s.run(); } };
}
// Las tablas de avisos se crean una sola vez por proceso: se copian a cada base de datos de prueba.
const model = d1(); await pushSchema(model);
for (const [h, path] of [[community, 'stats'], [propuestas, 'x']]) await h({ env: { DB: model }, request: new Request(`${SITE}/api/x/${path}`), params: { path: [path] } });
const TABLES = model.sql.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'").all().map((x) => x.sql).join(';');
const setup = () => { const DB = d1(); DB.sql.exec(TABLES); return { DB, ADMIN_TOKEN: KEY }; };

const background = [];
/** Un navegador: guarda la cookie y manda Origin como los de verdad. */
function browser(env, { site = SITE } = {}) {
  let jar = '';
  const go = async (path, method = 'GET', body, { handler = authApi, base = '/api/auth/', headers = {}, raw } = {}) => {
    const h = { ...(jar ? { cookie: `otra=1; ${COOKIE}=${jar}` } : {}), ...(method === 'GET' ? {} : { origin: site }), ...headers };
    for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
    const request = new Request(site + base + path, { method, headers: h, body: raw ?? (body && JSON.stringify(body)) });
    const r = await handler({ env, request, params: { path: path.split('?')[0].split('/').filter(Boolean) }, waitUntil: (p) => { background.push(p); } });
    await Promise.all(background.splice(0));
    const set = r.headers.get('set-cookie');
    if (set) { go.cookie = set; jar = set.split(';')[0].slice(COOKIE.length + 1); }
    return { s: r.status, j: await r.json().catch(() => ({})) };
  };
  go.jar = (v) => { if (v !== undefined) jar = v; return jar; };
  return go;
}

/** Un dispositivo con su passkey. */
async function device() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const id = crypto.getRandomValues(new Uint8Array(20));
  const self = { id: b64u(id), counter: 0, user: null };
  const authData = async (rp, flags, extra = new Uint8Array()) => Buffer.concat([await digest(utf(rp)), Buffer.from([flags]), Buffer.from(new Uint32Array([self.counter]).buffer).reverse(), extra]);
  const client = (type, challenge, origin, more = {}) => utf(JSON.stringify({ type, challenge, origin, crossOrigin: false, ...more }));
  self.create = async (o, { origin = SITE, rp = o.rp.id, flags = 0x45, type = 'webauthn.create' } = {}) => {
    self.user = o.user.id;
    const att = Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, Buffer.from([0xa0])]);
    return { id: self.id, response: { clientDataJSON: b64u(client(type, o.challenge, origin)), authenticatorData: b64u(await authData(rp, flags, att)), publicKey: b64u(await crypto.subtle.exportKey('spki', pair.publicKey)), publicKeyAlgorithm: -7, transports: ['internal'] } };
  };
  self.get = async (o, { origin = SITE, rp = o.rpId, flags = 0x05, type = 'webauthn.get', user = self.user, more, breakSig } = {}) => {
    const cd = client(type, o.challenge, origin, more), ad = await authData(rp, flags);
    const raw = Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, Buffer.concat([ad, await digest(cd)])));
    const int = (b) => { let x = b; while (x.length > 1 && x[0] === 0) x = x.subarray(1); if (x[0] & 0x80) x = Buffer.concat([Buffer.from([0]), x]); return Buffer.concat([Buffer.from([2, x.length]), x]); };
    const body = Buffer.concat([int(raw.subarray(0, 32)), int(raw.subarray(32))]);
    const sig = Buffer.concat([Buffer.from([0x30, body.length]), body]);
    if (breakSig) sig[sig.length - 1] ^= 1;
    return { id: self.id, response: { clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sig), userHandle: user } };
  };
  return self;
}
const codeOf = (url) => new URL(url).hash.slice(1);
async function enrol(go, url, dev, over) {
  const invite = codeOf(url), o = await go('register/options', 'POST', { invite });
  if (o.s !== 200) return o;
  return go('register/verify', 'POST', { invite, label: 'Móvil', credential: await dev.create(o.j.publicKey, over) });
}
async function enter(go, dev, over) {
  const o = await go('login/options', 'POST', {});
  return go('login/verify', 'POST', { credential: await dev.get(o.j.publicKey, over) });
}
const bearer = { authorization: `Bearer ${KEY}` };
/** Persona nueva con un dispositivo y su navegador dentro. */
async function person(env, role, name = role) {
  const inv = await browser(env)('users', 'POST', { name, role }, { headers: bearer });
  const go = browser(env), dev = await device();
  assert.equal((await enrol(go, inv.j.url, dev)).s, 201);
  return { go, dev, id: inv.j.id };
}

test('primer acceso: clave de emergencia, invitación, passkey y entrada', async () => {
  const env = setup(), go = browser(env);
  assert.equal((await go('me')).j.user, null);
  assert.equal((await go('emergency', 'POST', { token: 'otra' })).s, 401);
  assert.equal((await go('emergency', 'POST', { token: KEY })).s, 200);
  assert.match(go.cookie, /^__Host-rg_session=[\w-]{43}; Path=\/; Max-Age=3600; HttpOnly; Secure; SameSite=Strict$/);
  assert.equal((await go('me')).j.user.via, 'emergency');
  const inv = await go('users', 'POST', { name: '  Sergi ', role: 'owner' });
  assert.equal(inv.s, 201); assert.match(inv.j.url, /\/admin\/accesos\/alta\/#[\w-]{43}$/);
  const dev = await device(), phone = browser(env);
  assert.equal((await enrol(phone, inv.j.url, dev)).s, 201);
  const me = (await phone('me')).j;
  assert.deepEqual([me.user.name, me.user.role, me.user.via, me.user.devices], ['Sergi', 'owner', 'passkey', 1]);
  assert.equal((await phone('logout', 'POST', {})).s, 200);
  assert.equal((await phone('me')).j.user, null);
  assert.equal((await enter(phone, dev)).s, 200);
  assert.equal((await phone('me')).j.user.name, 'Sergi');
});

test('la invitación vale una vez, caduca y la nueva sustituye a la anterior', async () => {
  const env = setup(), t = browser(env);
  const a = (await t('users', 'POST', { name: 'Ana', role: 'editor' }, { headers: bearer })).j;
  const b = (await t(`users/${a.id}/invite`, 'POST', {}, { headers: bearer })).j;
  assert.equal((await enrol(browser(env), a.url, await device())).s, 410);
  assert.equal((await enrol(browser(env), b.url, await device())).s, 201);
  assert.equal((await enrol(browser(env), b.url, await device())).s, 410);
  const c = (await t(`users/${a.id}/invite`, 'POST', {}, { headers: bearer })).j;
  env.DB.sql.exec('UPDATE auth_invites SET expires = 1');
  assert.equal((await enrol(browser(env), c.url, await device())).s, 410);
  // Dos personas abren a la vez el mismo enlace: solo entra una.
  const d = (await t(`users/${a.id}/invite`, 'POST', {}, { headers: bearer })).j, code = codeOf(d.url);
  const g1 = browser(env), g2 = browser(env), d1x = await device(), d2x = await device();
  const [o1, o2] = [await g1('register/options', 'POST', { invite: code }), await g2('register/options', 'POST', { invite: code })];
  const c1 = await d1x.create(o1.j.publicKey), c2 = await d2x.create(o2.j.publicKey);
  const r = await Promise.all([g1('register/verify', 'POST', { invite: code, credential: c1 }), g2('register/verify', 'POST', { invite: code, credential: c2 })]);
  assert.deepEqual(r.map((x) => x.s).sort(), [201, 410]);
});

test('dos dispositivos por persona; no se puede quitar el último', async () => {
  const env = setup(), { go, dev, id } = await person(env, 'editor');
  assert.equal((await go(`devices/${dev.id}`, 'DELETE')).s, 409);
  const link = await go('devices/invite', 'POST', {});
  const pc = browser(env), dev2 = await device();
  assert.equal((await enrol(pc, link.j.url, dev2)).j.devices, 2);
  assert.equal((await go('devices/invite', 'POST', {})).s, 409);
  assert.equal((await browser(env)(`users/${id}/invite`, 'POST', {}, { headers: bearer })).s, 409);
  // Perdido el primero, se quita desde el segundo y su sesión se corta.
  assert.equal((await go('me')).j.user.role, 'editor');
  assert.equal((await pc(`devices/${dev.id}`, 'DELETE')).s, 200);
  assert.equal((await go('me')).j.user, null);
  assert.equal((await enter(go, dev)).s, 401);
  assert.equal((await enter(pc, dev2)).s, 200);
});

test('retirar el acceso corta la sesión, las passkeys, los enlaces y los avisos', async () => {
  const env = setup(), owner = await person(env, 'owner'), ed = await person(env, 'editor', 'Ana');
  const link = (await ed.go('devices/invite', 'POST', {})).j.url;
  const { onRequest: push } = await import('../functions/api/push/[[path]].js');
  const P = { handler: push, base: '/api/push/' };
  await ed.go('subscribe', 'POST', { subscription: { endpoint: 'https://push.example/1' } }, P);
  assert.equal((await ed.go('admin', 'POST', { endpoint: 'https://push.example/1' }, P)).s, 200);
  assert.equal((await ed.go('state', 'POST', { endpoint: 'https://push.example/1' }, P)).j.admin, true);
  assert.equal((await owner.go(`users/${ed.id}/revoke`, 'POST', {})).s, 200);
  assert.equal((await ed.go('me')).j.user, null);
  assert.equal((await enter(ed.go, ed.dev)).s, 401);
  assert.equal((await enrol(browser(env), link, await device())).s, 410);
  assert.equal((await owner.go('state', 'POST', { endpoint: 'https://push.example/1' }, P)).j.admin, false);
  // Se puede volver a invitar.
  const again = (await owner.go(`users/${ed.id}/invite`, 'POST', {})).j.url;
  assert.equal((await enrol(ed.go, again, await device())).s, 201);
});

test('siempre queda una persona responsable', async () => {
  const env = setup(), a = await person(env, 'owner', 'A');
  assert.equal((await a.go(`users/${a.id}/revoke`, 'POST', {})).s, 409);
  assert.equal((await a.go(`users/${a.id}`, 'PUT', { role: 'editor' })).s, 409);
  const b = await person(env, 'owner', 'B');
  assert.equal((await b.go(`users/${a.id}`, 'PUT', { role: 'moderator' })).s, 200);
  assert.equal((await a.go('users')).s, 403); // el cambio de papel vale al momento
  assert.equal((await b.go(`users/${b.id}/revoke`, 'POST', {})).s, 409);
});

test('solo la persona responsable gestiona accesos, y con la passkey reciente', async () => {
  const env = setup(), owner = await person(env, 'owner');
  for (const role of ['editor', 'moderator']) {
    const { go } = await person(env, role);
    assert.equal((await go('users')).s, 403);
    assert.equal((await go('users', 'POST', { name: 'X', role: 'owner' })).s, 403);
    assert.equal((await go(`users/${owner.id}/revoke`, 'POST', {})).s, 403);
  }
  assert.equal((await browser(env)('users')).s, 401);
  env.DB.sql.exec('UPDATE auth_sessions SET verified = verified - 3600');
  assert.equal((await owner.go('users')).s, 200);
  const r = await owner.go('users', 'POST', { name: 'X', role: 'editor' });
  assert.deepEqual([r.s, r.j.code], [403, 'verify']);
  await enter(owner.go, owner.dev);
  assert.equal((await owner.go('users', 'POST', { name: 'X', role: 'editor' })).s, 201);
  for (const role of ['user', 'admin', '__proto__', undefined]) assert.equal((await owner.go('users', 'POST', { name: 'X', role })).s, 400);
});

test('se rechazan las passkeys falsificadas o de otro sitio', async () => {
  const env = setup(), { go, dev } = await person(env, 'editor');
  await go('logout', 'POST', {});
  const evil = 'https://blog.packrafting.cat';
  for (const over of [{ breakSig: true }, { origin: evil }, { origin: `${SITE}.evil.example` }, { rp: 'evil.example' }, { flags: 0x01 }, { flags: 0x04 }, { flags: 0x15 }, { type: 'webauthn.create' }, { user: 'otra' }, { more: { crossOrigin: true } }]) {
    assert.equal((await enter(go, dev, over)).s, 401, JSON.stringify(over));
    assert.equal((await go('me')).j.user, null);
  }
  // Otra clave con el mismo identificador.
  const fake = await device(); fake.id = dev.id; fake.user = dev.user;
  assert.equal((await enter(go, fake)).s, 401);
  // El reto se gasta: repetir una respuesta buena no vale.
  const o = await go('login/options', 'POST', {}), credential = await dev.get(o.j.publicKey);
  assert.equal((await go('login/verify', 'POST', { credential })).s, 200);
  assert.equal((await browser(env)('login/verify', 'POST', { credential })).s, 400);
  // Un reto inventado o de un alta tampoco.
  assert.equal((await go('login/verify', 'POST', { credential: await dev.get({ challenge: b64u(new Uint8Array(32)), rpId: 'packrafting.cat' }) })).s, 400);
  for (const c of [undefined, null, {}, { id: 'x', response: {} }, { id: 1, response: { clientDataJSON: '***' } }]) assert.equal((await go('login/verify', 'POST', { credential: c })).s, 401);
});

test('un contador que no avanza se rechaza (llave copiada)', async () => {
  const env = setup(), { go, dev } = await person(env, 'editor');
  dev.counter = 5; assert.equal((await enter(go, dev)).s, 200);
  dev.counter = 5; assert.equal((await enter(go, dev)).s, 401);
  dev.counter = 6; assert.equal((await enter(go, dev)).s, 200);
});

test('altas falsificadas', async () => {
  const env = setup(), t = browser(env);
  const { url } = (await t('users', 'POST', { name: 'Ana', role: 'editor' }, { headers: bearer })).j;
  for (const over of [{ origin: 'https://blog.packrafting.cat' }, { rp: 'evil.example' }, { flags: 0x41 }, { flags: 0x05 }, { type: 'webauthn.get' }]) assert.equal((await enrol(browser(env), url, await device(), over)).s, 400, JSON.stringify(over));
  // El reto de una invitación no sirve para otra.
  const other = (await t('users', 'POST', { name: 'Eva', role: 'owner' }, { headers: bearer })).j;
  const o = await t('register/options', 'POST', { invite: codeOf(url) });
  assert.equal((await t('register/verify', 'POST', { invite: codeOf(other.url), credential: await (await device()).create(o.j.publicKey) })).s, 400);
  assert.equal((await enrol(browser(env), url, await device())).s, 201);
});

test('una web ajena, o un subdominio, no puede hacer cambios con la sesión', async () => {
  const env = setup(), { go, id } = await person(env, 'owner');
  for (const origin of ['https://blog.packrafting.cat', 'https://evil.example', 'null', null]) {
    assert.equal((await go('users', 'POST', { name: 'X', role: 'owner' }, { headers: { origin } })).s, 403);
    assert.equal((await go(`users/${id}`, 'DELETE', undefined, { headers: { origin } })).s, 403);
    const { onRequest: backlog } = await import('../functions/api/backlog/[[path]].js');
    assert.equal((await go('', 'POST', { title: 'x' }, { handler: backlog, base: '/api/backlog/', headers: { origin } })).s, 401);
  }
});

test('en la base de datos no hay nada con lo que entrar', async () => {
  const env = setup(), { go } = await person(env, 'owner');
  const link = (await go('devices/invite', 'POST', {})).j.url;
  const all = ['auth_users', 'auth_credentials', 'auth_invites', 'auth_sessions', 'auth_challenges'].map((t) => JSON.stringify(env.DB.sql.prepare(`SELECT * FROM ${t}`).all())).join();
  for (const secret of [go.jar(), codeOf(link), KEY]) assert.ok(secret && !all.includes(secret));
  env.DB.sql.exec('UPDATE auth_sessions SET expires = 1');
  assert.equal((await go('me')).j.user, null);
  go.jar(env.DB.sql.prepare('SELECT hash FROM auth_sessions').get()?.hash || 'x');
  assert.equal((await go('me')).j.user, null);
});

test('sin ADMIN_TOKEN no hay emergencia, y su sesión deja de valer', async () => {
  const env = setup(), go = browser(env);
  await go('emergency', 'POST', { token: KEY });
  env.ADMIN_TOKEN = '';
  assert.equal((await go('me')).j.user, null);
  for (const token of ['', undefined, null]) assert.equal((await go('emergency', 'POST', { token })).s, 503);
  assert.equal((await go('users', 'GET', undefined, { headers: { authorization: 'Bearer ' } })).s, 503);
});

test('dominio de las passkeys', () => {
  const rp = (url, env) => relyingParty(new Request(url), env)?.id ?? null;
  assert.equal(rp(`${SITE}/x`), 'packrafting.cat');
  assert.equal(rp('https://rios.packrafting.cat/x'), null);
  assert.equal(rp('https://rios.packrafting.cat/x', { AUTH_ORIGINS: 'https://rios.packrafting.cat' }), 'packrafting.cat');
  assert.equal(rp('https://evil.example/', { AUTH_ORIGINS: 'https://evil.example' }), null);
  assert.equal(rp('https://river-guide.pages.dev/'), null);
  assert.equal(rp('https://rama.river-guide.pages.dev/'), 'rama.river-guide.pages.dev');
  assert.equal(rp('https://rama.river-guide.pages.dev.evil.example/'), null);
});

// ---------------------------------------------------------------- papeles en cada API
const PRIVATE = [
  // api, ruta, método, zona, cuerpo
  ['backlog', '', 'GET', 'backlog'], ['backlog', '', 'POST', 'backlog', { title: 'T' }],
  ['community', 'admin', 'GET', 'comunidad'], ['community', 'admin/rating/1', 'POST', 'comunidad', { status: 'ok' }],
  ['community', 'admin/credit/descent/1', 'POST', 'comunidad', { credit: '' }],
  ['propuestas', '', 'GET', 'propuestas'], ['propuestas', 'uso', 'GET', 'propuestas'], ['propuestas', '1/status', 'POST', 'propuestas', { status: 'approved' }],
  ['propuestas', '1', 'DELETE', 'propuestas'], ['propuestas', '1', 'GET', 'propuestas'], ['propuestas', 'sync', 'GET', 'sincronizar'],
  ['push', 'admin', 'POST', 'avisos', { endpoint: 'x' }],
  ['mensajes', 'admin', 'GET', 'mensajes'], ['mensajes', '', 'POST', 'mensajes', { title: '' }], ['mensajes', '1', 'DELETE', 'mensajes'], ['mensajes', '1/push', 'POST', 'push'], ['mensajes', 'imagen', 'POST', 'mensajes'], ['mensajes', `imagen/s${'0'.repeat(32)}`, 'GET', 'mensajes'],
  ['redes', '', 'GET', 'redes'], ['redes', '', 'POST', 'redes', {}], ['redes', '1', 'DELETE', 'redes'], ['redes', 'imagen', 'POST', 'redes'], ['redes', 'enviar', 'POST', 'redes', {}], ['redes', '1/reintentar', 'POST', 'redes', {}],
  ['picks', 'auth', 'GET', 'fotos'], ['picks', 'x', 'PUT', 'fotos', {}], ['picks', 'x', 'DELETE', 'fotos'],
  ['gpx', '12345', 'PUT', 'gpx', {}], ['gpx', '12345', 'DELETE', 'gpx'],
  ['coords', '', 'GET', 'trazados'], ['coords', 'applied', 'POST', 'trazados', { ids: [] }],
  ['hoja', '', 'GET', 'hoja'], ['hoja', 'summary', 'GET', 'hoja'], ['hoja', 'marks/x', 'PUT', 'hoja', { mark: 'luego' }],
  ['companions', 'data', 'GET', 'companeros'], ['companions', 'decisions', 'GET', 'companeros'], ['companions', 'photos', 'GET', 'companeros'],
  ['companions', 'avatar/x', 'POST', 'companeros', {}], ['companions', 'source', 'GET', 'companeros'],
  ['stats', '', 'GET', 'estadisticas'], ['compras', 'admin', 'GET', 'compras'], ['compras', 'admin/compra/1/enlace', 'POST', 'compras', {}], ['regalos', 'admin', 'GET', 'regalos'], ['patos', 'admin', 'GET', 'comunidad'], ['referencias', 'admin', 'GET', 'regalos'], ['regalos', 'admin/regalo', 'POST', 'regalos', { name: 'T', price: 1 }],
];
test('cada API privada respeta el papel, y la clave de los procesos automáticos sigue valiendo', async () => {
  const env = setup(), who = {};
  for (const role of ['owner', 'editor', 'moderator']) who[role] = (await person(env, role)).go;
  const nobody = browser(env);
  for (const [name, path, method, area, body] of PRIVATE) {
    const { onRequest: handler } = await import(`../functions/api/${name}/[[path]].js`);
    const at = { handler, base: `/api/${name}/` }, label = `${method} ${name}/${path}`;
    assert.equal((await nobody(path, method, body, at)).s, 401, `${label} sin entrar`);
    assert.equal((await nobody(path, method, body, { ...at, headers: { authorization: 'Bearer otra' } })).s, 401, `${label} con otra clave`);
    assert.ok(![401, 403, 503].includes((await nobody(path, method, body, { ...at, headers: { ...bearer, origin: null } })).s), `${label} con ADMIN_TOKEN`);
    for (const [role, go] of Object.entries(who)) {
      const s = (await go(path, method, body, at)).s;
      if (canRole(role, area)) assert.ok(![401, 403, 503].includes(s), `${label} como ${role}: ${s}`);
      else assert.ok([401, 403].includes(s), `${label} como ${role}: ${s}`);
    }
  }
  assert.deepEqual(Object.keys(AREAS).filter((a) => canRole('moderator', a)).sort(), ['avisos', 'backlog', 'comunidad', 'propuestas']);
  assert.deepEqual(Object.keys(AREAS).filter((a) => canRole('user', a)), []); // futuros usuarios públicos: nada
  for (const x of ['constructor', '', undefined]) assert.equal(canRole('owner', x), false);
});

test('el backlog firma con el nombre de quien ha entrado', async () => {
  const env = setup(), { go } = await person(env, 'moderator', 'Ana');
  const { onRequest: handler } = await import('../functions/api/backlog/[[path]].js');
  assert.equal((await go('', 'POST', { title: 'T', by: 'Otra' }, { handler, base: '/api/backlog/' })).j.task.by, 'Ana');
});

test('el acceso solo se comprueba en _lib/auth.js', () => {
  const files = readdirSync(new URL('../functions', import.meta.url), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`);
  for (const f of files) {
    if (f.endsWith('_lib/auth.js')) continue;
    const src = readFileSync(f, 'utf8');
    assert.ok(!/===?\s*(String\()?env\.ADMIN_TOKEN|encode\(env\.ADMIN_TOKEN/.test(src), `${f} compara ADMIN_TOKEN por su cuenta`);
    // Sin «await», la promesa siempre es verdadera y dejaría pasar a cualquiera.
    for (const [line] of src.matchAll(/^.*\b(?:allowed|deny|whoami)\((?:request|r)\b.*$/gm)) assert.match(line, /await (?:allowed|deny|whoami)\(/, `${f}: falta await en «${line.trim()}»`);
  }
});

test('ninguna página de /admin/ pide ni envía la clave por su cuenta', () => {
  for (const f of readdirSync(new URL('../public/admin', import.meta.url), { recursive: true, withFileTypes: true })) {
    if (!f.name.endsWith('.js') || f.name === 'session.js') continue;
    assert.ok(!/authorization|Bearer|\.token\b(?!,)/i.test(readFileSync(`${f.parentPath}/${f.name}`, 'utf8').replace(/c\.token|elements\.token/g, '')), `${f.parentPath}/${f.name}`);
  }
});

test('el nombre no lleva «passkey», ni al guardarlo ni en las cuentas que ya lo tenían', async () => {
  for (const [a, b] of [['Ana Ruiz passkey', 'Ana Ruiz'], ['Ana (Passkey)', 'Ana'], ['Ana Ruiz', 'Ana Ruiz'], ['passkey', 'passkey']]) assert.equal(personName(a), b);
  const { DB } = setup();
  await ensureAuth(DB);
  DB.sql.exec("INSERT INTO auth_users VALUES ('a', 'Ana Ruiz passkey', 'owner', 'active', 1, NULL), ('b', 'Leo', 'user', 'active', 1, NULL)");
  await ensureAuth({ ...DB }); // otra instancia de la Function
  assert.deepEqual(DB.sql.prepare('SELECT name FROM auth_users ORDER BY id').all().map((x) => x.name), ['Ana Ruiz', 'Leo']);
  const env = setup(), nobody = browser(env), made = await nobody('users', 'POST', { name: 'Eva Mar passkey', role: 'editor' }, { headers: { authorization: `Bearer ${KEY}`, origin: null } });
  assert.equal(made.j.name, 'Eva Mar');
});

// ------------------------------------------------------------------ cuentas públicas
async function join(go, dev, name = 'Marta', over) {
  const o = await go('signup/options', 'POST', { name });
  return o.s === 200 ? go('signup/verify', 'POST', { label: 'Móvil', credential: await dev.create(o.j.publicKey, over) }) : o;
}
const openSite = () => ({ ...setup(), ACCOUNTS: 'on', ASSETS: { fetch: async () => Response.json([{ id: 'rio-a', r: 'Río', s: 'A' }, { id: 'rio-b', r: 'Río', s: 'B' }]) } });
const at = (handler, base) => ({ handler, base: `/api/${base}/` });

test('cuenta pública: cerrada sin ACCOUNTS; no abre nada de administración', async () => {
  const shut = setup(), g0 = browser(shut);
  assert.equal((await g0('me')).j.signup, false);
  assert.equal((await join(g0, await device())).s, 403);
  const env = openSite(), go = browser(env), dev = await device();
  for (const bad of ['', 'https://x.es', '600 123 456 789']) assert.equal((await join(go, dev, bad)).s, 400);
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) AS n FROM auth_users').get().n, 0, 'sin passkey no hay persona');
  assert.equal((await join(go, dev)).s, 201);
  const me = (await go('me')).j;
  assert.deepEqual([me.user, me.areas, me.account.name, me.account.staff], [null, [], 'Marta', false]);
  assert.equal((await go('users')).s, 403);
  assert.equal((await go('users', 'POST', { name: 'x', role: 'owner' })).s, 403);
  assert.equal((await go('admin', 'GET', undefined, at(community, 'community'))).s, 403);
  assert.equal((await join(go, await device())).s, 409, 'con la sesión abierta no se crea otra');
  assert.equal((await browser(env)('users', 'GET', undefined, { headers: bearer })).j.users.length, 0, 'no sale entre los accesos del equipo');
  await go('logout', 'POST', {}); assert.equal((await go('me')).j.account, null);
  assert.equal((await enter(go, dev)).s, 200); assert.equal((await go('me')).j.account.name, 'Marta');
});
test('el papel y el nombre no se pueden colar, y el reto vale una vez', async () => {
  const env = openSite(), go = browser(env), dev = await device();
  const o = await go('signup/options', 'POST', { name: 'Leo', role: 'owner' }), credential = await dev.create(o.j.publicKey);
  assert.equal((await go('signup/verify', 'POST', { credential, role: 'owner', name: 'Otro' })).s, 201);
  assert.deepEqual({ ...env.DB.sql.prepare('SELECT name, role FROM auth_users').get() }, { name: 'Leo', role: 'user' });
  assert.equal((await browser(env)('signup/verify', 'POST', { credential })).s, 400);
  const login = await browser(env)('login/options', 'POST', {});
  assert.equal((await browser(env)('signup/verify', 'POST', { credential: await (await device()).create({ ...o.j.publicKey, challenge: login.j.publicKey.challenge }) })).s, 400, 'un reto de entrada no sirve');
});
test('desde la guía de inicio se crea sin alias: nombre provisional, que se puede cambiar', async () => {
  const env = openSite(), go = browser(env), dev = await device(), o = await go('signup/options', 'POST', {});
  assert.equal((await go('signup/verify', 'POST', { credential: await dev.create(o.j.publicKey) })).s, 201);
  assert.match((await go('me')).j.account.name, /^Palista \d{4}$/);
  assert.equal((await go('account', 'PUT', { name: 'Marta' })).s, 200); assert.equal((await go('me')).j.account.name, 'Marta');
  const named = async (alias) => (await browser(env)('signup/options', 'POST', { alias })).j.publicKey.user.name.replace(' · The River Guide', '');
  assert.equal(await named('ana.garcia'), 'ana.garcia');
  for (const bad of ['600123456', '1234', 'a.com']) assert.match(await named(bad), /^Palista \d{4}$/, bad);
});
test('segundo dispositivo de una cuenta pública', async () => {
  const env = openSite(), go = browser(env);
  await join(go, await device());
  const inv = await go('devices/invite', 'POST', {});
  assert.match(inv.j.url, /\/mi\/#alta=[\w-]{43}$/);
  const pc = browser(env);
  const o = await pc('register/options', 'POST', { invite: inv.j.url.split('=')[1] });
  assert.equal((await pc('register/verify', 'POST', { invite: inv.j.url.split('=')[1], credential: await (await device()).create(o.j.publicKey) })).s, 201);
  assert.deepEqual([(await pc('me')).j.account.devices, (await pc('me')).j.areas], [2, []]);
});
test('copia en papel: cada cual recibe lo que escribió en sus descensos, y nadie más', async () => {
  const env = openSite(), C = at(community, 'community'), go = browser(env), other = browser(env), cid = 'navegador-de-prueba-1';
  await join(go, await device()); await join(other, await device(), 'Leo');
  assert.equal((await go('descent', 'POST', { sid: 'rio-a', cid, date: '2025-05-03', companions: ['Pere'], notes: 'Una presa' }, C)).s, 200);
  const d = (await go(`mine?cid=${cid}`, 'GET', undefined, C)).j.descents;
  assert.deepEqual([d.length, d[0].companions, d[0].extra.notes, d[0].cid, d[0].ip], [1, ['Pere'], 'Una presa', undefined, undefined]);
  assert.equal((await other(`mine?cid=${cid}`, 'GET', undefined, C)).j.descents.length, 0);
});
test('unir un navegador: pasa todo a la cuenta una vez, vale la última valoración y nadie más lo puede tomar', async () => {
  const env = openSite(), C = at(community, 'community'), P = at(propuestas, 'propuestas'), cid = 'navegador-de-prueba-1', go = browser(env), anon = browser(env);
  const mine = async (g, id = cid) => (await g(`mine?cid=${id}`, 'GET', undefined, C)).j;
  await join(go, await device());
  assert.equal((await go('rate', 'POST', { sid: 'rio-a', cid: 'otro-navegador-12345', stars: 2 }, C)).s, 200);
  await go('vote', 'POST', { sid: 'rio-a', cid, on: true }, C);
  env.DB.sql.exec("UPDATE ratings SET created = '2020-01-01', updated = '2020-01-01'");
  await anon('rate', 'POST', { sid: 'rio-a', cid, stars: 5 }, C);
  await anon('vote', 'POST', { sid: 'rio-a', cid, on: true }, C); await anon('vote', 'POST', { sid: 'rio-b', cid, on: true }, C);
  await anon('correction', 'POST', { sid: 'rio-a', cid, text: 'El puente está más abajo', email: 'ana@example.com', credit: 'Ana' }, C);
  const p = (await anon('', 'POST', { kind: 'edit', sid: 'rio-a', fields: { description: 'Nuevo' }, orig: {}, contact: { name: 'Ana', email: 'ana@example.com' } }, P)).j;
  let m = await mine(go);
  assert.deepEqual([m.ratings.length, m.corrections.length, m.unlinked, m.proposals.length], [1, 0, 4, 0]);
  assert.equal((await browser(env)('link', 'POST', { cid })).s, 401);
  await go('link', 'POST', { cid, proposals: [{ id: p.id, key: 'clave-falsa' }] });
  assert.equal((await mine(go)).proposals.length, 0, 'sin la clave no se une una ruta');
  await go('link', 'POST', { cid, proposals: [{ id: p.id, key: p.key }, null, { id: 'x' }] });
  m = await mine(go);
  assert.deepEqual([m.ratings.map((x) => x.stars), m.votes.length, m.corrections.length, m.unlinked, m.proposals.map((x) => x.id)], [[5], 2, 1, 0, [p.id]]);
  const other = browser(env); await join(other, await device(), 'Leo');
  await other('link', 'POST', { cid, proposals: [{ id: p.id, key: p.key }] });
  m = await mine(other); assert.deepEqual([m.corrections.length, m.proposals.length], [0, 0]);
  assert.equal((await mine(go)).proposals.length, 1);

  // Lo que se envía con la sesión abierta es de la cuenta, desde cualquier navegador.
  await go('correction', 'POST', { sid: 'rio-b', cid: 'tercer-navegador-1', text: 'Falta el aparcamiento' }, C);
  assert.equal((await mine(go)).corrections.length, 2);
  assert.equal((await mine(anon, 'tercer-navegador-1')).corrections.length, 0);

  // Borrar la cuenta: queda la aportación, sin nada que la una a la persona.
  assert.equal((await go('account', 'DELETE')).s, 200);
  assert.equal((await go('me')).j.account, null);
  const dump = JSON.stringify(['corrections', 'proposals', 'ratings', 'votes', 'auth_users', 'auth_credentials', 'auth_sessions'].map((t) => env.DB.sql.prepare(`SELECT * FROM ${t}`).all()));
  assert.ok(!/ana@example|"Ana"|Marta/.test(dump), dump);
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) AS n FROM corrections').get().n, 2);
  assert.ok(!env.DB.sql.prepare("SELECT 1 AS x FROM corrections WHERE cid LIKE 'u:%'").get());
});
test('borrar la cuenta pide la passkey reciente; el equipo no puede hacerlo desde ahí', async () => {
  const env = openSite(), go = browser(env); await join(go, await device());
  env.DB.sql.exec('UPDATE auth_sessions SET verified = verified - 3600');
  assert.deepEqual([(await go('account', 'DELETE')).j.code, (await go('account', 'PUT', { name: 'Marta R.' })).s], ['verify', 200]);
  const staff = await person(env, 'owner');
  assert.equal((await staff.go('account', 'DELETE')).s, 409);
  assert.equal((await staff.go('me')).j.account.staff, true);
});
test('administración borra una cuenta pública con sus aportaciones, y nada de las demás', async () => {
  const env = openSite(), C = at(community, 'community'), P = at(propuestas, 'propuestas'), ana = browser(env), leo = browser(env), sql = env.DB.sql;
  await join(ana, await device(), 'Ana'); await join(leo, await device(), 'Leo');
  for (const go of [ana, leo]) {
    await go('rate', 'POST', { sid: 'rio-a', cid: 'navegador-de-prueba-1', stars: 4 }, C); await go('vote', 'POST', { sid: 'rio-a', cid: 'navegador-de-prueba-1', on: true }, C);
    await go('correction', 'POST', { sid: 'rio-a', cid: 'navegador-de-prueba-1', text: 'El puente está más abajo' }, C);
    for (const d of ['Uno', 'Dos']) await go('', 'POST', { kind: 'edit', sid: 'rio-a', fields: { description: d }, orig: {}, contact: { name: 'X' } }, P);
  }
  const all = (t, c = '*') => sql.prepare(`SELECT ${c} FROM ${t} ORDER BY 1`).all(), id = sql.prepare("SELECT id FROM auth_users WHERE name = 'Ana'").get().id, cid = `u:${id}`;
  const [p1, p2] = sql.prepare('SELECT id FROM proposals WHERE cid = ? ORDER BY id').all(cid).map((x) => x.id);
  sql.prepare("UPDATE proposals SET status = 'imported' WHERE id = ?").run(p1);
  for (const p of [p1, p2]) sql.prepare("INSERT INTO gpx (wid, name, pts, n, km) VALUES (?, 'x', '[]', 0, 0)").run(`p${p}`);
  sql.exec('CREATE TABLE IF NOT EXISTS awards (kind TEXT, ref INTEGER, cat TEXT, points INTEGER, sid TEXT, river TEXT, day TEXT, complete INTEGER DEFAULT 0, at TEXT)');
  for (const c of all('corrections')) sql.prepare("INSERT INTO awards (kind, ref, cat, points, at) VALUES ('correction', ?, 'correction', 20, '')").run(c.id);

  assert.equal((await browser(env)('cuentas')).s, 401); assert.equal((await leo('cuentas')).s, 403);
  assert.equal((await (await person(env, 'editor')).go(`cuentas/${id}/borrar`, 'POST', { name: 'Ana' })).s, 403);
  const boss = await person(env, 'owner');
  assert.deepEqual((await boss.go('cuentas')).j.accounts.map((a) => [a.name, a.n]).sort(), [['Ana', 5], ['Leo', 5]]);
  const it = (await boss.go(`cuentas/${id}`)).j;
  assert.deepEqual([it.groups.map((g) => [g.label, g.n]), it.kept.map((g) => [g.label, g.n])], [[['Valoraciones', 1], ['Votos', 1], ['Correcciones', 1], ['Rutas y mejoras', 1]], [['Rutas y mejoras', 1]]]);
  const staff = sql.prepare("SELECT id, name FROM auth_users WHERE role = 'owner'").get();
  assert.equal((await boss.go(`cuentas/${staff.id}/borrar`, 'POST', { name: staff.name })).s, 404, 'el equipo no se borra aquí');
  assert.equal((await boss.go(`cuentas/${id}/borrar`, 'POST', { name: 'Leo' })).s, 400);
  sql.exec('UPDATE auth_sessions SET verified = verified - 3600');
  assert.equal((await boss.go(`cuentas/${id}/borrar`, 'POST', { name: 'Ana' })).j.code, 'verify');
  assert.equal((await boss.go('cuentas')).j.accounts.length, 2, 'nada borrado todavía');
  sql.exec('UPDATE auth_sessions SET verified = verified + 3600');
  assert.equal((await boss.go(`cuentas/${id}/borrar`, 'POST', { name: 'Ana' })).s, 200);

  assert.deepEqual(['ratings', 'votes', 'corrections', 'awards'].map((t) => all(t).length), [1, 1, 1, 1]);
  assert.deepEqual(all('gpx', 'wid').map((x) => x.wid), [`p${p1}`], 'el GPX de la ruta aceptada sigue');
  assert.equal(all('proposals').length, 3); assert.deepEqual([sql.prepare('SELECT cid, name FROM proposals WHERE id = ?').get(p1)].map((x) => [x.cid, x.name]), [[null, null]]);
  for (const t of ['auth_users', 'auth_credentials', 'auth_sessions', 'proposals', 'ratings', 'votes', 'corrections']) assert.ok(!JSON.stringify(all(t)).includes(id), t);
  assert.equal((await ana('me')).j.account, null); assert.equal((await leo('me')).j.account.name, 'Leo');
  assert.equal((await boss.go(`cuentas/${id}`)).s, 404);
});
test('límite de altas por conexión', async () => {
  const env = openSite(), headers = { 'cf-connecting-ip': '192.0.2.1' }; let last;
  for (let i = 0; i < 21; i++) last = await browser(env)('signup/options', 'POST', { name: 'Ana' }, { headers });
  assert.equal(last.s, 429);
  assert.equal((await browser(env)('signup/options', 'POST', { name: 'Ana' }, { headers: { 'cf-connecting-ip': '192.0.2.2' } })).s, 200);
});

// ------------------------------------------------------------------ recuperar por email
const SECRET = '1:una-frase-secreta-de-prueba-bien-larga';
/** Mailjet simulado: guarda lo enviado y no deja salir nada a internet. */
function mailbox(t, { status = 200 } = {}) {
  const sent = [], real = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    assert.equal(url, 'https://api.mailjet.com/v3.1/send');
    const m = JSON.parse(o.body).Messages[0];
    sent.push({ to: m.To[0].Email, m, code: m.TextPart.match(/#(?:correo|recuperar|socio)=([\w-]{43})/)?.[1], auth: o.headers.authorization });
    return Response.json({ Messages: [{ Status: status === 200 ? 'success' : 'error' }] }, { status });
  };
  t.after(() => { globalThis.fetch = real; });
  return sent;
}
const mailSite = () => ({ ...openSite(), MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's', MAIL_FROM: 'cuentas@example.com', EMAIL_SECRET: SECRET });

test('email: confirmar, recuperar con un dispositivo nuevo y cortar los anteriores', async (t) => {
  const sent = mailbox(t), env = mailSite(), old = browser(env), lost = await device();
  await join(old, lost); const id = env.DB.sql.prepare('SELECT id FROM auth_users').get().id;
  assert.equal((await old('email', 'PUT', { email: 'no-es-un-email' })).s, 400);
  assert.deepEqual((await old('email', 'PUT', { email: ' Marta@Example.com ', lang: 'ca' })).j, { ok: true, sent: 'm•••@example.com' });
  assert.equal(sent[0].to, 'marta@example.com'); assert.match(sent[0].m.Subject, /^Confirma el teu correu/);
  assert.deepEqual([sent[0].m.TrackClicks, sent[0].m.TrackOpens], ['disabled', 'disabled']);
  assert.equal((await old('me')).j.account.email, null, 'sin confirmar no cuenta');
  await browser(env)('recover', 'POST', { email: 'marta@example.com' }); assert.equal(sent.length, 1, 'ni sirve para recuperar');
  const other = browser(env); await join(other, await device(), 'Leo');
  for (const go of [browser(env), other]) assert.equal((await go('email/confirm', 'POST', { code: sent[0].code, auto: true })).j.code, 'press', 'sin la sesión de esa cuenta no se confirma solo');
  await other('account', 'DELETE');
  assert.equal((await browser(env)('email/confirm', 'POST', { code: sent[0].code })).s, 200, 'y el enlace no se ha gastado');
  assert.equal((await old('email/confirm', 'POST', { code: sent[0].code, auto: true })).s, 410, 'una sola vez');
  assert.equal((await old('me')).j.account.email, 'm•••@example.com');

  const a = await browser(env)('recover', 'POST', { email: 'MARTA@example.com', lang: 'en' }), b = await browser(env)('recover', 'POST', { email: 'nadie@example.com' });
  assert.deepEqual(a, b, 'no se puede saber qué emails tienen cuenta'); assert.equal(sent.length, 2);
  assert.match(sent[1].m.Subject, /^Recover your account/); assert.match(sent[1].m.TextPart, /\/mi\/#recuperar=/);
  const now = browser(env), phone = await device(), o = await now('register/options', 'POST', { invite: sent[1].code });
  assert.equal(o.j.user.recover, true);
  assert.equal((await now('register/verify', 'POST', { invite: sent[1].code, credential: await phone.create(o.j.publicKey) })).s, 201);
  assert.deepEqual([(await now('me')).j.account.name, (await now('me')).j.account.devices], ['Marta', 1]);
  assert.equal((await old('me')).j.account, null, 'la sesión del móvil perdido se corta');
  assert.equal((await enter(old, lost)).s, 401, 'y su passkey deja de valer');
  assert.equal(env.DB.sql.prepare('SELECT id FROM auth_users').get().id, id);

  const dump = JSON.stringify(env.DB.sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => env.DB.sql.prepare(`SELECT * FROM ${name}`).all()));
  assert.ok(!/marta@|example\.com/i.test(dump), 'el email no está en claro'); assert.ok(!sent.some((x) => dump.includes(x.code)), 'ni los enlaces');
  await now('account', 'DELETE');
  assert.equal(env.DB.sql.prepare('SELECT (SELECT COUNT(*) FROM auth_emails) + (SELECT COUNT(*) FROM auth_email_codes) AS n').get().n, 0);
});
test('email: una dirección, una cuenta; pide passkey reciente; el equipo no se recupera por email', async (t) => {
  const sent = mailbox(t), env = mailSite(), a = browser(env), b = browser(env);
  await join(a, await device()); await join(b, await device(), 'Leo');
  await a('email', 'PUT', { email: 'x@example.com' }); await b('email', 'PUT', { email: 'x@example.com' });
  assert.equal((await a('email/confirm', 'POST', { code: sent[0].code, auto: true })).s, 200, 'con su sesión, directo');
  assert.equal((await b('email/confirm', 'POST', { code: sent[1].code })).s, 409);
  env.DB.sql.exec('UPDATE auth_sessions SET verified = verified - 3600');
  assert.equal((await a('email', 'PUT', { email: 'y@example.com' })).j.code, 'verify'); assert.equal((await a('email', 'DELETE')).j.code, 'verify');
  assert.equal((await (await person(env, 'owner')).go('email', 'PUT', { email: 'y@example.com' })).s, 409);
  assert.equal((await browser(env)('email', 'PUT', { email: 'y@example.com' })).s, 401);
  const off = openSite(), g = browser(off); await join(g, await device());
  assert.deepEqual([(await g('me')).j.mail, (await g('email', 'PUT', { email: 'x@example.com' })).s, (await g('recover', 'POST', { email: 'x@example.com' })).s], [false, 503, 503], 'sin claves, apagado');
});
test('emails: tope por dirección, con su propio mensaje y sin gastar el enlace anterior ni la recuperación', async (t) => {
  const sent = mailbox(t), env = mailSite(), a = browser(env), put = () => a('email', 'PUT', { email: 'x@example.com' });
  await join(a, await device());
  for (let i = 0; i < CAPS.address.verify; i++) assert.equal((await put()).s, 200);
  const no = await put(); assert.deepEqual([no.s, no.j.code], [429, 'address']); assert.match(no.j.error, /esta dirección/);
  assert.equal((await a('email/confirm', 'POST', { code: sent.at(-2).code })).s, 410, 'solo vale el último enlace');
  assert.equal((await a('email/confirm', 'POST', { code: sent.at(-1).code })).s, 200, 'que sigue valiendo tras el aviso');
  await browser(env)('recover', 'POST', { email: 'x@example.com' });
  assert.match(sent.at(-1).m.TextPart, /#recuperar=/, 'y aún se puede recuperar la cuenta');
});
test('emails: topes por dirección, por conexión, del día y del mes, y sitio reservado para recuperar', async (t) => {
  const sent = mailbox(t), env = mailSite(), notes = []; await browser(env)('me');
  const day = 86400 * 20000, send = (kind, n, at = day + 100) => sendMail(env.DB, env, { kind, to: 'x@example.com', who: `w${n}`, lang: 'es', url: `https://x/#correo=${'a'.repeat(43)}`, t: at, notify: async (m) => notes.push(m) });
  const many = async (kind, from, n, at) => { const r = []; for (let i = 0; i < n; i++) r.push(await send(kind, from + i, at)); return r.filter((x) => x === 'sent').length; };
  assert.deepEqual([await send('recover', 'uno'), await send('recover', 'uno'), await send('recover', 'uno'), await send('recover', 'uno')], ['sent', 'sent', 'sent', 'address']);
  assert.equal(await many('verify', 0, 120), CAPS.verifyDay);
  assert.equal(await many('recover', 1000, 80), CAPS.day - CAPS.verifyDay - 3);
  assert.equal(sent.length, CAPS.day); assert.ok(CAPS.day < 200 && CAPS.month < 6000);
  assert.equal(notes.length, 1, 'un solo aviso al 80 %');
  assert.equal(await send('recover', 'manana', day + 86400), 'sent', 'al día siguiente se abre');
  env.DB.sql.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${CAPS.month}) INSERT INTO mail_log (at, kind, who) SELECT ${day - 86400 * 5}, 'recover', 'm' || i FROM n`);
  assert.equal(await send('recover', 'mes', day + 86400), 'full');
  const go = browser(mailSite()); let last;
  for (let i = 0; i <= CAPS.ipHour; i++) last = await go('recover', 'POST', { email: `n${i}@example.com` }, { headers: { 'cf-connecting-ip': '192.0.2.9' } });
  assert.equal(last.s, 429);
});
test('emails: si Mailjet falla se dice, y no se repite solo', async (t) => {
  const sent = mailbox(t, { status: 500 }), env = mailSite(), go = browser(env); await join(go, await device());
  assert.equal((await go('email', 'PUT', { email: 'x@example.com' })).s, 502); assert.equal(sent.length, 1);
});
test('emails: textos en seis idiomas y cifrado con cambio de clave', async () => {
  for (const l of ['es', 'en', 'ca', 'fr', 'it', 'pl']) for (const k of ['verify', 'recover']) { const m = compose(k, l, 'https://x/'); assert.ok(m.TextPart.includes('https://x/') && m.HTMLPart.includes('href="https://x/"')); }
  assert.equal(compose('verify', 'zz', 'u').Subject, compose('verify', 'es', 'u').Subject);
  const e1 = { EMAIL_SECRET: SECRET }, e2 = { EMAIL_SECRET: `${SECRET},2:otra-frase-secreta-mucho-mas-nueva-y-larga` }, box = await seal(e1, 'a@b.es', 'u1');
  assert.equal(await openEmail(e2, box, 'u1'), 'a@b.es'); assert.match(await seal(e2, 'a@b.es', 'u1'), /^2\./);
  assert.ok((await indexes(e2, 'a@b.es')).includes((await indexes(e1, 'a@b.es'))[0]));
  await assert.rejects(openEmail(e1, box, 'u2'), 'no vale para otra cuenta');
  await assert.rejects(seal({ EMAIL_SECRET: '1:corta' }, 'a@b.es', 'u1'));
  for (const x of ['a@b', 'a b@c.es', 'a@b.es,c@d.es', '<a@b.es>', 'a@b.es\nBcc: c@d.es', 'x'.repeat(120) + '@b.es']) assert.equal(normalizeEmail(x), '', x);
});
test('sesión: un año para las cuentas públicas, que se renueva; el equipo sigue con 30 días', async () => {
  const env = openSite(), go = browser(env); await join(go, await device());
  assert.match(go.cookie, /Max-Age=31536000;/);
  const before = go.cookie; await go('me'); assert.equal(go.cookie, before, 'no se renueva a cada visita');
  env.DB.sql.exec('UPDATE auth_sessions SET expires = expires - 86400 * 40, verified = 5');
  await go('me'); assert.match(go.cookie, /Max-Age=31536000;/);
  const s = env.DB.sql.prepare('SELECT expires, verified FROM auth_sessions').get();
  assert.ok(s.expires > Date.now() / 1000 + 364 * 86400); assert.equal(s.verified, 5, 'renovar no cuenta como usar la passkey');
  const staff = await person(env, 'owner'); assert.match(staff.go.cookie, /Max-Age=2592000;/);
  const c = staff.go.cookie; env.DB.sql.exec('UPDATE auth_sessions SET expires = expires - 86400 * 9'); await staff.go('me'); assert.equal(staff.go.cookie, c);
});

// ------------------------------------------------------------------ invitar a los socios
const dumpOf = (env) => JSON.stringify(env.DB.sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => env.DB.sql.prepare(`SELECT * FROM ${name}`).all()));
const count = (env, q) => env.DB.sql.prepare(`SELECT COUNT(*) AS n FROM ${q}`).get().n;
const eva = { name: 'Eva Mar Soler', email: 'Eva@Example.com', number: 7, paid: true, lang: 'ca' };
async function accept(env, code, name) {
  const go = browser(env), dev = await device(), o = await go('register/options', 'POST', { invite: code, ...(name === undefined ? {} : { name }) });
  return { go, dev, r: o.s === 200 ? await go('register/verify', 'POST', { invite: code, credential: await dev.create(o.j.publicKey) }) : o };
}
test('socios: la vista previa no envía nada; al aceptar queda la cuenta, el email confirmado y la marca de socio', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go } = await person(env, 'owner');
  assert.deepEqual((await go('socios', 'POST', { people: [eva, { ...eva, name: 'Otra' }, { name: 'Sin', email: 'x' }] })).j.results.map((x) => x.result).sort(), ['added', 'email', 'repeated']);
  assert.equal((await go('socios', 'POST', { people: [eva] })).j.results[0].result, 'exists');
  let [p] = (await go('socios')).j.people;
  assert.deepEqual([p.state, p.email, p.number, p.paid, p.lang], ['new', 'e•••@example.com', 7, true, 'ca']);
  const see = (await go(`socios/${p.id}/preview`)).j;
  assert.match(see.subject, /^El teu compte de soci/); assert.match(see.html, /Hola, Eva:/); assert.ok(!see.html.includes('#socio='));
  assert.equal(sent.length, 0); assert.equal(count(env, "auth_users WHERE role = 'user'") + count(env, 'mail_log') + count(env, 'auth_invites WHERE used IS NULL'), 0, 'ni envía ni prepara nada');

  assert.equal((await go(`socios/${p.id}/send`, 'POST', {})).s, 200);
  assert.equal(sent[0].to, 'eva@example.com'); assert.equal(sent[0].m.Subject, see.subject); assert.match(sent[0].m.TextPart, /\/mi\/#socio=/);
  await browser(env)('recover', 'POST', { email: 'eva@example.com' }); assert.equal(sent.length, 1, 'sin aceptar no hay cuenta que recuperar');
  assert.ok(!/eva@|example\.com/i.test(dumpOf(env))); assert.ok(!dumpOf(env).includes(sent[0].code));
  await go(`socios/${p.id}/send`, 'POST', {});
  assert.equal((await accept(env, sent[0].code)).r.s, 410, 'solo vale la última');
  assert.deepEqual((await browser(env)('register/info', 'POST', { invite: sent[1].code })).j, { name: 'Eva Mar Soler', member: true, email: 'e•••@example.com' });
  assert.equal((await accept(env, sent[1].code, 'https://x.es')).r.s, 400);
  const e = await accept(env, sent[1].code, 'Eva M.');
  assert.equal(e.r.s, 201); assert.match(e.go.cookie, /Max-Age=31536000;/);
  const me = (await e.go('me')).j; assert.deepEqual([me.account.name, me.account.email, me.areas], ['Eva M.', 'e•••@example.com', []]);
  assert.equal(count(env, "ref_honors WHERE kind = 'socio'"), 1);
  [p] = (await go('socios')).j.people; assert.deepEqual([p.state, p.email], ['accepted', '']);
  assert.equal(groupOf(p), 'joined'); assert.deepEqual({ ...p.account, id: 0, created: 0 }, { id: 0, name: 'Eva M.', team: false, created: 0, email: true, member: true, n: 0 });
  env.DB.sql.exec(`INSERT INTO votes (sid, cid, created) VALUES ('x', 'u:${p.account.id}', '2026')`); assert.equal((await go('socios')).j.people[0].account.n, 1);
  assert.equal((await go(`socios/${p.id}/send`, 'POST', {})).s, 409);
  await browser(env)('recover', 'POST', { email: 'eva@example.com' }); assert.match(sent.at(-1).m.TextPart, /#recuperar=/, 'y el email sirve para recuperarla');
  await go(`socios/${p.id}`, 'PUT', { paid: false }); assert.equal(count(env, 'ref_honors'), 0);
  await e.go('account', 'DELETE'); assert.equal(count(env, 'socios') + count(env, 'auth_emails'), 0, 'al borrar la cuenta no queda nada');
});
test('socios: quien ya tiene cuenta no crea otra', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go, id } = await person(env, 'owner'), invited = async (x) => { await go('socios', 'POST', { people: [x] }); const p = (await go('socios')).j.people.find((y) => y.state === 'new'); await go(`socios/${p.id}/send`, 'POST', {}); return sent.at(-1).code; };
  // Con el email ya confirmado: se une sin enviar nada.
  const a = browser(env); await join(a, await device()); await a('email', 'PUT', { email: 'a@example.com' }); await a('email/confirm', 'POST', { code: sent[0].code });
  assert.equal((await go('socios', 'POST', { people: [{ ...eva, email: 'a@example.com' }] })).j.results[0].result, 'account'); assert.equal(count(env, 'ref_honors'), 1); assert.equal(sent.length, 1);
  assert.equal(groupOf((await go('socios')).j.people[0]), 'had', 'no ha aceptado nada: ya tenía cuenta');
  // Con la sesión abierta y sin email: une la invitación.
  const b = browser(env); await join(b, await device(), 'Leo');
  let code = await invited({ ...eva, email: 'b@example.com' });
  assert.equal((await browser(env)('register/join', 'POST', { invite: code })).s, 401);
  env.DB.sql.exec("UPDATE auth_sessions SET verified = 5 WHERE user_id IN (SELECT id FROM auth_users WHERE name = 'Leo')");
  assert.equal((await b('register/join', 'POST', { invite: code })).j.code, 'verify');
  env.DB.sql.exec('UPDATE auth_sessions SET verified = expires');
  assert.equal((await b('register/join', 'POST', { invite: code })).s, 200); assert.equal((await b('me')).j.account.email, 'b•••@example.com');
  assert.equal((await b('register/join', 'POST', { invite: code })).s, 410, 'una sola vez');
  // Confirma por su lado el mismo email de una invitación pendiente.
  const c = browser(env); await join(c, await device(), 'Noa'); code = await invited({ ...eva, email: 'c@example.com' });
  await c('email', 'PUT', { email: 'c@example.com' }); assert.equal((await c('email/confirm', 'POST', { code: sent.at(-1).code })).s, 200);
  assert.equal((await accept(env, code)).r.s, 410);
  // Una persona del equipo la une a su acceso: su papel no cambia y su email no se guarda.
  code = await invited({ ...eva, email: 'd@example.com' }); assert.equal((await go('register/join', 'POST', { invite: code })).s, 200);
  assert.equal((await go('me')).j.user.role, 'owner'); assert.equal(count(env, `auth_emails WHERE user_id = '${id}'`), 0);
  assert.equal(count(env, 'ref_honors'), 4); assert.equal(count(env, "auth_users WHERE status = 'invited'"), 0, 'no quedan cuentas a medias');
  assert.ok((await go('socios')).j.people.every((p) => p.state === 'accepted'));
});
test('socios: solo la persona responsable y con la passkey reciente; un enlace de otro tipo no sirve para unir', async (t) => {
  mailbox(t); const env = mailSite(), { go } = await person(env, 'owner'), ed = (await person(env, 'editor')).go, u = browser(env); await join(u, await device());
  for (const x of [ed, u]) { assert.equal((await x('socios')).s, 403); assert.equal((await x('socios', 'POST', { people: [eva] })).s, 403); }
  assert.equal((await browser(env)('socios')).s, 401);
  const inv = codeOf((await go('users', 'POST', { name: 'Equipo', role: 'editor' })).j.url); assert.equal((await u('register/join', 'POST', { invite: inv })).s, 410);
  assert.equal((await browser(env)('register/info', 'POST', { invite: inv })).j.member, false);
  env.DB.sql.exec('UPDATE auth_sessions SET verified = verified - 3600'); assert.equal((await go('socios', 'POST', { people: [eva] })).j.code, 'verify'); assert.equal((await go('socios')).s, 200);
});
test('socios: si falla el envío sigue valiendo el enlace anterior; cambiar el email lo anula; lo caducado se borra', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go } = await person(env, 'owner');
  await go('socios', 'POST', { people: [eva] }); const [{ id }] = (await go('socios')).j.people, send = () => go(`socios/${id}/send`, 'POST', {});
  await send(); const real = globalThis.fetch; globalThis.fetch = async () => Response.json({}, { status: 500 }); assert.equal((await send()).s, 502); globalThis.fetch = real;
  assert.equal((await browser(env)('register/info', 'POST', { invite: sent[0].code })).s, 200);
  await go(`socios/${id}`, 'PUT', { email: 'nueva@example.com' }); assert.equal((await browser(env)('register/info', 'POST', { invite: sent[0].code })).s, 410);
  assert.equal((await go('socios')).j.people[0].state, 'new'); await send(); assert.equal(sent.at(-1).to, 'nueva@example.com');
  const t0 = Math.floor(Date.now() / 1000), day = 86400;
  await purgeMembers(env.DB, t0 + 40 * day); assert.equal(count(env, 'socios'), 1); await purgeMembers(env.DB, t0 + 45 * day);
  assert.equal(count(env, 'socios') + count(env, "auth_users WHERE status = 'invited'") + count(env, 'auth_invites WHERE used IS NULL'), 0);
  assert.ok(!compose('invite', 'es', 'https://x/', { name: '<b>' }).HTMLPart.includes('<b>'));
  for (const l of ['es', 'en', 'ca', 'fr', 'it', 'pl']) assert.ok(compose('invite', l, 'https://x/', { name: 'Eva' }).TextPart.includes('https://x/'));
});
test('socios: envío programado a su hora, sin quien ya aceptó, una vez a cada uno y sin nadie delante', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go } = await person(env, 'owner'), { go: ed } = await person(env, 'editor'), t0 = Math.floor(Date.now() / 1000), at = t0 + 3600, notes = [];
  const run = (when) => sendDue(env.DB, env, async (x) => { notes.push(x.body); }, when), tick = () => flow({ env, request: new Request(`${SITE}/api/flow/refresh?max=8`), params: { path: ['refresh'] } }).then((r) => r.json());
  assert.equal(await due(env.DB), false, 'sin tabla tampoco falla');
  await go('socios', 'POST', { people: [eva, ...['leo', 'pau', 'ona', 'mar'].map((x) => ({ ...eva, lang: 'es', name: `${x} Vila`, email: `${x}@example.com` }))] });
  const list = async () => (await go('socios')).j, ids = (await list()).people.map((p) => p.id), who = async (n) => (await list()).people.find((p) => p.name.startsWith(n));
  await go(`socios/${(await who('Eva')).id}/send`, 'POST', {}); await go(`socios/${(await who('leo')).id}/send`, 'POST', {});
  const plan = (body, as = go) => as('socios/programado', 'POST', body);
  assert.equal((await plan({ ids, at }, ed)).s, 403); assert.equal((await plan({ ids, at: t0 - 5 })).s, 400); assert.equal((await plan({ ids: [], at })).s, 400);
  env.DB.sql.exec('UPDATE auth_sessions SET verified = verified - 3600'); assert.equal((await plan({ ids, at })).j.code, 'verify'); env.DB.sql.exec('UPDATE auth_sessions SET verified = verified + 3600');
  assert.equal((await plan({ ids, at })).j.n, 5); assert.equal((await plan({ ids, at })).s, 409, 'uno cada vez');
  assert.equal(await due(env.DB, at - 1), false); assert.equal(await run(at - 1), 0); assert.equal(sent.length, 2, 'antes de la hora no sale nada');
  await accept(env, sent[0].code);
  await Promise.all([run(at), run(at)]); await run(at + 180); await run(at + 360); await run(at + 540);
  assert.deepEqual(sent.slice(2).map((x) => x.to).sort(), ['leo', 'mar', 'ona', 'pau'].map((x) => `${x}@example.com`));
  const leo = sent.slice(2).find((x) => x.to.startsWith('leo')), ona = sent.find((x) => x.to.startsWith('ona'));
  assert.match(leo.m.Subject, /^Recordatorio: /); assert.match(leo.m.TextPart, /sustituye al de los emails anteriores/); assert.ok(!/Recordatorio/.test(ona.m.Subject), 'la primera no es un recordatorio');
  assert.ok(leo.m.TextPart.includes(`${SITE}/mi/#socio=`)); assert.equal((await accept(env, leo.code)).r.s, 201);
  assert.deepEqual((await list()).plan.people.map((x) => x.state).sort(), ['had', 'sent', 'sent', 'sent', 'sent']); assert.deepEqual([...new Set(notes)], ['4 enviadas.']);
  assert.equal(await due(env.DB, at + 900), false); assert.equal((await go('socios/programado', 'PUT', {})).s, 200); assert.equal((await list()).plan, null);

  const two = [(await who('pau')).id, (await who('mar')).id], n = sent.length;
  await plan({ ids: two, at }); assert.equal((await go('socios/programado', 'DELETE')).j.n, 2); assert.equal(await due(env.DB, at), false, 'cancelado');
  await plan({ ids: two, at }); await run(at + LATE + 1); assert.equal(sent.length, n); assert.deepEqual((await list()).plan.people.map((x) => x.state), ['late', 'late']);
  await plan({ ids: two, at }); env.DB.sql.exec(`UPDATE socios_prog SET at = ${t0 - 1}`);
  assert.deepEqual(await tick(), { skipped: 'invitaciones', sent: 2 }, 'lo pide el Worker, sin sesión'); assert.equal(sent.length, n + 2);
});
test('socios: el enlace para WhatsApp no gasta emails, convive con el del email y no da por bueno el email', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go } = await person(env, 'owner'), ed = (await person(env, 'editor')).go;
  await go('socios', 'POST', { people: [eva, { ...eva, name: 'Leo Mar', email: 'leo@example.com' }] });
  const [e, l] = (await go('socios')).j.people, link = async (id) => (await go(`socios/${id}/link`, 'POST', {})).j, code = (x) => x.text.match(/\/mi\/#socio=([\w-]{43})\n/)[1], ok = async (c) => (await browser(env)('register/info', 'POST', { invite: c })).s === 200;
  assert.equal((await ed(`socios/${e.id}/link`, 'POST', {})).s, 403); assert.equal((await browser(env)(`socios/${e.id}/link`, 'POST', {})).s, 401); assert.equal((await go(`socios/${e.id}/link`)).s, 404);
  const one = await link(e.id); assert.match(one.text, /^Hola, Eva! Ja tens/); assert.equal(sent.length + count(env, 'mail_log'), 0); assert.ok(!dumpOf(env).includes(code(one)));
  let p = (await go('socios')).j.people[0]; assert.deepEqual([p.state, p.shared], ['sent', true]);
  const two = await link(e.id); assert.deepEqual([await ok(code(one)), await ok(code(two))], [false, true], 'el segundo sustituye al primero');
  await go(`socios/${e.id}/send`, 'POST', {}); await go(`socios/${e.id}/send`, 'POST', {});
  assert.deepEqual([await ok(code(two)), await ok(sent[0].code), await ok(sent[1].code)], [true, false, true]);
  assert.equal((await browser(env)('register/info', 'POST', { invite: code(two) })).j.email, null);
  const a = await accept(env, code(two)); assert.equal(a.r.s, 201); assert.equal((await a.go('me')).j.account.email, null); assert.equal(count(env, 'auth_emails'), 0);
  assert.equal((await accept(env, sent[1].code)).r.s, 410, 'el del email ya no abre la cuenta'); assert.equal(count(env, "ref_honors WHERE kind = 'socio'"), 1);
  await browser(env)('recover', 'POST', { email: 'eva@example.com' }); assert.equal(sent.length, 2);
  p = (await go('socios')).j.people.find((x) => x.id === e.id); assert.deepEqual([p.state, p.shared], ['accepted', false]); assert.equal((await go(`socios/${e.id}/link`, 'POST', {})).s, 409);
  // Con la sesión abierta: se une, y tampoco se guarda el email. El otro enlace deja de valer.
  const b = browser(env); await join(b, await device(), 'Leo'); const w = code(await link(l.id)); await go(`socios/${l.id}/send`, 'POST', {});
  assert.equal((await b('register/join', 'POST', { invite: w })).s, 200); assert.equal((await b('me')).j.account.email, null); assert.equal(await ok(sent.at(-1).code), false);
  for (const x of ['es', 'en', 'ca', 'fr', 'it', 'pl']) assert.match(inviteText(x, 'https://x/', 'Eva'), /Eva[\s\S]*\n\nhttps:\/\/x\/\n\n/);
});
// ------------------------------------------------------------------ enlace entre cuenta y ficha de compañero
const sheet = (env, companions, comp = {}) => { for (const [k, v] of Object.entries({ data: { companions }, decisions: { comp } })) env.DB.sql.prepare('INSERT OR REPLACE INTO companions_admin VALUES (?, ?, ?)').run(k, JSON.stringify(v), ''); };
const F = (id, name, more = {}) => ({ id, name, publish: true, ...more });
test('fichas: nombre de pila y un apellido por lo menos; ni un nombre suelto ni otra persona', () => {
  const list = [F('eva', 'Eva Mar'), F('leo', 'Leo'), F('ana', 'Ana R.'), F('pep', 'Pep', { variants: ['José Río'] }), F('mar', 'Mar Soler')], id = (n) => fichasFor(n, list).map((x) => x.id).join();
  assert.equal(id('EVA  mar Soler'), 'eva'); assert.equal(id('José Río Mas'), 'pep'); assert.equal(id('Eva Soler'), '');
  assert.equal(id('Leo Mar'), ''); assert.equal(id('Ana Ruiz'), ''); assert.equal(id(''), '');
});
test('fichas: al aceptar se enlaza sola si no hay dudas; si las hay, decide el equipo', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go } = await person(env, 'owner');
  sheet(env, [F('eva-mar', 'Eva Mar'), F('luis-vila', 'Luis Vila'), F('oculta', 'Pau Mas', { publish: false })]);
  const add = [eva, { ...eva, name: 'Luis Vila Pons', email: 'l1@example.com' }, { ...eva, name: 'Luis Vila Roca', email: 'l2@example.com' }, { ...eva, name: 'Pau Mas Gil', email: 'p@example.com' }];
  await go('socios', 'POST', { people: add });
  const list = async () => (await go('socios')).j, one = async (n) => (await list()).people.find((p) => p.name.startsWith(n));
  assert.equal((await one('Eva')).maybe[0].id, 'eva-mar', 'antes de aceptar ya se sabe cuál será');
  const codes = {}; for (const n of ['Eva', 'Luis Vila P', 'Pau']) { await go(`socios/${(await one(n)).id}/send`, 'POST', {}); codes[n] = sent.at(-1).code; }
  const e = await accept(env, codes.Eva), l = await accept(env, codes['Luis Vila P']), p = await accept(env, codes.Pau);
  assert.deepEqual([(await one('Eva')).ficha.id, (await one('Eva')).ficha.how], ['eva-mar', 'auto']);
  assert.equal((await e.go('me')).j.account.ficha, 'eva-mar');
  assert.equal((await one('Luis Vila P')).ficha, null, 'dos socios llevan a la misma ficha'); assert.equal((await l.go('me')).j.account.ficha, null);
  assert.equal((await one('Pau')).ficha.public, false); assert.equal((await p.go('me')).j.account.ficha, null, 'una ficha sin publicar no sale del panel');
  // A mano: una ficha no puede ser de dos cuentas; quitarla vale para siempre.
  const uid = async (n) => (await one(n)).account.id, put = async (n, companion, as = go) => (await as(`socios/enlace/${await uid(n)}`, 'PUT', { companion })).s;
  assert.equal(await put('Luis Vila P', 'eva-mar'), 409); assert.equal(await put('Luis Vila P', 'inventada'), 404); assert.equal(await put('Luis Vila P', 'luis-vila', e.go), 403);
  assert.equal(await put('Luis Vila P', 'luis-vila'), 200); assert.equal((await l.go('me')).j.account.ficha, 'luis-vila');
  assert.equal(await put('Eva', null), 200); assert.deepEqual((await one('Eva')).ficha, { off: true }); assert.equal((await e.go('me')).j.account.ficha, null);
  // Al fusionar fichas, el enlace pasa a la que queda; retirada en el panel, deja de salir.
  sheet(env, [F('luis-vila', 'Luis Vila'), F('luis-v', 'Luis V. Pons')], { 'luis-vila': { mergeInto: 'luis-v' } });
  assert.equal((await one('Luis Vila P')).ficha.id, 'luis-v'); assert.equal((await l.go('me')).j.account.ficha, 'luis-v');
  sheet(env, [F('luis-v', 'Luis V. Pons')], { 'luis-v': { publish: false } }); assert.equal((await l.go('me')).j.account.ficha, null);
  await l.go('account', 'DELETE'); assert.equal(count(env, "account_fichas WHERE companion = 'luis-v'"), 0, 'al borrar la cuenta se va el enlace');
});
test('fichas: el nombre que alguien escribe al abrir su cuenta no enlaza nada; se propone aparte', async () => {
  const env = mailSite(), { go } = await person(env, 'owner'); sheet(env, [F('eva-mar', 'Eva Mar')]);
  const b = browser(env); await join(b, await device(), 'Eva Mar');
  const u = (await go('socios')).j.others.find((x) => x.name === 'Eva Mar');
  assert.equal(u.ficha, null); assert.deepEqual(u.maybe.map((x) => x.id), ['eva-mar']); assert.equal((await b('me')).j.account.ficha, null);
  assert.ok(unlinked({ account: {}, ficha: null }) && !unlinked({ account: {}, ficha: { off: true } }) && !unlinked({ account: null }));
  assert.equal(groupOf({ state: 'sent', sent: 1 }), 'sent');
});
test('socios: lo pegado de la hoja se queda en nombre, email, teléfono, número y pago', () => {
  const row = (n, a, e, num, paid) => ['1/1/2026', n, a, '12345678Z', e, '600000000', '"C/ Mayor, 1\n2.º ""B"""', 'Sí', '', num, paid, '30'].join('\t');
  const r = readMembers([['Marca temporal', 'NOMBRE', 'APELLIDOS', 'DNI', 'Correo', 'Teléfono', 'Dirección', 'Acepta', '', 'Socio', 'Pagado'].join('\t'), row('Eva', 'Mar', 'Eva@example.com', 7, 1), row('Leo', 'Mar', 'eva@example.com', 8, 1), row('Noa', 'Sol', '', '', 0), row('Pau', 'Riu', 'pau@example.com', '', 0)].join('\n'));
  assert.deepEqual(r.people, [{ name: 'Eva Mar', email: 'eva@example.com', number: 7, paid: true, phone: '600000000' }, { name: 'Pau Riu', email: 'pau@example.com', number: null, paid: false, phone: '600000000' }]);
  assert.deepEqual(r.skipped, [{ name: 'Leo Mar', why: 'mismo email que Eva Mar' }, { name: 'Noa Sol', why: 'sin email' }]);
  assert.ok(!/12345678Z|Mayor/.test(JSON.stringify(r)));
  assert.deepEqual(readMembers('Eva Mar\teva@example.com\t7').people, [{ name: 'Eva Mar', email: 'eva@example.com', number: 7, paid: false, phone: '' }]);
});

// ------------------------------------------------------------------ cuentas de @packrafting.cat
test('cuentas de socio: se apuntan cifradas y sin repetir, solo por la persona responsable', async (t) => {
  mailbox(t); const env = mailSite(), { go } = await person(env, 'owner'), ed = (await person(env, 'editor')).go;
  await go('socios', 'POST', { people: [eva, { ...eva, name: 'Leo Mar', email: 'leo@example.com' }] });
  const list = async () => (await go('socios')).j.people, [e, l] = await list(), put = async (accounts, as = go) => (await as('socios/google', 'PUT', { accounts })).s;
  assert.equal(await put([{ id: e.id, google: 'evamar' }], ed), 403);
  for (const bad of ['eva@gmail.com', 'eva mar', '@packrafting.cat', 'eva@x.packrafting.cat', '-eva']) assert.equal(await put([{ id: e.id, google: bad }]), 400, bad);
  assert.equal(await put([]), 400); assert.equal(await put([{ id: 'x', google: 'eva' }]), 404);
  assert.equal(await put([{ id: e.id, google: 'evamar' }, { id: l.id, google: 'EvaMar@packrafting.cat' }]), 409); assert.equal((await list())[0].google, '', 'si una falla, no se guarda ninguna');
  assert.equal(await put([{ id: e.id, google: 'EvaMar' }, { id: l.id, google: 'leo@packrafting.cat' }]), 200);
  assert.deepEqual((await list()).map((p) => p.google), ['evamar@packrafting.cat', 'leo@packrafting.cat']); assert.ok(!/evamar@/i.test(dumpOf(env)));
  assert.equal(await put([{ id: e.id, google: 'leo' }]), 409); assert.equal(await put([{ id: e.id, google: 'leo' }, { id: l.id, google: 'evamar' }]), 200, 'se pueden intercambiar');
  assert.equal(await put([{ id: l.id, google: '' }]), 200); assert.equal((await list())[1].google, '');
  assert.equal(googleAddress(' Eva '), 'eva@packrafting.cat');
});
test('cuentas de socio: bienvenida para copiar o por email, y nunca al email de recuperación', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go } = await person(env, 'owner'), ed = (await person(env, 'editor')).go;
  await go('socios', 'POST', { people: [eva] }); let [p] = (await go('socios')).j.people; const hi = (body, as = go) => as(`socios/${p.id}/welcome`, 'POST', body);
  assert.equal((await hi({})).s, 409, 'sin cuenta no hay nada que contar'); await go('socios/google', 'PUT', { accounts: [{ id: p.id, google: 'evamar' }] });
  assert.equal((await hi({}, ed)).s, 403);
  const x = (await hi({})).j; assert.match(x.text, /^Hola, Eva![\s\S]*evamar@packrafting\.cat[\s\S]*\/mi\/$/); assert.equal(x.mail, true); assert.equal(sent.length, 0);
  assert.equal((await go('socios')).j.people[0].welcomed, null, 'verlo no es enviarlo');
  assert.equal((await hi({ via: 'mail' })).s, 200); assert.equal(sent[0].to, 'eva@example.com'); assert.equal(sent[0].m.Subject, x.subject); assert.match(sent[0].m.HTMLPart, /<b>evamar@packrafting\.cat<\/b>/);
  [p] = (await go('socios')).j.people; assert.ok(p.welcomed);
  await go('socios/google', 'PUT', { accounts: [{ id: p.id, google: 'eva.mar' }] }); assert.equal((await go('socios')).j.people[0].welcomed, null, 'otra cuenta, otra bienvenida');
  await go(`socios/${p.id}/send`, 'POST', {}); await accept(env, sent.at(-1).code); const n = sent.length;
  assert.equal((await hi({})).j.mail, false); assert.equal((await hi({ via: 'mail' })).s, 409); assert.equal(sent.length, n); assert.equal((await hi({ via: 'wa' })).s, 200);
  for (const k of ['gwelcome', 'gremind']) for (const l of ['es', 'en', 'ca', 'fr', 'it', 'pl']) { const c = compose(k, l, 'https://x/', { name: '<b>E', google: 'eva@packrafting.cat' }); assert.match(c.TextPart, /eva@packrafting\.cat[\s\S]*https:\/\/x\//); assert.ok(!/<b>E|\{[na]\}/.test(c.HTMLPart)); }
});
test('cuentas de socio: pedir ayuda con sesión o con el email, sin descubrir quién es socio', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go } = await person(env, 'owner');
  await go('socios', 'POST', { people: [eva, { ...eva, name: 'Leo Mar', email: 'leo@example.com' }] }); const one = async () => (await go('socios')).j.people.find((x) => x.name === eva.name), p = await one();
  await go('socios/google', 'PUT', { accounts: [{ id: p.id, google: 'evamar' }] }); await go(`socios/${p.id}/send`, 'POST', {});
  const ask = (email) => browser(env)('google', 'POST', { email, lang: 'fr' }), n = sent.length;
  const yes = await ask(' EVA@example.com '), no = await ask('nadie@example.com'), without = await ask('leo@example.com'); assert.deepEqual(yes, no); assert.deepEqual(yes, without);
  assert.equal(sent.length, n + 1); assert.equal(sent.at(-1).to, 'eva@example.com'); assert.match(sent.at(-1).m.TextPart, /evamar@packrafting\.cat/); assert.equal((await ask('x')).s, 400);
  assert.ok((await one()).help); assert.equal((await go(`socios/${p.id}/help`, 'DELETE')).s, 200); assert.equal((await one()).help, null);
  const e = await accept(env, sent[0].code), mine = async () => (await e.go('me')).j.account.google;
  assert.deepEqual(await mine(), { address: 'evamar@packrafting.cat', help: false }); assert.equal((await e.go('google', 'POST', {})).s, 200); assert.equal((await mine()).help, true); assert.equal(sent.length, n + 1);
  const b = browser(env); await join(b, await device(), 'Noa'); assert.equal((await b('google', 'POST', {})).s, 404); assert.equal((await b('me')).j.account.google, null);
  let last; for (let i = 0; i < 12; i++) last = await browser(env)('google', 'POST', { email: 'a@example.com' }, { headers: { 'cf-connecting-ip': '192.0.2.9' } }); assert.equal(last.s, 429);
});
test('cuentas de socio: lo pegado se empareja por nombre completo', () => {
  const people = [{ id: '1', name: 'Éva Mar Soler', google: '' }, { id: '2', name: 'Leo Mar', google: 'leo@packrafting.cat' }, { id: '3', name: 'Ana Sol', google: '' }, { id: '4', name: 'ana sol', google: '' }];
  const r = readAccounts('eva mar soler, EvaMar\nLeo Mar\tleo@packrafting.cat\nAna Sol, ana\nEva, eva\nLeo Mar, leo@gmail.com\n\nEva Mar Soler, otra', people);
  assert.deepEqual(r.list, [{ id: '1', name: 'Éva Mar Soler', google: 'evamar@packrafting.cat', was: '' }]); assert.equal(r.same, 1); assert.equal(r.bad.length, 4);
});

// ------------------------------------------------------------------ entrar con un código por email
const pin = (x) => x.m.Subject.match(/^(\d{6}) /)[1];
/** Pide un código y lo escribe, como haría una persona. */
async function byCode(env, sent, email, { go = browser(env), ...more } = {}) {
  const a = await go('code', 'POST', { email, ...more }); if (a.s !== 200) return { go, r: a };
  return { go, ticket: a.j.ticket, r: await go('code/verify', 'POST', { ticket: a.j.ticket, code: pin(sent.at(-1)) }) };
}
test('código: crea la cuenta, y desde otro dispositivo entra en la misma sin cortar nada', async (t) => {
  const sent = mailbox(t), env = mailSite(), one = await byCode(env, sent, ' Marta.Puig+rio@Example.com ');
  assert.deepEqual(one.r.j, { ok: true, como: 'nueva', name: 'marta.puig', passkey: true }); assert.match(one.go.cookie, /Max-Age=31536000;/);
  let me = (await one.go('me')).j; assert.deepEqual([me.account.name, me.account.email, me.account.devices, me.account.staff, me.areas, me.user], ['marta.puig', 'm•••@example.com', 0, false, [], null]);
  const two = await byCode(env, sent, 'marta.puig+rio@example.com'); assert.equal(two.r.j.como, 'entra'); assert.equal(count(env, 'auth_users'), 1);
  assert.equal((await one.go('me')).j.account.name, 'marta.puig', 'la primera sesión sigue');
  assert.equal((await two.go('code', 'POST', { email: 'x@example.com' })).s, 409); assert.equal((await byCode(env, sent, 'no vale')).r.s, 400);
  // Guarda la passkey y la próxima vez entra con ella.
  const dev = await device(), o = await two.go('passkey/options', 'POST', {}); assert.equal(o.j.publicKey.user.name, 'marta.puig · The River Guide'); assert.equal((await two.go('passkey/verify', 'POST', { credential: await dev.create(o.j.publicKey), label: 'Móvil' })).s, 201);
  const again = browser(env); assert.equal((await enter(again, dev)).s, 200); assert.equal((await again('me')).j.account.devices, 1);
  await one.go('logout/otros', 'POST', {}); assert.deepEqual([(await one.go('me')).j.account.devices, (await two.go('me')).j.account, (await again('me')).j.account], [1, null, null]);
  assert.ok(!/example\.com/.test(dumpOf(env)), 'el email no está en claro');
});
test('código: quitar el dispositivo corta también la sesión que guardó en él la passkey', async (t) => {
  const sent = mailbox(t), env = mailSite(), a = await byCode(env, sent, 'a@example.com'), b = await byCode(env, sent, 'a@example.com');
  for (const go of [a.go, b.go]) { const o = await go('passkey/options', 'POST', {}); await go('passkey/verify', 'POST', { credential: await (await device()).create(o.j.publicKey) }); }
  assert.equal((await a.go('passkey/options', 'POST', {})).j.code, 'full'); assert.equal((await byCode(env, sent, 'a@example.com')).r.j.passkey, false, 'sin sitio, no se ofrece');
  const d = (await a.go('devices')).j.devices.find((x) => !x.current); await a.go(`devices/${d.id}`, 'DELETE'); assert.equal((await b.go('me')).j.account, null);
});
test('código: cinco intentos, diez minutos, una vez y solo con su resguardo', async (t) => {
  const sent = mailbox(t), env = mailSite(), go = browser(env), ask = async () => { const { j } = await go('code', 'POST', { email: 'a@example.com' }); return { ticket: j.ticket, code: pin(sent.at(-1)) }; }, bad = (c) => String((Number(c) + 1) % 1e6).padStart(6, '0');
  let c = await ask(); for (let i = 1; i <= 5; i++) assert.equal((await go('code/verify', 'POST', { ...c, code: bad(c.code) })).j.code, i < 5 ? 'wrong' : 'old'); assert.equal((await go('code/verify', 'POST', c)).j.code, 'old', 'ya ni el bueno');
  c = await ask(); env.DB.sql.exec('UPDATE auth_codes SET expires = expires - 601'); assert.equal((await go('code/verify', 'POST', c)).j.code, 'old');
  c = await ask(); const other = await ask(); assert.equal((await go('code/verify', 'POST', { ticket: other.ticket, code: c.code === other.code ? bad(c.code) : c.code })).j.code, 'wrong', 'cada código, con su navegador');
  for (const x of [{}, { ticket: 'x', code: c.code }, { ticket: 'a'.repeat(43), code: c.code }]) assert.equal((await go('code/verify', 'POST', x)).s, 410);
  assert.ok(!dumpOf(env).includes(c.ticket) && !dumpOf(env).includes(`"${c.code}"`), 'en la base de datos no hay nada con lo que entrar'); assert.equal(count(env, 'auth_users'), 0);
  const all = await Promise.all([1, 2, 3].map(() => browser(env)('code/verify', 'POST', c))); assert.equal(all.filter((x) => x.s === 200).length, 1, 'a la vez, solo uno');
});
test('código: un socio invitado estrena su cuenta, sin buscar la invitación; los enlaces dejan de valer', async (t) => {
  const sent = mailbox(t), env = mailSite(), { go } = await person(env, 'owner');
  await go('socios', 'POST', { people: [eva, { ...eva, name: 'Pau Ros', email: 'pau@example.com', paid: false }] }); const p = (await go('socios')).j.people.find((x) => x.name === eva.name); await go(`socios/${p.id}/send`, 'POST', {}); const link = sent[0].code;
  const who = await browser(env)('code', 'POST', { email: 'nadie@example.com' }), soc = await browser(env)('code', 'POST', { email: 'eva@example.com' }); assert.deepEqual([who.s, Object.keys(who.j)], [soc.s, Object.keys(soc.j)], 'antes del código no se sabe quién es socio');
  const e = await byCode(env, sent, 'eva@example.com'); assert.deepEqual([e.r.j.como, e.r.j.name], ['socio', 'Eva Mar Soler']); assert.equal((await e.go('me')).j.account.email, 'e•••@example.com');
  assert.equal(count(env, "ref_honors WHERE kind = 'socio'"), 1); assert.equal((await accept(env, link)).r.s, 410);
  const n = await byCode(env, sent, 'pau@example.com'); assert.equal(n.r.j.como, 'socio', 'aunque no se le hubiera enviado'); assert.equal(count(env, 'ref_honors'), 1, 'sin cuota pagada, sin marca');
  assert.ok((await go('socios')).j.people.every((x) => x.state === 'accepted')); assert.equal((await byCode(env, sent, 'eva@example.com')).r.j.como, 'entra');
  // Aceptó por WhatsApp: el email de la lista no está comprobado y no abre su cuenta.
  await go('socios', 'POST', { people: [{ ...eva, name: 'Noa', email: 'noa@example.com' }] }); const q = (await go('socios')).j.people.find((x) => x.name === 'Noa'), wa = (await go(`socios/${q.id}/link`, 'POST', {})).j.text.match(/#socio=([\w-]{43})/)[1];
  assert.equal((await accept(env, wa)).r.s, 201); assert.equal((await byCode(env, sent, 'noa@example.com')).r.j.code, 'taken');
});
test('código: nunca abre administración, y lo delicado pide confirmar otra vez', async (t) => {
  const sent = mailbox(t), env = mailSite(), a = await byCode(env, sent, 'a@example.com');
  env.DB.sql.exec('UPDATE auth_sessions SET verified = 5'); assert.equal((await a.go('email', 'DELETE')).j.code, 'verify'); assert.equal((await a.go('passkey/options', 'POST', {})).j.code, 'verify');
  const own = (await a.go('code/own', 'POST', {})).j; assert.equal(own.sent, 'a•••@example.com');
  assert.equal((await browser(env)('code/verify', 'POST', { ticket: own.ticket, code: pin(sent.at(-1)) })).s, 410, 'no sirve para entrar');
  const own2 = (await a.go('code/own', 'POST', {})).j; assert.equal((await a.go('code/verify', 'POST', { ticket: own2.ticket, code: pin(sent.at(-1)) })).s, 200); assert.equal((await a.go('passkey/options', 'POST', {})).s, 200);
  env.DB.sql.exec("UPDATE auth_users SET role = 'owner'"); assert.deepEqual([(await a.go('me')).j.user, (await a.go('users')).s], [null, 401], 'si pasa al equipo, su sesión por código se acaba');
  assert.equal((await byCode(env, sent, 'a@example.com')).r.j.code, 'staff');
  assert.equal((await browser(openSite())('code', 'POST', { email: 'a@example.com' })).s, 503);
  const shut = { ...mailSite(), ACCOUNTS: '' }; assert.equal((await byCode(shut, sent, 'n@example.com')).r.j.code, 'closed');
});
test('código: tope por dirección, y textos en seis idiomas', async (t) => {
  const sent = mailbox(t), env = mailSite(); for (let i = 0; i < CAPS.address.code; i++) assert.equal((await browser(env)('code', 'POST', { email: 'a@example.com' })).s, 200);
  assert.equal((await browser(env)('code', 'POST', { email: 'a@example.com' })).j.code, 'address'); assert.equal(sent.length, CAPS.address.code); assert.equal(count(env, 'auth_codes'), CAPS.address.code, 'sin envío no queda código');
  for (const l of ['es', 'en', 'ca', 'fr', 'it', 'pl']) { const m = compose('code', l, '', { code: '012345' }); assert.ok(m.Subject.startsWith('012345 ') && m.TextPart.includes('012345') && m.HTMLPart.includes(`lang="${l}"`)); }
});
