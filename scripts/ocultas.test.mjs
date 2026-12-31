/** «No mostrar en la app»: fuera de álbumes, galerías y fotos de un tramo; en administración se siguen viendo. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { elegirFotos } from '../functions/_lib/foton.js';
import { clavesOcultas, ocultas } from '../functions/_lib/ocultas.js';
import { publicas } from '../functions/_lib/fotos.js';
import { onRequestGet as album } from '../functions/api/album.js';
import { onRequest as picks } from '../functions/api/picks/[[path]].js';

const src = (n) => `https://lh3.googleusercontent.com/pw/${String(n).padStart(24, 'a')}`, T = 1767000000000;
function base() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  return { sql, db: { prepare: (q) => make(q), batch: async (l) => { const r = []; for (const s of l) r.push(await s.run()); return r; } } };
}
const pon = (db, n, oculta, x = {}) => elegirFotos(db, { fotos: [{ src: src(n), w: 4000, h: 3000, t: T + n, ...x }], oculta });

test('álbum: la quita al momento, aunque esté guardado, y vuelve al deshacer; administración las ve todas', async (t) => {
  const { db } = base(), guardado = new Map(); let pedidas = 0;
  globalThis.caches = { default: { match: async (k) => guardado.get(k.url)?.clone(), put: async (k, r) => { guardado.set(k.url, r); } } }; t.after(() => { delete globalThis.caches; });
  t.mock.method(globalThis, 'fetch', async () => { pedidas++; return new Response(`<title>Ter - Google Fotos</title>${[1, 2, 3].map((n) => `["${src(n)}",4000,3000]`).join('')}`); });
  const ve = async (x = '') => (await (await album({ request: new Request(`https://g.test/api/album?u=https://photos.app.goo.gl/a${x}`), env: { DB: db }, waitUntil: () => {} })).json()).photos.map((p) => Number(p.u.slice(-1)));
  assert.deepEqual(await ve(), [1, 2, 3], 'sin tabla todavía'); assert.deepEqual(await pon(db, 2, true), { ok: true }); assert.deepEqual(await ve(), [1, 3]); assert.deepEqual(await ve('&todas=1'), [1, 2, 3]);
  await pon(db, 2, false); assert.deepEqual(await ve(), [1, 2, 3]); assert.equal(pedidas, 1);
});
test('la misma foto en otro álbum también, y no es lo mismo que descartarla', async () => {
  const { db, sql } = base(); await pon(db, 1, true); const es = await ocultas(db);
  assert.deepEqual([es({ u: src(9), t: T + 1, w: 4000, h: 3000 }), es({ u: src(9), t: T + 1, w: 40, h: 30 }), es({ u: src(9) })], [true, false, false]);
  assert.equal(sql.prepare('SELECT nivel FROM foto_top').get().nivel, 0); assert.equal((await elegirFotos(db, { fotos: [{ src: src(1), w: 1, h: 1 }], oculta: 'si' })).error, 'Falta si se esconde.');
  assert.deepEqual(await clavesOcultas(db), { k: [src(1).slice(-14)] });
  assert.equal((await ocultas(null))({ u: src(1) }), false);
});
test('galería y destacada de un tramo, y fotos subidas', async () => {
  const { db, sql } = base(); await pon(db, 1, true); const pide = async (q = '') => (await (await picks({ request: new Request(`https://g.test/api/picks${q}`), env: { DB: db }, params: {} })).json()).picks.ter;
  await pide(); sql.prepare("INSERT INTO picks (key, row, feature, gallery, updated) VALUES ('ter', 1, ?, ?, '')").run(src(1), JSON.stringify([src(1), src(2)]));
  assert.deepEqual([(await pide()).feature, (await pide()).gallery], [null, [src(2)]]); assert.equal((await pide('?todas')).gallery.length, 2);
  const col = sql.prepare('PRAGMA table_info(fotos)').all(), mete = (id, web) => { const v = Object.fromEntries(col.filter((c) => c.notnull && c.dflt_value === null).map((c) => [c.name, /INT/i.test(c.type) ? 1 : 'x'])); Object.assign(v, { id, web, ctx: 'tramo:ter', estado: 'ok', vis: 'si' }); sql.prepare(`INSERT INTO fotos (${Object.keys(v)}) VALUES (${Object.keys(v).map(() => '?')})`).run(...Object.values(v)); };
  mete('a', 'webA00000000000000000000000'); mete('b', 'webB00000000000000000000000'); assert.equal((await publicas(db, 'tramo:ter')).fotos.length, 2);
  await elegirFotos(db, { fotos: [{ src: 'https://lh3.googleusercontent.com/d/webA00000000000000000000000', w: 9, h: 9 }], oculta: true }); assert.equal((await publicas(db, 'tramo:ter')).fotos.length, 1);
});
