import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewQueue, pendingSplit, isHazard } from '../public/js/review-checks.js';

const NOW = Date.parse('2026-12-23T12:00:00Z'), date = '2026-12-20T10:00:00Z';
const index = [{ id: 'esera-t1', r: 'Ésera', s: 'T1', k: 12, p: [42.5, 0.5], e: [42.4, 0.45] }];
const d = (o = {}) => ({ id: 1, sid: 'esera-t1', day: '2026-07-01', companions: ['Ana'], albums: [], status: 'open', date, extra: {}, ...o });
const one = (o, more = {}) => reviewQueue({ community: { descents: [d(o)], ...more }, index }, NOW)[0];
const run = (o) => reviewQueue({ ...o, index }, NOW);

test('un descenso normal pasa las comprobaciones; las correcciones y propuestas nunca van en bloque', () => {
  const it = one();
  assert.deepEqual([it.level, it.clean, it.days], [3, true, 3]);
  const c = run({ community: { corrections: [{ id: 1, sid: 'esera-t1', text: 'El desembarque está más abajo', date }] } })[0];
  assert.deepEqual([c.level, c.clean], [1, false]);
  const p = run({ proposals: [{ id: 'x', status: 'pending', kind: 'edit', sid: 'esera-t1', fields: { grade: 'III' }, created: date }] })[0];
  assert.equal(p.clean, false);
});
test('lo dudoso de un descenso no se publica en bloque', () => {
  assert.equal(one({ day: '' }).clean, false);
  assert.equal(one({ sid: 'no-existe' }).clean, false);
  assert.equal(one({ albums: ['https://example.com'] }).clean, false);
  assert.equal(one({ extra: { minutes: 20 } }).clean, false);
  assert.equal(one({ extra: { minutes: 180 } }).clean, true);
  assert.equal(one({ extra: { flow: { check: { ok: false } } } }).clean, false);
  assert.equal(one({}, { descentsClosed: [d({ id: 9, status: 'ok', companions: ['ana '] })] }).clean, false);
  assert.equal(one({}, { descentsClosed: [d({ id: 9, status: 'rejected' })] }).clean, true);
  assert.equal(one({}, { descentsClosed: [d({ id: 9, status: 'ok', companions: ['Luis'] })] }).clean, true);
});
test('los posibles peligros van primero y nunca en bloque', () => {
  const q = run({ community: {
    descents: [d({ extra: { hazards: 'algo raro en el km 3' } })],
    comments: [{ id: 2, sid: 'esera-t1', stars: 5, text: 'Precioso', date }],
    corrections: [{ id: 3, sid: 'esera-t1', text: 'Hay un ÁRBOL cruzado', date: '2026-12-01T10:00:00Z' }, { id: 4, sid: 'esera-t1', text: 'Falta el parking', date }],
  } });
  assert.deepEqual(q.map((x) => [x.type, x.id, x.level]), [['correction', 3, 0], ['descent', 1, 0], ['correction', 4, 1], ['comment', 2, 4]]);
  assert.deepEqual(q.filter((x) => x.clean).map((x) => x.id), [2]);
  assert.ok(isHazard('un sifón') && isHazard('albero in acqua') && isHazard('new strainer') && isHazard('arbre travessat'));
  assert.ok(!isHazard('la empresa de rafting') && !isHazard('Bonito tramo'));
});
test('propuestas: GPX lejos de la ficha y rutas repetidas', () => {
  const p = (o) => run({ proposals: [{ id: 'x', status: 'pending', created: date, fields: {}, ...o }] })[0];
  assert.equal(p({ kind: 'edit', sid: 'esera-t1', gpx: 'px', stats: { start: [42.5, 0.5], end: [42.4, 0.45] } }).checks[0].ok, true);
  assert.equal(p({ kind: 'edit', sid: 'esera-t1', gpx: 'px', stats: { start: [43.5, 0.5], end: [42.4, 0.45] } }).checks[0].ok, false);
  assert.match(p({ kind: 'new', fields: { river: 'esera', section: 'Otro', startLat: '42.5001', startLon: '0.5' } }).checks[0].text, /repetida/);
  assert.equal(p({ kind: 'new', fields: { river: 'Cinca', startLat: '42.1', startLon: '0.1' } }).checks.length, 0);
  assert.match(p({ kind: 'new', fields: { river: 'Cinca' } }).checks[0].text, /embarque/);
  assert.equal(run({ proposals: [{ id: 'x', status: 'imported', created: date, fields: {} }] }).length, 0);
});

test('la cuenta de la bandeja más lo de otras páginas da la de la barra', () => {
  const route = (id) => ({ id, status: 'pending', kind: 'new', created: '2026-12-23T10:00:00Z', fields: { river: 'Wind' } });
  const queue = reviewQueue({ proposals: [route(1), route(2), route(3)], outings: [{ id: 9, sid: 'x', date: '2026-12-26T10:00:00Z', people: [] }] });
  const work = [{ n: 3, text: 'propuestas de ruta', url: '/admin/revision/' }, { n: 1, text: 'foto subida', url: '/admin/galeria/' }];
  const r = pendingSplit(queue, work);
  assert.deepEqual([r.here, r.waiting, r.elsewhere.map((x) => [x.n, x.place])], [3, 1, [[1, 'Galería']]]);
  assert.equal(r.here + r.elsewhere.reduce((n, x) => n + x.n, 0), work.reduce((n, x) => n + x.n, 0));
  assert.deepEqual(pendingSplit([]), { here: 0, waiting: 0, elsewhere: [] });
});
