import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { groupOutings, pastMeets, writePastMeets } from './quedadas-hechas.mjs';

const e = (d, r, p = [], o = {}) => ({ d, r, s: 'T', c: 'España', n: 1, id: r, ok: 1, p, ...o });
const at = { A: [42, 0], B: [42.2, 0.3], Lejos: [43, -8] }, pos = (x) => at[x.r];
const shape = (l) => groupOutings(l, pos).map((g) => g.map((x) => x.r).join(''));

test('días seguidos, una quedada; con un día en medio, dos', () => {
  assert.deepEqual(shape([e('2026-01-03', 'A'), e('2026-01-04', 'B'), e('2026-01-06', 'A')]), ['AB', 'A']);
  assert.deepEqual(shape([e('2025-12-31', 'A'), e('2026-01-01', 'B')]), ['AB']);
});
test('se separan si no coincide nadie, o si está lejos y nadie repite', () => {
  assert.equal(shape([e('2026-01-03', 'A', ['ana']), e('2026-01-04', 'A', ['luis'])]).length, 2);
  assert.equal(shape([e('2026-01-03', 'A', ['ana']), e('2026-01-04', 'Lejos')]).length, 2);
  assert.equal(shape([e('2026-01-03', 'A', ['ana']), e('2026-01-04', 'Lejos', ['ana'])]).length, 1);
});
test('expedición en una sola, sin visitas, sin salidas de nadie y sin nombres que no sean públicos', () => {
  const list = pastMeets({ sections: [], people: [{ id: 'ana', name: 'Ana' }, { id: 'eva', name: 'Eva' }, { id: 'sergi-tur', name: 'Sergi Tur' }], expeditions: [{ id: 'x', name: 'X', status: 'hecha', start: '2026-02-01', end: '2026-02-09', countries: ['España'], companions: [] }],
    calendar: [e('2026-02-01', 'A', ['ana']), e('2026-02-08', 'B'), e('2026-03-01', 'A'), e('2026-04-01', 'A', ['ana'], { n: 0 }), e('2026-05-01', 'A', ['ana', 'oculta'], { po: 2 }), e('2026-06-01', 'A', ['ana', 'eva'], { n: 0, cp: 1 }), e('2026-07-01', 'A', ['ana'], { n: 0, cp: 1 })] });
  assert.deepEqual(list.map((m) => m.x || m.d), ['2026-06-01', '2026-05-01', 'x']);
  assert.deepEqual(list[1].p, [['sergi-tur', 'Sergi Tur'], ['ana', 'Ana']]); assert.equal(list[1].more, 2); assert.doesNotMatch(JSON.stringify(list), /oculta/);
  assert.deepEqual(list[0].p, [['ana', 'Ana'], ['eva', 'Eva']]); assert.equal(list[2].t.length, 2);
});

test('un descenso aportado por otra persona no se junta con el del titular del día siguiente, salvo que repita alguien', () => {
  const dani = { d: '2026-07-21', id: 'irati', p: ['dani'], cm: 1 }, mine = { d: '2026-07-22', id: 'esera' };
  assert.equal(groupOutings([dani, mine]).length, 2);
  assert.equal(groupOutings([dani, { ...mine, p: ['dani'] }]).length, 1);
  assert.equal(groupOutings([dani, { ...dani, d: '2026-07-22' }]).length, 1);
});
test('lo que remó otra persona esos días en otro río no entra en la expedición', () => {
  const x = { id: 'x', name: 'X', status: 'hecha', start: '2026-03-20', end: '2026-03-22', countries: ['España'], companions: ['ana'] };
  const go = (p) => pastMeets({ sections: [], people: [{ id: 'ana', name: 'Ana' }, { id: 'eva', name: 'Eva' }, { id: 'sergi-tur', name: 'Sergi Tur' }], expeditions: [x], calendar: [e('2026-03-20', 'A', ['ana']), e('2026-03-21', 'B', p, { n: 0, cp: 1 })] }).find((m) => m.x).r;
  assert.deepEqual(go(['eva']), ['A']);
  assert.deepEqual(go(['ana']), ['A', 'B']);
});
test('al guardar queda un JSON que se puede leer, no un archivo vacío', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qh-')), file = (f) => path.join(dir, 'data', `${f}.json`);
  await mkdir(path.join(dir, 'data'));
  const data = { calendar: [e('2026-01-03', 'A', ['x', 'y'])], expediciones: [], index: [{ id: 'A', p: at.A }], companeros: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }] };
  for (const [f, v] of Object.entries(data)) await writeFile(file(f), JSON.stringify(v));
  await writePastMeets(dir, (f, text) => writeFile(f, text)); // como site-pages.mjs
  assert.equal(JSON.parse(await readFile(file('quedadas-hechas'), 'utf8')).length, 1);
  assert.ok(JSON.parse(await readFile(new URL('../public/data/quedadas-hechas.json', import.meta.url), 'utf8')).length > 100, 'el publicado tiene datos');
});
