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
import { linkBrowser } from '../functions/_lib/accounts.js';
import { onRequest as comunidad } from '../functions/api/community/[[path]].js';
import { pendingWork } from '../functions/_lib/digest.js';
import { forgetToken, fotosDePropuesta, fotosOnDelete } from '../functions/_lib/fotos.js';
import { ensureLinks } from '../functions/_lib/links.js';
import { cuantas } from '../functions/_lib/fotos-descenso.js';
import { olvidar } from '../functions/_lib/google-socios.js';
import { CTX, fechaExif, idDescenso, paraVisor, reducir, siguiente } from '../public/js/fotos-modelo.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', id = (n) => `DriveFile${String(n).padStart(24, '0')}`, CID = 'navegador-de-prueba-1234';
const app = (x) => ({ ctx: 'tramo:x', type: 'image/jpeg', size: 5e6, web: 4e5, w: 4000, h: 3000, vis: 'si', ...x });

async function sitio(t, { conectada = true } = {}) {
  forgetToken(); olvidar();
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
    if (url.pathname === '/revoke') return new Response('');
    if (url.hostname === 'sts.googleapis.com') { sitio.jwt = b.subjectToken; return sitio.roto ? Response.json({ error: 'invalid_grant', error_description: 'no te conozco' }, { status: 400 }) : Response.json({ access_token: 'guia', expires_in: 3600 }); }
    if (url.hostname === 'iamcredentials.googleapis.com') { assert.equal(o.headers.authorization, 'Bearer guia'); sitio.por = JSON.parse(b.payload); return Response.json({ signedJwt: 'firmado' }); }
    if (url.hostname === 'oauth2.googleapis.com') return sitio.caducado && String(o.body).includes('refresh_token=') ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ access_token: 'acceso', refresh_token: sitio.sin ? undefined : 'duradero', expires_in: 3600 });
    assert.equal(o.headers.authorization, 'Bearer acceso');
    if (url.pathname.endsWith('/about')) return Response.json({ user: { emailAddress: sitio.cuenta || 'app@packrafting.cat' } });
    if (url.pathname.startsWith('/upload/')) { assert.equal(o.headers.origin, SITE); const f = id(++n); files.set(f, { appProperties: b.appProperties, mimeType: o.headers['x-upload-content-type'], size: o.headers['x-upload-content-length'], publica: false }); return new Response('', { headers: { location: `https://subida/${f}` } }); }
    const [, f, perm] = url.pathname.match(/files\/([\w-]+)(\/permissions)?/) || [];
    if (!f) return Response.json(m === 'GET' ? { files: [] } : { id: id(1) });
    const x = files.get(f); if (!x) return new Response('', { status: 404 });
    if (perm) { x.publica = m === 'POST'; return m === 'POST' ? Response.json({ id: 'p' }) : new Response(null, { status: 204 }); }
    if (m === 'PATCH') { x.trashed = b.trashed; return Response.json({ id: f }); }
    return url.searchParams.get('alt') === 'media' ? new Response('jpeg') : Response.json(x);
  };
  t.after(() => { globalThis.fetch = real; sitio.cuenta = ''; sitio.caducado = sitio.sin = sitio.roto = false; });
  const go = async (path, as, method = 'GET', body, extra = {}) => {
    const [p, q] = path.split('?'), r = await onRequest({ env, params: { path: p.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/fotos/${p}${q ? `?${q}` : ''}`, { method, headers: { origin: SITE, ...(as ? { cookie: cookie[as] } : { 'x-rg-cid': CID }), ...extra }, body: method === 'GET' ? undefined : JSON.stringify({ ...body, ...(as ? {} : { cid: CID }) }) }) });
    return { s: r.status, j: await r.clone().json().catch(() => null), r };
  };
  if (conectada) assert.equal((await go('cuenta', 'olga', 'POST', { code: 'c' })).s, 200);
  const subir = async (as, x) => { const a = (await go('subir', as, 'POST', app(x))).j; return { a, fin: (y) => go(`subir/${a.id}`, as, 'POST', { orig: a.orig.split('/').pop(), web: a.web.split('/').pop(), ...y }) }; };
  const club = async (as = 'ana') => { sitio.cuenta = `${as}@packrafting.cat`; const x = await go('club', as, 'POST', { code: 'c' }); sitio.cuenta = ''; return x; };
  go.cookie = cookie;
  return { club, sql, env, go, files, log, subir, web: (a) => files.get(a.web.split('/').pop()), orig: (a) => files.get(a.orig.split('/').pop()) };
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
test('un socio da el permiso una vez: sube a su Drive, sale al momento y no se le vuelve a preguntar', async (t) => {
  const { go, club, subir, web, orig, sql, log } = await sitio(t);
  assert.deepEqual((await go('como', 'ana')).j, { client: 'cliente', casa: 'socio', google: 'ana@packrafting.cat', club: false, directo: false, app: true, socio: false, cuenta: true });
  sitio.cuenta = 'otra@gmail.com'; const mal = await go('club', 'ana', 'POST', { code: 'c' }); assert.equal(mal.s, 409); assert.match(mal.j.error, /otra@gmail\.com.*ana@packrafting\.cat/); assert.ok(log.includes('POST /revoke'));
  sitio.sin = true; sitio.cuenta = 'ana@packrafting.cat'; assert.equal((await go('club', 'ana', 'POST', { code: 'c' })).j.code, 'repite'); sitio.sin = false;
  assert.equal((await club('leo')).s, 403, 'sin cuenta del club'); assert.equal((await club()).s, 200); assert.equal((await go('como', 'ana')).j.club, true);
  assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM fotos_socios').all()).includes('duradero'), 'cifrado');
  const { a, fin } = await subir('ana'); assert.equal((await fin()).j.estado, 'ok'); assert.equal(sql.prepare('SELECT casa FROM fotos').get().casa, 'socio'); assert.ok(web(a).publica && !orig(a).publica);
  const l = (await go('?ctx=tramo:x')).j.fotos; assert.equal(l.length, 1); assert.equal(l[0].autor, 'ana'); assert.ok(!JSON.stringify([l, (await go('mias', 'ana')).j]).includes(a.orig.split('/').pop()), 'el original no se enseña');
  assert.equal((await go(a.id, 'leo', 'PUT', { vis: 'no' })).s, 404); assert.equal((await go(a.id, 'leo', 'DELETE', {})).s, 404);
  assert.equal((await go(a.id, 'ana', 'PUT', { vis: 'no' })).s, 200); assert.equal(web(a).publica, false); assert.equal((await go(`ver/${a.id}`, 'ana')).s, 200); assert.equal((await go(`ver/${a.id}`, 'edu')).s, 404);
  assert.equal((await go(a.id, 'ana', 'PUT', { vis: 'si' })).j.estado, 'ok'); assert.equal((await go(`equipo/${a.id}`, 'edu', 'DELETE', {})).s, 200); assert.ok(!web(a).publica && !web(a).trashed, 'el equipo la retira, pero sigue en su Drive');
  const b = await subir('ana', { casa: 'app' }); await b.fin(); assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM fotos WHERE casa = 'app'").get().n, 1, '«Subir sin entrar»');
});
test('desconectar, permiso retirado en Google y cambio de cuenta', async (t) => {
  const { go, club, subir, sql, log } = await sitio(t); await club(); const { fin } = await subir('ana'); await fin();
  log.length = 0; assert.equal((await go('club', 'ana', 'DELETE', {})).s, 200); assert.ok(log.includes('POST /revoke')); assert.equal((await go('como', 'ana')).j.club, false); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 1, 'las fotos siguen');
  await club(); forgetToken(); sitio.caducado = true; assert.equal((await go('subir', 'ana', 'POST', app())).j.code, 'club'); assert.equal((await go('como', 'ana')).j.club, false); sitio.caducado = false;
  await club(); sql.exec("UPDATE fotos_socios SET address = 'vieja@packrafting.cat'"); assert.equal((await go('como', 'ana')).j.club, false);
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
  assert.equal((await go('subir', '', 'POST', app({ vis: 'no' }))).s, 401);
  const { a, fin } = await subir('leo', { vis: 'no' }); assert.equal((await fin()).j.estado, 'ok'); assert.equal(web(a).publica, false);
  assert.equal((await go(`ver/${a.id}`, 'edu')).s, 404, 'ni el equipo'); assert.equal((await go(`ver/${a.id}`, 'leo')).s, 200); assert.equal((await go('equipo', 'edu')).j.fotos.length, 0);
  assert.equal((await go(a.id, 'leo', 'PUT', { vis: 'si' })).j.estado, 'rev'); assert.equal(web(a).publica, false); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 0); assert.equal((await go('equipo', 'edu')).j.fotos.length, 1);
});
test('límites, cuenta de la guía y borrado de la cuenta', async (t) => {
  const { go, sql, env, club, subir } = await sitio(t, { conectada: false });
  assert.equal((await go('como')).j.casa, ''); assert.equal((await go('subir', '', 'POST', app())).s, 503);
  assert.equal((await go('cuenta', 'edu')).s, 403); sitio.cuenta = 'alguien@gmail.com'; assert.equal((await go('cuenta', 'olga', 'POST', { code: 'c' })).s, 409); sitio.cuenta = '';
  assert.equal((await go('cuenta', 'olga', 'POST', { code: 'c' })).s, 200); assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM fotos_app').all()).includes('duradero'), 'cifrado');
  sql.exec('UPDATE auth_sessions SET verified = 1'); assert.equal((await go('cuenta', 'olga', 'POST', { code: 'c' })).j.code, 'verify');
  for (const x of [{ type: 'image/svg+xml' }, { type: 'image/heic' }, { ctx: 'x' }, { w: -1 }]) assert.equal((await go('subir', '', 'POST', app(x))).s, 400); assert.equal((await go('subir', '', 'POST', app({ size: 1e9 }))).s, 413);
  let last; for (let i = 0; i < 61; i++) last = await go('subir', '', 'POST', app(), { 'cf-connecting-ip': '192.0.2.1' }); assert.equal(last.s, 429);
  await club(); for (const vis of ['si', 'no']) await (await subir('ana', { ctx: 'rio:x', vis })).fin();
  for (const q of fotosOnDelete) await env.DB.prepare(q).bind('u:ana').run();
  const l = (await go('?ctx=rio:x')).j.fotos; assert.deepEqual([l.length, l[0].autor], [1, '']);
  assert.equal((await onRequest({ env, params: { path: ['subir'] }, request: new Request(`${SITE}/api/fotos/subir`, { method: 'POST', headers: { origin: 'https://otra.web' }, body: '{}' }) })).status, 403);
});
test('un socio puede subir sin entrar en Google: va al Drive de la guía y sale al momento', async (t) => {
  const { go, subir, web, sql, env } = await sitio(t); await ensureReferences(env.DB); sql.exec("INSERT INTO ref_honors VALUES ('ana', 'socio', '2026')");
  assert.equal((await go('como', 'ana')).j.socio, true); assert.equal((await go('como', 'leo')).j.socio, false);
  const { a, fin } = await subir('ana'); assert.equal((await fin()).j.estado, 'ok'); assert.equal(web(a).publica, true); assert.equal((await go('?ctx=tramo:x')).j.fotos.length, 1);
  await go(a.id, 'ana', 'PUT', { vis: 'no' }); assert.equal(web(a).publica, false); assert.equal((await go(a.id, 'ana', 'PUT', { vis: 'si' })).j.estado, 'ok'); assert.equal(web(a).publica, true);
});
test('sin entrar en Google: la guía se identifica con su llave y actúa solo por quien ha entrado', async (t) => {
  const { go, subir, web, orig, sql } = await sitio(t), llave = (accion, as = 'olga') => go('llave', as, 'POST', { accion });
  assert.equal((await go('llave', 'edu')).s, 403); assert.equal((await go('llave', 'olga')).j.hay, false); assert.equal((await llave('activar')).s, 409, 'olga no tiene cuenta del club');
  const k = (await llave('crear')).j; assert.equal(k.activa, false); assert.ok(!('d' in k.jwks.keys[0])); assert.deepEqual((await llave('crear')).j.jwks, k.jwks, 'crear dos veces no la cambia');
  assert.ok(!/PRIVATE|"d"/.test(JSON.stringify(sql.prepare('SELECT * FROM fotos_llave').all()))); assert.equal((await go('como', 'ana')).j.club, false, 'apagada no cambia nada');
  sql.exec("UPDATE auth_users SET role = 'owner' WHERE id = 'ana'"); sitio.roto = true; const mal = await llave('activar', 'ana'); assert.equal(mal.s, 409); assert.match(mal.j.error, /identidad.*no te conozco/); assert.equal((await go('llave', 'ana')).j.activa, false); sitio.roto = false;
  assert.equal((await llave('activar', 'ana')).j.activa, true); assert.deepEqual([sitio.por.sub, sitio.por.scope], ['ana@packrafting.cat', 'https://www.googleapis.com/auth/drive.file']);
  const [h, p, s] = sitio.jwt.split('.'), key = await crypto.subtle.importKey('jwk', k.jwks.keys[0], { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, Buffer.from(s, 'base64url'), Buffer.from(`${h}.${p}`)), 'la firma vale con la llave pública');
  sql.exec("UPDATE auth_users SET role = 'user' WHERE id = 'ana'"); const c = (await go('como', 'ana')).j; assert.ok(c.club && c.directo); assert.equal((await go('como', 'leo')).j.directo, false);
  const { a, fin } = await subir('ana'); assert.equal((await fin()).j.estado, 'ok'); assert.ok(web(a).publica && !orig(a).publica); assert.equal(sql.prepare('SELECT casa FROM fotos').get().casa, 'socio');
  olvidar(); sitio.roto = true; assert.equal((await go('subir', 'ana', 'POST', app())).j.code, 'club', 'si falla, se le pide a la persona');
});
test('espacio de cada socio: cuenta lo que sigue en la guía y avisa al llenarse', async (t) => {
  const { go, club, subir, sql } = await sitio(t); await club();
  const { a, fin } = await subir('ana'); await fin(); let m = (await go('mias', 'ana')).j; assert.equal(m.uso, 5.4e6); assert.equal(m.max, 100e9);
  sql.exec('UPDATE fotos SET bytes = 99999000000'); const r = await go('subir', 'ana', 'POST', app()); assert.equal(r.s, 413); assert.equal(r.j.code, 'lleno');
  assert.equal((await go('subir', 'ana', 'POST', app({ casa: 'app' }))).s, 200, 'el espacio de la guía no cuenta como suyo');
  await go(a.id, 'ana', 'DELETE', {}); m = (await go('mias', 'ana')).j; assert.equal(m.uso, 0); assert.equal((await go('subir', 'ana', 'POST', app())).s, 200);
});
test('el equipo ve las últimas publicadas, sin las privadas ni las de prueba', async (t) => {
  const { go, club, subir } = await sitio(t); await club();
  for (const x of [{}, { vis: 'no' }, { ctx: 'prueba' }]) await (await subir('ana', x)).fin();
  const u = (await go('equipo', 'edu')).j.ultimas; assert.equal(u.length, 1); assert.equal(u[0].ctx, 'tramo:x');
});
test('las últimas publicadas dicen de quién son: la ficha solo si es pública, y nada si se subió sin nombre', async (t) => {
  const { go, club, subir, env } = await sitio(t); await club();
  const datos = (publish) => env.DB.prepare("INSERT OR REPLACE INTO companions_admin (key, body) VALUES ('data', ?)").bind(JSON.stringify({ companions: [{ id: 'ana-x', name: 'Ana X', publish }] })).run();
  const ultimas = async () => (await go('equipo', 'edu')).j.ultimas.map((f) => [f.autor, f.cuenta, f.ficha]);
  await (await subir('ana')).fin(); assert.deepEqual(await ultimas(), [['ana', 'ana', '']], 'sin ficha');
  await env.DB.prepare("INSERT INTO account_fichas VALUES ('ana', 'ana-x', 'team', 'x')").run();
  await datos(true); assert.deepEqual(await ultimas(), [['ana', 'ana', 'ana-x']]);
  await datos(false); assert.deepEqual(await ultimas(), [['ana', 'ana', '']], 'ficha sin publicar');
  await (await subir('ana', { firma: '' })).fin(); assert.ok((await ultimas()).some((x) => x.join() === ',,'), 'sin nombre, no se dice de quién es');
});
test('fotos de una ruta propuesta: no se ven hasta que la ruta entra en la guía', async (t) => {
  const { go, club, subir, env } = await sitio(t); await club(); await (await subir('ana', { ctx: 'propuesta:12' })).fin();
  assert.equal((await go('?ctx=propuesta:12')).s, 404); assert.equal((await go('?ctx=tramo:nuevo')).j.fotos.length, 0);
  await fotosDePropuesta(env.DB, 12, 'nuevo'); assert.equal((await go('?ctx=tramo:nuevo')).j.fotos.length, 1);
});
test('lo subido sin cuenta pasa a la cuenta al unirlo, y lo pendiente sale en el resumen diario', async (t) => {
  const { go, subir, env } = await sitio(t); await (await subir('')).fin();
  assert.equal((await pendingWork(env.DB)).find((x) => x.table === 'fotos').n, 1);
  assert.equal((await go('mias', 'leo')).j.fotos.length, 0); await linkBrowser(env.DB, 'leo', CID); assert.equal((await go('mias', 'leo')).j.fotos.length, 1);
});
test('en un descenso anónimo, la foto tampoco lleva nombre', async (t) => {
  const { subir, sql, club } = await sitio(t); await club();
  for (const firma of ['', 'Ana R.', undefined]) await (await subir('ana', { firma })).fin();
  assert.deepEqual(sql.prepare('SELECT autor FROM fotos ORDER BY rowid').all().map((x) => x.autor), ['', 'Ana R.', 'ana']);
});
test('ficha de compañero: se comparte al aprobar la propuesta, y deja de estarlo al salir de la ficha', async (t) => {
  const { go, club, subir, web, sql, env } = await sitio(t); await club();
  env.ASSETS = { fetch: async () => Response.json([{ id: 'ana-r', name: 'Ana R.' }]) };
  sql.exec("CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT NOT NULL, updated TEXT NOT NULL); INSERT INTO companions_admin VALUES ('data', '{\"companions\":[{\"id\":\"ana-r\",\"publish\":true}]}', 'x')");
  const com = async (path, as, b) => { const r = await comunidad({ env, params: { path: path.split('/') }, waitUntil() {}, request: new Request(`${SITE}/api/community/${path}`, { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', cookie: go.cookie[as] }, body: JSON.stringify(b) }) }); return { s: r.status, j: await r.json() }; };
  const sube = async (as = 'ana') => { const x = await subir(as, { ctx: 'persona:ana-r' }); assert.equal((await x.fin()).j.estado, 'rev', 'también las de un socio'); return x.a; };
  const pide = (kind, fotos, as = 'ana') => com('companion-proposal', as, { id: 'ana-r', kind, fotos, permission: true });
  const lista = () => sql.prepare("SELECT id, status FROM companion_proposals ORDER BY id").all(), ficha = () => JSON.parse(sql.prepare("SELECT body FROM companions_admin WHERE key = 'photo:ana-r'").get().body);
  const [a, b, c] = [await sube(), await sube(), await sube()];
  assert.equal((await pide('add-photo', [a.id], 'leo')).s, 400, 'las de otra persona no valen'); assert.equal((await go('?ctx=persona:ana-r')).s, 404);
  assert.equal((await pide('add-photo', [a.id, b.id])).s, 200); assert.equal((await pide('avatar', [c.id])).s, 200); assert.equal(lista().length, 3);
  assert.equal((await go('equipo', 'edu')).j.fotos.length, 0, 'se revisan en comunidad'); assert.equal((await go(`ver/${a.id}`, 'edu')).s, 200); assert.equal((await go(`ver/${a.id}`, 'leo')).s, 404); assert.ok(!web(a).publica);
  const [p1, p2, p3] = lista();
  assert.equal((await com(`admin/companion/${p1.id}`, 'edu', { status: 'done' })).s, 200); assert.ok(web(a).publica); assert.equal(ficha().gallery.length, 1);
  assert.equal((await com(`admin/companion/${p2.id}`, 'edu', { status: 'rejected' })).s, 200); assert.ok(!web(b).publica && !web(b).trashed, 'descartada: sigue en su Drive');
  assert.equal((await com(`admin/companion/${p3.id}`, 'edu', { status: 'done' })).s, 200); assert.ok(web(c).publica && ficha().avatar.url.includes('/d/'));
  const d = await sube(); await pide('avatar', [d.id]); await com(`admin/companion/${lista().at(-1).id}`, 'edu', { status: 'done' }); assert.ok(web(d).publica && !web(c).publica, 'el avatar anterior deja de compartirse');
  assert.equal((await go(a.id, 'ana', 'DELETE', {})).s, 200); assert.equal(ficha().gallery.length, 0); assert.ok(ficha().avatar);
  await go(d.id, 'ana', 'DELETE', {}); assert.equal(ficha().avatar, null);
  const e = await sube(); await pide('add-photo', [e.id]); await go(e.id, 'ana', 'DELETE', {}); assert.equal(lista().at(-1).status, 'rejected');
});
test('fotos de un descenso: quien iba las publica al momento y el equipo recibe un aviso; el resto, a revisión', async (t) => {
  const { go, subir, sql, env, web } = await sitio(t); await ensureLinks(env.DB);
  const cal = [{ d: '2026-12-13', r: 'Noguera Pallaresa', id: 't1', p: ['leo-ficha'], n: 1 }, { d: '2026-12-14', r: 'Ter', id: 't2', p: ['otra'] }, { d: '2026-12-15', r: 'Ter', id: 't2', p: ['leo-ficha'], v: 1 }];
  env.ASSETS = { fetch: async (u) => Response.json(String(u).includes('calendar') ? cal : [{ id: 'jefe', name: 'Jefe', owner: true }]) };
  sql.exec("INSERT INTO subs (endpoint, admin) VALUES ('https://push.test/1', 1)");
  const avisos = () => sql.prepare("SELECT v FROM config WHERE k LIKE 'foto-aviso:%'").all().length, ctx = `descenso:${idDescenso('2026-12-13', 'Noguera Pallaresa')}`, una = async (as, x) => { const s = await subir(as, { ctx, ...x }); return [(await s.fin()).j.estado, s.a]; };
  assert.equal(ctx, 'descenso:2026-12-13-noguera-pallaresa'); assert.equal(idDescenso('2026-12', 'Ter'), '');
  assert.equal((await una('leo'))[0], 'rev', 'sin ficha enlazada no se sabe quién es'); assert.equal((await una(''))[0], 'rev'); assert.equal(avisos(), 0);
  sql.exec("INSERT INTO account_fichas VALUES ('leo', 'leo-ficha', 'team', '')");
  assert.equal((await go(`como?ctx=${ctx}`, 'leo')).j.iba, true); assert.equal((await go('como?ctx=descenso:2026-12-14-ter', 'leo')).j.iba, false); assert.equal((await go(`como?ctx=${ctx}`)).j.iba, false);
  const [st, a] = await una('leo'); assert.equal(st, 'ok'); assert.ok(web(a).publica); await una('leo'); assert.equal(avisos(), 1, 'dos fotos, un aviso');
  for (const c of ['descenso:2026-12-14-ter', 'descenso:2026-12-15-ter', 'tramo:t1']) assert.equal((await una('leo', { ctx: c }))[0], 'rev', c);
  assert.equal((await una('edu'))[0], 'ok'); assert.equal(avisos(), 1, 'lo que sube el equipo no se avisa');
  const [, p] = await una('leo', { vis: 'no', ctx: 'descenso:2026-12-14-ter' }); await go(p.id, 'leo', 'PUT', { vis: 'si' }); assert.equal(sql.prepare('SELECT estado FROM fotos WHERE id = ?').get(p.id).estado, 'rev', 'no se salta la revisión');
  assert.deepEqual(await cuantas(env.DB, 'noguera-pallaresa'), { '2026-12-13': 3 }); assert.deepEqual(await cuantas(env.DB, 'pallaresa'), {});
  delete env.ASSETS; assert.equal((await una('leo'))[0], 'rev', 'sin datos, a revisión');
});
