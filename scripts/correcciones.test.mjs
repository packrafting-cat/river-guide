// Correcciones que no se pierden, peligros publicados desde una corrección y comentarios libres.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/community/[[path]].js';
import { pendingWork } from '../functions/_lib/digest.js';
import { reviewQueue } from '../public/js/review-checks.js';

function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), async first() { return sql.prepare(q).get(...a) ?? null; }, async all() { return { results: sql.prepare(q).all(...a) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...a).changes) } }; } });
  return { sql, prepare: (q) => make(q), async batch(l) { const r = []; for (const s of l) r.push(await s.run()); return r; } };
}
function site() {
  const env = { DB: d1(), ADMIN_TOKEN: 'fixture', ASSETS: { fetch: async () => Response.json([{ id: 'rio-a', r: 'Río', s: 'A' }]) } };
  const c = async (path, body, admin) => {
    const r = await onRequest({ request: new Request(`https://t.example/api/community/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(admin ? { authorization: 'Bearer fixture' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, params: { path: path.split('?')[0].split('/') }, waitUntil() {} });
    return { s: r.status, j: await r.json() };
  };
  return { env, c, admin: async () => (await c('admin?all=1', null, true)).j };
}
const cid = 'fixture-author-123456789', today = new Date().toISOString().slice(0, 10);
const text = 'Hay 2 o 3 troncos atravesados entre la presa y el pueblo. Con poca agua se pasan.';

test('aceptar no es aplicar: sigue a la vista, en el resumen y sin gotas hasta que se aplica', async () => {
  const { env, c, admin } = site();
  await c('correction', { sid: 'rio-a', cid, text, email: 'x@example.com', credit: 'Ana' });
  const id = (await admin()).corrections[0].id;
  assert.equal((await c(`admin/correction/${id}`, { status: 'accepted' })).s, 401);
  assert.equal((await c(`admin/correction/${id}`, { status: 'accepted' }, true)).s, 200);
  let a = await admin();
  assert.deepEqual([a.corrections.length, a.correctionsAccepted.length, a.closed.length], [0, 1, 0]);
  assert.equal(a.correctionsAccepted[0].email, 'x@example.com');
  assert.deepEqual((await pendingWork(env.DB)).map((x) => [x.one, x.n]), [['corrección aceptada sin aplicar', 1]]);
  assert.deepEqual((await c('credits/rio-a')).j.credits, []);
  assert.equal((await c(`mine?cid=${cid}`)).j.corrections[0].status, 'accepted');
  await c(`admin/correction/${id}`, { status: 'done' }, true);
  a = await admin();
  assert.deepEqual([a.correctionsAccepted.length, a.closed.length], [0, 1]);
  assert.equal((await pendingWork(env.DB)).length, 0);
});
test('un peligro sale en la ficha desde la corrección, sin confirmar, una sola vez y sin cerrar la corrección', async () => {
  const { c, admin } = site();
  await c('correction', { sid: 'rio-a', cid, text });
  const id = (await admin()).corrections[0].id, h = { kind: 'tree', place: 'Punto exacto sin confirmar', day: today, text: 'Dos o tres troncos' };
  assert.equal((await c(`admin/correction/${id}/hazard`, h)).s, 401);
  assert.equal((await c(`admin/correction/${id}/hazard`, { ...h, place: '' }, true)).s, 400);
  assert.equal((await c('admin/correction/99/hazard', h, true)).s, 404);
  assert.equal((await c(`admin/correction/${id}/hazard`, h, true)).s, 200);
  assert.deepEqual((await c('hazards/rio-a')).j.hazards, [{ kind: 'tree', place: h.place, text: h.text, day: today, confirmed: false }]);
  assert.equal((await c(`admin/correction/${id}/hazard`, { ...h, place: 'Otro sitio' }, true)).s, 409);
  const a = await admin();
  assert.deepEqual([a.corrections[0].hazardStatus, a.hazards.length], ['open', 1]);
  await c(`admin/hazard/${a.hazards[0].id}`, { status: 'gone' }, true);
  assert.equal((await c(`admin/correction/${id}/hazard`, { ...h, place: 'Otro sitio' }, true)).s, 200, 'si ya no está, se puede avisar de otro');
});
test('dejar la corrección como comentario: sale lo que escribe el equipo, nunca el email', async () => {
  const { c, admin } = site();
  await c('correction', { sid: 'rio-a', cid, text, email: 'x@example.com' });
  const id = (await admin()).corrections[0].id;
  assert.equal((await c(`admin/correction/${id}/comment`, { text })).s, 401);
  assert.equal((await c(`admin/correction/${id}/comment`, { text: 'Troncos entre la presa y el pueblo', name: '' }, true)).s, 200);
  assert.equal((await c(`admin/correction/${id}/comment`, { text: 'Otra vez' }, true)).s, 409);
  const pub = (await c('tramo/rio-a')).j;
  assert.deepEqual(pub.comments.map((x) => [x.stars, x.text, x.name]), [[null, 'Troncos entre la presa y el pueblo', '']]);
  assert.ok(!JSON.stringify(pub).includes('example.com'));
  const a = await admin();
  assert.deepEqual([a.corrections.length, a.corrections[0].commented], [1, 1]);
  await c(`admin/note/${a.notesReviewed[0].id}`, { status: 'rejected' }, true);
  assert.equal((await c('tramo/rio-a')).j.comments.length, 0, 'se puede retirar');
});
test('comentario libre: sin estrellas, varios por persona, no se ve hasta aprobarlo y no toca la media', async () => {
  const { env, c, admin } = site(), say = (t, o = {}) => c('comment', { sid: 'rio-a', cid, text: t, name: 'Ana', ...o });
  assert.equal((await say('')).s, 400); assert.equal((await say('hola', { sid: 'no' })).s, 400); assert.equal((await say('hola', { cid: '' })).s, 400);
  await say('robot', { web: 'x' });
  await say('¿Se puede aparcar arriba?'); await say('¿Se puede aparcar arriba?'); await say('Buen bar en el pueblo');
  await c('rate', { sid: 'rio-a', cid, stars: 4, text: 'Muy bonito' });
  assert.equal((await c('tramo/rio-a')).j.comments.length, 0);
  const a = await admin();
  assert.deepEqual(a.notes.map((x) => x.text), ['¿Se puede aparcar arriba?', 'Buen bar en el pueblo']);
  assert.deepEqual(reviewQueue({ community: a, index: [{ id: 'rio-a' }] }).map((x) => [x.type, x.clean]).sort(), [['comment', false], ['note', false], ['note', false]], 'sin cuenta, nunca en bloque');
  assert.equal((await c(`admin/note/${a.notes[0].id}`, { status: 'ok' })).s, 401);
  await c(`admin/note/${a.notes[0].id}`, { status: 'ok' }, true);
  await c(`admin/note/${a.notes[1].id}`, { status: 'rejected', note: 'Ya estaba' }, true);
  const pub = (await c('tramo/rio-a')).j;
  assert.deepEqual([pub.n, pub.avg, pub.comments.length], [0, null, 1], 'las estrellas sin cuenta no cuentan hasta aprobarlas');
  assert.deepEqual((await c(`mine?cid=${cid}`)).j.comments.map((x) => [x.status, x.note]), [['rejected', 'Ya estaba'], ['ok', null]]);
  assert.ok(!(await pendingWork(env.DB)).some((x) => x.one === 'comentario libre'));
});
