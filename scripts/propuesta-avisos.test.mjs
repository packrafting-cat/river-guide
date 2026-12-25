/** Aviso al autor cuando se aprueba (campana, push y email si lo pidió), origen de los datos y contador del equipo. Functions reales y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as propuestas } from '../functions/api/propuestas/[[path]].js';
import { onRequest as push } from '../functions/api/push/[[path]].js';
import { onRequestGet as pendiente } from '../functions/api/pendiente.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { compose } from '../functions/_lib/mail.js';
import { EMAIL_TABLES, indexes, seal } from '../functions/_lib/emails.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', sql = new DatabaseSync(':memory:');
const make = (q, args = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; } });
const db = { prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
const env = { DB: db, ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's', MAIL_FROM: 'info@packrafting.cat', EMAIL_SECRET: `1:${'x'.repeat(40)}`, ASSETS: { fetch: async () => Response.json({ river: 'Genil', section: 'Isla' }) } };
const cookie = {};
await ensureAuth(db); for (const q of EMAIL_TABLES) sql.exec(q);
for (const [id, role] of [['ana', 'user'], ['mod', 'moderator']]) {
  sql.prepare('INSERT INTO auth_users VALUES (?, ?, ?, \'active\', 1, NULL)').run(id, id, role);
  sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
  cookie[id] = (await openSession(db, { userId: id, credentialId: `c-${id}`, role })).split(';')[0];
}
const call = async (fn, path, as, method = 'GET', body) => {
  const r = await fn({ env, waitUntil() {}, params: { path: path.split('?')[0].split('/').slice(1) }, request: new Request(`${SITE}/api/${path}`, { method, headers: { origin: SITE, ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookie[as] } : {}) }, body: body && JSON.stringify(body) }) });
  return { s: r.status, j: await r.json() };
};
const go = (path, ...x) => call(propuestas, `propuestas${path}`, ...x);
const send = async (as, extra = {}) => (await go('', as, 'POST', { fields: { river: 'Genil', section: 'Isla – Palenciana', km: '9', story: 'Un tramo largo y tranquilo, con rápidos al final del todo.' }, contact: { name: 'Ana' }, ...extra })).j;
const approve = async (id) => (await go(`/${id}/status`, 'admin', 'POST', { status: 'approved' })).j.notification;
const mails = [], pushes = [];
const mock = (t) => { mails.length = pushes.length = 0; t.mock.method(globalThis, 'fetch', async (u, o) => { if (String(u).includes('mailjet')) { mails.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: 'success' }] }); } pushes.push(String(u)); return new Response('', { status: 201 }); }); };

test('sin permiso no hay email, aunque lo haya escrito', async (t) => {
  mock(t);
  const p = await send(null, { contact: { name: 'Ana', email: 'ana@example.org' } });
  assert.deepEqual((await go(`/${p.id}`, 'admin')).j.reach, { bell: false, push: 0, mail: 'no' });
  assert.deepEqual([(await approve(p.id)).mail, mails.length], ['no', 0]);
});
test('con la dirección del formulario: un solo email, en su idioma', async (t) => {
  mock(t);
  const p = await send(null, { contact: { name: 'Ana <b>', email: 'ana@example.org' }, mail: { to: 'form', lang: 'ca' } });
  const n = await approve(p.id);
  assert.deepEqual([n.mail, n.bell, mails.length, mails[0].To[0].Email], ['sent', false, 1, 'ana@example.org']);
  assert.match(mails[0].Subject, /Hem aprovat/); assert.match(mails[0].HTMLPart, /Ana &lt;b&gt;[\s\S]*Genil · Isla/); assert.match(mails[0].TextPart, /\/proponer\//);
  assert.equal((await go(`/${p.id}`, 'admin')).j.reach.mail, 'sent');
  await go(`/${p.id}/status`, 'admin', 'POST', { status: 'imported' }); assert.equal(mails.length, 1);
});
test('con cuenta: campana, push en sus dispositivos y email solo si marcó la casilla', async (t) => {
  await call(push, 'push/key');
  sql.exec("INSERT INTO subs (endpoint, uid, kinds) VALUES ('https://push.example/ana', 'ana', 'aportaciones'), ('https://push.example/ana2', 'ana', 'tramos')");
  sql.prepare('INSERT INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, 1)').run('ana', await seal(env, 'ana@example.net', 'ana'), (await indexes(env, 'ana@example.net'))[0]);
  mock(t);
  const a = await send('ana'), b = await send('ana', { mail: { to: 'account', lang: 'es' } });
  assert.deepEqual((await go(`/${a.id}`, 'admin')).j.reach, { bell: true, push: 1, mail: 'no' });
  assert.deepEqual([(await approve(a.id)).sent, mails.length, pushes], [1, 0, ['https://push.example/ana']]);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM avisos WHERE cid = 'u:ana'").get().n, 1);
  assert.deepEqual([(await approve(b.id)).mail, mails[0].To[0].Email], ['sent', 'ana@example.net']); assert.match(mails[0].TextPart, /\/mi\/#gracias/);
  const c = await send(null, { mail: { to: 'account', lang: 'es' } }); assert.equal((await go(`/${c.id}`, 'admin')).j.reach.mail, 'no', 'sin cuenta no vale la casilla de la cuenta');
  assert.ok(!JSON.stringify((await go(`/${b.id}`, 'admin')).j).includes('ana@example.net'), 'la dirección de la cuenta no llega al panel');
});
test('si el email falla, la aprobación queda guardada', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 500 })); t.mock.method(console, 'error', () => {});
  const p = await send(null, { contact: { email: 'leo@example.org' }, mail: { to: 'form', lang: 'xx' } });
  assert.equal((await approve(p.id)).mail, 'failed'); assert.equal((await go(`/${p.id}`, 'admin')).j.status, 'approved');
});
test('origen: lo que manda el navegador, y lo que cambia el equipo', async () => {
  const p = await send(null, { origin: { km: 'gpx', river: 'equipo', nada: 'gpx' } }), read = async () => (await go(`/${p.id}`, 'admin')).j;
  let x = await read(); assert.deepEqual([x.origin.km, x.origin.river, x.origin.nada], ['gpx', 'autor', undefined]);
  await go(`/${p.id}`, 'admin', 'PUT', { fields: { ...x.fields, section: 'Otra', loop: 's' } });
  x = await read(); assert.deepEqual([x.origin.km, x.origin.section, x.origin.loop, x.fields.loop], ['gpx', 'equipo', 'equipo', 's']);
  await go(`/${p.id}?key=${p.key}`, null, 'PUT', { fields: { km: '10' }, origin: { km: 'mapa', section: 'autor' } });
  x = await read(); assert.deepEqual([x.origin.km, x.origin.section], ['mapa', 'equipo']);
  assert.equal((await go(`/${(await send(null)).id}`, 'admin')).j.origin, null);
});
test('contador del equipo: solo con sesión del equipo y solo lo de su papel', async () => {
  const ask = (as) => call(pendiente, 'pendiente', as);
  assert.deepEqual([(await ask(null)).s, (await ask('ana')).s], [401, 401]);
  sql.exec("CREATE TABLE IF NOT EXISTS buys (status TEXT, created TEXT); INSERT INTO buys (status, created) VALUES ('proposed', '2026-12-01T00:00:00Z')");
  const mod = (await ask('mod')).j, boss = (await ask('admin')).j;
  assert.ok(mod.total > 0 && mod.items.every((x) => x.url === '/admin/revision/')); assert.equal(boss.total, mod.total + 1);
  assert.deepEqual([(await call(push, 'push/admin', 'ana')).s, (await call(push, 'push/admin', 'mod')).j], [403, { devices: 0 }]);
});
test('el email de aprobación está en los seis idiomas', () => {
  for (const l of ['es', 'en', 'ca', 'fr', 'it', 'pl']) for (const edit of [false, true]) { const m = compose('approved', l, 'https://x/', { route: 'Genil', edit }); assert.ok(m.TextPart.includes('«Genil»') && !/[{}]|undefined/.test(m.TextPart + m.HTMLPart.replace(/style="[^"]*"/g, '')), l); }
});
