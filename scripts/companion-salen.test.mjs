/** Galería de la ficha de un compañero: las fotos con su nombre en /admin/favoritas/. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { elegirFotos } from '../functions/_lib/foton.js';
import { nombresDe } from '../functions/_lib/companion-salen.js';
import { onRequest } from '../functions/api/companions/[[path]].js';

const src = (n) => `https://lh3.googleusercontent.com/pw/${String(n).padStart(24, 'a')}`, T = Date.UTC(2026, 10, 12, 10);
function base() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  return { sql, db: { prepare: (q) => make(q), batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } } };
}
const people = [{ id: 'ana', name: 'Ana Río', variants: ['Anita'], publish: true }, { id: 'leo', name: 'Leo', publish: false }, { id: 'ana-2', name: 'Ana R.', publish: false }];
async function monta(fotos, extra = {}) {
  const { sql, db } = base();
  sql.exec('CREATE TABLE companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)');
  for (const [k, v] of Object.entries({ data: { companions: people, rows: [] }, decisions: { comp: { 'ana-2': { mergeInto: 'ana' } } }, ...extra })) sql.prepare('INSERT INTO companions_admin VALUES (?, ?, ?)').run(k, JSON.stringify(v), '');
  for (const [n, x] of fotos) assert.deepEqual(await elegirFotos(db, { fotos: [{ src: src(n), w: 4000, h: 3000, t: T + n, donde: 'Ganges', ...x.foto }], ...x.pon }), { ok: true });
  return async (id) => { const r = await onRequest({ request: new Request(`https://g.test/api/companions/salen/${id}`), env: { DB: db }, params: { path: ['salen', id] } }); return { s: r.status, j: await r.json() }; };
}
const nums = (r) => r.j.fotos.map((f) => Number(f.url.slice(-1)));

test('salen las marcadas con su nombre, primero sin nadie más, y nunca descartadas, con defecto o escondidas', async () => {
  const ve = await monta([[1, { pon: { quien: ['Ana Río', 'Leo'], nivel: 3 } }], [2, { pon: { quien: ['anita'] } }], [3, { pon: { quien: ['Ana R.'], nivel: 1 } }], [4, { pon: { quien: ['Leo'] } }],
    [5, { pon: { quien: ['Ana Río'], nivel: -1 } }], [6, { pon: { quien: ['Ana Río'], defecto: 'borrosa' } }], [7, { pon: { quien: ['Ana Río'], oculta: true } }], [8, { foto: { t: T + 2 }, pon: { quien: ['Ana Río'] } }]]);
  const r = await ve('ana');
  assert.equal(r.s, 200); assert.equal(nums(r).length, 3); assert.equal(nums(r)[0], 3); assert.equal(nums(r)[2], 1);
  assert.deepEqual(Object.keys(r.j.fotos[0]), ['url', 'title']); assert.equal(r.j.fotos[0].title, 'Ganges · 12/11/2026');
  assert.ok(!JSON.stringify(r.j).includes('Leo'), 'no dice quién más sale');
});
test('sin ficha pública no hay fotos', async () => {
  const ve = await monta([[1, { pon: { quien: ['Leo'] } }]]);
  assert.equal((await ve('leo')).s, 404); assert.equal((await ve('nadie')).s, 404);
});
test('no repite las de su galería ni las que ha pedido retirar', async () => {
  const ve = await monta([1, 2, 3].map((n) => [n, { pon: { quien: ['Ana Río'] } }]), { 'photo:ana': { gallery: [{ url: src(1) + '=w800' }], fuera: [src(2)] } });
  assert.deepEqual(nums(await ve('ana')), [3]);
});
test('un nombre que vale para dos personas no vale para ninguna, y el de la ficha manda sobre las variantes', () => {
  const l = [{ id: 'a', name: 'Alvaro' }, { id: 'b', name: 'Álvaro Normand', variants: ['Álvaro', 'Alv'] }, { id: 'c', name: 'Otro', variants: ['Alv'] }];
  assert.deepEqual([...nombresDe('a', l)], ['alvaro']); assert.deepEqual([...nombresDe('b', l)], ['alvaro normand']);
});
