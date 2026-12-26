// SAIH Ebro: lecturas del Observatorio GOTA, con RiverMap de reserva.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GOTA } from '../functions/_lib/flow-gota.js';
import { saihEbroFetch, saihEbroReady } from '../functions/_lib/flow-saih-ebro.js';
import { SOURCES } from '../functions/_lib/flow-sources.js';
import { flowAlertList, gaugeStations } from './gauges.mjs';

const HOUR = 36e5, MIN = 6e4, T = Math.floor((Date.now() - 20 * MIN) / (15 * MIN)) * 15 * MIN;
const KEY = { RIVERMAP_API_KEY: '11111111-2222-3333-4444-555555555555' };
const chart = (unit, v, last = T) => Response.json({ dates: [3, 2, 1, 0].map((n) => new Date(last - n * 15 * MIN).toISOString()), values: Array(4).fill(v), productUnits: unit });
const isFlow = (u) => u.includes('75e6-bddc');
/** gota y river: qué contesta cada servicio. Devuelve el resultado y cuántas consultas ha recibido cada uno. */
async function read(id, env, { gota, river }) {
  const old = globalThis.fetch, n = { gota: 0, river: 0 };
  globalThis.fetch = async (u) => { const k = String(u).startsWith('https://observatorioagua.miteco.es/') ? 'gota' : 'river'; n[k]++; return (k === 'gota' ? gota : river)(String(u)); };
  try { return { ...await saihEbroFetch(id, Date.now() - 2 * HOUR, env).catch((error) => ({ error })), n }; } finally { globalThis.fetch = old; }
}
const down = () => new Response('', { status: 503 });
const river = () => Response.json({ readings: { m3s: [{ ts: T / 1000, v: 99 }], cm: [{ ts: T / 1000, v: 130 }] } });
const good = (u) => (isFlow(u) ? chart('m³/s', 20.1) : chart('m', 0.76));

test('con GOTA al día no se consulta RiverMap', async () => {
  const x = await read('A059', KEY, { gota: good, river });
  assert.deepEqual([x.points.at(-1), x.n.river], [{ t: T, q: 20.1, h: 0.76 }, 0]);
});
test('Fraga: el nivel parado en GOTA lo pone RiverMap, y el caudal sigue siendo el de GOTA', async () => {
  const x = await read('A017', KEY, { gota: (u) => (isFlow(u) ? chart('m³/s', 12.62) : chart('m', 0.98, T - 46 * HOUR)), river });
  assert.deepEqual(x.points.at(-1), { t: T, q: 12.62, h: 1.3 });
});
test('si GOTA falla, RiverMap; si fallan los dos, el error los nombra', async () => {
  assert.equal((await read('A059', KEY, { gota: down, river })).points.at(-1).q, 99);
  assert.match((await read('A059', KEY, { gota: down, river: down })).error.message, /^GOTA: HTTP 503 · RiverMap: HTTP 503$/);
  assert.match((await read('A026', KEY, { gota: down, river })).error.message, /^GOTA: HTTP 503$/);
});
test('si RiverMap falla, vale lo que haya dado GOTA', async () => {
  const x = await read('A017', KEY, { gota: (u) => (isFlow(u) ? chart('m³/s', 12.62) : Response.json({ dates: [], values: [], productUnits: 'm' })), river: down });
  assert.deepEqual([x.error, x.points.at(-1)], [undefined, { t: T, q: 12.62, h: null }]);
});
test('Ara en Broto solo da nivel', async () => {
  const x = await read('A383', KEY, { gota: (u) => (isFlow(u) ? Response.json({ dates: [], values: [], productUnits: 'm³/s' }) : chart('m', 0.39)), river });
  assert.deepEqual([x.points.at(-1).q, x.points.at(-1).h, x.n.river], [null, 0.39, 0]);
});
test('todas las estaciones de la hoja se leen, menos el embalse de Canelles', () => {
  const ids = JSON.parse(readFileSync(new URL('../public/data/flow-stations.json', import.meta.url), 'utf8')).filter((s) => s.src === 'saih-ebro').map((s) => s.id);
  assert.deepEqual(ids.filter((id) => !saihEbroReady(id, {})), ['E051']);
  assert.equal(new Set(Object.values(GOTA['saih-ebro']).map((s) => s.el)).size, Object.keys(GOTA['saih-ebro']).length);
  assert.match(SOURCES['saih-ebro'].credit, /SAIH Ebro.+GOTA/);
});
test('la ficha conserva el nombre de la hoja', () => {
  const [s] = gaugeStations('https://www.saihebro.com/tiempo-real/estacion-aforos-A026-ebro-arroyo', 'A026 Ebro Arroyo');
  assert.deepEqual([s.id, s.label, s.api], ['A026', 'A026 Ebro Arroyo', false]);
});
test('avisos: entran las que antes no se leían, y con dos estaciones manda la del rango', () => {
  const st = (...ids) => ids.map((id) => ({ src: 'saih-ebro', id, api: false }));
  const list = (flow) => flowAlertList([{ id: 'x', river: 'Ésera', kind: 'river', flow }]);
  const r = [{ src: 'Rivermap', on: 'q', min: 3, max: 20 }];
  assert.deepEqual(list({ stations: st('A145'), rangeStation: 'saih-ebro:A145', ranges: r })[0].stations, ['saih-ebro:A145']);
  assert.deepEqual(list({ stations: st('A145', 'A258'), rangeStation: 'saih-ebro:A258', ranges: r })[0].stations, ['saih-ebro:A258']);
});
