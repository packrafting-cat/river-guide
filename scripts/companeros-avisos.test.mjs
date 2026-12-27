/** «Te han apuntado en un descenso»: campana, push y email a quien va de compañero. Functions reales, SQLite en memoria y sin red. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as companions } from '../functions/api/companions/[[path]].js';
import { onRequest as auth } from '../functions/api/auth/[[path]].js';
import { LOR, ensureNews, newInSheet, newsTick } from '../functions/_lib/companeros-avisos.js';
import { ensureLinks } from '../functions/_lib/links.js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { schema } from '../functions/_lib/push.js';
import { compose, dayText } from '../functions/_lib/mail.js';
import { EMAIL_TABLES, indexes, seal } from '../functions/_lib/emails.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', NOON = new Date(`${new Date(Date.now() + 864e5).toISOString().slice(0, 10)}T11:00:00Z`);
async function world(t) {
  const sql = new DatabaseSync(':memory:'), mails = [], pushes = [], cookie = {};
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const db = { prepare: (q) => make(q), batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } };
  const env = { DB: db, ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's', MAIL_FROM: 'info@packrafting.cat', EMAIL_SECRET: `1:${'x'.repeat(40)}`,
    ASSETS: { fetch: async (u) => Response.json(String(u).includes('index.json') ? [{ id: 'cabriel-t1', r: 'Cabriel', s: 'Vadocañas' }] : []) } };
  await ensureAuth(db); await schema(db); await ensureLinks(db); await ensureNews(db);
  for (const q of EMAIL_TABLES) sql.exec(q);
  for (const [id, role, pref] of [['sergi', 'owner'], ['angel', 'user', 1], ['josemi', 'user', null], ['eva', 'user', 0]]) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, ?, 'active', 1, NULL)").run(id, id, role);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookie[id] = (await openSession(db, { userId: id, credentialId: `c-${id}`, role })).split(';')[0];
    sql.prepare("INSERT INTO account_fichas VALUES (?, ?, 'team', '')").run(id, `f-${id}`);
    if (role === 'user') sql.prepare('INSERT INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, 1)').run(id, await seal(env, `${id}@example.org`, id), (await indexes(env, `${id}@example.org`))[0]);
    if (pref != null) sql.prepare("INSERT INTO mail_avisos VALUES (?, ?, 'es')").run(id, pref);
  }
  const people = [['f-sergi', 'Sergi T'], ['f-angel', 'Ángel Ruiz', ['Angelillo']], ['f-josemi', 'Josemi'], ['f-eva', 'Eva Pons'], ['f-leo1', 'Leo'], ['f-leo2', 'Leo B', ['Leo']]].map(([id, name, variants = []]) => ({ id, name, variants, publish: false }));
  sql.prepare("INSERT INTO companions_admin VALUES ('data', ?, '')").run(JSON.stringify({ updated: '2026-12-20T10:00:00Z', companions: people, rows: [{ row: 2, r: 'Sil', s: 'A', d: '2026-05-01', ids: ['f-angel'] }] }));
  sql.exec("INSERT INTO subs (endpoint, uid, kinds) VALUES ('https://push.example/si', 'angel', 'tramos,companeros'), ('https://push.example/no', 'angel', 'tramos'), ('https://push.example/antes', 'josemi', NULL)");
  t.mock.method(globalThis, 'fetch', async (u, o) => { if (String(u).includes('mailjet')) { mails.push(JSON.parse(o.body).Messages[0]); return Response.json({ Messages: [{ Status: 'success' }] }); } pushes.push(String(u)); return new Response('', { status: 201 }); });
  const call = async (fn, path, as, method, body) => {
    const r = await fn({ env, params: { path: path.split('/').slice(1) }, request: new Request(`${SITE}/api/${path}`, { method, headers: { origin: SITE, 'content-type': 'application/json', ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookie[as] } : {}) }, body: body && JSON.stringify(body) }) });
    return { s: r.status, j: await r.json() };
  };
  const add = async (as, companions, extra = {}) => { assert.equal((await call(community, 'community/descent', as, 'POST', { sid: 'cabriel-t1', date: '2026-12-20', companions, cid: 'navegador-de-prueba', ...extra })).s, 200); return sql.prepare('SELECT MAX(id) AS id FROM descents').get().id; };
  const mark = (id, status) => call(community, `community/admin/descent/${id}`, 'admin', 'POST', { status });
  const bell = (uid) => sql.prepare("SELECT m.title, m.body, m.url, a.kind FROM avisos a JOIN messages m ON m.id = a.mid WHERE a.cid = ? AND a.kind = 'companeros' ORDER BY a.mid").all(`u:${uid}`);
  const tick = async (at = NOON) => { while (await newsTick(db, env, SITE, at)); };
  return { sql, db, env, mails, pushes, call, add, mark, bell, tick, people };
}

test('un descenso aprobado avisa a cada compañero por donde ha elegido, y a quien lo envía no', async (t) => {
  const w = await world(t), id = await w.add('eva', ['Eva Pons', 'angelillo', 'Josemi', 'Leo', 'Alguien sin ficha'], { credit: 'Eva' });
  await w.tick(); assert.equal(w.bell('angel').length, 0, 'sin aprobar no sale nada');
  await w.mark(id, 'ok'); w.pushes.length = 0;
  await newsTick(w.db, w.env, SITE, new Date(NOON - 12 * 36e5)); assert.equal(w.bell('angel').length, 0, 'de noche, no');
  await w.tick();
  assert.deepEqual({ ...w.bell('angel')[0] }, { title: '🛶 Te han apuntado en un descenso', body: 'Cabriel · Vadocañas, 20 de diciembre de 2026. Lo ha añadido Eva.', url: '/?t=cabriel-t1', kind: 'companeros' });
  assert.deepEqual([w.bell('josemi').length, w.bell('eva').length], [1, 0]);
  assert.deepEqual(w.pushes, ['https://push.example/si'], 'push solo donde ha elegido este tipo');
  assert.deepEqual(w.mails.map((m) => m.To[0].Email), ['angel@example.org', 'josemi@example.org'], 'encendido mientras no se quite');
  assert.doesNotMatch(w.mails[0].TextPart, /Hasta ahora/); assert.match(w.mails[1].TextPart, /Hasta ahora usábamos tu email solo para recuperar/);
  assert.match(w.mails[0].TextPart, /Cabriel · Vadocañas\. 20 de diciembre de 2026\. Lo ha añadido Eva\.[\s\S]*\/\?t=cabriel-t1[\s\S]*\/mi\/#cuenta/);
  await w.mark(id, 'open'); await w.mark(id, 'ok'); await w.tick(); assert.equal(w.bell('angel').length, 1, 'volver a aprobar no repite');
});
test('retirado antes de avisar no avisa; varios seguidos van juntos; tramo nuevo lo dice', async (t) => {
  const w = await world(t), a = await w.add(null, ['Ángel Ruiz']);
  await w.mark(a, 'ok'); await w.mark(a, 'rejected'); await w.tick(); assert.equal(w.bell('angel').length, 0);
  for (const date of ['2026-12-01', '2026-11', '']) await w.mark(await w.add(null, ['Ángel Ruiz'], { date, unknown: !date }), 'ok');
  await w.tick();
  assert.equal(w.bell('angel').length, 1); assert.equal(w.bell('angel')[0].title, '🛶 Te han apuntado en 3 descensos'); assert.equal(w.mails.length, 1);
  const n = await w.add(null, ['Ángel Ruiz'], { date: '2026-10-02' });
  w.sql.prepare('UPDATE descents SET data = ? WHERE id = ?').run(JSON.stringify({ proposal: 4 }), n); await w.mark(n, 'ok'); await w.tick();
  assert.equal(w.bell('angel')[1].title, '🛶 Te han apuntado en un tramo nuevo'); assert.match(w.mails[1].Subject, /tramo nuevo/);
});
test('hoja: solo lo nuevo, sin avisar a quien la lleva ni repetir lo aprobado en la web', async (t) => {
  const w = await world(t), sync = (rows, updated) => w.call(companions, 'companions/data', 'admin', 'POST', { updated, companions: w.people, rows });
  const base = { row: 2, r: 'Sil', s: 'A', d: '2026-05-01', ids: ['f-angel'] }, year = Number(new Date().getFullYear());
  const recent = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10), now = new Date().toISOString();
  assert.equal((await sync([{ ...base, s: 'A bis' }, { row: 3, r: 'Ara', s: 'B', d: recent, ids: ['f-sergi', 'f-angel'] }, { row: 4, r: 'Tajo', s: 'C', d: `${year + 1}-12-31`, ids: ['f-angel'] }, { row: 5, r: 'Tera', s: 'D', d: recent, ids: ['f-angel'], v: 1 }], now)).s, 200);
  await w.tick();
  assert.deepEqual([w.bell('angel').map((x) => x.body.split(',')[0]), w.bell('sergi').length, w.mails.length], [['Ara · B'], 0, 1]);
  const web = await w.add(null, ['Ángel Ruiz'], { date: recent }); await w.mark(web, 'ok'); await w.tick(); assert.equal(w.bell('angel').length, 2);
  const rest = [{ ...base, s: 'A bis' }, { row: 3, r: 'Ara', s: 'B', d: recent, ids: ['f-sergi', 'f-angel'] }];
  await sync([...rest, { row: 6, r: 'Cabriel', s: 'Vadocañas a Tete', d: recent, ids: ['f-angel'] }, { row: 7, r: 'Noce', s: 'E', d: '2019-06-01', ids: ['f-angel'] }], now); await w.tick();
  assert.match(w.bell('angel')[2].body, /^Noce · E, 1 de junio de 2019\.$/); assert.equal(w.bell('angel').length, 3); assert.equal(w.mails.length, 2, 'de uno antiguo no sale email');
});
test('hoja: la primera vez no hay nada nuevo y corregir una fecha no avisa', () => {
  const data = (...rows) => ({ updated: '2026-12-20T10:00:00Z', rows: rows.map(([r, s, d, ...ids]) => ({ r, s, d, ids })) });
  const n = (a, b) => newInSheet(a, b).map((x) => `${x.companion} ${x.r} ${x.d}`);
  assert.deepEqual(n(null, data(['Sil', 'A', '2026-05-01', 'x'])), []);
  assert.deepEqual(n(data(['Sil', 'A', '2026-05-01', 'x']), data(['Sil', 'A', '2026-05-02', 'x'])), []);
  assert.deepEqual(n(data(['Sil', 'A', '2026-05-01', 'x']), data(['Sil', 'A', '2026-05-01', 'x', 'y'], ['Sil', 'A', '2026-06-01', 'x'])), ['y Sil 2026-05-01', 'x Sil 2026-06-01']);
});
test('el email va encendido, el cambio se explica una vez y se puede quitar; borrar la cuenta lo borra todo', async (t) => {
  const w = await world(t), me = async (u) => (await w.call(auth, 'auth/me', u, 'GET')).j.account.mailCompanion;
  const go = async (date) => { w.mails.length = 0; await w.mark(await w.add(null, ['Josemi', 'Eva Pons'], { date }), 'ok'); await w.tick(); return w.mails.map((m) => [m.To[0].Email, /Hasta ahora/.test(m.HTMLPart)]); };
  assert.deepEqual([await me('josemi'), await me('eva')], [true, false]);
  assert.deepEqual(await go('2026-12-01'), [['josemi@example.org', true]], 'Eva lo había quitado');
  assert.deepEqual(await go('2026-12-02'), [['josemi@example.org', false]]);
  assert.equal((await w.call(auth, 'auth/avisos', null, 'PUT', { companion: false })).s, 401);
  await w.call(auth, 'auth/avisos', 'josemi', 'PUT', { companion: false, lang: 'es' }); assert.equal(await me('josemi'), false);
  assert.deepEqual(await go('2026-12-03'), []); assert.equal(w.bell('josemi').length, 3, 'la campana sigue');
  await deleteAccount(w.db, 'josemi'); for (const q of ['comp_news', 'mail_avisos']) assert.equal(w.sql.prepare(`SELECT COUNT(*) AS n FROM ${q} WHERE uid = 'josemi'`).get().n, 0, q);
});
test('el email en los seis idiomas, con los nombres escapados', () => {
  for (const l of ['es', 'en', 'ca', 'fr', 'it', 'pl']) {
    const m = compose('companion', l, `${SITE}/mi/`, { name: 'Ana <b>', trips: Array.from({ length: 12 }, () => ({ place: 'Río <i> · T1', day: '2026-05-03', who: 'Leo' })), prefs: `${SITE}/mi/#cuenta` });
    assert.ok(m.Subject.includes('12') && m.HTMLPart.includes('Ana &lt;b&gt;') && m.HTMLPart.includes('Río &lt;i&gt;') && m.TextPart.includes('+ 2'), l); assert.doesNotMatch(m.TextPart + m.HTMLPart, /undefined|\{[nw]\}/);
  }
  assert.deepEqual(['2026', '2026-05', '2026-05-03', ''].map((d) => dayText(d, 'es')), ['2026', 'mayo de 2026', '3 de mayo de 2026', '']);
});
test('el descenso del Lor del 27/12/2026, ya aprobado: sale una vez, a partir de las nueve', async (t) => {
  const w = await world(t), at = (h) => new Date(`2026-12-${h}:00Z`);
  await w.call(community, 'community/descents', null, 'GET'); // crea las tablas
  const put = (names) => w.sql.prepare("INSERT INTO descents (sid, date, companions, albums, data, status, created, cid) VALUES (?, ?, ?, '[]', '{}', 'ok', '', 'u:sergi')").run(LOR.sid, LOR.day, JSON.stringify(names));
  put(['Sergi T', 'Ángel Ruiz', 'Josemi']); put(['Eva Pons']);
  t.mock.timers.enable({ apis: ['Date'], now: +at('27T22:30') }); await newsTick(w.db, w.env, SITE, at('27T22:30')); assert.equal(w.bell('angel').length, 0);
  for (const h of ['28T08:01', '28T08:06', '28T12:00']) { t.mock.timers.setTime(+at(h)); await w.tick(at(h)); }
  assert.deepEqual(['angel', 'josemi', 'sergi', 'eva'].map((u) => w.bell(u).length), [1, 1, 0, 0]); assert.match(w.bell('angel')[0].body, /^Lor · .*27 de diciembre de 2026\.$/);
  assert.equal(w.mails.length, 2);
});
