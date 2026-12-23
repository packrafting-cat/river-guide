/** Gotas e insignias: reglas y recorrido con las Functions reales y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as propuestas } from '../functions/api/propuestas/[[path]].js';
import { balance, badgesOf, descentPoints, proposalCats } from '../functions/_lib/awards.js';
import { COOKIE, ensureAuth, openSession } from '../functions/_lib/auth.js';

const row = (o) => ({ kind: 'correction', ref: 1, cat: 'correction', points: 20, sid: 'a', river: 'R|C', day: null, full: false, at: '2026-03-01T10:00:00.000Z', ...o });
const at = (d) => `${d}T10:00:00.000Z`;

test('descenso: cada dato suma; el tope es 25; el caudal vale doble sin rango; lo antiguo, la mitad', () => {
  const all = { flow: {}, feel: 'ok', hazards: 'x', notes: 'x', portage: 'no', minutes: 60, craft: ['kayak'] }, sent = at('2026-06-01');
  const p = (date, albums, extra, o) => descentPoints(date, albums, extra, { sent, ...o });
  assert.deepEqual(p('2026-05-01', ['u'], all), { points: 25, complete: true });
  assert.deepEqual(p('2026-05-01', ['u'], all, { ranged: false }), { points: 25, complete: true });
  assert.deepEqual(p('2026-05-01', [], {}), { points: 5, complete: false });
  assert.equal(p('2026-05-01', [], { flow: {}, feel: 'ok' }).points, 10);
  assert.equal(p('2026-05-01', [], { flow: {}, feel: 'ok' }, { ranged: false }).points, 15);
  assert.deepEqual(p('2020-05-01', ['u'], all), { points: 13, complete: true });
  assert.equal(p('', [], { notes: 'x' }).points, 1, 'sin fecha');
  assert.equal(p('2026', [], { notes: 'x' }).points, 2, 'solo el año, reciente');
});
test('rutas propuestas: categorías', () => {
  assert.deepEqual(proposalCats('new', { river: 'x', flowMin: '1' }, true), ['section']);
  assert.deepEqual(proposalCats('edit', { flowMin: '1', flowMax: '3', flowSource: 'x' }, false), ['range']);
  assert.deepEqual(proposalCats('edit', { flowSource: 'x' }, false), []);
  assert.deepEqual(proposalCats('edit', { startLat: '1', description: 'x', story: 'x' }, false), ['gpx', 'correction']);
  assert.deepEqual(proposalCats('edit', { story: 'x', flowMin: '(vacío)' }, false), []);
});
test('saldo: 100 al mes entre descensos y fotos, un descenso por tramo y día, y el resto sin tope', () => {
  const d = (n, o = {}) => row({ kind: 'descent', cat: 'descent', ref: n, points: 25, sid: `t${n}`, day: '2026-03-01', at: `2026-03-0${n}T10:00:00.000Z`, ...o });
  const now = at('2026-03-20');
  assert.equal(balance([1, 2, 3, 4, 5].map((n) => d(n)), now).total, 100);
  const m = balance([1, 2, 3, 4, 5].map((n) => d(n)).concat(row({ ref: 9, at: at('2026-03-09') }), d(6, { at: at('2026-04-01') })), at('2026-04-02'));
  assert.deepEqual([m.total, m.month], [145, 25]);
  const same = balance([d(1), d(2, { sid: 't1' }), d(3, { sid: 't1', day: '2026-03-02' })], now);
  assert.equal(same.total, 50); assert.equal(same.history[1].why, 'repeated');
  assert.equal(balance([d(1, { day: '2026' }), d(2, { sid: 't1', day: '2026' })], now).total, 50, 'sin día no se puede saber si es el mismo');
  assert.deepEqual(balance([], now), { total: 0, expires: null, month: 0, history: [] });
});
test('caducidad: 24 meses sin aportar; una aportación lo renueva todo', () => {
  const r = [row({ at: at('2024-01-10') }), row({ ref: 2, at: at('2026-01-09') })];
  assert.equal(balance(r, at('2027-12-01')).total, 40);
  assert.equal(balance(r, at('2028-01-09')).total, 0);
  assert.equal(balance([row({ at: at('2024-01-10') }), row({ ref: 2, at: at('2026-01-11') })], at('2026-02-01')).total, 20);
  assert.equal(badgesOf(r).find((b) => b.id === 'editor').n, 2, 'las insignias no caducan');
});
test('insignias: palas y lo que falta', () => {
  const b = (rows) => Object.fromEntries(badgesOf(rows).map((x) => [x.id, [x.level, x.n, x.next]]));
  const des = (n) => row({ kind: 'descent', cat: 'descent', ref: n, river: `R${n % 6}|C`, full: n % 2 === 0, points: 0 });
  assert.deepEqual(b([]).vigia, [0, 0, 1]);
  const x = b([...Array(15)].map((_, i) => row({ cat: 'hazard', kind: 'hazard', ref: i })).concat([...Array(12)].map((_, i) => des(i))));
  assert.deepEqual([x.vigia, x.explorador, x.cronista], [[3, 15, null], [1, 6, 25], [1, 6, 25]]);
});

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
test('al aprobar se ganan, al retirar se pierden, y el saldo solo lo ve su dueño', async () => {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', ASSETS: { fetch: async (u) => (u.pathname.includes('/sections/') ? Response.json({ river: 'Ésera', country: 'España' }) : Response.json([{ id: 'rio-a', r: 'Ésera', s: 'A' }])) } };
  await ensureAuth(env.DB);
  const cookies = {};
  for (const id of ['ana', 'leo']) {
    env.DB.sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id);
    env.DB.sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}` })).split(';')[0];
  }
  const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat', cid = 'navegador-de-prueba-1';
  const go = async (path, body, { as, admin, handler = community, base = 'community' } = {}) => {
    const r = await handler({ env, waitUntil() {}, params: { path: path.split('?')[0].split('/').filter(Boolean) }, request: new Request(`${SITE}/api/${base}/${path}`, { method: body ? 'POST' : 'GET', headers: { origin: SITE, ...(as ? { cookie: cookies[as] } : {}), ...(admin ? { authorization: 'Bearer fixture' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { s: r.status, j: await r.json() };
  };
  assert.ok(COOKIE);
  const mine = async (as) => (await go(`mine?cid=${cid}`, null, { as })).j, P = { handler: propuestas, base: 'propuestas' };
  const today = new Date().toISOString().slice(0, 10);
  for (const text of ['Falta el aparcamiento', 'El rango bueno es 10-20']) await go('correction', { sid: 'rio-a', cid, text, credit: 'Ana' }, { as: 'ana' });
  await go('hazard', { sid: 'rio-a', cid, kind: 'tree', place: 'Tras el puente', day: today }, { as: 'ana' });
  await go('descent', { sid: 'rio-a', cid, date: today, feel: 'ok' }, { as: 'ana' });
  const p = (await go('', { kind: 'edit', sid: 'rio-a', fields: { flowMin: '3', description: 'x' }, orig: {}, contact: {} }, { as: 'ana', ...P })).j;
  assert.equal((await mine('ana')).gotas.total, 0, 'pendiente no suma');

  const q = (await go('admin', null, { admin: true })).j, set = (k, id, b) => go(`admin/${k}/${id}`, b, { admin: true });
  assert.equal((await set('correction', q.corrections[0].id, { status: 'done' })).j.gotas, 20);
  assert.equal((await set('correction', q.corrections[1].id, { status: 'done', cat: 'range' })).j.gotas, 40);
  assert.equal((await set('hazard', q.hazards[0].id, { status: 'ok' })).j.gotas, 50);
  assert.equal((await set('hazard', q.hazards[0].id, { status: 'gone' })).j.gotas, 0, 'no se paga dos veces');
  assert.equal((await set('descent', q.descents[0].id, { status: 'ok' })).j.gotas, 9, 'día 5 + sensación 2 × 2 (sin rango)');
  assert.equal((await go(`${p.id}/status`, { status: 'imported' }, { admin: true, ...P })).j.gotas, 60);
  let m = await mine('ana');
  assert.equal(m.gotas.total, 179); assert.equal(m.gotas.history.length, 6);
  assert.deepEqual(m.badges.filter((b) => b.level && b.id !== 'niveles').map((b) => b.id), ['vigia', 'aforador']);
  assert.equal((await mine('leo')).gotas.total, 0);
  assert.equal((await mine()).gotas, undefined, 'sin cuenta no hay saldo');

  const credits = (await go('credits/rio-a')).j.credits;
  assert.deepEqual(credits[0].badges.filter((b) => b.id !== 'niveles'), [{ id: 'vigia', level: 1 }, { id: 'aforador', level: 1 }]);
  assert.ok(!/179|points|cid|u:/.test(JSON.stringify(credits)), 'en público, solo insignias');

  await set('hazard', q.hazards[0].id, { status: 'rejected' });
  assert.equal((await mine('ana')).gotas.total, 129);
  await go(`${p.id}/status`, { status: 'pending' }, { admin: true, ...P });
  assert.equal((await mine('ana')).gotas.total, 69);

  // Antes del lanzamiento: cuenta para las insignias, sin gotas, y las insignias no se enseñan.
  env.ACCOUNTS = '';
  assert.equal((await set('hazard', q.hazards[0].id, { status: 'ok' })).j.gotas, 0);
  assert.equal((await go('credits/rio-a')).j.credits[0].badges, undefined);
  env.DB.sql.exec("DELETE FROM awards WHERE kind = 'correction'"); // aprobado antes de que existieran las gotas
  m = await mine('ana');
  assert.deepEqual([m.gotas.total, m.badges.find((b) => b.id === 'vigia').level, m.badges.find((b) => b.id === 'editor').n], [9, 1, 2]);
});
test('insignia del reto: solo rangos aprobados entre sus fechas, y sin niveles', () => {
  const b = (d) => badgesOf([row({ cat: 'range', at: at(d) })]).find((x) => x.id === 'niveles');
  assert.deepEqual([b('2026-12-22').level, b('2026-12-23').level, b('2027-03-31').level, b('2027-04-01').level], [0, 1, 1, 0]);
  assert.equal(b('2027-01-10').next, null);
  // Cuenta el día del envío, aunque se apruebe después.
  const c = (sent, d) => badgesOf([row({ cat: 'range', at: at(d), sent: at(sent) })]).find((x) => x.id === 'niveles').level;
  assert.deepEqual([c('2027-03-31', '2027-04-10'), c('2026-12-22', '2026-12-24')], [1, 0]);
});
test('aviso de caducidad: dos meses antes', async () => {
  const { expiresSoon } = await import('../public/js/gotas.js');
  const e = '2028-12-23T10:00:00.000Z', t = (d) => Date.parse(`${d}T12:00:00Z`);
  assert.deepEqual([expiresSoon(e, t('2028-10-22')), expiresSoon(e, t('2028-10-23')), expiresSoon(null)], [false, true, false]);
});
test('/gotas/ dice los números de las reglas', async () => {
  const { dropsBody } = await import('./drops-page.mjs'), html = dropsBody();
  for (const x of ['hasta 25', '100 gotas al mes', 'tras 24 meses', '1.000, 5.000 y 10.000', 'cada tres meses', '3 · 10 · 30', 'un 20 % menos']) assert.ok(html.includes(x), x);
});
