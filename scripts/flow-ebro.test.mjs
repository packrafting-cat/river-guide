// Histórico diario del SAIH Ebro sin caudal en directo: API, día suelto y bloque de la ficha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/api/flow/[[path]].js';
import { parseNow } from '../public/js/saih-ebro-directo.js';
import { mountFlow, mountFlowStatus } from '../public/js/flow-live.js';

const DAY = 864e5, d8 = (t) => Number(new Date(t).toISOString().slice(0, 10).replaceAll('-', ''));
const today = Math.floor(Date.now() / DAY) * DAY;
const days = Array.from({ length: 800 }, (_, i) => [d8(today - (800 - i) * DAY), 10 + (i % 5), 5, 40 + (i === 790 ? 500 : 0), 1, 0.9, 1.4]);
function env() {
  const sql = new DatabaseSync(':memory:');
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => { const r = sql.prepare(q).run(...a); return { meta: { rows_written: Number(r.changes) } }; }, all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  const files = { '/data/flow-stations.json': [{ src: 'saih-ebro', id: 'A047', name: 'Capella', url: 'https://www.saihebro.com/x', tramos: ['isabena'] }],
    '/data/sections/isabena.json': { id: 'isabena', country: 'España', flow: { stations: [{ src: 'saih-ebro', id: 'A047', api: false }] } },
    '/data/caudal-historico/saih-ebro/A047.json': { days } };
  return { DB: { prepare: (q) => st(q), batch: async (l) => { const o = []; for (const x of l) o.push(await x.run()); return o; } },
    ASSETS: { fetch: async (u) => { const f = files[new URL(u).pathname]; return f ? Response.json(f) : new Response('<html>', { headers: { 'content-type': 'text/html' } }); } } };
}
// Sin conexión con las fuentes: solo cuenta el histórico guardado.
async function call(path) {
  const old = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('sin conexión'); };
  try { return await (await onRequest({ request: new Request(`https://x/api/flow/${path}`), env: env(), params: { path: path.split('?')[0].split('/') }, waitUntil() {} })).json(); } finally { globalThis.fetch = old; }
}

test('la API da el histórico con sus extremos reales y sin valor actual', async () => {
  const x = await call('saih-ebro/A047?days=365');
  assert.equal(x.last, null);
  assert.ok(x.series.length >= 363 && x.series.every((p) => p.length === 3));
  assert.equal(x.stats.q.max, 540);
  assert.equal(x.daily.extremes, true);
  assert.equal(d8(x.daily.until), days.at(-1)[0]);
  assert.ok((await call('saih-ebro/A047?days=all')).series.length > 0);
});
test('el caudal de un día pasado sale del histórico', async () => {
  const [d] = days[100], iso = `${d}`.replace(/(....)(..)(..)/, '$1-$2-$3');
  const x = await call(`day?t=isabena&d=${iso}`);
  assert.deepEqual(x.readings[0].q, { v: days[100][1], min: 5, max: 40, mean: true });
});
test('la ficha enseña el histórico sin hacerlo pasar por caudal actual', async () => {
  const old = globalThis.fetch;
  const api = await call('saih-ebro/A047?days=365');
  api.series.splice(100, 60); // hueco de dos meses
  globalThis.fetch = async () => ({ json: async () => api });
  try {
    const body = { innerHTML: '', clientWidth: 600, querySelectorAll: () => [], querySelector: () => null };
    const root = { innerHTML: '', classList: { add() {} }, querySelector: (s) => (s === '.fl-body' ? body : null) };
    const d = { id: 'isabena', kind: 'river', flow: { stations: [{ src: 'saih-ebro', id: 'A047', api: false, name: 'SAIH Ebro', label: 'Capella', url: 'https://www.saihebro.com/x' }], ranges: [{ src: 'Rivermap', on: 'q', min: 5, gmin: 8, gmax: 20, max: 40 }] } };
    mountFlow(root, d);
    await new Promise((r) => setTimeout(r, 5));
    assert.match(body.innerHTML, /Sin caudal en directo/);
    assert.match(body.innerHTML, /Histórico hasta el/);
    assert.equal(body.innerHTML.match(/class="line" d="([^"]+)"/)[1].match(/M/g).length, 2); // no une el hueco
    assert.doesNotMatch(body.innerHTML, /fl-now|fl-val|fl-status|medias diarias: los picos/);
    await mountFlowStatus(root, d);
    assert.match(root.innerHTML, /Sin información de caudal en tiempo real/);
    assert.doesNotMatch(root.innerHTML, /histórico\)/);
  } finally { globalThis.fetch = old; }
});

// Filas con la forma real de la web del SAIH (24/12/2026).
const p2 = (n) => String(n).padStart(2, '0');
const stamp = (t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).map((x) => [x.type, x.value])); return `${p.day}/${p.month}/${p.year} ${p2(p.hour)}:${p.minute}`; };
const row = (tag, val, t, dir) => `<tr> <td role='cell' aria-label='Señal X'><a href='/tiempo-real/grafica-senal-${tag}-x'>X</a></td> <td role='cell' aria-label='Valor ${val}'></td> <td role='cell' aria-label='Fecha ${stamp(t)}'></td> <td role='cell' aria-label='Tendencia ${dir}'></td></tr>`;
const T0 = Math.floor((Date.now() - 20 * 6e4) / 6e4) * 6e4;
test('valor actual del SAIH: coma decimal, miles, hora de España y tendencia', () => {
  const x = parseNow(row('A059H17NRIO1', '0,90 m', T0, 'derecha') + row('A059H65QRIO1', '1.053,5 m³/s', T0, 'abajo') + row('A059H85PQUIN1', '0,0 l/m²', T0, 'derecha') + row('A172G66QRIO2', '9 m³/s', T0, 'arriba'));
  assert.deepEqual(x.last, { t: T0, q: 1053.5, tq: T0, h: 0.9, th: T0 });
  assert.equal(x.trend.q.dir, 'down');
});
test('valor actual: sin señal de río, con otra unidad, negativo o del futuro no se enseña nada', () => {
  assert.equal(parseNow(row('E051Z01NEMBA1', '500 msnm', T0, 'derecha')), null);
  assert.equal(parseNow(row('A059H65QRIO1', '28100 l/s', T0, 'derecha')), null);
  assert.equal(parseNow(row('A059H65QRIO1', '-1 m³/s', T0, 'derecha')), null);
  assert.equal(parseNow(row('A059H65QRIO1', '28,1 m³/s', Date.now() + 36e5 * 2, 'derecha')), null);
  assert.equal(parseNow(undefined), null);
});
test('con lectura del navegador, el resumen dice el estado y el bloque separa ahora e histórico', async () => {
  const old = globalThis.fetch, api = await call('saih-ebro/A047?days=365');
  globalThis.fetch = async (u) => ({ ok: true, json: async () => (String(u).startsWith('https://www.saihebro.com/') ? { VALORES_ACTUALES: row('A040G65QRIO1', '12,5 m³/s', T0, 'arriba') } : api) });
  try {
    const body = { innerHTML: '', clientWidth: 600, querySelectorAll: () => [], querySelector: () => null };
    const root = { innerHTML: '', classList: { add() {} }, querySelector: (s) => (s === '.fl-body' ? body : null) };
    const d = { id: 'ara', kind: 'river', grade: 'III', flow: { stations: [{ src: 'saih-ebro', id: 'A040', api: false, name: 'SAIH Ebro', label: 'Boltaña', url: 'https://www.saihebro.com/x' }], rangeStation: 'saih-ebro:A040', ranges: [{ src: 'Rivermap', on: 'q', min: 5, gmin: 8, gmax: 20, max: 40 }] } };
    mountFlow(root, d);
    await new Promise((r) => setTimeout(r, 5));
    assert.match(body.innerHTML, /12,5|13 m³\/s/);
    assert.match(body.innerHTML, /Histórico hasta el/);
    assert.doesNotMatch(body.innerHTML, /Sin caudal en directo/);
    await mountFlowStatus(root, d);
    assert.match(root.innerHTML, /Nivel ideal/);
    assert.match(root.innerHTML, /↗ sube/);
    // El rango es de otra estación, o de una guía que no dice cuál: hay valor, pero ningún veredicto.
    for (const flow of [{ ...d.flow, rangeStation: 'saih-ebro:A102' }, { ...d.flow, rangeStation: undefined }, { ...d.flow, ranges: [{ ...d.flow.ranges[0], src: 'whitewater.guide' }] }]) {
      await mountFlowStatus(root, { ...d, flow });
      assert.match(root.innerHTML, /es de otra estación/);
      assert.doesNotMatch(root.innerHTML, /Nivel ideal|fs-r /);
    }
  } finally { globalThis.fetch = old; }
});

test('la página del tramo lleva la estación del rango (si no, no habría veredicto)', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('./section-pages.mjs', import.meta.url), 'utf8');
  assert.match(src, /ranges: f\.ranges \|\| null, \.\.\.\(f\.rangeStation \? \{ rangeStation/);
});
