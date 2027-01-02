/** Quedadas «Hoy vamos a remar». */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as api } from '../functions/api/quedadas/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { EMAIL_TABLES, indexes, seal } from '../functions/_lib/emails.js';
import { setMailPref } from '../functions/_lib/companeros-avisos.js';
import { compose } from '../functions/_lib/mail.js';
import { awardsOf, balance } from '../functions/_lib/awards.js';
import { ensureReferences } from '../functions/_lib/references.js';
import { meetTick } from '../functions/_lib/quedadas-avisos.js';
import { tidyMeets } from '../functions/_lib/quedadas.js';
import { ANYWHERE, calendarUrl, coincide, firstDay, leadOf, mapUrl, plusDays, readAnswer, readMeet, shareText, titleOf, todayIn, whatsappUrl } from '../public/js/quedadas-modelo.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', today = todayIn(), soon = plusDays(today, 3);
function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v),
    async first() { return sql.prepare(q).get(...args) ?? null; },
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; },
  });
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
/** ana y leo son socios; pau y eva solo tienen cuenta. */
async function site() {
  const S = { river: 'Ésera', section: 'Campo - Silla', region: 'Aragón', grade: 'II-III' };
  const env = { DB: d1(), ACCOUNTS: 'on', ASSETS: { fetch: async (u) => new Response(JSON.stringify(S), { status: /\/rio-[ab]\.json$/.test(u.pathname) ? 200 : 404 }) } }, cookies = {};
  await ensureAuth(env.DB); await ensureReferences(env.DB); for (const q of EMAIL_TABLES) env.DB.sql.exec(q);
  for (const id of ['ana', 'leo', 'pau', 'eva']) {
    env.DB.sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id.toUpperCase());
    env.DB.sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
  }
  for (const id of ['ana', 'leo']) env.DB.sql.prepare("INSERT INTO ref_honors (uid, kind, created) VALUES (?, 'socio', '2026-01-01')").run(id);
  const go = async (path, as, method = 'GET', body, query = '') => {
    const r = await api({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/quedadas/${path}${query}`, { method, headers: { origin: SITE, ...(as ? { cookie: cookies[as] } : {}) }, body: body && JSON.stringify(body) }) });
    return { s: r.status, j: await r.json() };
  };
  const bell = (id) => env.DB.sql.prepare('SELECT m.title FROM avisos a JOIN messages m ON m.id = a.mid WHERE a.cid = ? ORDER BY m.id').all(`u:${id}`).map((x) => x.title);
  return { env, go, bell };
}

test('exprés: con el tramo y el día basta; la de un socio sale al momento y avisa a todas las cuentas', async () => {
  const { go, bell } = await site();
  assert.equal((await go('', null, 'POST', { sid: 'rio-a', day: soon })).s, 401);
  assert.equal((await go('', 'ana', 'POST', { sid: 'nada', day: soon })).s, 400);
  const { s, j } = await go('', 'ana', 'POST', { sid: 'rio-a', day: soon, who: 'todos' });
  assert.equal(s, 201);
  assert.equal((await go('', 'ana', 'POST', { sid: 'rio-a', day: soon })).s, 409, 'repetida');
  assert.deepEqual([bell('ana').length, bell('leo').length, bell('pau').length], [0, 1, 1]);
  assert.match(bell('pau')[0], /vamos a remar el río Ésera/);
  assert.equal((await go('proximas')).j.list[0].id, j.id);
  assert.equal((await go('', 'ana', 'POST', { sid: 'rio-b', day: soon })).s, 201);
  assert.equal((await go('', 'ana', 'POST', { sid: 'rio-b', day: today })).s, 201);
  assert.equal((await go('', 'ana', 'POST', { sid: 'rio-a', day: today })).s, 429, 'como mucho tres al día');
});
test('sin cuenta no sale quién va; el punto de encuentro, solo para quien se apunta; nunca los ids', async () => {
  const { go } = await site();
  await go('', 'ana', 'POST', { sid: 'rio-a', day: soon, time: '09:30', place: 'Bar del Puente', map: 'https://maps.app.goo.gl/abc', note: 'Secreto', gear: 'Casco', who: 'todos' });
  for (const p of ['', 'proximas']) {
    const t = JSON.stringify((await go(p)).j);
    assert.match(t, /Ésera/); assert.doesNotMatch(t, /Puente|Secreto|ANA|09:30|"ana"|Casco/);
  }
  const see = async (id) => (await go('', id)).j.list[0], before = await see('pau');
  assert.deepEqual([before.place, before.map, before.hidden], ['', '', true]); assert.doesNotMatch(JSON.stringify(before), /Puente|maps\.app/);
  assert.equal((await see('ana')).place, 'Bar del Puente');
  await go(`${before.id}/ir`, 'pau', 'POST', { answer: 'maybe', ready: true });
  const m = await see('pau');
  assert.equal(m.place, 'Bar del Puente'); assert.equal(m.hidden, false);
  await go(`${before.id}/ir`, 'pau', 'DELETE'); assert.equal((await see('pau')).place, '');
  await go(`${before.id}/ir`, 'pau', 'POST', { answer: 'maybe' });
  await go(`${before.id}/fuera`, 'ana', 'POST', { who: (await see('ana')).people.find((p) => p.name === 'PAU').k }); assert.equal((await see('pau')).place, '', 'fuera'); assert.equal(m.people[0].name, 'ANA'); assert.doesNotMatch(JSON.stringify(m), /"ana"|"pau"/);
});
test('bloquear: ninguna de las dos ve lo de la otra, ni se avisan, y se puede deshacer', async () => {
  const { env, go, bell } = await site(), list = async (id) => (await go('', id)).j;
  const id = (await go('', 'ana', 'POST', { sid: 'rio-a', day: soon, who: 'todos' })).j.id;
  for (const p of ['leo', 'pau']) await go(`${id}/ir`, p, 'POST', { answer: 'yes', ready: true });
  const k = async (as, name) => (await list(as)).list[0].people.find((p) => p.name === name).k;
  assert.equal((await go('bloqueos', null, 'POST', { meet: id, who: 1 })).s, 401);
  assert.equal((await go('bloqueos', 'pau', 'POST', { meet: id, who: await k('pau', 'PAU') })).s, 409, 'a una misma no');
  assert.equal((await go('bloqueos', 'pau', 'POST', { meet: 999, who: 1 })).s, 409);
  // Entre dos que van: no se ven, y quien convoca sigue viendo a las dos.
  await go('bloqueos', 'pau', 'POST', { meet: id, who: await k('pau', 'LEO') });
  assert.deepEqual((await list('pau')).list[0].people.map((p) => p.name), ['ANA', 'PAU']);
  assert.deepEqual((await list('leo')).list[0].people.map((p) => p.name), ['ANA', 'LEO']);
  assert.equal((await list('ana')).list[0].people.length, 3);
  assert.deepEqual([(await list('pau')).blocked.map((x) => x.name), (await list('leo')).blocked], [['LEO'], []], 'a la otra persona no se le dice');
  // A quien convoca: sale de su quedada, deja de verla y no recibe la siguiente.
  await go('bloqueos', 'pau', 'POST', { meet: id, who: await k('pau', 'ANA') });
  assert.equal((await list('pau')).list.length, 0); assert.deepEqual((await list('ana')).list[0].people.map((p) => p.name), ['ANA', 'LEO']);
  assert.equal((await go(`${id}/ir`, 'pau', 'POST', { answer: 'yes', ready: true })).s, 404);
  const n = bell('pau').length, other = bell('eva').length;
  await go('', 'ana', 'POST', { sid: 'rio-b', day: soon, who: 'todos' });
  assert.deepEqual([bell('pau').length, bell('eva').length], [n, other + 1]);
  // «Tengo ganas de remar»
  const day = { start: soon, end: soon, zone: 'Aragón' };
  await go('ganas', 'ana', 'POST', day); const w = (await list('leo')).wants[0].id;
  assert.equal((await go('bloqueos', 'pau', 'POST', { want: w })).s, 409, 'pau no ve los de socios');
  await go('bloqueos', 'leo', 'POST', { want: w });
  assert.deepEqual([(await list('leo')).wants, (await go('ganas', 'leo', 'POST', day)).j.match], [[], 0]);
  assert.equal((await list('ana')).list.find((m) => m.id === id).people.length, 1);
  const mine = (await list('leo')).blocked[0].id;
  await go(`bloqueos/${mine}`, 'pau', 'DELETE'); assert.equal((await list('leo')).blocked.length, 1, 'solo lo quita quien bloqueó');
  await go(`bloqueos/${mine}`, 'leo', 'DELETE'); assert.equal((await list('leo')).list.length, 2);
  await deleteAccount(env.DB, 'pau'); assert.equal(env.DB.sql.prepare('SELECT COUNT(*) AS n FROM meet_blocks').get().n, 0);
});
test('apuntarse: socios o todos, lo que pide quien convoca, coches y material', async () => {
  const { env, go, bell } = await site(), at = (id) => go('', id).then((r) => r.j.list[0]);
  const id = (await go('', 'ana', 'POST', { sid: 'rio-a', day: soon, who: 'socios', level: 3, cars: true, lending: true })).j.id;
  assert.equal((await go(`${id}/ir`, 'pau', 'POST', { answer: 'yes', ready: true })).s, 403);
  assert.equal((await go(`${id}/ir`, 'leo', 'POST', { answer: 'yes' })).s, 400, 'falta confirmar el nivel');
  assert.equal((await go(`${id}/ir`, 'leo', 'POST', { answer: 'yes', ready: true, car: true, seats: 99, lend: 'Un neopreno M' })).s, 200);
  const leo = (await at('ana')).people.find((p) => p.name === 'LEO');
  assert.deepEqual([leo.car, leo.seats, leo.lend], [1, 8, 'Un neopreno M']);
  assert.deepEqual(bell('ana'), ['🛶 LEO se apunta']);
  assert.equal((await go(`${id}`, 'leo', 'PUT', { day: soon })).s, 403);
  assert.equal((await go(`${id}`, 'ana', 'PUT', { day: soon, who: 'todos', place: 'Playa de Campo', time: '10:00' })).s, 200);
  assert.ok(bell('leo').some((t) => /Cambia la quedada/.test(t)));
  assert.equal((await go(`${id}/ir`, 'pau', 'POST', { answer: 'maybe' })).s, 200);
  assert.equal((await go(`${id}/fuera`, 'leo', 'POST', { who: 1 })).s, 403);
  const pau = (await at('ana')).people.find((p) => p.name === 'PAU');
  assert.equal((await go(`${id}/fuera`, 'ana', 'POST', { who: pau.k })).s, 200);
  assert.equal((await go(`${id}/ir`, 'pau', 'POST', { answer: 'yes' })).s, 403, 'quien se queda fuera no vuelve a entrar');
  assert.deepEqual([(await at('pau')).people, (await at('pau')).out], [[], true]);
  assert.equal((await go(`${id}/estado`, 'leo', 'POST', { status: 'sure' })).s, 403);
  assert.equal((await go(`${id}/estado`, 'ana', 'POST', { status: 'cancelled' })).s, 200);
  assert.ok(bell('leo').some((t) => /cancelada/.test(t))); assert.ok(!bell('pau').some((t) => /cancelada/.test(t)));
  assert.equal((await go(`${id}/ir`, 'leo', 'DELETE')).s, 409);
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) AS n FROM meets').get().n, 1);
});
test('después: la asistencia da gotas una vez al día y solo si fueron dos o más', async () => {
  const { env, go, bell } = await site();
  const a = (await go('', 'ana', 'POST', { sid: 'rio-a', day: today, who: 'todos' })).j.id, b = (await go('', 'ana', 'POST', { sid: 'rio-b', day: today, who: 'todos' })).j.id;
  for (const id of [a, b]) await go(`${id}/ir`, 'pau', 'POST', { answer: 'yes' });
  const people = async (id) => { const { list, recent } = (await go('', 'ana')).j; return [...list, ...recent].find((m) => m.id === id).people; };
  const ks = async (id) => (await people(id)).map((p) => p.k);
  assert.equal((await go(`${a}/asistencia`, 'pau', 'POST', { who: [] })).s, 403);
  await go(`${a}/asistencia`, 'ana', 'POST', { who: [(await ks(a))[0]] });
  const points = async () => { const x = await awardsOf(env.DB, ['u:ana', 'u:pau']); return ['ana', 'pau'].map((u) => balance(x[`u:${u}`]).total); };
  assert.deepEqual(await points(), [0, 0], 'una sola persona no es una quedada');
  await go(`${a}/asistencia`, 'ana', 'POST', { who: await ks(a) }); await go(`${b}/asistencia`, 'ana', 'POST', { who: await ks(b) });
  assert.deepEqual(await points(), [20, 5]);
  assert.ok(bell('pau').some((t) => /Qué tal fue/.test(t)));
  assert.equal((await go('', 'pau')).j.recent.length, 2);
});
test('«Tengo ganas de remar»: solo socios, y avisa a quien coincide', async () => {
  const { go, bell } = await site(), w = { start: soon, end: plusDays(soon, 1), zone: 'Aragón' };
  assert.equal((await go('ganas', 'pau', 'POST', w)).s, 403);
  await go('ganas', 'ana', 'POST', w);
  assert.equal((await go('ganas', 'leo', 'POST', { ...w, zone: ANYWHERE })).j.match, 1);
  assert.match(bell('ana')[0], /Coincides/); assert.equal(bell('leo').length, 0);
  assert.equal((await go('', 'leo')).j.wants.length, 2); assert.equal((await go('', 'pau')).j.wants.length, 0); assert.equal((await go('')).j.wants.length, 0);
  assert.ok(!coincide({ ...w, zone: 'Galicia' }, w));
});
test('víspera, día siguiente, limpieza a los 30 días y borrado de cuenta', async () => {
  const { env, go, bell } = await site(), sql = env.DB.sql;
  const id = (await go('', 'ana', 'POST', { sid: 'rio-a', day: plusDays(today, 1), who: 'todos', place: 'Bar' })).j.id;
  await go(`${id}/ir`, 'pau', 'POST', { answer: 'yes' });
  const n = bell('pau').length, at = (day, h) => new Date(`${day}T${h}:00:00Z`);
  await meetTick(env.DB, at(today, '10')); assert.equal(bell('pau').length, n);
  await meetTick(env.DB, at(today, '18')); await meetTick(env.DB, at(today, '18')); assert.equal(bell('pau').length, n + 1, 'un solo recordatorio');
  await meetTick(env.DB, at(plusDays(today, 2), '12')); assert.ok(bell('ana').includes('¿Quién fue al río?'));
  await tidyMeets(env.DB, plusDays(today, 20)); assert.equal(sql.prepare('SELECT place FROM meets').get().place, 'Bar');
  await tidyMeets(env.DB, plusDays(today, 40)); assert.equal(sql.prepare('SELECT place FROM meets').get().place, '');
  await deleteAccount(env.DB, 'ana');
  assert.equal(sql.prepare('SELECT status FROM meets').get().status, 'cancelled');
  assert.doesNotMatch(JSON.stringify([sql.prepare('SELECT * FROM meets').all(), sql.prepare('SELECT * FROM meet_people').all()]), /"ana"/);
});
test('textos: título, WhatsApp sin punto de encuentro, calendario y mapas', () => {
  const m = { river: 'Ésera', section: 'Campo - Silla', day: '2026-12-27', time: '', place: 'Bar del Puente', level: 3, status: 'open' };
  assert.equal(titleOf(m, '2026-12-27'), 'Hoy vamos a remar el río Ésera'); assert.equal(leadOf(m, '2026-12-26'), 'Mañana vamos a remar el río');
  assert.match(leadOf(m, '2026-12-23'), /^El domingo vamos/); assert.match(leadOf(m, '2026-12-28'), /^Ayer remamos/);
  assert.equal(titleOf({ ...m, river: 'Cap de Creus', kind: 'sea' }, '2026-12-27'), 'Hoy vamos a remar en Cap de Creus'); assert.equal(titleOf({ ...m, river: 'Río Negro' }, '2026-12-27'), 'Hoy vamos a remar Río Negro');
  const t = shareText(m, '2026-12-27', 'https://x.test/q'); assert.doesNotMatch(t, /Puente/); assert.match(t, /grado III/); assert.ok(t.endsWith('https://x.test/q'));
  const both = shareText(m, '2026-12-27', 'https://x.test/q', 'https://x.test/t/esera/'); assert.ok(both.indexOf('/q') < both.indexOf('/t/esera/')); assert.equal(decodeURIComponent(whatsappUrl(both).split('text=')[1]), both); assert.doesNotMatch(whatsappUrl(both), /wa\.me/);
  assert.match(calendarUrl(m, 'u'), /dates=20261227%2F20261228/);
  assert.equal(firstDay(new Date('2026-12-27T08:00:00Z')), '2026-12-27'); assert.equal(firstDay(new Date('2026-12-27T12:00:00Z')), '2026-12-28');
  assert.ok(mapUrl('https://maps.app.goo.gl/abc')); for (const u of ['http://maps.google.com/x', 'https://evil.test/maps', 'https://google.com/url?q=x', 'javascript:alert(1)']) assert.equal(mapUrl(u), '', u);
  assert.ok(readMeet({ day: today }, today).m); assert.ok(readMeet({ day: '2020-01-01' }, today).error); assert.ok(readMeet({ day: today, time: '99:00' }, today).error);
  assert.equal(readAnswer({ answer: 'yes', car: true, seats: 3 }, { cars: 0 }).a.car, 0);
});
test('sin ser socio se propone: nadie la ve ni recibe aviso hasta que el equipo la publica', async () => {
  const { env, go, bell } = await site(), sql = env.DB.sql, state = (id) => sql.prepare('SELECT status FROM meets WHERE id = ?').get(id).status;
  const ask = (sid, more) => go('', 'pau', 'POST', { sid, day: soon, place: 'Bar del Puente', who: 'socios', ...more }), list = async (as) => (await go('', as)).j;
  const r = await ask('rio-a'), id = r.j.id;
  assert.deepEqual([r.s, r.j.pending, state(id)], [201, true, 'pending']);
  assert.equal((await ask('rio-a')).s, 409, 'repetida, también en revisión');
  for (const as of ['ana', 'eva', null]) { const j = await list(as); assert.deepEqual([j.list.length, j.pending.length], [0, 0]); }
  assert.equal((await go('proximas')).j.list.length, 0); assert.deepEqual([bell('ana').length, bell('eva').length], [0, 0]);
  const own = await list('pau'); assert.deepEqual([own.me.direct, own.pending[0].place, own.pending[0].who], [false, 'Bar del Puente', 'todos']);
  // Nadie más la toca, ni se apunta, ni da gotas.
  assert.equal((await go(`${id}/ir`, 'eva', 'POST', { answer: 'yes' })).s, 404);
  assert.equal((await go(`${id}/revision`, 'pau', 'POST', { ok: true })).s, 403); assert.equal((await go(`${id}/revision`, 'ana', 'POST', { ok: true })).s, 404);
  assert.equal((await go(`${id}/asistencia`, 'pau', 'POST', { who: [] })).s, 409);
  assert.equal((await go(`${id}/estado`, 'pau', 'POST', { status: 'sure' })).s, 409, 'no se publica sola');
  assert.equal((await go(`${id}`, 'pau', 'PUT', { day: soon, place: 'Playa', who: 'socios' })).s, 200);
  // El equipo: la ve entera, la publica y entonces avisa.
  sql.prepare("UPDATE auth_users SET role = 'owner' WHERE id = 'leo'").run(); sql.prepare("DELETE FROM ref_honors WHERE uid = 'leo'").run();
  const team = await list('leo'); assert.deepEqual([team.me.direct, team.pending[0].place, team.pending[0].mod, team.pending[0].who], [true, 'Playa', true, 'todos']);
  assert.equal((await go(`${id}/revision`, 'leo', 'POST', {})).s, 400);
  assert.equal((await go(`${id}/revision`, 'leo', 'POST', { ok: true })).s, 200); assert.equal((await go(`${id}/revision`, 'leo', 'POST', { ok: true })).s, 409);
  assert.equal(state(id), 'open'); assert.match(bell('eva')[0], /vamos a remar/); assert.ok(bell('pau').some((t) => /ya está publicada/.test(t)));
  assert.equal((await go(`${id}/ir`, 'eva', 'POST', { answer: 'yes' })).s, 200);
  // Descartada, retirada y borrado de cuenta.
  const b = (await ask('rio-b')).j.id; await go(`${b}/revision`, 'leo', 'POST', { ok: false, note: 'Ese día hay suelta.' });
  assert.equal(state(b), 'rejected'); assert.ok(bell('pau').some((t) => /No hemos publicado/.test(t))); assert.equal((await list('pau')).pending.length, 0);
  const c = (await ask('rio-b')).j.id; await go(`${c}/estado`, 'pau', 'POST', { status: 'cancelled' }); assert.equal(state(c), 'rejected'); assert.equal((await list('eva')).list.length, 1);
  assert.equal((await ask('rio-b')).s, 429, 'las descartadas también cuentan para el tope');
  const d = (await go('', 'eva', 'POST', { sid: 'rio-b', day: soon })).j.id; await deleteAccount(env.DB, 'eva'); assert.equal(state(d), 'rejected');
});
test('grupo de WhatsApp: el enlace solo lo recibe quien ha entrado, y solo lo cambia el equipo', async () => {
  const { env, go } = await site(), url = 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv';
  assert.equal((await go('grupo', null, 'PUT', { url })).s, 401); assert.equal((await go('grupo', 'ana', 'PUT', { url })).s, 403);
  env.DB.sql.prepare("UPDATE auth_users SET role = 'owner' WHERE id = 'leo'").run();
  for (const bad of ['http://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv', 'https://chat.whatsapp.com.evil.test/AbCdEfGhIjKlMnOpQrStUv', 'javascript:alert(1)']) assert.equal((await go('grupo', 'leo', 'PUT', { url: bad })).s, 400, bad);
  assert.equal((await go('', 'pau')).j.me.group, '');
  assert.equal((await go('grupo', 'leo', 'PUT', { url: `${url}?s=cl&p=a` })).j.url, url);
  assert.equal((await go('', 'pau')).j.me.group, url);
  for (const p of ['', 'proximas']) assert.doesNotMatch(JSON.stringify((await go(p)).j), /whatsapp/);
  await go('grupo', 'leo', 'PUT', { url: '' }); assert.equal((await go('', 'pau')).j.me.group, '');
});
test('añadir a alguien: quien convoca o el equipo; le llega a la campana y por email, si no lo ha quitado', async (t) => {
  const { env, go, bell } = await site(), sql = env.DB.sql, mails = [];
  Object.assign(env, { MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's', MAIL_FROM: 'info@packrafting.cat', EMAIL_SECRET: `1:${'x'.repeat(40)}` });
  t.mock.method(globalThis, 'fetch', async (u, o) => { mails.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: 'success' }] }); });
  for (const id of ['ana', 'pau', 'eva']) sql.prepare('INSERT INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, 1)').run(id, await seal(env, `${id}@example.org`, id), (await indexes(env, `${id}@example.org`))[0]);
  const id = (await go('', 'ana', 'POST', { sid: 'rio-a', day: soon, time: '10:00', who: 'socios', level: 3, place: 'Bar del Puente' })).j.id;
  const find = async (as, q) => (await go(`${id}/gente`, as, 'GET', undefined, `?q=${encodeURIComponent(q)}`)), names = (r) => r.j.list.map((p) => p.name);
  // Permisos
  assert.equal((await find(null, 'pau')).s, 401); assert.equal((await find('leo', 'pau')).s, 403);
  assert.equal((await go(`${id}/gente`, 'eva', 'POST', { k: 1, name: 'PAU' })).s, 403);
  // Búsqueda: sin ids; el nombre de la ficha, solo si es pública
  const { ensureLinks } = await import('../functions/_lib/links.js'); await ensureLinks(env.DB);
  sql.prepare("INSERT INTO companions_admin VALUES ('data', ?, '')").run(JSON.stringify({ companions: [{ id: 'f-pau', name: 'Páu Bordes', publish: true }, { id: 'f-eva', name: 'Eva Secreta', publish: false }] }));
  sql.exec("INSERT INTO account_fichas VALUES ('pau', 'f-pau', 'team', ''), ('eva', 'f-eva', 'team', '')");
  assert.deepEqual([names(await find('ana', 'p')), names(await find('ana', 'pau bor')), names(await find('ana', 'secreta')), names(await find('ana', 'ana'))], [[], ['PAU'], [], []]);
  const r = (await find('ana', 'pau')).j; assert.equal(r.list[0].ficha, 'Páu Bordes'); assert.doesNotMatch(JSON.stringify(r), /"pau"|example/);
  // Añadir: aunque sea solo para socios, ve el punto de encuentro y puede salirse
  const pau = r.list[0];
  assert.equal((await go(`${id}/gente`, 'ana', 'POST', { k: pau.k, name: 'EVA' })).s, 409, 'el nombre tiene que cuadrar');
  assert.equal((await go(`${id}/gente`, 'ana', 'POST', pau)).s, 201);
  assert.equal((await go(`${id}/gente`, 'ana', 'POST', pau)).s, 409, 'dos veces, no');
  const seen = (await go('', 'pau')).j.list[0]; assert.deepEqual([seen.me.answer, seen.place], ['yes', 'Bar del Puente']);
  assert.equal(bell('pau').at(-1), '🛶 Te han añadido a una quedada');
  assert.deepEqual(mails.map((m) => m.To[0].Email), ['pau@example.org']);
  assert.match(mails[0].TextPart, /ANA te ha añadido[\s\S]*Ésera · Campo - Silla[\s\S]*10:00\nNivel mínimo: grado III[\s\S]*\/quedadas\/\?q=/); assert.doesNotMatch(mails[0].TextPart, /Puente/);
  assert.equal((await go(`${id}/ir`, 'pau', 'POST', { answer: 'maybe' })).s, 200, 'ya está dentro: puede cambiar lo suyo');
  assert.equal((await go(`${id}/ir`, 'pau', 'DELETE')).s, 200);
  // El equipo: también avisa a quien convoca, y el email quitado no sale
  sql.prepare("UPDATE auth_users SET role = 'owner' WHERE id = 'leo'").run(); await setMailPref(env.DB, 'eva', false, 'es');
  const eva = (await find('leo', 'eva')).j.list[0]; assert.equal(eva.ficha, 'Eva Secreta');
  assert.equal((await go(`${id}/gente`, 'leo', 'POST', eva)).s, 201);
  assert.ok(bell('eva').includes('🛶 Te han añadido a una quedada')); assert.ok(bell('ana').includes('🛶 LEO ha añadido a EVA')); assert.equal(mails.length, 1);
  // A quien se ha dejado fuera solo puede volver a añadirla quien convoca
  const k = (await go('', 'ana')).j.list[0].people.find((p) => p.name === 'EVA').k; await go(`${id}/fuera`, 'ana', 'POST', { who: k });
  assert.deepEqual([names(await find('leo', 'eva')), names(await find('ana', 'eva'))], [[], ['EVA']]);
  assert.equal((await go(`${id}/gente`, 'ana', 'POST', eva)).s, 201);
  // Con un bloqueo no sale, y cancelada no admite a nadie
  await go(`${id}/ir`, 'eva', 'DELETE'); sql.exec("INSERT INTO meet_blocks (uid, other, created) VALUES ('eva', 'ana', '')");
  assert.deepEqual([names(await find('ana', 'eva')), names(await find('leo', 'eva'))], [[], []]); assert.equal((await go(`${id}/gente`, 'ana', 'POST', eva)).s, 409);
  await go(`${id}/estado`, 'ana', 'POST', { status: 'cancelled' }); assert.equal((await find('ana', 'pau')).s, 409);
});
test('el email de «te han añadido», en los seis idiomas', () => {
  for (const l of ['es', 'en', 'ca', 'fr', 'it', 'pl']) { const m = compose('meetadd', l, 'https://x.test/q', { name: '<b>Pau', prefs: 'https://x.test/mi', first: true, trips: [{ place: 'Ésera', day: '2027-01-09', time: '', who: '<i>Ana', level: 'III' }] }); assert.doesNotMatch(m.TextPart + m.HTMLPart + m.Subject, /undefined|\{[a-z]\}|<i>Ana<|<p><b>Pau/); }
});
