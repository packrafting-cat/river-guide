import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/community/[[path]].js';

const PUBLIC = [{ id: 'ana-vieja', name: 'Ana Nueva' }, { id: 'leo', name: 'Leo' }, { id: 'eva', name: 'Eva' }];
const SHEET = [
  { id: 'ana-vieja', name: 'Ana Nueva', variants: ['Ana de Prueba', 'Leo'], publish: true },
  { id: 'leo', name: 'Leo', variants: ['Repe'], publish: true },
  { id: 'eva', name: 'Eva', variants: ['Repe'], publish: true },
  { id: 'privada', name: 'Privada', variants: ['Priv'], publish: false },
];
function world(sheet) {
  const sql = new DatabaseSync(':memory:');
  const make = (q, a = []) => ({ bind: (...v) => make(q, v), first: async () => sql.prepare(q).get(...a) ?? null, all: async () => ({ results: sql.prepare(q).all(...a) }), run: async () => ({ meta: { changes: Number(sql.prepare(q).run(...a).changes) } }) });
  const DB = { prepare: (q) => make(q), batch: async (l) => { for (const s of l) await s.run(); } };
  const env = { DB, ADMIN_TOKEN: 'secreto-de-prueba', ASSETS: { fetch: async () => Response.json(PUBLIC) } };
  const get = async (path) => { const r = await onRequest({ request: new Request(`https://test.example/api/community/${path}`), env, params: { path: path.split('/') }, waitUntil() {} }); return { s: r.status, text: await r.text() }; };
  return { sql, get, async add(names) {
    await get('descents/rio-prueba'); // crea las tablas
    if (sheet) { sql.exec('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT NOT NULL, updated TEXT NOT NULL)'); sql.prepare("INSERT OR REPLACE INTO companions_admin VALUES ('data', ?, '')").run(JSON.stringify({ companions: sheet })); }
    sql.prepare("INSERT INTO descents (sid, date, companions, albums, data, status, created) VALUES ('rio-prueba', '2026-12-13', ?, '[]', '{}', 'ok', '2026-12-13')").run(JSON.stringify(names));
  } };
}

test('un nombre antiguo sigue contando para la misma ficha, y sale con el de ahora', async () => {
  const w = world(SHEET); await w.add(['ana de prueba', 'Ana Nueva', 'Leo', 'Repe', 'Priv', 'Nadie']);
  const all = JSON.parse((await w.get('descents')).text).descents[0], one = await w.get('descents/rio-prueba'), d = JSON.parse(one.text).descents[0];
  assert.deepEqual(all.p, ['ana-vieja', 'leo']);
  assert.equal(all.po, 3);
  assert.deepEqual(d.crew, [{ n: 'Ana Nueva', id: 'ana-vieja' }, { n: 'Leo', id: 'leo' }]);
  assert.equal(d.others, 3);
  assert.doesNotMatch(one.text, /ana de prueba|Repe|Priv/i);
});

test('sin datos de la hoja valen los nombres públicos', async () => {
  const w = world(null); await w.add(['Leo', 'Ana de Prueba']);
  assert.deepEqual(JSON.parse((await w.get('descents')).text).descents[0].p, ['leo']);
});
