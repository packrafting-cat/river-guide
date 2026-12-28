import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as community } from '../functions/api/community/[[path]].js';
import { onRequest as referencias } from '../functions/api/referencias/[[path]].js';
import { COOKIE, ensureAuth, openSession } from '../functions/_lib/auth.js';
import { ensureLinks } from '../functions/_lib/links.js';
import { ensureReferences } from '../functions/_lib/references.js';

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
const INDEX = [{ id: 'mijares', r: 'Mijares', s: 'Sitjar', c: 'España', k: 3 }, { id: 'ara', r: 'Ara', s: 'T1', c: 'España', k: 10 }];
const EVENTS = [{ id: 'e1', key: 'evento:e1', name: 'Encuentro', title: 'Encuentro' }];
const EVENT = 'event:e1', PEOPLE = [{ id: 'ana', name: 'Ana' }, { id: 'pep', name: 'Pep' }];
async function setup() {
  const db = d1(), env = { DB: db, ADMIN_TOKEN: 'fixture', ACCOUNTS: 'on', ASSETS: { fetch: async (u) => {
    const p = new URL(u.url || u).pathname;
    return p === '/data/index.json' ? Response.json(INDEX) : p.startsWith('/data/sections/') ? new Response('', { status: 404 }) : Response.json(p === '/data/eventos.json' ? EVENTS : p === '/data/companeros.json' ? PEOPLE : []);
  } } };
  await ensureAuth(db); await ensureReferences(db);
  const cookies = {};
  for (const [id, role] of [['ana', 'user'], ['pep', 'user'], ['edu', 'editor'], ['jefa', 'owner']]) {
    db.sql.prepare("INSERT INTO auth_users (id, name, role, status, created) VALUES (?, ?, ?, 'active', 1)").run(id, id, role);
    db.sql.prepare("INSERT INTO auth_credentials (id, user_id, rp_id, public_key, alg, created) VALUES (?, ?, 'x', 'x', -7, 1)").run(`c-${id}`, id);
    cookies[id] = (await openSession(db, { userId: id, credentialId: `c-${id}`, role })).split(';')[0];
  }
  assert.ok(cookies.ana.startsWith(COOKIE));
  const call = (fn, base) => async (who, path, body) => {
    const headers = { origin: 'https://t.example', 'content-type': 'application/json', ...(cookies[who] ? { cookie: cookies[who] } : {}) };
    const r = await fn({ request: new Request(`https://t.example/api/${base}/${path}`, { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}) }), env, params: { path: path.split('?')[0].split('/') } });
    return { status: r.status, ...await r.json() };
  };
  const com = call(community, 'community'), ref = call(referencias, 'referencias');
  assert.equal((await ref('jefa', 'admin', { uid: 'ana', kind: 'confianza', on: true })).ok, true);
  const send = (who, path, body) => com(who, path, { cid: `navegador-de-${who || 'nadie'}-0`, ...body });
  const state = (t) => db.sql.prepare(`SELECT status FROM ${t} ORDER BY id`).all().map((x) => x.status);
  return { db, com, ref, send, state };
}
const day = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);

test('solo quien es responsable marca a alguien de confianza', async () => {
  const { ref } = await setup();
  assert.equal((await ref('edu', 'admin', { uid: 'pep', kind: 'confianza', on: true })).status, 403);
  const d = await ref('edu', 'admin');
  assert.equal(d.trust, false);
  assert.deepEqual(d.people.filter((p) => p.confianza).map((p) => p.uid), ['ana']);
  assert.equal((await ref('jefa', 'admin')).trust, true);
});

test('de confianza: sale al momento; los demás, y ella misma sin entrar en su cuenta, esperan', async () => {
  const { send, state, com, ref, db } = await setup();
  assert.equal((await send('ana', 'descent', { sid: 'mijares', date: day, albums: 'https://photos.app.goo.gl/x' })).pending, false);
  assert.equal((await send('pep', 'descent', { sid: 'ara', date: day })).pending, true);
  assert.equal((await send('', 'descent', { sid: 'ara', date: '2025-01-02' })).pending, true);
  assert.deepEqual(state('descents'), ['ok', 'open', 'open']);
  assert.equal((await send('ana', 'comment', { sid: 'ara', text: 'Muy bonito tramo.' })).pending, false);
  assert.equal((await send('pep', 'comment', { sid: 'ara', text: 'Muy bonito tramo.' })).pending, true);
  assert.equal((await send('ana', 'rate', { sid: 'ara', stars: 5, text: 'De los mejores.' })).pending, false);
  assert.equal((await com('', 'tramo/ara')).comments.length, 2);
  await send('ana', 'hazard', { sid: 'ara', kind: 'tree', place: 'Tras el puente', day });
  await send('ana', 'correction', { sid: 'ara', text: 'El desembarque está en la otra orilla.' });
  assert.deepEqual([state('hazards'), state('corrections')], [['ok'], ['accepted']], 'una corrección aún hay que pasarla a la hoja');
  assert.equal(db.sql.prepare("SELECT COUNT(*) AS n FROM awards WHERE kind = 'descent'").get().n, 1);
  const { auto } = await com('jefa', 'admin');
  assert.deepEqual(auto.map((x) => x.type).sort(), ['comment', 'correction', 'descent', 'hazard', 'note']);
  assert.ok(auto.every((x) => x.by === 'ana'));
  assert.equal((await com('', 'descents/mijares')).descents.length, 1);
  // Se retira desde la bandeja, y al quitarle la marca vuelve a esperar.
  assert.equal((await com('jefa', 'admin/descent/1', { status: 'rejected' })).ok, true);
  assert.equal((await com('jefa', 'admin')).auto.some((x) => x.type === 'descent'), false);
  await ref('jefa', 'admin', { uid: 'ana', kind: 'confianza', on: false });
  assert.equal((await send('ana', 'comment', { sid: 'mijares', text: 'Otro comentario.' })).pending, true);
});

test('con conflicto se revisa: repetido, duración imposible, mismo tipo de peligro o descartado antes', async () => {
  const { send, state, com } = await setup();
  await send('ana', 'descent', { sid: 'ara', date: day, companions: 'Pep' });
  assert.equal((await send('ana', 'descent', { sid: 'ara', date: day, companions: 'pep' })).pending, true);
  assert.equal((await send('ana', 'descent', { sid: 'ara', date: '2025-03-01', minutes: 5 })).pending, true);
  await send('pep', 'hazard', { sid: 'ara', kind: 'tree', place: 'En el puente', day });
  await send('ana', 'hazard', { sid: 'ara', kind: 'tree', place: 'Bajo el puente', day });
  assert.deepEqual(state('hazards'), ['open', 'open']);
  await com('jefa', 'admin/descent/1', { status: 'rejected' });
  await com('jefa', 'admin/descent/2', { status: 'rejected' });
  assert.equal((await send('ana', 'descent', { sid: 'ara', date: day, companions: 'Pep' })).pending, true, 'lo descartado no vuelve solo');
  await send('ana', 'rate', { sid: 'ara', stars: 4, text: 'Uno' });
  await com('jefa', 'admin/comment/1', { status: 'rejected' });
  assert.equal((await send('ana', 'rate', { sid: 'ara', stars: 4, text: 'Dos' })).pending, true);
});

test('ficha de compañero: la suya sale ya; la de otra persona se revisa', async () => {
  const { db, state, send } = await setup();
  await ensureLinks(db);
  db.sql.exec("INSERT INTO account_fichas (uid, companion, how, created) VALUES ('ana', 'ana', 'x', 'x')");
  await send('pep', 'comment', { sid: 'ara', text: 'Crea las tablas.' });
  db.sql.prepare("INSERT INTO companions_admin (key, body) VALUES ('data', ?)").run(JSON.stringify({ companions: PEOPLE.map((c) => ({ ...c, publish: true })) }));
  const lists = (id) => send('ana', 'companion-proposal', { id, kind: 'lists', permission: true, lists: { fav: ['ara'], go: [] } });
  assert.equal((await lists('ana')).pending, false);
  assert.equal((await lists('pep')).pending, true);
  assert.deepEqual(state('companion_proposals'), ['done', 'open']);
});

test('portada: sale si no había ninguna; sustituir otra se revisa', async () => {
  const { state, send } = await setup();
  const cover = (n) => send('ana', 'cover-proposal', { key: EVENT, url: `https://example.com/${n}.jpg`, credit: 'Ana', permission: true });
  assert.equal((await cover(1)).pending, false);
  assert.equal((await cover(2)).pending, true);
  assert.deepEqual(state('cover_proposals'), ['ok', 'open']);
});

test('insignia: la tiene mientras dure la marca, y se ve en los agradecimientos', async () => {
  const { ref, com, send } = await setup();
  await send('ana', 'descent', { sid: 'ara', date: day, credit: 'Ana' });
  const has = async (who) => (await com(who, `mine?cid=navegador-de-${who}-0`)).badges.find((x) => x.id === 'confianza').level;
  const shown = async () => ((await com('', 'credits/ara')).credits[0].badges || []).some((x) => x.id === 'confianza');
  assert.deepEqual([await has('ana'), await has('pep'), await shown()], [1, 0, true]);
  await ref('jefa', 'admin', { uid: 'ana', kind: 'confianza', on: false });
  assert.deepEqual([await has('ana'), await shown()], [0, false]);
});
