// API de decisiones (con SQLite real en lugar de D1), orden para la hoja, Apps Script simulado y capa del mapa.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/rivermap/[[path]].js';
import { riverMapSection } from './rivermap-layer.mjs';

const TOKEN = 'clave-de-prueba';
function d1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql, args = []) => ({ bind: (...a) => st(sql, a), run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }), all: async () => ({ results: db.prepare(sql).all(...args) }), first: async () => db.prepare(sql).get(...args) || null });
  return { prepare: (sql) => st(sql) };
}
const client = (DB, token = TOKEN) => async (path, body) => {
  const r = await onRequest({ request: new Request(`https://x/api/rivermap/${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined }), env: { DB, ADMIN_TOKEN: TOKEN }, params: { path: path ? path.split('/') : [] } });
  return { status: r.status, ...(await r.json()) };
};
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const data = (o = {}) => ({ id: 1268, r: 'Bialka', s: 'Upper', c: 'Polonia', type: 'section', g: 'III', spots: '', p: [49.2, 20.1], e: [49.3, 20.2], km: 5.5, flow: { units: 'cm', lw: 100, mw: 130.5, hw: 200, mwMin: null, mwMax: null }, station: U(7), indirect: false, prohibited: false, date: '2026-12-21', ...o });
const item = (n, o = {}) => ({ uuid: U(n), action: 'add', hash: 'h', light: 'verde', data: data(), ...o });

/** Hoja de cálculo mínima para ejecutar el Apps Script de verdad. */
function fakeSheet(name, values) {
  const cell = (r, c) => values[r - 1]?.[c - 1] ?? '';
  const sh = {
    values, name, getName: () => name, getLastRow: () => values.length, getLastColumn: () => Math.max(...values.map((r) => r.length), 1), getMaxRows: () => 1000, setFrozenRows() {}, setFrozenColumns() {}, insertRowsAfter() {},
    getRange: (r, c, n = 1, m = 1) => { const g = {
      getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => cell(r + i, c + j))), getValue: () => cell(r, c), getDisplayValue: () => String(cell(r, c)).replace(/^(-?\d+)\.(\d+)$/, '$1,$2'), getFormula: () => '',
      setValues: (v) => { assert.equal(v.length, n); v.forEach((row, i) => { assert.equal(row.length, m); values[r - 1 + i] ||= []; row.forEach((x, j) => { values[r - 1 + i][c - 1 + j] = x; }); }); return g; },
      setValue: (v) => { values[r - 1][c - 1] = v; return g; }, setNumberFormats: (f) => { assert.equal(f.length, n); assert.equal(f[0].length, m); return g; }, setFontWeight: () => g, setBackground: () => g }; return g; },
  };
  return sh;
}
async function runScript(call, sheets, log = []) {
  // UrlFetchApp es síncrono: se piden antes las respuestas y se guardan los acuses.
  const orders = await call('export'), summary = await call('summary'); let served = false; const acks = [];
  const ss = { getSheetByName: (n) => sheets.find((s) => s.name === n) || null, getNumSheets: () => sheets.length, insertSheet: (n) => { const s = fakeSheet(n, []); sheets.push(s); return s; } };
  const res = (o) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(o) });
  const ctx = vm.createContext({ console: { log: (m) => log.push(m) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => TOKEN }) },
    UrlFetchApp: { fetch: (u, o) => { if (u.endsWith('/ack')) { acks.push(JSON.parse(o.payload)); return res({ ok: true }); } if (u.endsWith('/summary')) return res(summary); if (served) return res({ orders: [], more: false }); served = true; return res({ orders: orders.orders, more: false }); } } });
  vm.runInContext(readFileSync(new URL('./apps-script/importar-rivermap.gs', import.meta.url), 'utf8'), ctx);
  vm.runInContext('importarRiverMap()', ctx);
  for (const a of acks) await call('ack', a);
  return acks.flatMap((a) => a.items);
}
const objects = (sh) => sh.values.slice(1).map((r) => Object.fromEntries(sh.values[0].map((h, i) => [h, r[i] === undefined || r[i] === '' ? '' : String(r[i])])));

test('sin clave no se lee ni se escribe', async () => {
  const bad = client(d1(), 'otra-clave-malita');
  assert.equal((await bad('')).status, 401); assert.equal((await bad('', { items: [item(1)] })).status, 401);
});
test('capa pública: solo lo añadido, sin datos internos; al deshacer desaparece', async () => {
  const DB = d1(), call = client(DB), anon = client(DB, 'nadie');
  assert.deepEqual((await anon('capa')).sections, []);
  await call('', { items: [item(1), item(2, { action: 'discard', data: null }), item(3, { action: 'same', target: 'mio' }), item(4, { data: data({ id: 5110, s: 'Upper / Illegal', prohibited: true }) })] });
  const r = await anon('capa');
  assert.deepEqual([r.status, r.sections.map((s) => s.id), r.sections[1].ban, r.sections[0].flow.u], [200, ['rm-1268', 'rm-5110'], 1, 'cm']);
  assert.deepEqual(r.links, { mio: 1268 });
  assert.ok(!/updated|light|hash|sem/i.test(Object.keys(r.sections[0]).join()));
  await call('', { items: [item(1, { action: 'none', data: null })] });
  assert.equal((await anon('capa')).sections.length, 1);
  assert.equal((await anon('capa', { items: [item(1)] })).status, 401);
});
test('lote de 300, todo o nada, y límite', async () => {
  const call = client(d1());
  assert.equal((await call('', { items: Array.from({ length: 300 }, (_, i) => item(i + 1)) })).saved, 300);
  assert.equal((await call('', { items: Array.from({ length: 301 }, (_, i) => item(i + 1)) })).status, 400);
  assert.equal((await call('', { items: [item(900), item(901, { action: 'borrar' })] })).status, 400);
  assert.equal(Object.keys((await call('')).decisions).length, 300);
  const e = await call('export'); assert.equal(e.orders.length, 150); assert.equal(e.more, true);
});
test('añadir → pestaña → capa; prohibido con aviso en la descripción', async () => {
  const call = client(d1()), sheets = [];
  await call('', { items: [item(1), item(2, { light: 'naranja', data: data({ id: 5110, s: 'Upper / Illegal', prohibited: true, r: '=HYPERLINK("x")' }) })] });
  assert.equal((await runScript(call, sheets)).length, 2);
  const rows = objects(sheets[0]);
  assert.equal(rows.length, 2); assert.match(rows[1]['Descripción'], /^⚠️ Posible prohibición/); assert.equal(rows[1]['Río'][0], "'");
  const s = riverMapSection(rows[0]);
  assert.deepEqual([s.id, s.p, s.flow.u, s.flow.mid, s.g1, s.ban], ['rm-1268', [49.2, 20.1], 'cm', 130.5, 3, 0]);
  assert.equal(riverMapSection(rows[1]).ban, 1);
  assert.equal((await call('export')).orders.length, 0);
  assert.equal((await call('')).decisions[U(1)].s, 1);
});
test('deshacer: antes de pasar a la hoja desaparece; después, Publicar = n y sin duplicar al volver', async () => {
  const call = client(d1()), sheets = [];
  await call('', { items: [item(1)] }); await call('', { items: [item(1, { action: 'none', data: null })] });
  assert.equal((await call('export')).orders.length, 0); assert.deepEqual((await call('')).decisions, {});
  await call('', { items: [item(1)] }); await runScript(call, sheets);
  await call('', { items: [item(1, { action: 'discard', data: null })] }); await runScript(call, sheets);
  assert.equal(objects(sheets[0])[0].Publicar, 'n'); assert.equal(riverMapSection(objects(sheets[0])[0]), null);
  await call('', { items: [item(1)] }); await runScript(call, sheets);
  assert.equal(objects(sheets[0]).length, 1); assert.equal(objects(sheets[0])[0].Publicar, 's');
});
test('si cambia mientras se exporta, sigue pendiente', async () => {
  const call = client(d1());
  await call('', { items: [item(1)] });
  await call('ack', { items: [{ uuid: U(1), updated: '2000-01-01', op: 'guardar' }] });
  assert.equal((await call('export')).orders.length, 1);
});
test('«Es el mismo»: solo celdas vacías y nunca mezcla unidades ni rangos', async () => {
  const H = ['id', 'Rivermap ID', 'Rivermap UUID', 'riverMapUrl', 'Rivermap Level', 'Rivermap Min', 'Good', 'Rivermap Max', 'Rivermap Units', 'Rivermap Good Min', 'Rivermap Good Max', 'Rivermap Station UUID', 'Rivermap License'];
  const rutas = fakeSheet('Rutas', [H, ['vacia'], ['igual', '', '', 'https://mio', 'IV', '100', '', '200'], ['otra-unidad', '', '', '', '', '10', '', '', 'm³/s'], ['otro-rango', '', '', '', '', '5', '20-70', '50'], ['otro-tramo', '', U(99)]]
    .map((r) => H.map((_, i) => r[i] ?? '')));
  const call = client(d1());
  await call('', { items: ['vacia', 'igual', 'otra-unidad', 'otro-rango', 'otro-tramo', 'no-existe'].map((target, i) => item(i + 1, { action: 'same', target })) });
  const done = await runScript(call, [rutas]);
  const r = Object.fromEntries(objects(rutas).map((x) => [x.id, x]));
  assert.deepEqual([r.vacia['Rivermap Min'], r.vacia['Rivermap Units'], r.vacia['Rivermap UUID']], ['100', 'cm', U(1)]);
  assert.deepEqual([r.igual['Rivermap Units'], r.igual.riverMapUrl, r.igual['Rivermap Level']], ['cm', 'https://mio', 'IV']);
  assert.deepEqual([r['otra-unidad']['Rivermap Units'], r['otra-unidad']['Rivermap Max']], ['m³/s', '']);
  assert.deepEqual([r['otro-rango']['Rivermap Units'], r['otro-rango'].Good], ['', '20-70']);
  assert.equal(r['otro-tramo']['Rivermap ID'], '');
  assert.equal(done.filter((x) => x.msg).length, 4);
});
test('capa: sin unidades no hay números; sin coordenadas o Publicar = n no sale', () => {
  const row = { UUID: U(1), ID: '5', 'Río': 'X', Latitud: '42,5', Longitud: '1,5', Publicar: 's', 'Mín': '5' };
  assert.equal(riverMapSection(row).flow, null); assert.equal(riverMapSection({ ...row, Unidades: 'cm' }).flow.min, 5);
  assert.deepEqual(riverMapSection(row).p, [42.5, 1.5]);
  assert.equal(riverMapSection({ ...row, Latitud: '' }), null); assert.equal(riverMapSection({ ...row, Publicar: 'n' }), null);
});
test('el registro cuenta cómo va: pendientes, tanda, filas y resumen', async () => {
  const call = client(d1()), sheets = [], log = [];
  await call('', { items: [item(1), item(2)] });
  await runScript(call, sheets, log);
  const text = log.join('\n');
  assert.match(text, /2 tramos pendientes/); assert.match(text, /Tanda 1: 2 tramos/); assert.match(text, /2 filas nuevas, 0 actualizadas/);
  assert.match(text, /2 hechos, quedan 0/); assert.match(text, /Terminado: 2 tramos/);
  const again = []; await runScript(call, sheets, again);
  assert.deepEqual(again, ['No hay nada pendiente.']);
});
