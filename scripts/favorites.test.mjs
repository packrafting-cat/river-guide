/** «Elige tus ríos» y «Qué puedes hacer hoy», con las Functions reales y SQLite en memoria. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { onRequest as api } from '../functions/api/preferidos/[[path]].js';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { ensureAuth, openSession } from '../functions/_lib/auth.js';
import { EMAIL_TABLES } from '../functions/_lib/emails.js';
import { deleteAccount } from '../functions/_lib/accounts.js';
import { awardsByYear, closeYear, community as tops, juryOf } from '../functions/_lib/favorites.js';
import { CATS, fits, nextCat, rank, riverId, suggestions } from '../public/js/preferidos-modelo.js';

const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const DATA = {
  index: [{ id: 'ara-t1', r: 'Ara', s: 'T1', g: 'III', b: 1 }, { id: 'ara-t2', r: 'Ara', s: 'T2', g: 'IV' }, { id: 'lago', r: 'Lago', s: 'Vuelta', g: 'AT' }, ...'abcdef'.split('').map((x) => ({ id: `sella-${x}`, r: 'Sella', s: x, g: 'II' }))],
  rivermap: { sections: [{ id: 'rm-7', r: 'Barrosa', s: 'Parzán', g: 'IV' }] },
  expediciones: [{ id: 'balcanes', name: 'Balcanes', status: 'hecha' }, { id: 'mexico', name: 'México', status: 'futura' }],
  companeros: [{ id: 'ana-rio', name: 'Ana Río' }],
};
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
async function site(...people) {
  const ASSETS = { fetch: async (u) => { const k = new URL(u).pathname.match(/^\/data\/(\w+)\.json$/)?.[1]; return DATA[k] ? new Response(JSON.stringify(DATA[k])) : new Response('', { status: 404 }); } };
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', ASSETS }, { sql } = env.DB, cookies = {};
  await ensureAuth(env.DB);
  for (const q of EMAIL_TABLES) sql.exec(q);
  for (const id of people) {
    sql.prepare("INSERT INTO auth_users VALUES (?, ?, 'user', 'active', 1, NULL)").run(id, id);
    sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(env.DB, { userId: id, credentialId: `c-${id}`, role: 'user' })).split(';')[0];
  }
  const call = (fn, base) => async (path, as, method = 'GET', body) => {
    const r = await fn({ env, params: { path: path.split('/').filter(Boolean) }, request: new Request(`${SITE}/api/${base}/${path}`, { method, headers: { origin: SITE, 'content-type': 'application/json', ...(as === 'admin' ? { authorization: 'Bearer fixture' } : as ? { cookie: cookies[as] } : {}) }, body: body && JSON.stringify(body) }) });
    return { s: r.status, j: await r.json() };
  };
  return { env, sql, go: call(api, 'preferidos'), com: call(community, 'community') };
}

test('puntos: 5 al primero y 1 al quinto; el top se abre con la primera persona y los empates comparten puesto', () => {
  const v = (uid, ...items) => items.map((item, i) => ({ uid, item, pos: i + 1 }));
  assert.deepEqual(rank([]), { voters: 0, top: null });
  assert.deepEqual(rank(v('a', 'x')), { voters: 1, top: [{ item: 'x', points: 5, n: 1, place: 1 }] });
  const r = rank([...v('a', 'x', 'y'), ...v('b', 'y', 'x'), ...v('c', 'z'), ...v('d', 'z'), ...v('e', '1', '2', '3', '4', 'w')]);
  assert.equal(r.voters, 5);
  assert.deepEqual(r.top.slice(0, 3).map((x) => [x.item, x.points, x.place]), [['z', 10, 1], ['x', 9, 2], ['y', 9, 2]]);
  assert.equal(r.top.at(-1).points, 1);
});

test('las direcciones de los ríos del top existen', () => {
  const list = JSON.parse(readFileSync(new URL('../public/data/index.json', import.meta.url)));
  for (const s of list) assert.ok(existsSync(new URL(`../public/rios/${riverId(s.r)}/index.html`, import.meta.url)), s.r);
});

test('elegir: hace falta cuenta, cada cosa en su categoría y como mucho cinco', async () => {
  const { go } = await site('ana');
  const put = (cat, items, as = 'ana') => go('mios', as, 'PUT', { cat, items });
  assert.equal((await put('rio', ['ara'], null)).s, 401);
  assert.equal((await put('rio', ['ara', 'barrosa'])).s, 200, 'también ríos que solo están en RiverMap');
  assert.equal((await put('tramo', ['rm-7', 'ara-t2'])).s, 200);
  assert.equal((await put('bravas', ['lago'])).s, 400, 'aguas tranquilas no son aguas bravas');
  assert.equal((await put('paisaje', ['lago'])).s, 200);
  assert.equal((await put('expedicion', ['mexico'])).s, 400, 'solo expediciones hechas');
  assert.equal((await put('expedicion', ['balcanes'])).s, 200);
  assert.equal((await put('rio', ['no-existe'])).s, 400);
  assert.equal((await put('nada', ['ara'])).s, 400);
  assert.equal((await put('tramo', ['ara-t1', 'ara-t1'])).s, 400, 'sin repetir');
  assert.equal((await put('tramo', 'abcdef'.split('').map((x) => `sella-${x}`))).s, 400);
  assert.deepEqual((await go('mios', 'ana')).j.picks, { rio: ['ara', 'barrosa'], tramo: ['rm-7', 'ara-t2'], paisaje: ['lago'], expedicion: ['balcanes'] });
  await put('tramo', []);
  assert.equal((await go('mios', 'ana')).j.picks.tramo, undefined);
  assert.ok(!fits('bravas', { t: 'sea' }) && fits('bravas', { g: 'IV' }));
});

test('público: sin nombres ni cuentas, y las que se dan de baja dejan de contar', async () => {
  const p = ['a1', 'b1', 'c1', 'd1', 'e1'], { go, env } = await site(...p);
  for (const x of p) await go('mios', x, 'PUT', { cat: 'rio', items: ['ara'] });
  const r = await go('');
  assert.deepEqual(r.j.cats.rio, { voters: 5, top: [{ item: 'ara', points: 25, n: 5, place: 1 }] });
  assert.equal(r.j.cats.tramo.top, null); assert.equal(r.j.figures.choosers, 5);
  assert.doesNotMatch(JSON.stringify(r.j), /"(uid|a1|b1)"/);
  await deleteAccount(env.DB, 'a1');
  assert.deepEqual((await go('')).j.cats.rio, { voters: 4, top: [{ item: 'ara', points: 20, n: 4, place: 1 }] });
});

test('en la ficha pública solo sale cuando el equipo comprueba que la cuenta es de esa persona', async () => {
  const { go, com, sql, env } = await site('ana', 'leo');
  await go('mios', 'ana', 'PUT', { cat: 'rio', items: ['ara'] });
  const ask = (as, extra = {}) => com('companion-proposal', as, 'POST', { id: 'ana-rio', kind: 'top5', permission: true, cid: 'x'.repeat(20), ...extra });
  assert.equal((await ask(null)).s, 401);
  assert.equal((await ask('ana', { permission: false })).s, 400);
  assert.equal((await ask('ana')).s, 200);
  assert.equal((await go('ficha/ana-rio')).j.picks, null, 'pendiente: no sale');
  assert.deepEqual((await go('mios', 'ana')).j.profile, { companion: 'ana-rio', status: 'open' });
  const row = sql.prepare("SELECT id, name FROM companion_proposals WHERE kind = 'top5'").get();
  assert.equal(row.name, 'ana', 'quien revisa ve el nombre de la cuenta');
  sql.prepare("INSERT INTO companions_admin VALUES ('data', ?, '')").run(JSON.stringify({ companions: [{ id: 'ana-rio', publish: true }] }));
  assert.equal((await com(`admin/companion/${row.id}`, 'admin', 'POST', { status: 'done' })).s, 200);
  assert.deepEqual((await go('ficha/ana-rio')).j, { picks: { rio: ['ara'] } });
  await go('mios', 'ana', 'PUT', { cat: 'tramo', items: ['ara-t1'] });
  assert.deepEqual((await go('ficha/ana-rio')).j.picks.tramo, ['ara-t1'], 'los cambios salen al momento');
  await go('ficha', 'leo', 'DELETE');
  assert.ok((await go('ficha/ana-rio')).j.picks, 'nadie retira lo de otra persona');
  await go('ficha', 'ana', 'DELETE');
  assert.equal((await go('ficha/ana-rio')).j.picks, null);
  await deleteAccount(env.DB, 'ana');
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM top_picks WHERE uid = 'ana'").get().n, 0);
});

test('por defecto se enseña siempre el top 5; el quitado y el descartado, no', async () => {
  const { go, com, sql, env } = await site('ana', 'leo', 'eva'), shown = async (u) => (await go('mios', u)).j.show;
  const put = (u, items) => go('mios', u, 'PUT', { cat: 'rio', items });
  assert.equal(await shown('ana'), true);
  assert.equal((await put('ana', ['ara'])).j.show, true);
  sql.exec("INSERT INTO top_picks VALUES ('leo', 'rio', 1, 'ara', '2026')"); // elegido cuando era privado
  assert.equal(await shown('leo'), true);
  await go('ficha', 'ana', 'DELETE');
  await put('ana', []); await put('ana', ['ara']);
  assert.equal(await shown('ana'), false, 'quitado: no vuelve solo');
  await put('eva', ['ara']);
  await com('companion-proposal', 'eva', 'POST', { id: 'ana-rio', kind: 'top5', permission: true, cid: 'x'.repeat(20) });
  sql.exec("UPDATE companion_proposals SET status = 'rejected'");
  assert.equal(await shown('eva'), false);
  await deleteAccount(env.DB, 'eva');
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM companions_admin WHERE key = 'top5-ver:eva'").get().n, 0);
});

test('premios: se guarda el año que acaba, una sola vez, y desde 2027', async () => {
  const p = ['a2', 'b2', 'c2', 'd2', 'e2'], { go, env } = await site(...p), db = env.DB;
  await go('mios', 'a2', 'PUT', { cat: 'tramo', items: ['ara-t1'] }); // con menos de cinco personas se ve, pero no hay premio
  for (const x of p) await go('mios', x, 'PUT', { cat: 'rio', items: ['ara'] });
  await closeYear(db, await tops(db), '2027-06-01T00:00:00Z');
  assert.deepEqual(await awardsByYear(db), {}, 'no hay premios de 2026');
  await closeYear(db, await tops(db), '2027-12-31T23:30:00Z'); // en Madrid ya es 1 de enero
  assert.deepEqual(await awardsByYear(db), { 2027: { rio: ['ara'] } });
  for (const x of p) await go('mios', x, 'PUT', { cat: 'rio', items: ['sella'] });
  await closeYear(db, await tops(db), '2028-02-01T00:00:00Z');
  assert.deepEqual(await awardsByYear(db), { 2027: { rio: ['ara'] } }, 'ya guardado, no cambia');
});

test('insignia «Jurado»: algo en todas las categorías', async () => {
  const { go, env } = await site('ana'), item = { river: 'ara', section: 'ara-t1', expedition: 'balcanes' };
  for (const c of CATS.slice(1)) await go('mios', 'ana', 'PUT', { cat: c.id, items: [item[c.type]] });
  assert.equal((await juryOf(env.DB, ['u:ana'])).size, 0);
  await go('mios', 'ana', 'PUT', { cat: 'rio', items: ['ara'] });
  assert.ok((await juryOf(env.DB, ['u:ana'])).has('u:ana'));
});

test('estrellas: «¿cómo bajaba?» se guarda sin cambiar la nota', async () => {
  const { com, sql } = await site('ana');
  const rate = (o) => com('rate', 'ana', 'POST', { sid: 'ara-t1', stars: 4, cid: 'y'.repeat(20), ...o });
  assert.equal((await rate({})).s, 200);
  assert.equal((await rate({ feel: 'high', day: '2026-05-01' })).s, 200);
  await rate({ feel: 'inventado' });
  assert.deepEqual({ ...sql.prepare('SELECT stars, feel, day, status FROM ratings').get() }, { stars: 4, feel: 'high', day: '2026-05-01', status: 'ok' });
});

test('estrellas: paisaje y aguas bravas son opcionales y no se pierden al cambiar la general', async () => {
  const { com, sql } = await site('ana');
  const rate = (o) => com('rate', 'ana', 'POST', { sid: 'ara-t1', stars: 4, cid: 'y'.repeat(20), ...o });
  const row = () => ({ ...sql.prepare('SELECT stars, scenery, ww FROM ratings').get() });
  assert.equal((await rate({})).s, 200);
  assert.deepEqual(row(), { stars: 4, scenery: null, ww: null });
  assert.equal((await rate({ scenery: 5, ww: 2 })).s, 200);
  assert.equal((await rate({ stars: 3 })).s, 200);
  assert.deepEqual(row(), { stars: 3, scenery: 5, ww: 2 });
  for (const bad of [{ scenery: 6 }, { ww: 0 }, { ww: 'x' }]) assert.equal((await rate(bad)).s, 400);
});

test('qué puedes hacer hoy: primero valorar lo bajado; el caudal no se pregunta', () => {
  assert.deepEqual(suggestions({ rides: ['a', 'b', 'a'], rated: new Set(['b']), account: true, picks: { rio: ['x'] } }).map((x) => x.sid || x.cat || x.kind), ['a', 'tramo', 'vote', 'descent', 'challenge']);
  assert.deepEqual(suggestions({}).map((x) => x.kind), ['find', 'account', 'vote', 'descent', 'challenge']);
});

test('al entrar se abre una categoría pendiente: antes las vacías que las que están a medias', () => {
  const five = ['a', 'b', 'c', 'd', 'e'], all = Object.fromEntries(CATS.map((c) => [c.id, five]));
  assert.equal(nextCat({}), 'rio');
  assert.equal(nextCat(null), 'rio');
  assert.equal(nextCat({ rio: five }), 'tramo');
  assert.equal(nextCat({ rio: five, tramo: ['a'] }), 'bravas');
  assert.equal(nextCat({ ...all, tramo: ['a'], travesia: [] }), 'travesia');
  assert.equal(nextCat({ ...all, paisaje: ['a', 'b'] }), 'paisaje');
  assert.equal(nextCat(all), 'rio');
});

test('con la cuenta enlazada a su ficha, el top 5 sale sin pedirlo; quitado, no vuelve', async () => {
  const { go, com, sql, env } = await site('ana', 'leo'), { ensureLinks } = await import('../functions/_lib/links.js');
  await ensureLinks(env.DB); sql.exec("INSERT INTO account_fichas VALUES ('ana', 'ana-rio', 'auto', '')");
  await go('mios', 'ana', 'PUT', { cat: 'rio', items: ['ara'] });
  assert.equal((await go('ficha/ana-rio')).j.picks, null, 'sin ficha pública no sale');
  sql.prepare("INSERT INTO companions_admin VALUES ('data', ?, '')").run(JSON.stringify({ companions: [{ id: 'ana-rio', name: 'Ana Río', publish: true }] }));
  assert.deepEqual((await go('ficha/ana-rio')).j.picks, { rio: ['ara'] }); assert.deepEqual((await go('mios', 'ana')).j.profile, { companion: 'ana-rio', status: 'ok' });
  await com('companion-proposal', 'leo', 'POST', { id: 'ana-rio', kind: 'top5', permission: true, cid: 'x'.repeat(20) });
  const { id } = sql.prepare("SELECT id FROM companion_proposals WHERE cid = 'u:leo'").get();
  assert.equal((await com(`admin/companion/${id}`, 'admin', 'POST', { status: 'done' })).s, 409, 'esa ficha es de otra cuenta');
  await go('ficha', 'ana', 'DELETE'); assert.equal((await go('ficha/ana-rio')).j.picks, null); assert.equal((await go('mios', 'ana')).j.profile, null);
});
