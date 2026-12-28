import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCommunity } from './community-descents.mjs';
const sections = [{ id: 'a', river: 'Ara', section: 'T1', country: 'España', km: 12, split: { river: 9 }, grade: 'III', gmax: 3, verified: true }, { id: 'b', river: 'Ter', section: 'T2', km: 5 }];
const own = () => [{ d: '2026-05-01', id: 'a', n: 1, kp: 9, p: ['ana'] }, { d: '2026-05-02', id: 'b', n: 0, kp: 0, v: 1 }];
const run = (list, e = own()) => ({ e, r: mergeCommunity(e, list, { sections, owner: 'sergi', fix: (id) => (id === 'viejo' ? 'a' : id) }) });

test('descenso nuevo: entra marcado como comunidad, con los km de río', () => {
  const { e, r } = run([{ sid: 'viejo', d: '2025-07-01', p: ['pep', 'pep'], po: 2 }]);
  assert.equal(r.added, 1); assert.equal(e.length, 3);
  assert.deepEqual([e[2].cm, e[2].id, e[2].kp, e[2].n, e[2].p, e[2].po], [1, 'a', 9, 1, ['pep'], 2]);
  assert.deepEqual(r.rows, [{ ids: ['pep'], id: 'a', d: '2025-07-01', kp: 9 }]);
});
test('mismo tramo y día que uno nuestro: no se duplica y solo suma a quien faltaba', () => {
  const { e, r } = run([{ sid: 'a', d: '2026-05-01', p: ['ana', 'pep', 'sergi'], po: 0 }]);
  assert.equal(e.length, 2); assert.deepEqual(e[0].p, ['ana', 'pep']); assert.equal(e[0].cm, undefined);
  assert.deepEqual(r.rows.map((x) => x.ids), [['pep']]);
});
test('dos personas envían el mismo descenso', () => {
  const { e, r } = run([{ sid: 'a', d: '2025-01-01', p: ['x'] }, { sid: 'a', d: '2025-01-01', p: ['y'] }]);
  assert.equal(e.length, 3); assert.deepEqual(e[2].p, ['x', 'y']); assert.deepEqual([r.added, r.joined], [1, 1]);
});
test('una visita nuestra no es un descenso', () => { assert.equal(run([{ sid: 'b', d: '2026-05-02', p: ['x'] }]).e.length, 3); });
test('fechas aproximadas: fuera del calendario y sin repetir lo que ya consta', () => {
  const { e, r } = run([{ sid: 'a', d: '2026', p: ['ana'] }, { sid: 'a', d: '2026-05', p: ['sergi'] }, { sid: 'a', d: '2023', p: ['pep'] }, { sid: 'a', d: '2023-06', p: ['pep'] }, { sid: 'b', d: '', p: [] }, { sid: 'no-existe', d: '2020', p: [] }]);
  assert.equal(e.length, 2);
  assert.deepEqual(r.approx.map((x) => x.d), ['2023-06', '']);
  assert.equal(r.skipped, 1); assert.deepEqual(r.rows, [{ ids: ['pep'], id: 'a', d: null, kp: 9 }]);
});

test('álbum de un descenso de la comunidad: se pone en su día y no pisa el de la hoja', () => {
  const s = [{ id: 'a', river: 'Lor' }], add = (e, albums) => { mergeCommunity(e, [{ sid: 'a', d: '2026-12-27', p: ['x'] }], { sections: s, albums }); return e; };
  assert.deepEqual(add([], { _: 'nota', '2026-12-27|a': ['u'] })[0].f, ['u']); assert.equal(add([], { '2026-12-26|a': ['u'] })[0].f, undefined);
  assert.deepEqual(add([{ id: 'a', d: '2026-12-27', f: ['hoja'] }], { '2026-12-27|a': ['u'] })[0].f, ['hoja']);
});

test('los compañeros mal apuntados se corrigen, también en lo que suma cada uno', () => {
  const s = [{ id: 'a', river: 'Lor' }], e = [], people = { _: 'nota', '2026-12-27|a': { quita: ['max'], pon: ['max-prieto', 'x'] } };
  const r = mergeCommunity(e, [{ sid: 'a', d: '2026-12-27', p: ['x', 'max'] }, { sid: 'a', d: '2026-12-26', p: ['max'] }], { sections: s, people });
  assert.deepEqual(e.map((y) => y.p), [['x', 'max-prieto'], ['max']]);
  assert.deepEqual(r.rows.map((y) => y.ids), [['x', 'max-prieto'], ['max']]);
});

test('el álbum puesto al apuntar el descenso llega solo a su día, y se suma al que ya hubiera', () => {
  const s = [{ id: 'a', river: 'Lor' }], e = [{ id: 'a', d: '2026-12-26', f: ['hoja'] }];
  mergeCommunity(e, [{ sid: 'a', d: '2026-12-27', p: ['x'], f: ['u'] }, { sid: 'a', d: '2026-12-27', p: ['y'], f: ['u', 'v'] }, { sid: 'a', d: '2026-12-26', p: [], f: ['w'] }], { sections: s });
  assert.deepEqual(e.map((y) => y.f), [['hoja', 'w'], ['u', 'v']]);
});
