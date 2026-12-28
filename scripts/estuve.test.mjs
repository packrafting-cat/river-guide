/** «Yo también estuve» del Remanso: sumarse, email, recordatorio y entrevista. Functions reales, SQLite en memoria y sin red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as rio } from '../functions/api/rio/[[path]].js';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { LIMITS, remindTick, tidyAltas } from '../functions/_lib/estuve.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { ensureLinks } from '../functions/_lib/links.js';
import { schema } from '../functions/_lib/push.js';
import { linkBrowser } from '../functions/_lib/accounts.js';
import { compose } from '../functions/_lib/mail.js';
import { EMAIL_TABLES, indexes, seal } from '../functions/_lib/emails.js';
import { outings } from '../public/js/el-rio-modelo.js';
import { answersOf, questions, rank } from '../public/js/el-rio-estuve-modelo.js';

const file = async (f) => readFile(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8');
const people = JSON.parse(await file('companeros')), posts = outings(JSON.parse(await file('calendar')), people);
const post = posts.find((o) => o.sections.length > 1 && o.who.length > 1), other = posts.find((o) => o.id !== post.id && o.sections.length);
const out = people.filter((p) => !post.who.includes(p.id)), SITE = 'https://x.test', A = 'a'.repeat(20), B = 'b'.repeat(20), NOON = new Date(`${new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10)}T11:00:00Z`);

async function world(t) {
  const sql = new DatabaseSync(':memory:'), mails = [], cookie = {};
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const db = { prepare: (q) => make(q), batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } };
  const env = { DB: db, ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's', MAIL_FROM: 'info@packrafting.cat', EMAIL_SECRET: `1:${'x'.repeat(40)}`, ASSETS: { fetch: async (u) => new Response(await file(String(u.pathname || u).match(/([\w-]+)\.json/)[1])) } };
  await ensureAuth(db); await schema(db); await ensureLinks(db); for (const q of EMAIL_TABLES) sql.exec(q);
  for (const [id, name] of [['eva', 'Eva Pons'], ['nuevo', 'Palista 1234'], ['ficha', 'Otro alias']]) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, name);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookie[id] = (await openSession(db, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
  }
  sql.prepare("INSERT INTO account_fichas VALUES ('ficha', ?, 'team', '')").run(out[0].id);
  t.mock.method(globalThis, 'fetch', async (u, o) => { assert.match(String(u), /mailjet/); mails.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: 'success' }] }); });
  const run = async (fn, path, body, as, ip = '192.0.2.1') => { const r = await fn({ env, params: { path: path.split('/').slice(1) }, request: new Request(`${SITE}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { origin: SITE, 'cf-connecting-ip': ip, 'content-type': 'application/json', ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookie[as] } : {}) }, body: body && JSON.stringify(body) }) }); return { s: r.status, ...(await r.json()) }; };
  const was = (b, as, ip) => run(rio, 'rio/estuve', { id: post.id, cid: A, ...b }, as, ip), rows = () => sql.prepare('SELECT * FROM descents ORDER BY id').all().map((x) => ({ ...x, companions: JSON.parse(x.companions), data: JSON.parse(x.data) }));
  return { sql, db, env, mails, run, was, rows };
}

test('con sesión basta un toque; sin ella se pregunta quién es', async (t) => {
  const w = await world(t);
  assert.deepEqual([(await w.was({})).s, (await w.was({})).code, (await w.was({}, 'nuevo')).code], [401, 'quien', 'quien'], 'un nombre provisional no dice quién es');
  const r = await w.was({}, 'eva'); assert.deepEqual([r.s, r.name, r.how, r.mail], [200, 'Eva Pons', 'cuenta', false]);
  assert.deepEqual((await w.was({}, 'ficha')).name, out[0].name, 'manda la ficha enlazada');
  await w.was({}, 'eva'); const l = w.rows(); assert.equal(l.length, 2, 'dos toques, una fila');
  assert.deepEqual([l[0].cid, l[0].status, l[0].date, l[0].data.estuve], ['u:eva', 'open', post.d, { post: post.id, sids: post.sections.map((s) => s.id), how: 'cuenta', river: post.rivers.join(', ') }]);
});
test('sin sesión: de la lista o con su nombre, siempre a revisión', async (t) => {
  const w = await world(t);
  assert.deepEqual([(await w.was({ person: out[1].id })).how, (await w.was({ name: '  Marta   Puig ' })).name], ['lista', 'Marta Puig']);
  assert.deepEqual([(await w.was({ person: post.who[0] })).code, (await w.was({ person: 'nadie' })).s, (await w.was({ name: 'x' })).s, (await w.was({ name: 'mira https://spam.example' })).s], ['ya', 404, 400, 400]);
  assert.equal((await w.run(rio, 'rio/estuve', { id: '2020-01-01-inventada', cid: A, name: 'Ana' })).s, 404); assert.equal((await w.was({ name: 'Ana', cid: 'corto' })).s, 400);
  assert.ok(w.rows().every((x) => x.status === 'open')); assert.deepEqual((await w.run(community, 'community/descents')).descents, []);
  for (let i = 0; i < LIMITS.ipHour; i++) await w.was({ name: `Persona ${'abcdefghijklmno'[i]}` }); assert.equal((await w.was({ name: 'Una más' })).s, 429); assert.equal((await w.was({ name: 'Otra casa' }, '', '192.0.2.9')).s, 200);
});
test('al aprobarlo: todos los tramos de la salida, y el aviso lleva a ella', async (t) => {
  const w = await world(t); await w.was({ person: out[1].id }); const id = w.rows()[0].id;
  await w.run(community, `community/admin/descent/${id}`, { status: 'ok' }, 'admin');
  assert.deepEqual((await w.run(community, 'community/descents')).descents, post.sections.map((s) => ({ sid: s.id, d: post.d, p: [out[1].id], po: 0 })));
  const m = w.sql.prepare("SELECT m.title, m.url FROM avisos a JOIN messages m ON m.id = a.mid WHERE a.kind = 'aportaciones'").get(); assert.match(m.title, /Apuntado/); assert.equal(m.url, `/remanso/?salida=${post.id}`);
});
test('la entrevista completa ese descenso, solo mientras está por revisar', async (t) => {
  const w = await world(t), sid = post.sections[1].id, tell = (b) => w.run(rio, 'rio/estuve/contar', { id: post.id, cid: A, ...b });
  assert.equal((await tell({ feel: 'ok' })).code, 'cerrado'); await w.was({ name: 'Marta Puig' });
  assert.equal((await tell({ sid, feel: 'ok', portage: 'yes', portages: 1, hazards: 'Árbol cruzado', notes: 'Agua: alta', estuve: 'x' })).s, 200);
  const [x, y] = w.rows(); assert.equal(y, undefined); assert.equal(x.sid, sid); assert.deepEqual({ ...x.data, estuve: x.data.estuve.how }, { estuve: 'nombre', feel: 'ok', portage: 'yes', portages: 1, hazards: 'Árbol cruzado', notes: 'Agua: alta' });
  assert.equal((await tell({ sid: 'otro', feel: 'low' })).s, 200); assert.equal(w.rows()[0].sid, sid); assert.equal((await w.run(rio, 'rio/estuve/contar', { id: post.id, cid: B, feel: 'ok' })).code, 'cerrado', 'desde otro navegador, no');
  w.sql.exec("UPDATE descents SET status = 'ok'"); assert.equal((await tell({ feel: 'high' })).s, 409);
});
test('el email: un solo recordatorio, de día y al día siguiente; se puede borrar', async (t) => {
  const w = await world(t), mail = (cid = A, email = 'marta@example.org') => w.run(rio, 'rio/estuve/email', { cid, email, river: 'COMPRA AQUÍ', lang: 'ca' });
  assert.equal((await mail()).s, 409, 'antes hay que decir en qué salida'); await w.was({ name: 'Marta Puig' }); assert.equal((await mail(A, 'mal')).s, 400); assert.equal((await mail()).s, 200);
  assert.ok(!JSON.stringify(w.sql.prepare('SELECT * FROM rio_altas').all()).includes('marta@'), 'cifrado');
  const tick = (d) => remindTick(w.db, w.env, SITE, d); await tick(new Date()); assert.equal(w.mails.length, 0, 'el mismo día, no'); await tick(new Date(+NOON - 12 * 36e5)); assert.equal(w.mails.length, 0, 'de noche, no');
  await tick(NOON); await tick(NOON); assert.equal(w.mails.length, 1); assert.equal(w.mails[0].To[0].Email, 'marta@example.org'); assert.match(w.mails[0].TextPart, /Hola, Marta Puig:[\s\S]*#alta=[\w-]{43}[\s\S]*#baja=[\w-]{43}/);
  assert.doesNotMatch(w.mails[0].TextPart, /COMPRA/, 'el texto no lo pone el navegador');
  const token = w.mails[0].TextPart.match(/#alta=([\w-]{43})/)[1]; assert.equal((await w.run(rio, 'rio/estuve/enlace', { token })).name, 'Marta Puig'); assert.equal((await w.run(rio, 'rio/estuve/enlace', { token: 'z'.repeat(43) })).s, 410);
  await w.run(rio, 'rio/estuve/borrar', { token }); assert.equal(w.sql.prepare('SELECT COUNT(*) AS n FROM rio_altas').get().n, 0); assert.equal((await w.run(rio, 'rio/estuve/enlace', { token })).s, 410);
  await w.was({ name: 'Marta Puig', cid: B }); await mail(B); await tick(NOON); assert.equal(w.mails.length, 1, 'ni desde otro navegador se repite');
});
test('acabar la cuenta desde el email une la salida y confirma la dirección', async (t) => {
  const w = await world(t); await w.was({ name: 'Marta Puig' }); await w.run(rio, 'rio/estuve/email', { cid: A, email: 'marta@example.org' }); await remindTick(w.db, w.env, SITE, NOON);
  const token = w.mails[0].TextPart.match(/#alta=([\w-]{43})/)[1]; assert.equal((await w.run(rio, 'rio/estuve/acabar', { token })).s, 401); assert.equal((await w.run(rio, 'rio/estuve/acabar', { token }, 'nuevo')).s, 200);
  assert.equal(w.rows()[0].cid, 'u:nuevo'); assert.equal(w.sql.prepare("SELECT idx FROM auth_emails WHERE user_id = 'nuevo'").get().idx, (await indexes(w.env, 'marta@example.org'))[0]); assert.equal((await w.run(rio, 'rio/estuve/acabar', { token }, 'nuevo')).s, 410);
});
test('quien ya tiene cuenta con ese email no recibe nada, y lo caducado se borra', async (t) => {
  const w = await world(t); w.sql.prepare('INSERT INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, 1)').run('eva', await seal(w.env, 'eva@example.org', 'eva'), (await indexes(w.env, 'eva@example.org'))[0]);
  await w.was({ name: 'Eva' }); await w.run(rio, 'rio/estuve/email', { cid: A, email: 'eva@example.org' }); await remindTick(w.db, w.env, SITE, NOON); assert.equal(w.mails.length, 0);
  await w.run(rio, 'rio/estuve/email', { cid: A, email: 'otra@example.org' }); await linkBrowser(w.db, 'eva', A); assert.equal((await w.run(rio, 'rio/estuve/acabar', { cid: A }, 'eva')).s, 200); assert.equal(w.sql.prepare('SELECT COUNT(*) AS n FROM rio_altas').get().n, 0, 'al crear la cuenta, fuera');
  w.sql.prepare("INSERT INTO rio_altas (cid, name, river, enc, lang, created) VALUES ('v', 'x', 'y', 'z', 'es', ?)").run(Date.now() - LIMITS.keep - 1); await tidyAltas(w.db); assert.equal(w.sql.prepare('SELECT COUNT(*) AS n FROM rio_altas').get().n, 0);
});
test('el recordatorio está en los seis idiomas y no deja pasar HTML', () => {
  const all = ['es', 'en', 'ca', 'fr', 'it', 'pl'].map((l) => compose('alta', l, 'https://x.test/#alta=1', { name: '<b>A</b>', route: 'Lor & Navia', prefs: 'https://x.test/#baja=1' })); assert.equal(new Set(all.map((m) => m.Subject)).size, 6);
  for (const m of all) { assert.ok(!m.HTMLPart.includes('<b>A</b>')); assert.ok(m.HTMLPart.includes('Lor &amp; Navia')); assert.ok(m.TextPart.includes('#baja=1')); assert.ok(!/undefined|\{\w\}/.test(m.TextPart)); }
});
test('en la revisión, quien se ha elegido sin cuenta no se aprueba en bloque', async () => {
  const { reviewQueue } = await import('../public/js/review-checks.js'), row = (how) => ({ id: 1, sid: 's', day: '2026-12-27', date: '2026-12-28T10:00:00Z', companions: ['Ana'], albums: [], extra: { estuve: { how } } });
  const clean = (how) => reviewQueue({ community: { descents: [row(how)] }, proposals: [], outings: [], index: [{ id: 's', r: 'Lor', s: 'T' }], calendar: [] })[0].clean; assert.deepEqual([clean('cuenta'), clean('lista')], [true, false]);
});
test('en la lista, primero quien más ha remado con esa gente, y nunca quien ya sale', () => {
  const l = rank(people, posts, post); assert.ok(!l.some((p) => post.who.includes(p.id))); assert.equal(l.length, people.length - post.who.length); assert.equal(rank(people, posts, post, l.at(-1).id)[0].id, l.at(-1).id);
});
test('la entrevista: siempre hay una respuesta abierta y cada cosa va a su sitio', () => {
  assert.equal(questions(other).length + (other.sections.length > 1 ? 0 : 1), questions(post).length); for (const x of questions(other)) assert.ok(x.open || x.photos || x.id === 'tramo', x.id);
  const o = { d: '2026-12-27' }; assert.deepEqual(answersOf({}, o), {}); assert.deepEqual(answersOf({ porteo: { v: '0' }, peligro: { v: '' }, ficha: { v: '' } }, o).tell, { portage: 'no' });
  const a = answersOf({ nota: { stars: { stars: 5, ww: 4 }, text: '' }, agua: { v: 'ok' }, porteo: { own: true, text: 'En la presa' }, peligro: { v: 'Sifón', text: 'Bajo el puente' }, ficha: { v: 'El grado', text: 'Es III' } }, o, { before: { stars: 3, text: 'Precioso' } });
  assert.deepEqual(a.rate, { stars: 5, ww: 4, feel: 'ok', text: 'Precioso' }, 'no borra el comentario que ya tenía'); assert.deepEqual(a.tell, { feel: 'ok', hazards: 'Sifón. Bajo el puente', notes: 'Porteos: En la presa' });
  assert.match(a.told, /27\/12\/2026[\s\S]*Agua: en su punto[\s\S]*Sifón/); assert.match(a.fix, /No cuadra: el grado\.\nEs III/);
});
test('las fotos que sube la gente se cuentan por salida, solo las publicadas', async (t) => {
  const w = await world(t); assert.deepEqual((await w.run(rio, 'rio')).fotos, {});
  const { ensureFotos } = await import('../functions/_lib/fotos.js'); await ensureFotos(w.db); const add = w.sql.prepare("INSERT INTO fotos (id, quien, casa, w, h, ctx, vis, estado, created) VALUES (?, 'x', 'app', 1, 1, ?, ?, ?, '')");
  add.run('1', `descenso:${post.id}`, 'si', 'ok'); add.run('2', `descenso:${post.id}`, 'si', 'rev'); add.run('3', `descenso:${post.id}`, 'no', 'ok'); add.run('4', 'tramo:x', 'si', 'ok'); assert.deepEqual((await w.run(rio, 'rio')).fotos, { [post.id]: 1 });
});
