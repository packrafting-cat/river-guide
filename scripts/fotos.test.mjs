/** Fotos subidas desde la guía, con la Function real, SQLite en memoria y un Google Drive de mentira. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/fotos/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { ensureMembers } from '../functions/_lib/members.js';
import { setGoogle } from '../functions/_lib/cuentas-google.js';
import { schema } from '../functions/_lib/push.js';
import { ensureReferences } from '../functions/_lib/references.js';
import { forgetToken, fotosOnDelete } from '../functions/_lib/fotos.js';
import { CTX, fechaExif, paraVisor, reducir, siguiente } from '../public/js/fotos-modelo.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', id = (n) => `DriveFile${String(n).padStart(24, '0')}`, CID = 'navegador-de-prueba-1234';
const foto = (n = 1, x) => ({ orig: id(n * 2), web: id(n * 2 + 1), w: 4000, h: 3000, t: Date.UTC(2026, 4, 10), vis: 'si', ...x });
const app = (x) => ({ ctx: 'tramo:x', type: 'image/jpeg', size: 5e6, web: 4e5, w: 4000, h: 3000, vis: 'si', ...x });

async function sitio(t, { conectada = true } = {}) {
  forgetToken();
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const DB = { prepare: (q) => make(q), batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } };
  const env = { DB, GOOGLE_CLIENT_ID: 'cliente', GOOGLE_CLIENT_SECRET: 'secreto', EMAIL_SECRET: '1:una-frase-secreta-de-prueba-bien-larga' }, cookie = {};
  await schema(DB); await ensureAuth(DB); await ensureMembers(DB);
  for (const [u, role] of [['ana', 'user'], ['leo', 'user'], ['edu', 'editor'], ['olga', 'owner']]) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, ?, 'active', 1, NULL)").run(u, u, role);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${u}`, u);
    cookie[u] = (await openSession(DB, { userId: u, credentialId: `c-${u}`, role })).split(';')[0];
  }
  // Ana es socia con cuenta @packrafting.cat; Leo solo tiene cuenta en la guía.
  const cols = sql.prepare('PRAGMA table_info(socios)').all().filter((c) => c.notnull && c.dflt_value === null && !['id', 'name'].includes(c.name));
  sql.prepare(`INSERT INTO socios (id, name, uid, accepted${cols.map((c) => `, ${c.name}`).join('')}) VALUES ('s1', 'Ana', 'ana', 1${cols.map((c) => (/INT/.test(c.type) ? ', 1' : ", 'x'")).join('')})`).run();
  assert.ok((await setGoogle(DB, env, [{ id: 's1', google: 'ana' }])).data);
  const files = new Map(), log = [], real = globalThis.fetch; let n = 100;
  globalThis.fetch = async (u, o = {}) => {
    const url = new URL(u), m = o.method || 'GET', b = typeof o.body === 'string' ? JSON.parse(o.body) : null; log.push(`${m} ${url.pathname}`);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 'acceso', refresh_token: 'duradero', expires_in: 3600 });
    assert.equal(o.headers.authorization, 'Bearer acceso');
    if (url.pathname.endsWith('/about')) return Response.json({ user: { emailAddress: sitio.cuenta || 'app@packrafting.cat' } });
    if (url.pathname.startsWith('/upload/')) { assert.equal(o.headers.origin, SITE); const f = id(++n); files.set(f, { appProperties: b.appProperties, mimeType: o.headers['x-upload-content-type'], size: o.headers['x-upload-content-length'], publica: false }); return new Response('', { headers: { location: `https://subida/${f}` } }); }
    const [, f, perm] = url.pathname.match(/files\/([\w-]+)(\/permissions)?/) || [];
    if (!f) return Response.json({ id: id(1) });
    const x = files.get(f); if (!x) return new Response('', { status: 404 });
    if (perm) { x.publica = m === 'POST'; return m === 'POST' ? Response.json({ id: 'p' }) : new Response(null, { status: 204 }); }
    if (m === 'PATCH') { x.trashed = b.trashed; return Response.json({ id: f }); }
    return url.searchParams.get('alt') === 'media' ? new Response('jpeg') : Response.json(x);
  };
  t.after(() => { globalThis.fetch = real; sitio.cuenta = ''; });
  const go = async (path, as, method = 'GET', body, extra = {}) => {
    const [p, q] = path.split('?'), r = await onRequest({ env, params: { path: p.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/fotos/${p}${q ? `?${q}` : ''}`, { method, headers: { origin: SITE, ...(as ? { cookie: cookie[as] } : { 'x-rg-cid': CID }), ...extra }, body: method === 'GET' ? undefined : JSON.stringify({ ...body, ...(as ? {} : { cid: CID }) }) }) });
    return { s: r.status, j: await r.clone().json().catch(() => null), r };
  };
  if (conectada) assert.equal((await go('cuenta', 'olga', 'POST', { code: 'c' })).s, 200);
  const subir = async (as, x) => { const a = (await go('app', as, 'POST', app(x))).j; return { a, fin: (y) => go(`app/${a.id}`, as, 'POST', { orig: a.orig.split('/').pop(), web: a.web.split('/').pop(), ...y }) }; };
  return { sql, env, go, files, log, subir, web: (a) => files.get(a.web.split('/').pop()), orig: (a) => files.get(a.orig.split('/').pop()) };
}

test('modelo: fecha EXIF, medidas, reanudar y a qué va la foto', () => {
  const s = '2026:05:10 11:22:33\0', b = new Uint8Array(100), v = new DataView(b.buffer);
  v.setUint16(0, 0xffd8); v.setUint16(2, 0xffe1); v.setUint16(4, 90); v.setUint32(6, 0x45786966); v.setUint16(12, 0x4949); v.setUint16(14, 42, true); v.setUint32(16, 8, true);
  v.setUint16(20, 1, true); v.setUint16(22, 0x8769, true); v.setUint32(30, 26, true); v.setUint16(38, 1, true); v.setUint16(40, 0x9003, true); v.setUint32(48, 44, true);
  [...s].forEach((c, i) => { b[56 + i] = c.charCodeAt(0); });
  assert.equal(fechaExif(b), Date.UTC(2026, 4, 10, 11, 22, 33)); for (const n of [0, 3, 20, 50, 60]) assert.equal(fechaExif(b.slice(0, n)), null);
  assert.deepEqual(reducir(6000, 4000), [2560, 1707]); assert.deepEqual(reducir(800, 600), [800, 600]);
  assert.equal(siguiente('bytes=0-1023'), 1024); assert.equal(siguiente(null), 0);
  assert.ok(CTX.test('tramo:mijares-t1') && CTX.test('prueba')); assert.ok(!CTX.test('tramo:') && !CTX.test('otro:x') && !CTX.test('prueba:x'));
  assert.match(paraVisor({ src: 'https://lh3.googleusercontent.com/d/x' }).mosaic, /=w400/); assert.equal(paraVisor({ src: '/api/fotos/ver/x' }).src, '/api/fotos/ver/x');
});
test('un socio sube a su Drive: pública al momento, sin enseñar el original, y puede esconderla', async (t) => {
  const { go, log } = await sitio(t); log.length = 0;
  assert.deepEqual((await go('como', 'ana')).j, { client: 'cliente', casa: 'socio', google: 'ana@packrafting.cat', app: true, socio: false, cuenta: true });
  const r = await go('socio', 'ana', 'POST', { ctx: 'tramo:x', fotos: [foto(1), foto(2, { vis: 'no' })] }); assert.equal(r.s, 200);
  const l = (await go('?ctx=tramo:x')).j.fotos; assert.equal(l.length, 1); assert.equal(l[0].autor, 'ana'); assert.ok(l[0].src.endsWith(foto(1).web)); assert.ok(!JSON.stringify(l).includes(foto(1).orig));
  assert.equal((await go('mias', 'ana')).j.fotos.length, 2); assert.equal((await go('mias', 'leo')).j.fotos.length, 0);
  assert.equal((await go(l[0].id, 'leo', 'PUT', { vis: 'no' })).s, 404); assert.equal((await go(l[0].id, 'leo', 'DELETE', {})).s, 404);
  assert.equal((await go(l[0].id, 'ana', 'PUT', { vis: 'no' })).s, 200); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 0);
  assert.deepEqual(log, [], 'el servidor no toca el Drive del socio');
  for (const x of [foto(1, { web: 'x' }), foto(1, { web: foto(1).orig }), foto(1, { w: 0 })]) assert.equal((await go('socio', 'ana', 'POST', { ctx: 'tramo:x', fotos: [x] })).s, 400);
  assert.equal((await go('socio', 'leo', 'POST', { ctx: 'tramo:x', fotos: [foto(3)] })).s, 403); assert.equal((await go('socio', '', 'POST', { ctx: 'tramo:x', fotos: [foto(3)] })).s, 403);
});
test('sin cuenta de socio: al Drive de la guía, se revisa y solo se comparte la copia', async (t) => {
  const { go, subir, web, orig } = await sitio(t);
  assert.equal((await go('como')).j.casa, 'app'); assert.equal((await go('como', 'leo')).j.google, '');
  const { a, fin } = await subir(''); assert.equal((await go('mias')).j.fotos.length, 0);
  assert.equal((await fin({ web: a.orig.split('/').pop() })).s, 400, 'un archivo que no es la copia no vale');
  assert.equal((await fin()).j.estado, 'rev'); assert.equal((await fin()).s, 404, 'solo una vez');
  assert.equal(web(a).publica, false); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 0);
  assert.equal((await go(`ver/${a.id}`)).s, 200); assert.equal((await go(`ver/${a.id}`, 'edu')).s, 200); assert.equal((await go(`ver/${a.id}`, 'leo')).s, 404);
  assert.equal((await go('equipo', 'leo')).s, 403); assert.equal((await go('equipo', 'edu')).j.fotos.length, 1);
  assert.equal((await go(`equipo/${a.id}`, 'edu', 'PUT', { si: true })).s, 200);
  assert.equal(web(a).publica, true); assert.equal(orig(a).publica, false); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 1);
  assert.equal((await go(a.id, '', 'DELETE', {})).s, 200); assert.ok(web(a).trashed && orig(a).trashed && !web(a).publica);
  const b = await subir('leo'); await b.fin(); await go(`equipo/${b.a.id}`, 'edu', 'PUT', { si: false }); assert.ok(web(b.a).trashed); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 0);
  const c = await subir('edu'); assert.equal((await c.fin()).j.estado, 'ok'); assert.equal((await go(`equipo/${c.a.id}`, 'edu', 'DELETE', {})).s, 200); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 0);
});
test('privadas: hace falta cuenta y, al hacerlas públicas, pasan por revisión', async (t) => {
  const { go, subir, web } = await sitio(t);
  assert.equal((await go('app', '', 'POST', app({ vis: 'no' }))).s, 401);
  const { a, fin } = await subir('leo', { vis: 'no' }); assert.equal((await fin()).j.estado, 'ok'); assert.equal(web(a).publica, false);
  assert.equal((await go(`ver/${a.id}`, 'edu')).s, 404, 'ni el equipo'); assert.equal((await go(`ver/${a.id}`, 'leo')).s, 200); assert.equal((await go('equipo', 'edu')).j.fotos.length, 0);
  assert.equal((await go(a.id, 'leo', 'PUT', { vis: 'si' })).j.estado, 'rev'); assert.equal(web(a).publica, false); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 0); assert.equal((await go('equipo', 'edu')).j.fotos.length, 1);
});
test('límites, cuenta de la guía y borrado de la cuenta', async (t) => {
  const { go, sql, env } = await sitio(t, { conectada: false });
  assert.equal((await go('como')).j.casa, ''); assert.equal((await go('app', '', 'POST', app())).s, 503);
  assert.equal((await go('cuenta', 'edu')).s, 403); sitio.cuenta = 'alguien@gmail.com'; assert.equal((await go('cuenta', 'olga', 'POST', { code: 'c' })).s, 409); sitio.cuenta = '';
  assert.equal((await go('cuenta', 'olga', 'POST', { code: 'c' })).s, 200); assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM fotos_app').all()).includes('duradero'), 'cifrado');
  sql.exec('UPDATE auth_sessions SET verified = 1'); assert.equal((await go('cuenta', 'olga', 'POST', { code: 'c' })).j.code, 'verify');
  for (const x of [{ type: 'image/svg+xml' }, { type: 'image/heic' }, { ctx: 'x' }, { w: -1 }]) assert.equal((await go('app', '', 'POST', app(x))).s, 400); assert.equal((await go('app', '', 'POST', app({ size: 1e9 }))).s, 413);
  let last; for (let i = 0; i < 61; i++) last = await go('app', '', 'POST', app(), { 'cf-connecting-ip': '192.0.2.1' }); assert.equal(last.s, 429);
  await go('socio', 'ana', 'POST', { ctx: 'rio:x', fotos: [foto(1), foto(2, { vis: 'no' })] });
  for (const q of fotosOnDelete) await env.DB.prepare(q).bind('u:ana').run();
  const l = (await go('?ctx=rio:x')).j.fotos; assert.deepEqual([l.length, l[0].autor], [1, '']);
  assert.equal((await onRequest({ env, params: { path: ['socio'] }, request: new Request(`${SITE}/api/fotos/socio`, { method: 'POST', headers: { origin: 'https://otra.web' }, body: '{}' }) })).status, 403);
});
test('un socio puede subir sin entrar en Google: va al Drive de la guía y sale al momento', async (t) => {
  const { go, subir, web, sql, env } = await sitio(t); await ensureReferences(env.DB); sql.exec("INSERT INTO ref_honors VALUES ('ana', 'socio', '2026')");
  assert.equal((await go('como', 'ana')).j.socio, true); assert.equal((await go('como', 'leo')).j.socio, false);
  const { a, fin } = await subir('ana'); assert.equal((await fin()).j.estado, 'ok'); assert.equal(web(a).publica, true); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 1);
  await go(a.id, 'ana', 'PUT', { vis: 'no' }); assert.equal(web(a).publica, false); assert.equal((await go(a.id, 'ana', 'PUT', { vis: 'si' })).j.estado, 'ok'); assert.equal(web(a).publica, true);
});
