/** Invitación por email a «Juega en casa», de principio a fin con las Functions reales. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/referencias/[[path]].js';
import { ensureAuth } from '../functions/_lib/auth.js';
import { EMAIL_TABLES, seal } from '../functions/_lib/emails.js';
import { MAIL_TABLES, compose } from '../functions/_lib/mail.js';
import { ensureMembers } from '../functions/_lib/members.js';
import { schema } from '../functions/_lib/push.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; } });
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
test('se invita por email a un socio, responde sin entrar y puede quitarse', async (t) => {
  const rivers = { bergantes: 'Bergantes', 'bergantes-2': 'Bergantes', mijares: 'Mijares' };
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', MAILJET_API_KEY: 'a', MAILJET_SECRET_KEY: 'b', MAIL_FROM: 'x@y.es', EMAIL_SECRET: `1:${'s'.repeat(40)}`,
    ASSETS: { fetch: async (u) => { const id = new URL(u).pathname.split('/').pop().replace('.json', ''); return rivers[id] ? Response.json({ river: rivers[id] }) : new Response('', { status: 404 }); } } }, { sql } = env.DB;
  await ensureAuth(env.DB); for (const q of [...EMAIL_TABLES, ...MAIL_TABLES]) sql.exec(q); await ensureMembers(env.DB); await schema(env.DB);
  sql.prepare("INSERT INTO socios (id, uid, name, lang, enc, idx, created) VALUES ('s0', NULL, 'David Riu', 'ca', ?, 'x0', 1)").run(await seal(env, 'david@example.org', 's0'));
  sql.exec("INSERT INTO socios (id, uid, name, lang, enc, idx, created) VALUES ('s1', NULL, 'Eva Mar', 'es', '', 'x1', 1)");
  const mails = [], real = globalThis.fetch; let ok = true;
  globalThis.fetch = async (u, o) => { mails.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: ok ? 'success' : 'error' }] }); };
  t.after(() => { globalThis.fetch = real; });
  const go = async (path, as, method = 'GET', body) => { const r = await onRequest({ env, params: { path: path.split('/') }, request: new Request(`${SITE}/api/referencias/${path}`, { method, headers: { origin: SITE, ...(as ? { authorization: 'Bearer fixture' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) }); return { s: r.status, j: await r.json() }; };
  const ask = (o) => go('admin/invitar', true, 'POST', { name: 'David Riu', river: 'Bergantes', sids: ['bergantes', 'bergantes-2'], ...o });

  assert.equal((await go('admin/invitar', false, 'POST', {})).s, 401);
  assert.equal((await ask({ sids: ['mijares'] })).s, 400, 'tramo de otro río');
  assert.equal((await ask({ name: 'Nadie' })).s, 404); assert.equal((await ask({ name: 'Eva Mar' })).s, 409, 'sin email');
  ok = false; assert.equal((await ask()).s, 502); ok = true;
  const sent = await ask(); assert.equal(sent.s, 201); assert.ok(!JSON.stringify(sent.j).includes('@'), 'no se devuelve la dirección');
  assert.equal((await ask()).s, 409, 'una vez por río');
  const m = mails.at(-1), code = m.TextPart.match(/#i=([\w-]+)/)[1];
  assert.equal(m.To[0].Email, 'david@example.org'); assert.match(m.Subject, /Jugues a casa al riu Bergantes/);

  const link = `invitacion/${code}`, who = async (sid) => (await go(`tramo/${sid}`)).j.people;
  assert.equal((await go('invitacion/no-es-un-codigo-valido-de-verdad')).s, 404);
  assert.deepEqual((await go(link)).j, { name: 'David Riu', river: 'Bergantes', sids: ['bergantes', 'bergantes-2'], choice: null, contact: '' });
  assert.deepEqual(await who('bergantes'), [], 'sin su sí no sale');
  assert.equal((await go(link, false, 'PUT', { choice: 'yes', contact: 'a@b.es' })).s, 400); assert.equal((await go(link, false, 'PUT', { choice: 'little' })).s, 400);
  assert.equal((await go(link, false, 'PUT', { choice: 'yes', contact: '@david' })).s, 200);
  for (const s of ['bergantes', 'bergantes-2']) assert.deepEqual(await who(s), [{ name: 'David Riu', contact: 'https://www.instagram.com/david/' }]);
  assert.deepEqual(await who('mijares'), []);
  assert.equal((await go('admin/invitar', true)).j.invites[0].choice, 'yes');
  await go(link, false, 'PUT', { choice: 'no' }); assert.deepEqual(await who('bergantes'), []);
});
test('el email, en los seis idiomas y con los nombres escapados', () => {
  for (const l of ['es', 'ca', 'en', 'fr', 'it', 'pl', 'xx']) { const m = compose('home', l, `${SITE}/x`, { name: 'Ana <b>', route: 'Río <i>', live: true }); assert.ok(m.HTMLPart.includes('Ana &lt;b&gt;') && m.HTMLPart.includes('Río &lt;i&gt;'), l); assert.doesNotMatch(m.Subject + m.TextPart + m.HTMLPart, /undefined|\{[nr]\}/); }
});
