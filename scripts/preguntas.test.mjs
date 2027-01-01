/** Preguntar al autor de una propuesta, «Juega en casa» y «Ruta aportada por»: recorrido con las Functions reales y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as preguntas } from '../functions/api/preguntas/[[path]].js';
import { onRequest as referencias } from '../functions/api/referencias/[[path]].js';
import { onRequest as mensajes } from '../functions/api/mensajes/[[path]].js';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { ensureDescents } from '../functions/_lib/descents.js';
import { creditColumn } from '../functions/_lib/credits.js';
import { ensureMembers } from '../functions/_lib/members.js';
import { sweep } from '../functions/_lib/limpieza.js';
import { autoLink } from '../functions/_lib/links.js';
import { claim } from '../functions/_lib/autor.js';
import { hours, suggest } from '../public/admin/propuestas/preguntas-modelo.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', SID = 'genil-isla-alta-palenciana';
test('horas y preguntas sugeridas', () => {
  assert.deepEqual(['5 h', '4 h 30 min', '5:30', '90 min', '2,5 h', '2 días', ''].map(hours), [5, 4.5, 5.5, 1.5, 2.5, null, null]);
  const f = { difficulty: 'III', duration: '5 h', highlights: 'Últimos 5 km: rápidos grado III.', flowGoodMin: '20', story: 'x'.repeat(50), descent: JSON.stringify({ minutes: 360, flow: { on: 'q', v: 20 } }) };
  const q = suggest(f, { hours: 5.7, creator: 'Wikiloc' });
  assert.deepEqual(q.map((x) => x.field), ['highlights', 'duration', 'gauge', undefined, 'wikilocUrl']);
  assert.match(q[1].q, /5 h en la ficha, 6 h en tu descenso, 5 h 42 min en el GPX/); assert.match(q[2].q, /20 m³\/s/);
  assert.deepEqual(suggest({ difficulty: 'II', duration: '3 h', description: 'Tranquilo.', gauge: 'x', flowMin: '4', wikilocUrl: 'x' }, { hours: 3.2 }), [], 'si todo cuadra, nada');
});

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; } });
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
let n = 0;
async function world() {
  // Copia nueva en cada prueba: esa función recuerda que ya ha creado sus tablas.
  const { onRequest: propuestas } = await import(`../functions/api/propuestas/[[path]].js?n=${++n}`);
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', ASSETS: { fetch: async (u) => (String(u).includes('index.json') ? Response.json([{ id: SID }]) : Response.json({ river: 'Genil', country: 'España' })) } }, { sql } = env.DB, cookies = {};
  await ensureAuth(env.DB); for (const q of EMAIL_TABLES) sql.exec(q);
  for (const id of ['ana', 'leo']) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id); sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
  }
  const H = { preguntas, propuestas, referencias, community, mensajes };
  const go = async (url, as, method = 'GET', body) => {
    const [base, ...rest] = url.split('?')[0].split('/');
    const r = await H[base]({ env, waitUntil() {}, params: { path: rest.filter(Boolean) }, request: new Request(`${SITE}/api/${url}`, { method, headers: { origin: SITE, ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookies[as] } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: await r.json() };
  };
  const propose = async (as, name = 'Ana') => (await go('propuestas', as, 'POST', { fields: { river: 'Genil', section: 'Isla Alta – Palenciana', story: 'Un tramo largo y tranquilo, con rápidos al final.' }, contact: { name } })).j.id;
  return { env, sql, go, propose };
}

/** Ana es socia con cuenta; Pau, socio sin aceptar, y Eva solo tiene ficha de compañera. */
async function assignWorld() {
  const w = await world(), { sql } = w.env.DB; w.go.db = w.env.DB; await ensureMembers(w.env.DB);
  const add = sql.prepare("INSERT INTO socios (id, uid, name, lang, enc, idx, created, accepted) VALUES (?, ?, ?, 'es', '', ?, 1, ?)");
  add.run('s0', 'ana', 'Ana Pi Roca', 'x0', 1); add.run('s1', null, 'Pau Riu Font', 'x1', null);
  sql.exec('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)');
  sql.prepare("INSERT INTO companions_admin VALUES ('data', ?, '')").run(JSON.stringify({ companions: [['pau-riu', 'Pau Riu'], ['ana-pi', 'Ana Pi'], ['eva', 'Eva Sol']].map(([id, name]) => ({ id, name })) }));
  await autoLink(w.env.DB);
  return w;
}

test('preguntar: solo el equipo pregunta, solo su autora responde y una vez', async () => {
  const { go, propose, sql, env } = await world(), id = await propose('ana');
  assert.equal((await go(`preguntas/admin/${id}`, 'ana', 'POST', { items: [{ q: 'hola' }] })).s, 403);
  assert.equal((await go(`preguntas/admin/${id}`, null)).s, 401);
  assert.equal((await go(`preguntas/admin/${id}`, 'admin', 'POST', { items: [{ q: '  ' }] })).s, 400);
  const sent = await go(`preguntas/admin/${id}`, 'admin', 'POST', { items: [{ q: '¿Cuánto se tarda?', field: 'duration' }, { q: '¿Y el medidor?', field: 'email' }] });
  assert.equal(sent.s, 201);
  assert.equal((await go(`preguntas/admin/${id}`, 'admin', 'POST', { items: [{ q: 'otra' }] })).s, 409, 'una cada vez');
  assert.deepEqual((await go('preguntas/admin', 'admin')).j.refs, { [id]: 'sent' });
  const bell = (await go('mensajes/mios', 'ana', 'POST', {})).j.items;
  assert.equal(bell[0].url, '/mi/#preguntas'); assert.match(bell[0].title, /pregunta/);
  const mine = (await go('preguntas/mias', 'ana')).j.asks;
  assert.deepEqual([mine.length, mine[0].river, mine[0].items], [1, 'Genil', [{ q: '¿Cuánto se tarda?', field: 'duration' }, { q: '¿Y el medidor?' }]]);
  assert.deepEqual((await go('preguntas/mias', 'leo')).j.asks, []); assert.deepEqual((await go('preguntas/mias', null)).j.asks, []);
  const q = `preguntas/${sent.j.id}`;
  assert.equal((await go(q, 'leo', 'POST', { answers: ['5 h'] })).s, 404); assert.equal((await go(q, null, 'POST', { answers: ['5 h'] })).s, 404);
  assert.equal((await go(q, 'ana', 'POST', { answers: ['', ''] })).s, 400);
  assert.equal((await go(q, 'ana', 'POST', { answers: ['5 h', ''] })).s, 200); assert.equal((await go(q, 'ana', 'POST', { answers: ['6 h'] })).s, 409);
  assert.deepEqual((await go('preguntas/mias', 'ana')).j.asks, []);
  assert.deepEqual((await go(`preguntas/admin/${id}`, 'admin')).j.asks[0].answer, ['5 h', '']); assert.deepEqual((await go('preguntas/admin', 'admin')).j.refs, { [id]: 'answered' });
  assert.equal((await go(`preguntas/admin/${sent.j.id}`, 'admin', 'DELETE')).s, 409);
  assert.equal((await go(`preguntas/admin/${sent.j.id}`, 'admin', 'PUT', { publish: true })).s, 409, 'unas preguntas no publican a nadie');
  assert.equal((await go(`preguntas/admin/${sent.j.id}`, 'admin', 'PUT', {})).s, 200); assert.deepEqual((await go('preguntas/admin', 'admin')).j.refs, {});
  const two = (await go(`preguntas/admin/${id}`, 'admin', 'POST', { items: [{ q: 'otra' }] })).j.id;
  assert.equal((await go(`preguntas/admin/${two}`, 'admin', 'DELETE')).s, 200); assert.deepEqual((await go('preguntas/mias', 'ana')).j.asks, []);
  await sweep(env.DB, Date.now() + 366 * 864e5); assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM preguntas').get().n, 0, 'se borran al año');
});

test('juega en casa: solo si dice que sí y el equipo lo acepta; y se quita cuando quiere', async () => {
  const { go, propose, sql, env } = await world(), id = await propose('ana'), ask = `preguntas/admin/${id}`, who = async () => (await go(`referencias/tramo/${SID}`)).j.people;
  await ensureDescents(env.DB); await creditColumn(env.DB, 'descents');
  assert.equal((await go(ask, 'admin', 'POST', { home: true })).s, 409, 'antes hay que añadir la ruta');
  assert.equal((await go(`propuestas/${id}/status`, 'admin', 'POST', { status: 'imported', sid: SID })).s, 200);
  const h = (await go(ask, 'admin', 'POST', { home: true })).j.id;
  assert.equal((await go(`preguntas/admin/${h}`, 'admin', 'PUT', { publish: true })).s, 409, 'sin respuesta no se publica');
  assert.equal((await go(`preguntas/${h}`, 'ana', 'POST', { choice: 'yes', contact: 'ana@example.com' })).s, 400);
  assert.equal((await go(`preguntas/${h}`, 'ana', 'POST', { choice: 'yes', via: true })).s, 200);
  assert.deepEqual(await who(), [], 'falta el visto bueno');
  assert.equal((await go(`preguntas/admin/${h}`, 'admin', 'PUT', { publish: true })).s, 200);
  assert.deepEqual(await who(), [{ name: 'ana', contact: '' }]);
  assert.deepEqual((await go('referencias', 'ana')).j.home, [{ sid: SID, how: { instagram: '', web: '', wa: '', tel: '' } }]);
  for (const n of [1, 5, 9]) sql.prepare("INSERT INTO descents (sid, date, companions, albums, status, created, cid) VALUES (?, ?, '[]', '[]', 'ok', '2026-01-01', 'u:ana')").run(SID, new Date(Date.now() - n * 864e5).toISOString().slice(0, 10));
  await go('referencias', 'ana', 'PUT', { on: true, contact: '@ana' }); assert.equal((await who()).length, 1, 'por los dos caminos, una vez');
  await go('referencias', 'ana', 'PUT', { on: false });
  await go('referencias', 'leo', 'PUT', { home: SID }); assert.equal((await who()).length, 1, 'nadie quita a otra persona');
  await go('referencias', 'ana', 'PUT', { home: SID }); assert.deepEqual(await who(), []);

  const no = (await go(ask, 'admin', 'POST', { home: true })).j.id;
  await go(`preguntas/${no}`, 'ana', 'POST', { choice: 'little' });
  assert.equal((await go(`preguntas/admin/${no}`, 'admin', 'PUT', { publish: true })).s, 409, 'si no quiere, no se puede publicar');
  await go('referencias', 'ana', 'PUT', { on: true, via: true }); assert.deepEqual(await who(), [{ name: 'ana', contact: '' }]);
  await deleteAccount(env.DB, 'ana');
  assert.deepEqual(await who(), []); assert.equal(sql.prepare('SELECT (SELECT COUNT(*) FROM preguntas) + (SELECT COUNT(*) FROM ref_home) AS n').get().n, 0);
});

test('sin cuenta no hay invitación; el nombre del autor sale en la ruta nueva y, si se quita, no vuelve', async () => {
  const { go, propose } = await world(), id = await propose(null, 'Marta'), credits = async () => (await go(`community/credits/${SID}`)).j.credits;
  assert.equal((await go(`preguntas/admin/${id}`, 'admin', 'POST', { items: [{ q: 'hola' }] })).s, 409, 'sin identificador no se le puede escribir');
  const put = (status) => go(`propuestas/${id}/status`, 'admin', 'POST', { status, sid: SID });
  await put('approved'); assert.deepEqual(await credits(), []);
  await put('imported'); assert.deepEqual(await credits(), [{ name: 'Marta', kinds: ['route'] }]);
  await go(`community/admin/credit/proposal/${id}`, 'admin', 'POST', { credit: '' }); await put('pending'); await put('imported');
  assert.deepEqual(await credits(), []);
  assert.equal((await go(`preguntas/admin/${id}`, 'admin', 'POST', { home: true })).s, 409);
});

test('gracias animado: una vez al aprobar y otra al publicar, y no con lo antiguo', async () => {
  const { pick, firstOfRiver } = await import('../public/js/gracias.js'), now = Date.parse('2026-12-24T12:00:00Z');
  const p = (id, status, updated, o) => ({ id, status, updated, ...o }), a = p(1, 'approved', '2026-12-24T10:00:00Z');
  assert.equal(pick([a, p(2, 'pending', '2026-12-24T11:00:00Z'), p(3, 'rejected', '2026-12-24T11:00:00Z')], [], { now }).id, 1);
  assert.equal(pick([a], ['1:approved'], { now }), null); assert.equal(pick([a], ['1:approved'], { now, again: true }).id, 1);
  assert.equal(pick([{ ...a, status: 'imported' }], ['1:approved'], { now }).id, 1); assert.equal(pick([p(4, 'imported', '2026-10-01T10:00:00Z')], [], { now }), null);
  const index = new Map([['a', { id: 'a', r: 'Génil' }], ['b', { id: 'b', r: 'Ter' }]]);
  assert.deepEqual([firstOfRiver({ sid: 'a' }, index), firstOfRiver({ river: 'Genil' }, index), firstOfRiver({ river: 'Segre' }, index), firstOfRiver({ river: 'Segre', kind: 'edit' }, index)], [true, false, true, false]);
});
test('las gotas de cada propuesta llegan a su autora', async () => {
  const { go, propose } = await world(), id = await propose('ana'), mine = async () => (await go('community/mine?cid=navegador-de-prueba-1', 'ana')).j.proposals[0];
  assert.equal((await mine()).gotas, 0);
  await go(`propuestas/${id}/status`, 'admin', 'POST', { status: 'imported', sid: SID });
  assert.equal((await mine()).gotas, 40); assert.equal((await go('mensajes/mios', 'ana', 'POST', {})).j.items[0].url, '/mi/#gracias');
});

test('asignar el autor: la lista junta a cada persona y solo la ve una persona responsable', async () => {
  const { go, propose, sql } = await assignWorld(), id = await propose(null, 'Pau');
  const { people } = (await go('propuestas/personas', 'admin')).j;
  assert.deepEqual(people, [
    { key: 'u:ana', name: 'ana', state: 'account', socio: true, also: ['Ana Pi Roca', 'Ana Pi'] }, { key: 'c:eva', name: 'Eva Sol', state: 'none', socio: false },
    { key: 'u:leo', name: 'leo', state: 'account', socio: false }, { key: 's:s1', name: 'Pau Riu Font', state: 'invited', socio: true, also: ['Pau Riu'] }]);
  sql.exec("UPDATE auth_users SET role = 'editor' WHERE id = 'leo'"); // el equipo que no gestiona accesos ve la propuesta, pero no la lista
  assert.equal((await go('propuestas', 'leo')).s, 200); assert.equal((await go('propuestas/personas', 'leo')).s, 403);
  assert.equal((await go(`propuestas/${id}/autor`, 'leo', 'PUT', { key: 'u:leo' })).s, 403); assert.equal((await go(`propuestas/${id}/autor`, null, 'PUT', { key: 'u:leo' })).s, 401);
});
test('asignar a una cuenta: se le puede preguntar, son suyas las gotas y el descenso, y se puede cambiar o quitar', async () => {
  const { go, propose, sql } = await assignWorld(), id = await propose(null, 'Marta'), put = (key) => go(`propuestas/${id}/autor`, 'admin', 'PUT', { key }), asks = async (who) => (await go('preguntas/mias', who)).j.asks.length;
  sql.prepare('UPDATE proposals SET fields = json_set(fields, \'$.date\', \'2026-12-01\') WHERE id = ?').run(id);
  assert.equal((await put('u:nadie')).s, 404); assert.equal((await go(`propuestas/${id}/autor`, 'admin', 'PUT', {})).s, 400);
  await go(`propuestas/${id}/status`, 'admin', 'POST', { status: 'imported', sid: SID });
  assert.deepEqual((await put('u:ana')).j, { by: { name: 'ana', state: 'account' }, canAssign: true, from: 'account' });
  assert.equal(sql.prepare('SELECT cid FROM descents').get().cid, 'u:ana');
  assert.equal((await go('community/mine?cid=navegador-de-prueba-1', 'ana')).j.proposals[0].gotas, 40);
  assert.deepEqual((await go(`community/credits/${SID}`)).j.credits.map((x) => x.name), ['Marta'], 'el nombre público no cambia');
  assert.equal((await go(`preguntas/admin/${id}`, 'admin', 'POST', { items: [{ q: 'hola' }] })).s, 201); assert.equal(await asks('ana'), 1);
  await put('u:leo'); assert.deepEqual([await asks('ana'), await asks('leo')], [0, 0], 'lo preguntado a otra persona no se le pasa');
  assert.deepEqual((await put(null)).j, { by: null, canAssign: true, from: null }); assert.equal(sql.prepare('SELECT cid FROM descents').get().cid, null);
  await put('u:ana'); await deleteAccount(go.db, 'ana');
  assert.equal(sql.prepare('SELECT assigned FROM proposals WHERE id = ?').get(id).assigned, null);
  const own = await propose('leo'); assert.equal((await go(`propuestas/${own}/autor`, 'admin', 'PUT', { key: 'u:leo' })).s, 409, 'quien la envió con su cuenta no se cambia');
});
test('asignar a quien aún no tiene cuenta: el socio la recibe al aceptar, y desde un navegador se lleva sus preguntas', async () => {
  const { go, propose, sql } = await assignWorld(), id = await propose(null, ''), put = (key) => go(`propuestas/${id}/autor`, 'admin', 'PUT', { key });
  assert.deepEqual((await put('c:eva')).j, { by: { name: 'Eva Sol', state: 'none' }, canAssign: true, from: null });
  assert.equal((await go(`preguntas/admin/${id}`, 'admin', 'POST', { items: [{ q: 'hola' }] })).s, 409);
  assert.equal((await put('s:s1')).j.by.state, 'invited');
  await claim(go.db, 's1', 'leo');
  assert.deepEqual((({ by, from }) => ({ by, from }))((await go(`propuestas/${id}`, 'admin')).j), { by: { name: 'Pau Riu Font', state: 'account' }, from: 'account' });
  const two = await propose(null); sql.prepare("UPDATE proposals SET cid = 'abc123' WHERE id = ?").run(two);
  assert.equal((await go(`preguntas/admin/${two}`, 'admin', 'POST', { items: [{ q: 'hola' }] })).s, 201);
  await go(`propuestas/${two}/autor`, 'admin', 'PUT', { key: 'u:ana' }); assert.equal((await go('preguntas/mias', 'ana')).j.asks.length, 1);
  assert.equal((await go(`propuestas/${two}/autor`, 'admin', 'PUT', { key: null })).j.from, 'browser');
});

test('preguntas en espera: le llegan al socio al aceptar, y a nadie más si se cambia de persona', async () => {
  const { go, propose } = await assignWorld(), put = (id, key) => go(`propuestas/${id}/autor`, 'admin', 'PUT', { key }), ask = (id) => go(`preguntas/admin/${id}`, 'admin', 'POST', { items: [{ q: '¿Cuánto se tarda?' }] }), asks = async (id) => (await go(`preguntas/admin/${id}`, 'admin')).j.asks;
  const id = await propose(null), two = await propose(null);
  for (const x of [id, two]) { await put(x, 's:s1'); const r = await ask(x); assert.deepEqual([r.s, r.j.held], [201, true]); }
  assert.equal((await ask(id)).s, 409, 'una cada vez'); assert.equal((await asks(id))[0].held, true); assert.deepEqual((await go('preguntas/admin', 'admin')).j.refs, { [id]: 'held', [two]: 'held' });
  assert.equal((await go(`preguntas/admin/${id}`, 'admin', 'POST', { home: true })).s, 409);
  await put(two, 'u:ana'); assert.deepEqual(await asks(two), []); assert.equal((await go('preguntas/mias', 'ana')).j.asks.length, 0);
  assert.equal((await go('preguntas/mias', 'leo')).j.asks.length, 0);
  await claim(go.db, 's1', 'leo');
  const [mine] = (await go('preguntas/mias', 'leo')).j.asks; assert.equal(mine.ref, id); assert.equal((await go('mensajes/mios', 'leo', 'POST', {})).j.items[0].url, '/mi/#preguntas');
  assert.equal((await go(`preguntas/${mine.id}`, 'leo', 'POST', { answers: ['4 h'] })).s, 200); assert.equal((await asks(id))[0].status, 'answered');
});
