/** Privacidad y aviso legal: limpieza con plazo, resumen en los formularios y datos del titular. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { IP_TABLES, sweep } from '../functions/_lib/limpieza.js';
import { ensureActivity } from '../functions/_lib/activity.js';
import { OWNER, legalMain } from './legal-page.mjs';
import { privacyMain } from './privacy-page.mjs';
import { dataNote } from '../public/js/aviso-datos.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
function d1() {
  const sql = new DatabaseSync(':memory:');
  const make = (q, args = []) => ({
    bind: (...v) => make(q, v),
    async all() { return { results: sql.prepare(q).all(...args) }; },
    async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; },
  });
  return { sql, prepare: (q) => make(q), async batch(l) { for (const s of l) await s.run(); } };
}
const DAY = 864e5, NOW = Date.parse('2026-12-24T10:00:00Z'), ago = (d) => new Date(NOW - d * DAY).toISOString();

test('la huella de la IP se borra antes de 7 días y lo demás no se toca', async () => {
  const db = d1(), { sql } = db;
  for (const t of IP_TABLES.filter((x) => !['hazards', 'comments'].includes(x))) { // una tabla que aún no existe no para la limpieza
    sql.exec(`CREATE TABLE ${t} (id INTEGER, created TEXT, ip TEXT)`);
    sql.prepare(`INSERT INTO ${t} VALUES (1, ?, 'vieja'), (2, ?, 'nueva')`).run(ago(7), ago(1));
  }
  sql.exec('CREATE TABLE proposals (id INTEGER, created TEXT, iph TEXT); CREATE TABLE ai_use (iph TEXT, ts INTEGER)');
  sql.prepare("INSERT INTO proposals VALUES (1, ?, 'vieja'), (2, ?, 'nueva')").run(ago(7), ago(1));
  sql.prepare("INSERT INTO ai_use VALUES ('vieja', ?), ('nueva', ?)").run(NOW - 2 * DAY, NOW - 3600e3);
  assert.equal(await sweep(db, NOW), true);
  for (const t of IP_TABLES.filter((x) => !['hazards', 'comments'].includes(x))) assert.deepEqual(sql.prepare(`SELECT ip FROM ${t} ORDER BY id`).all().map((x) => x.ip), ['', 'nueva'], t);
  assert.deepEqual(sql.prepare('SELECT iph FROM proposals ORDER BY id').all().map((x) => x.iph), [null, 'nueva']);
  assert.deepEqual(sql.prepare('SELECT iph FROM ai_use').all().map((x) => x.iph), ['nueva']);
  assert.equal(await sweep(db, NOW + 3600e3), false, 'como mucho una vez cada 6 horas');
  assert.equal(await sweep(db, NOW + 6 * 3600e3), true);
});
test('se borra la actividad de quien la ha desactivado; por defecto se guarda', async () => {
  const db = d1(), { sql } = db;
  await ensureActivity(db);
  sql.exec("INSERT INTO act_people VALUES ('si', 0, 0), ('no', 1, 0)");
  for (const u of ['si', 'no', 'nunca']) sql.exec(`INSERT INTO act_days VALUES ('${u}', '2026-12-23'); INSERT INTO act_views VALUES ('${u}', 2026, 'a', 'r', '2026-12-23')`);
  await sweep(db, NOW);
  for (const t of ['act_days', 'act_views']) assert.deepEqual(sql.prepare(`SELECT uid FROM ${t}`).all().map((x) => x.uid).sort(), ['nunca', 'si'], t);
});
test('todos los formularios que piden datos llevan el resumen', () => {
  assert.match(dataNote('compra'), /Responsable.*borrarlos.*href="\/privacidad\/"/s);
  for (const [f, n] of [['comunidad', 3], ['hazards', 1], ['cover-proposals', 1], ['descensos', 1], ['descenso-asistente', 1], ['companion-wizard', 1], ['companion-proposals', 2], ['form-envio', 1], ['compra', 1], ['fotos', 1]]) assert.equal(read(`public/js/${f}.js`).split('dataNote(').length - 1, n, f);
});
test('los textos están traducidos y el pie enlaza el aviso legal', async () => {
  const known = new Set(Object.keys(JSON.parse(read('public/i18n/fr.json'))));
  const same = /^(NIF|ASOCIACIÓN|C\/ |info@|\d|Email)/;
  for (const h of [legalMain(), privacyMain(), dataNote(), dataNote('ficha'), dataNote('compra'), dataNote('fotos')]) for (const t of h.split(/<[^>]+>/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) assert.ok(known.has(t) || same.test(t), `sin traducir: ${t}`);
  for (const p of ['guia', 'compra', 'compras', 'privacidad', 'aviso-legal']) assert.match(read(`public/${p}/index.html`), /href="\/aviso-legal\/"/, p);
});
test('el aviso legal lleva el domicilio de la asociación (obligatorio antes de publicar)', () => {
  assert.ok(OWNER.address, 'falta OWNER.address en scripts/legal-page.mjs');
  for (const p of ['aviso-legal', 'privacidad']) assert.ok(read(`public/${p}/index.html`).includes(OWNER.address), p);
});
