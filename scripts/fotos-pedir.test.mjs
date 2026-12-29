/** «¿Tienes fotos de este descenso?»: los lunes, a quien sale en descensos sin fotos. SQLite en memoria y sin red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { TIMES, askPref, askTick, askVisit, ensureAsk, setAskPref, without } from '../functions/_lib/fotos-pedir.js';
import { ensureNews, setMailPref } from '../functions/_lib/companeros-avisos.js';
import { ensureLinks } from '../functions/_lib/links.js';
import { ensureAuth } from '../functions/_lib/auth.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { schema } from '../functions/_lib/push.js';
import { compose } from '../functions/_lib/mail.js';
import { EMAIL_TABLES, indexes, seal } from '../functions/_lib/emails.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', lh = `https://lh3.googleusercontent.com/pw/${'a'.repeat(24)}`, alb = 'https://photos.app.goo.gl/a';
const people = [{ id: 'f-sergi', name: 'Sergi', owner: 1 }, { id: 'f-angel', name: 'Ángel' }, { id: 'f-eva', name: 'Eva' }];
const row = (d, r, x = {}) => ({ d, r, s: 'T', c: 'España', n: 1, cm: 1, im: lh, id: `${r.toLowerCase()}-t`, p: ['f-angel'], ...x });
const cal = [row('2026-12-13', 'Ter', { p: ['f-angel', 'f-eva'] }), row('2026-12-13', 'Segre', { f: [alb] }), row('2026-07-02', 'Esla', { im: '', id: undefined }), row('2025-07-08', 'Tajo', { im: '' }), row('2025-01-01', 'Lor', { v: 1 })];
const MON = (n = 0, h = 11) => new Date(Date.UTC(2027, 0, 4 + 7 * n, h));
async function world(t, c = cal) {
  const sql = new DatabaseSync(':memory:'), mails = [], pushes = [];
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const db = { prepare: (q) => make(q), batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } };
  const env = { DB: db, MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's', MAIL_FROM: 'info@packrafting.cat', EMAIL_SECRET: `1:${'x'.repeat(40)}`, ASSETS: { fetch: async (u) => Response.json(String(u).includes('calendar') ? c : people) } };
  await ensureAuth(db); await schema(db); await ensureLinks(db); await ensureNews(db); await ensureAsk(db); for (const q of EMAIL_TABLES) sql.exec(q);
  for (const id of ['angel', 'eva']) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id); sql.prepare("INSERT INTO account_fichas VALUES (?, ?, 'team', '')").run(id, `f-${id}`);
    sql.prepare('INSERT INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, 1)').run(id, await seal(env, `${id}@example.org`, id), (await indexes(env, `${id}@example.org`))[0]);
  }
  sql.exec("INSERT INTO subs (endpoint, uid, kinds) VALUES ('https://push.example/si', 'angel', 'companeros'), ('https://push.example/no', 'eva', 'tramos')");
  t.mock.method(globalThis, 'fetch', async (u, o) => { if (String(u).includes('mailjet')) { mails.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: 'success' }] }); } pushes.push(String(u)); return new Response('', { status: 201 }); });
  t.mock.timers.enable({ apis: ['Date'], now: +MON() });
  const tick = async (at) => { t.mock.timers.setTime(+at); while (await askTick(db, env, SITE, at)); };
  return { sql, db, env, mails, pushes, tick, to: () => mails.splice(0).map((m) => m.To[0].Email), bell: (u) => sql.prepare('SELECT m.title, m.body, m.url FROM avisos a JOIN messages m ON m.id = a.mid WHERE a.cid = ? ORDER BY a.mid').all(`u:${u}`) };
}

test('qué descensos no tienen fotos y dónde se ponen', () => {
  assert.deepEqual(without(cal, people).map((x) => [x.id, x.who, x.url]), [['2026-12-13-ter', ['f-angel', 'f-eva'], '/remanso/?salida=2026-12-13-ter&fotos=1'], ['2025-07-08-tajo', ['f-angel'], '/?t=tajo-t']], 'con álbum, visita o sin tramo, no');
});
test('una vez los lunes, por campana, push y email, y tres veces como mucho', async (t) => {
  const w = await world(t);
  for (const at of [MON(0, 5), MON(0, 22), new Date(Date.UTC(2027, 0, 5, 11))]) await w.tick(at);
  assert.equal(w.bell('angel').length, 0, 'ni de noche ni otro día');
  await w.tick(MON()); await w.tick(MON(0, 13));
  assert.deepEqual(w.bell('angel').map((x) => ({ ...x })), [{ title: '📷 ¿Tienes fotos de estos 2 descensos?', body: 'Ter, 13 de diciembre de 2026 / Tajo, 8 de julio de 2025.', url: '/remanso/?salida=2026-12-13-ter&fotos=1' }]);
  assert.equal(w.bell('eva')[0].title, '📷 ¿Tienes fotos de este descenso?'); assert.deepEqual(w.pushes, ['https://push.example/si']);
  assert.match(w.mails[0].TextPart, /Ter, 13 de diciembre de 2026\n {2}https:\/\/\S+salida=2026-12-13-ter&fotos=1/); assert.deepEqual(w.to(), ['angel@example.org', 'eva@example.org']);
  for (let n = 1; n < TIMES + 2; n++) await w.tick(MON(n));
  assert.equal(w.bell('angel').length, TIMES);
});
test('las visitas del lunes también lo lanzan, sin repetir', async (t) => {
  const w = await world(t); for (const h of [11, 11, 12, 13]) await askVisit(w.db, w.env, SITE, MON(0, h));
  assert.deepEqual([w.bell('angel').length, w.bell('eva').length], [1, 1]);
});
test('deja de preguntar en cuanto hay fotos o un álbum enviado', async (t) => {
  const w = await world(t), foto = (id, quien, ctx) => w.sql.prepare("INSERT INTO fotos VALUES (?, ?, ?, 'rev')").run(id, quien, ctx);
  w.sql.exec('CREATE TABLE fotos (id TEXT, quien TEXT, ctx TEXT, estado TEXT)'); foto('1', 'u:eva', 'descenso:2026-12-13-ter'); foto('2', 'u:eva', 'tramo:tajo-t');
  await w.tick(MON()); assert.equal(w.bell('eva').length, 0); assert.match(w.bell('angel')[0].body, /^Tajo/, 'una foto de otra persona en el tramo puede ser de otro día');
  foto('3', 'u:angel', 'tramo:tajo-t'); await w.tick(MON(1)); assert.equal(w.bell('angel').length, 1);
  w.sql.exec("DELETE FROM fotos; CREATE TABLE descents (sid TEXT, date TEXT, status TEXT, albums TEXT); INSERT INTO descents VALUES ('ter-t', '2026-12-13', 'open', '[\"x\"]')");
  await w.tick(MON(2)); assert.equal(w.bell('eva').length, 0);
});
test('el email se puede quitar aparte y borrar la cuenta lo borra todo', async (t) => {
  const w = await world(t);
  await setMailPref(w.db, 'angel', false, 'es'); assert.equal(await askPref(w.db, 'angel'), false, 'quien quitó los emails de descensos no recibe este');
  await setAskPref(w.db, 'eva', false); await w.tick(MON()); assert.deepEqual(w.to(), []); assert.equal(w.bell('eva').length, 1);
  await setAskPref(w.db, 'angel', true); await w.tick(MON(1)); assert.deepEqual(w.to(), ['angel@example.org']);
  await deleteAccount(w.db, 'angel'); for (const x of ['foto_pide', 'foto_semana', 'mail_fotos']) assert.equal(w.sql.prepare(`SELECT COUNT(*) AS n FROM ${x} WHERE uid = 'angel'`).get().n, 0, x);
});
test('el email, en los seis idiomas y con los nombres escapados', () => {
  for (const l of ['es', 'en', 'ca', 'fr', 'it', 'pl']) { const m = compose('askphotos', l, SITE, { name: 'Ana <b>', trips: [{ place: 'Río <i>', day: '2026-05-03', url: `${SITE}/x` }], prefs: `${SITE}/mi/` }); assert.ok(m.HTMLPart.includes('Ana &lt;b&gt;') && m.HTMLPart.includes('Río &lt;i&gt;'), l); assert.doesNotMatch(m.TextPart + m.HTMLPart, /undefined|\{n\}/); }
});
