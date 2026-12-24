// Mensajes destacados: qué flota, qué se da por leído y qué deja publicar la API (con SQLite en lugar de D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/mensajes/[[path]].js';
import { stamp, today } from '../functions/_lib/mensajes.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { onRequest as pushApi } from '../functions/api/push/[[path]].js';
import { notifyCommunityAccepted } from '../functions/_lib/community-notices.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { browserId, deleteAccount } from '../functions/_lib/accounts.js';
import { NETS, coverRect, netText, netUrl, tongues, xLength } from '../public/admin/mensajes/redes-modelo.js';
import { cropRect } from '../public/admin/mensajes/recorte-modelo.js';
import { begun, bodyError, closed, floated, inLang, plain, plan, readSome, rich, safeUrl } from '../public/js/mensajes-modelo.js';

const M = (id, o = {}) => ({ id, kind: 'novedad', live: true, pop: true, ...o });
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const TOKEN = 'clave-de-prueba';
function client() {
  const db = new DatabaseSync(':memory:');
  const st = (sql, a = []) => ({ bind: (...b) => st(sql, b), run: async () => db.prepare(sql).run(...a), all: async () => ({ results: db.prepare(sql).all(...a) }), first: async () => db.prepare(sql).get(...a) || null });
  const env = { DB: { prepare: (s) => st(s), batch: async (l) => { for (const x of l) await x.run(); } }, ADMIN_TOKEN: TOKEN };
  return async (path = '', method = 'GET', body, token = TOKEN) => {
    const r = await onRequest({ request: new Request(`https://x/api/mensajes/${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: body && JSON.stringify(body) }), env, params: { path: path ? path.split('/') : [] } });
    return { s: r.status, cache: r.headers.get('cache-control'), ...(await r.json()) };
  };
}
const msg = (o = {}) => ({ title: 'Hola', body: 'Texto', kind: 'novedad', mode: 'flotante', status: 'published', starts: '2026-01-01', ends: '2099-01-01', url: '', cta: '', tr: {}, ...o });

test('primera visita: un solo mensaje, y los antiguos ya cuentan como leídos', () => {
  const p = plan([M(3), M(2), M(1)], null);
  assert.equal(p.show.id, 3); assert.deepEqual(p.unread, [3]); assert.deepEqual(p.state.r, [2, 1]);
  assert.equal(plan([M(3), M(2), M(1)], p.state).show.id, 3); // sin cerrarlo, sigue saliendo
});
test('al cerrar no vuelve a flotar ninguno de los que esperaban, pero siguen sin leer en la campana', () => {
  const list = [M(5), M(4), M(3)], st = closed(list, plan(list, { r: [3], f: [] }).state, 5), p = plan(list, st);
  assert.equal(p.show, null); assert.deepEqual(p.unread, [4]);
  assert.equal(plan([M(6), ...list], st).show.id, 6); // uno nuevo sí
});
test('lo importante va primero; lo terminado y lo de solo lista no flota', () => {
  assert.equal(plan([M(2), M(1, { kind: 'importante' })], { r: [], f: [] }).show.id, 1);
  const p = plan([M(2, { live: false }), M(1, { pop: false })], { r: [], f: [] });
  assert.equal(p.show, null); assert.deepEqual(p.unread, [1]);
});
test('enlaces: solo https o páginas de la guía; idiomas: lo que falta sale en castellano', () => {
  assert.deepEqual(['/reto/', 'https://a.es/x', 'javascript:alert(1)', '//malo.es', '/\\malo.es', 'http://a.es', ''].map(safeUrl), ['/reto/', 'https://a.es/x', '', '', '', '', '']);
  const m = inLang({ title: 'Hola', body: 'Texto', cta: '', tr: { ca: { title: 'Hola!' } } }, 'ca');
  assert.deepEqual([m.title, m.body], ['Hola!', 'Texto']);
});
test('la API pública solo enseña lo publicado y ya empezado, sin datos internos', async () => {
  const go = client();
  assert.deepEqual((await go('', 'GET', null, '')).messages, []);
  await go('', 'POST', msg({ title: 'A' })); await go('', 'POST', msg({ title: 'B', status: 'draft' })); await go('', 'POST', msg({ title: 'C', starts: '2098-01-01' }));
  await go('', 'POST', msg({ title: 'D', starts: ago(40), ends: ago(30) }));
  const r = await go('', 'GET', null, '');
  assert.deepEqual(r.messages.map((m) => [m.title, m.live]), [['D', false], ['A', true]]);
  assert.deepEqual([r.cache, 'by' in r.messages[0], (await go('admin')).messages.length], ['public, max-age=300', false, 4]);
  for (const [p, m] of [['admin', 'GET'], ['', 'POST'], ['1', 'PUT'], ['1', 'DELETE']]) assert.equal((await go(p, m, m[0] === 'P' ? msg() : null, '')).s, 401);
});
test('valida, edita y borra', async () => {
  const go = client();
  for (const bad of [{ title: ' ' }, { ends: '2025-01-01' }, { starts: '2026-02-31' }, { url: 'javascript:x' }, { kind: 'constructor' }]) assert.equal((await go('', 'POST', msg(bad))).s, 400);
  const { message } = await go('', 'POST', msg({ tr: { ca: { title: 'Ei' }, xx: { title: 'no' }, en: { title: '' } } }));
  assert.deepEqual(message.tr, { ca: { title: 'Ei' } });
  assert.equal((await go(String(message.id), 'PUT', msg({ title: 'Otro' }))).message.title, 'Otro');
  assert.equal((await go(String(message.id), 'DELETE')).s, 200); assert.equal((await go(String(message.id), 'DELETE')).s, 404);
});
test('el día cambia a medianoche en España', () => assert.deepEqual([today(new Date('2026-12-23T22:59:00Z')), today(new Date('2026-12-23T23:01:00Z'))], ['2026-12-23', '2026-12-24']));
test('las correcciones solo salen en la lista, y lo de hace más de un año ya no', async () => {
  const p = plan([M(1, { kind: 'correccion', pop: false })], { r: [], f: [] });
  assert.deepEqual([p.show, p.unread], [null, []]);
  const go = client();
  assert.equal((await go('', 'POST', msg({ kind: 'correccion' }))).message.mode, 'lista');
  await go('', 'POST', msg({ title: 'Vieja', starts: '2020-01-01', ends: '2020-02-01' }));
  assert.equal((await go('', 'GET', null, '')).messages.length, 1); assert.equal((await go('admin')).messages.length, 2);
});
test('enlaces en el texto: solo los seguros; el resto se queda como texto', () => {
  const t = '🛶 [Añadir](/proponer/?descenso)\n[Mal](javascript:x) y [blog](https://a.es/b)';
  assert.deepEqual(rich(t), [{ text: '🛶 ' }, { text: 'Añadir', url: '/proponer/?descenso' }, { text: '\n[Mal](javascript:x) y ' }, { text: 'blog', url: 'https://a.es/b' }]);
  assert.equal(plain('Ve a [Participa](/participa/)!'), 'Ve a Participa!');
  assert.ok(bodyError(t)); assert.ok(bodyError('[a] (/x/)')); assert.ok(bodyError('x'.repeat(401)));
  assert.equal(bodyError(`${'x'.repeat(399)}[y](/${'z'.repeat(200)}/)`), ''); assert.equal(bodyError(undefined), '');
});
test('reactivar: vuelve a flotar una vez, también para quien ya lo cerró', () => {
  const list = [M(5), M(4)], shut = closed(list, plan(list, { r: [4], f: [] }).state, 5), again = [M(5, { rev: 1 }), M(4)];
  const p = plan(again, shut); assert.deepEqual([p.show.id, p.back, p.unread], [5, [5], [5]]);
  const after = plan(again, readSome(closed(again, p.state, 5), [])); assert.deepEqual([after.show, after.back, after.unread], [null, [], []]);
  assert.equal(plan([M(5, { rev: 2 }), M(4)], after.state).show.id, 5);
  assert.deepEqual(plan(again, plan(again, null).state).back, []); // primera visita: no cuenta como reactivado
});
test('reactivar en la API: pide permiso, solo lo que flota, y olvida lo leído en las cuentas', async () => {
  const { msgs, device } = await world(), token = TOKEN;
  await msgs('', msg({ body: 'Mira [esto](/reto/)' }), { token }); await msgs('', msg({ mode: 'lista' }), { token });
  const ana = await device('ana', 'a1');
  await msgs('leidos', { ids: [1, 2] }, { cookie: ana });
  assert.ok((await msgs('1/reactivar', {})).s >= 401); assert.ok((await msgs('1/reactivar', {}, { cookie: ana })).s >= 401);
  assert.deepEqual([(await msgs('2/reactivar', {}, { token })).s, (await msgs('9/reactivar', {}, { token })).s], [400, 404]);
  assert.equal((await msgs('1/reactivar', {}, { token })).message.rev, 1);
  assert.deepEqual((await msgs('mios', {}, { cookie: ana })).read, [2]);
  const { messages } = await msgs(''); assert.deepEqual(messages.map((m) => m.rev), [undefined, 1]);
  await msgs('1', msg({ title: 'Otro' }), { token, method: 'PUT' }); assert.equal((await msgs('')).messages[1].rev, 1); // editar no lo cambia
  assert.equal((await msgs('', msg({ body: '[x](javascript:1)' }), { token })).s, 400);
});
test('historial de flotantes: también los terminados y los leídos, sin lo que solo sale en la campana', () => {
  assert.deepEqual(floated([M(4), M(3, { pop: false }), M(2, { live: false }), M(1, { kind: 'correccion' })]).map((m) => m.id), [4, 2]);
});
test('redes: texto, idiomas, enlaces con marca y longitudes', () => {
  const m = msg({ title: '¡Feliz Navidad! 🎄', body: 'Entra y participa.\n\n🛶 [Añadir](/proponer/?descenso)', url: '/participa/#pa-elige', tr: { ca: { title: 'Bon Nadal!', body: 'Entra i participa.' }, fr: { title: 'Joyeux Noël' } } });
  assert.deepEqual(tongues(m), ['es', 'ca']); // el francés está a medias
  assert.equal(netUrl(m, 'x', 'ca'), 'https://kayak-whitewater-river-guide.packrafting.cat/ca/participa/?utm_source=x#pa-elige');
  assert.match(netUrl({ url: '/proponer/?descenso' }, 'historia'), /proponer\/\?descenso&utm_source=instagram$/); assert.equal(netUrl({ url: 'https://a.es/b' }, 'x'), 'https://a.es/b');
  const ig = netText(m, 'instagram', ['es', 'ca']); assert.match(ig, /^¡Feliz Navidad! 🎄\n\nEntra y participa\.\n\n🛶 Añadir\n\n👉 Enlace en la biografía\n\n🌍 Català\nBon Nadal!/); assert.match(ig, /#AguasBravas$/); assert.doesNotMatch(ig, /https?:|\]\(/);
  assert.match(netText(m, 'facebook'), /👉 https:\S+utm_source=facebook/); assert.equal(netText(m, 'historia'), '');
  assert.equal(xLength('Hola 👨‍👩‍👧 https://a.es/muy/larga/direccion?con=cosas'), 5 + 2 + 1 + 23);
  for (const body of ['x'.repeat(150), 'x'.repeat(390)]) assert.ok(xLength(netText({ ...m, title: 'y'.repeat(80), body }, 'x')) <= NETS.x.max);
});
test('redes: la foto llena la imagen, sigue el recorte y no se sale', () => {
  for (const [w, h] of [[2000, 1125], [900, 1600]]) for (const [a, b] of [[1080, 1350], [1080, 1920], [1200, 675]]) for (const f of [0, 0.4, 1]) for (const d of [-1, 0, 1]) for (const z of [1, 3]) {
    const c = coverRect(w, h, a, b, { x: f, y: f }, { x: d, y: d, z });
    assert.ok(Math.abs(c.sw / c.sh - a / b) < 1e-9 && c.sx >= -1e-6 && c.sy >= -1e-6 && c.sx + c.sw <= w + 1e-6 && c.sy + c.sh <= h + 1e-6);
  }
});
test('redes: se apunta dónde está publicado, no sale en público y editar no lo borra', async () => {
  const { msgs } = await world(), token = TOKEN; await msgs('', msg(), { token });
  assert.ok((await msgs('1/redes', { net: 'x', done: true })).s >= 401);
  assert.deepEqual([(await msgs('1/redes', { net: 'otra', done: true }, { token })).s, (await msgs('9/redes', { net: 'x', done: true }, { token })).s], [400, 404]);
  await msgs('1/redes', { net: 'x', done: true }, { token });
  assert.deepEqual((await msgs('1/redes', { net: 'instagram', done: true }, { token })).message.redes, { x: today(), instagram: today() });
  await msgs('1', msg({ title: 'Otro' }), { token, method: 'PUT' });
  assert.deepEqual((await msgs('1/redes', { net: 'x', done: false }, { token })).message.redes, { instagram: today() });
  assert.ok(!('redes' in (await msgs('')).messages[0]));
});
test('redes: se deja listo, se lista con su imagen, y al publicarlo o borrarlo desaparece', async () => {
  const { sql, env, msgs } = await world(), token = TOKEN; await msgs('', msg({ url: '/reto/' }), { token });
  const jpg = (n, size = 500e3) => { const b = new Uint8Array(size).fill(n); b.set([0xff, 0xd8, 0xff]); return b; };
  const raw = (path, o = {}) => onRequest({ request: new Request(`https://x/api/mensajes/${path}`, { headers: { authorization: `Bearer ${TOKEN}` }, ...o }), env, params: { path: path.split('?')[0].split('/') } });
  assert.equal((await raw('imagen', { method: 'POST', body: jpg(1) })).status, 400); // la de la web sigue en 400 KB
  const { id: img } = await (await raw('imagen?red=1', { method: 'POST', body: jpg(1) })).json(), body = { net: 'instagram', text: 'Hola\n\n#río', img, langs: ['ca', 'zz', 'ca'], words: true, move: { x: 9, y: 0, z: 2 } };
  assert.ok((await msgs('1/lista', body)).s >= 401); assert.ok((await msgs('listas', undefined)).s >= 401);
  for (const o of [{ net: 'otra' }, { text: '' }, { text: 'x'.repeat(2201) }, { langs: [] }, { img: 'f'.repeat(32) }, { net: 'x', text: 'x'.repeat(281) }]) assert.equal((await msgs('1/lista', { ...body, ...o }, { token })).s, 400, JSON.stringify(o));
  const { message } = await msgs('1/lista', body, { token }), saved = message.listas.instagram;
  assert.deepEqual([saved.text, saved.langs, saved.move], ['Hola\n\n#río', ['ca'], { x: 1, y: 0, z: 2 }]); assert.match(saved.link, /\/ca\/reto\/\?utm_source=instagram$/);
  const { ready } = await msgs('listas', undefined, { token }); assert.equal(ready.length, 1); assert.equal(ready[0].image, `https://x/api/mensajes/imagen/${img}.jpg`);
  const pic = await onRequest({ request: new Request(ready[0].image), env, params: { path: ['imagen', `${img}.jpg`] } }); assert.deepEqual([pic.status, pic.headers.get('content-type')], [200, 'image/jpeg']);
  sql.prepare("UPDATE mensajes_img SET created = '2026-01-01'").run(); await msgs('1', msg({ title: 'Otro' }), { token, method: 'PUT' });
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM mensajes_img').get().n, 1); // en uso: no se borra
  assert.ok(!JSON.stringify(await msgs('')).includes(img)); // no sale en la lista pública
  assert.ok((await msgs('1/redes', { net: 'instagram', done: true }, { token })).message.listas.instagram); assert.equal((await msgs('listas', undefined, { token })).ready.length, 0);
  await msgs('1', undefined, { token, method: 'DELETE' }); assert.deepEqual([sql.prepare('SELECT COUNT(*) AS n FROM mensajes_redes').get().n, sql.prepare('SELECT COUNT(*) AS n FROM mensajes_img').get().n], [0, 0]);
});
test('abrir una descuenta solo esa', () => {
  const list = [M(3), M(2), M(1)];
  assert.deepEqual(plan(list, readSome({ r: [], f: [] }, [2])).unread, [3, 1]);
});

// ---------------------------------------------------------------- cuentas, historial personal y push
async function world() {
  const sql = new DatabaseSync(':memory:');
  const st = (q, a = []) => ({ q, a, bind: (...b) => st(q, b), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }), all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const DB = { prepare: (q) => st(q), batch: async (l) => { for (const x of l) await x.run(); } };
  const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const env = { DB, ADMIN_TOKEN: TOKEN, OIDC_JWKS_URL: 'https://jwks.test/' }, pushed = [];
  const b64 = (x) => Buffer.from(x).toString('base64url'), jwk = { ...await crypto.subtle.exportKey('jwk', keys.publicKey), kid: 'k' };
  globalThis.fetch = async (u) => { if (String(u) === env.OIDC_JWKS_URL) return Response.json({ keys: [jwk] }); pushed.push(String(u)); return new Response(null, { status: 201 }); };
  const head = b64(JSON.stringify({ alg: 'RS256', kid: 'k' })), claims = b64(JSON.stringify({ iss: 'https://token.actions.githubusercontent.com', aud: 'river-guide-notify', repository: 'packrafting-cat/river-guide', exp: Date.now() / 1000 + 600 }));
  const oidc = `${head}.${claims}.${b64(Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${head}.${claims}`))))}`;
  await ensureAuth(DB); for (const q of EMAIL_TABLES) await DB.prepare(q).run();
  const call = (handler, base) => async (path, body, { cookie, token, origin = 'https://x', method = body ? 'POST' : 'GET' } = {}) => {
    const [p, q] = path.split('?');
    const r = await handler({ request: new Request(`https://x${base}${path}`, { method, headers: { origin, ...(cookie ? { cookie } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }), env, params: { path: p ? p.split('/') : [] } });
    return { s: r.status, ...(await r.json()), q };
  };
  const device = async (uid, dev, role = 'user') => {
    sql.prepare("INSERT OR IGNORE INTO auth_users VALUES (?, ?, ?, 'active', 1, NULL)").run(uid, uid, role);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'k', -7, 1)").run(dev, uid);
    return (await openSession(DB, { userId: uid, credentialId: dev, role })).split(';')[0];
  };
  const push = call(pushApi, '/api/push/');
  return { sql, DB, env, pushed, oidc, device, push, msgs: call(onRequest, '/api/mensajes/'), sub: (e, general = false) => push('subscribe', { subscription: { endpoint: e, keys: {} }, general }) };
}
const E = (n) => `https://push.test/${String(n).padStart(3, '0')}`;

test('con cuenta, lo leído se comparte entre dispositivos, cada uno ve lo suyo y se borra con la cuenta', async () => {
  const { sql, DB, msgs, device } = await world();
  for (const _ of [1, 2]) await msgs('', msg(), { token: TOKEN });
  const movil = await device('ana', 'a1'), pc = await device('ana', 'a2'), leo = await device('leo', 'l1');
  const read = async (cookie) => (await msgs('mios', {}, { cookie })).read;
  assert.deepEqual([(await msgs('mios', {})).account, await read(movil)], [false, []]);
  await msgs('leidos', { ids: [1, 99, 'x', 1] }, { cookie: movil }); await msgs('leidos', { ids: [2] });
  assert.deepEqual([await read(pc), await read(leo)], [[1], []]);
  await msgs('leidos', { ids: [2] }, { cookie: pc, origin: 'https://blog.packrafting.cat' }); // desde otra web no cuenta
  assert.deepEqual(await read(pc), [1]);
  await deleteAccount(DB, 'ana');
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM mensajes_leidos').get().n, 0);
});
test('tramos que sigues: a la campana siempre, por push solo si no lo has apagado, y sin repetir entre dispositivos de una cuenta', async () => {
  const { sql, DB, push, msgs, sub, device, oidc, pushed } = await world();
  for (const n of [1, 2, 3]) { await sub(E(n)); await push('follow', { endpoint: E(n), sid: 'sil', on: true }); }
  const movil = await device('ana', 'a1'), pc = await device('ana', 'a2');
  await msgs('mios', { endpoint: E(1) }, { cookie: movil }); await msgs('mios', { endpoint: E(2) }, { cookie: pc });
  await push('prefs', { endpoint: E(2), general: false, kinds: ['evento', 'xx'] });
  assert.deepEqual((await push('state', { endpoint: E(2) })).kinds, ['evento']);
  assert.deepEqual((await push('state', { endpoint: E(3) })).kinds, ['tramos', 'aportaciones']); // quien ya estaba: solo lo que aceptó
  assert.equal((await push('notify', { message: { title: 'Sil', body: 'Cambios', url: '/t/sil/' }, topic: 'sil' }, { token: oidc })).total, 3);
  assert.deepEqual(pushed.sort(), [E(1), E(3)]);
  const a = await msgs('mios', {}, { cookie: pc }), item = a.items[0];
  assert.deepEqual([a.items.length, item.kind, item.title, item.read], [1, 'tramos', 'Sil', false]);
  assert.equal((await push(`latest?endpoint=${encodeURIComponent(E(1))}`)).ref, item.id);
  await msgs('leidos', { ids: [item.id] }, { cookie: movil });
  assert.equal((await msgs('mios', {}, { cookie: pc })).items[0].read, true);
  assert.equal((await msgs('mios', { endpoint: E(3) })).items[0].read, false); // sin cuenta, el suyo aparte
  assert.deepEqual((await msgs('mios', {})).items, []);
  await push('follow', { endpoint: E(2), sid: 'sil', on: true });
  assert.deepEqual((await push('state', { endpoint: E(2) })).kinds, ['evento', 'tramos']); // seguir lo vuelve a encender
  sql.prepare("UPDATE avisos SET created = '2020-01-01'").run();
  assert.deepEqual((await msgs('mios', { endpoint: E(3) })).items, []); // a los tres meses ya no sale
  await push('unsubscribe', { endpoint: E(3) });
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM avisos WHERE cid = ?').get(`e:${E(3)}`).n, 0);
  await deleteAccount(DB, 'ana');
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM subs WHERE uid IS NOT NULL').get().n, 0);
});
test('lo que envías: queda en tu campana aunque no tengas push', async () => {
  const { DB, msgs, pushed } = await world(), cid = 'navegador-de-prueba-1';
  await notifyCommunityAccepted(DB, await browserId(cid), 'descent');
  const { items } = await msgs('mios', { cid });
  assert.deepEqual([items.length, items[0].kind, items[0].url, pushed.length], [1, 'aportaciones', '/mi/#descensos', 0]);
  await msgs('leidos', { ids: [items[0].id], cid: 'otro-navegador-cualquiera' });
  assert.equal((await msgs('mios', { cid })).items[0].read, false); // nadie marca lo de otro
});
test('el aviso de tramos nuevos queda en la campana de todos; las pruebas no', async () => {
  const { push, msgs, sub, oidc } = await world(), message = { title: 'Nuevo río: Sil', body: 'B', url: '/rios/sil/' };
  await sub(E(1), true);
  await push('notify', { message, history: false }, { token: oidc }); assert.equal((await msgs('')).messages.length, 0);
  await push('notify', { message: { ...message, tr: { pl: { title: 'Nowa rzeka: Sil', body: 'P' }, xx: { title: 'no' }, fr: {} } }, history: true }, { token: oidc });
  const [m] = (await msgs('')).messages;
  assert.deepEqual(m.tr, { pl: { title: 'Nowa rzeka: Sil', body: 'P' } }); // solo idiomas de la guía con título
  assert.deepEqual([m.kind, m.title, m.pop, m.live, (await push('latest')).ref], ['novedad', 'Nuevo río: Sil', false, true, `m${m.id}`]);
});
test('push desde administración: solo el responsable, solo a quien eligió ese tipo, por lotes y una vez', async () => {
  const { push, msgs, sub, device, pushed } = await world();
  for (let n = 1; n <= 45; n++) { await sub(E(n), true); if (n > 3) await push('prefs', { endpoint: E(n), general: true, kinds: ['evento'] }); }
  const owner = await device('jefa', 'j1', 'owner'), editor = await device('edu', 'e1', 'editor');
  const add = async (o) => (await msgs('', msg(o), { cookie: owner })).message.id, send = (id, cookie = owner) => msgs(`${id}/push`, {}, { cookie });
  const id = await add({ kind: 'evento' });
  assert.deepEqual([(await send(id, editor)).s, (await send(id, '')).s], [403, 401]);
  assert.equal((await msgs('admin', null, { cookie: owner })).audience.evento, 42);
  const seen = []; let r; do { r = await send(id); seen.push([r.sent, r.done]); } while (!r.done && r.s === 200);
  assert.deepEqual(seen, [[20, false], [40, false], [42, true]]);
  assert.equal(new Set(pushed).size, 42); assert.equal(pushed.length, 42);
  assert.equal((await send(id)).s, 409);
  assert.equal((await push(`latest?endpoint=${encodeURIComponent(E(9))}`)).ref, `m${id}`);
  const list = JSON.stringify((await msgs('admin', null, { cookie: editor })).messages);
  assert.ok(!list.includes('push.test') && list.includes('"sent":42'));
  for (const o of [{ kind: 'correccion' }, { kind: 'evento', status: 'draft' }, { kind: 'evento', starts: '2098-01-01' }, { kind: 'novedad' }]) assert.equal((await send(await add(o))).s, 400);
});
test('programado: sale a su hora con push, se puede cancelar, y un editor no cambia lo que va por push', async () => {
  const { sql, env, push, msgs, sub, device, pushed } = await world();
  assert.equal(stamp(new Date('2026-12-24T09:00:00Z')), '2026-12-24T10:00');
  assert.deepEqual(['2026-12-24T09:59', '2026-12-24T10:00'].map((t) => begun({ starts: '2026-12-24', hour: '10:00' }, t)), [false, true]);
  for (let n = 1; n <= 25; n++) { await sub(E(n), true); await push('prefs', { endpoint: E(n), general: true, kinds: ['evento'] }); }
  const owner = await device('jefa', 'j1', 'owner'), editor = await device('edu', 'e1', 'editor');
  const save = (o, cookie = owner, id) => msgs(id ? String(id) : '', msg({ kind: 'evento', starts: '2098-01-01', hour: '10:00', push: true, ...o }), { cookie, method: id ? 'PUT' : 'POST' });
  const due = async () => (await msgs('enviar', {})).pending, arrive = (id) => sql.prepare("UPDATE mensajes SET starts = '2026-01-01' WHERE id = ?").run(id);
  for (const o of [{ hour: '' }, { hour: '25:00' }, { kind: 'correccion' }, { starts: '2025-01-01', ends: '2025-02-01' }]) assert.equal((await save(o)).s, 400);
  assert.equal((await save({}, editor)).s, 403);
  const a = (await save({})).message; assert.equal(a.autopush, true);
  assert.equal((await save({ push: false }, editor, a.id)).s, 403);
  assert.deepEqual([await due(), pushed.length, (await msgs('')).messages.length], [false, 0, 0]);
  assert.equal((await save({ status: 'draft', push: false }, editor, a.id)).message.autopush, false); // cancelar sí
  arrive(a.id); assert.deepEqual([await due(), pushed.length], [false, 0]);
  const b = (await save({})).message; arrive(b.id);
  let job; await onRequest({ request: new Request('https://x/api/mensajes'), env, params: {}, waitUntil: (p) => { job = p; } }); await job; // una visita
  assert.equal(pushed.length, 20);
  assert.deepEqual([await due(), await due(), new Set(pushed).size, pushed.length], [true, false, 25, 25]);
  const c = (await save({ kind: 'funcion' })).message; arrive(c.id); // nadie lo ha marcado: no se reintenta sin fin
  assert.deepEqual([await due(), await due(), pushed.length], [true, false, 25]);
});
test('imagen: solo JPEG, la original no es pública, y se borra lo que nadie usa', async () => {
  const { sql, env } = await world(), jpg = (n) => { const b = new Uint8Array(200).fill(n); b.set([0xff, 0xd8, 0xff]); return b; };
  const req = async (path, { method = 'GET', body, token = TOKEN } = {}) => onRequest({ request: new Request(`https://x/api/mensajes/${path}`, { method, body, headers: token ? { authorization: `Bearer ${token}` } : {} }), env, params: { path: path.split('?')[0].split('/').filter(Boolean) } });
  const up = async (b, q = '') => (await req(`imagen${q}`, { method: 'POST', body: b })).json();
  assert.ok((await up(new Uint8Array(200))).error); assert.ok((await up(new Uint8Array(500e3).fill(1))).error);
  const { id: img } = await up(jpg(1)), { id: img_src } = await up(jpg(2), '?original=1'), crop = { r: '5:2', x: 0.2, y: 1, z: 1.5 };
  const save = async (o) => (await req('', { method: 'POST', body: JSON.stringify(msg({ img, img_src, crop, alt: 'Río', ...o })) })).json();
  for (const o of [{ img: img_src }, { img_src: img }, { crop: null }, { crop: { ...crop, r: 'toString' } }, { crop: { ...crop, x: 2 } }, { img: 'f'.repeat(32) }]) assert.ok((await save(o)).error, JSON.stringify(o));
  const { message } = await save({}); assert.deepEqual(message.crop, crop);
  const [m] = (await (await req('', { token: '' })).json()).messages;
  assert.deepEqual(m.img, { src: `/api/mensajes/imagen/${img}`, r: '5:2', alt: 'Río' }); assert.ok(!JSON.stringify(m).includes(img_src));
  const r = await req(`imagen/${img}`, { token: '' });
  assert.deepEqual([r.headers.get('content-type'), new Uint8Array(await r.arrayBuffer())], ['image/jpeg', jpg(1)]);
  assert.deepEqual([(await req(`imagen/${img_src}`, { token: '' })).status, (await req(`imagen/${img_src}`)).status], [401, 200]);
  await up(jpg(3)); const left = () => sql.prepare('SELECT COUNT(*) AS n FROM mensajes_img').get().n;
  sql.prepare("UPDATE mensajes_img SET created = '2026-01-01'").run();
  await save({}); assert.equal(left(), 2);
  await req(String(message.id), { method: 'DELETE' }); assert.equal(left(), 2); await req(String(message.id + 1), { method: 'DELETE' }); assert.equal(left(), 0);
});
test('recorte: el trozo tiene la forma pedida, no se sale de la foto y sigue los controles', () => {
  for (const [w, h] of [[2000, 1500], [900, 1600], [300, 300]]) for (const r of ['16:9', '5:2', '4:3']) for (const x of [0, 0.3, 1]) for (const z of [1, 2.5]) {
    const c = cropRect(w, h, { r, x, y: x, z }), [a, b] = r.split(':');
    assert.ok(Math.abs(c.sw / c.sh - a / b) < 1e-9 && c.sx >= 0 && c.sy >= 0 && c.sx + c.sw <= w + 1e-6 && c.sy + c.sh <= h + 1e-6);
  }
  assert.equal(cropRect(1600, 1600, { r: '16:9', x: 0, y: 1, z: 1 }).sy, 700);
});
