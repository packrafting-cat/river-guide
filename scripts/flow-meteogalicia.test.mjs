import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { augasGalicia, parseUtc, readStation, resetNetwork } from '../functions/_lib/flow-meteogalicia.js';
import { gaugeStations, applyGaugeReferences, flowAlertList, flowStationList, hasApiGauge } from './gauges.mjs';

const KEY = 'clave-de-prueba';
const env = { METEOGALICIA_KEY: ` ${KEY}\n` };
const net = { listEstadoActual: [
  { idEstacion: 30552, codigo: 140530, dataUTC: '2026-12-23T11:30:00', valorCaudal: 12.4, valorNivel: 88 },
  { idEstacion: 7, codigo: 141640, dataUTC: '2026-12-23T11:20:00', valorCaudal: '3,2', valorNivel: 40 },
  { idEstacion: 30546, codigo: 140515, dataUTC: '2026-12-23T11:30:00', valorCaudal: -9999 },
] };
async function withFetch(reply, fn) {
  const real = globalThis.fetch, calls = [];
  resetNetwork();
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return reply(String(url)); };
  try { return await fn(calls); } finally { globalThis.fetch = real; resetNetwork(); }
}

test('una sola petición para todas las estaciones, con el número antiguo o el nuevo', async () => {
  await withFetch(() => Response.json(net), async (calls) => {
    const [a, b] = await Promise.all([augasGalicia.fetch('30552', 0, env), augasGalicia.fetch('30440', 0, env)]);
    assert.deepEqual(a.points, [{ t: Date.UTC(2026, 11, 23, 11, 30), q: 12.4, h: null }]);
    assert.equal(b.points[0].q, 3.2);
    await assert.rejects(augasGalicia.fetch('30546', 0, env), /no da caudal/);
    await assert.rejects(augasGalicia.fetch('30554', 0, env), /no está ahora en servicio/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.redirect, 'manual');
    assert.ok(calls[0].url.endsWith(`?cod=${KEY}`)); // sin espacios ni saltos
  });
});

test('la clave no sale en ningún error', async () => {
  const replies = [
    (u) => { throw new Error(`fetch failed: ${u}`); },
    (u) => new Response(`Error en ${u}`, { status: 500 }),
    () => new Response(null, { status: 302, headers: { location: `https://otro.example/?cod=${KEY}` } }),
    () => new Response(`${KEY} no es válida`, { status: 200 }),
    () => Response.json({ error: `clave ${KEY}` }),
  ];
  for (const reply of replies) {
    await withFetch(reply, () => assert.rejects(augasGalicia.fetch('30552', 0, env), (e) => !`${e.stack} ${e.cause}`.includes(KEY) && /MeteoGalicia/.test(e.message)));
  }
  await withFetch(() => null, async (calls) => { await assert.rejects(augasGalicia.fetch('30552', 0, {}), /METEOGALICIA_KEY/); assert.equal(calls.length, 0); });
});

test('fechas en UTC y lecturas incompletas', () => {
  assert.equal(parseUtc('23/12/2026 11:30'), Date.UTC(2026, 11, 23, 11, 30));
  assert.equal(parseUtc('ayer'), null);
  assert.throws(() => readStation([{ idEstacion: 30552, valorCaudal: 1 }], '30552'), /fecha/);
});

test('los tramos gallegos: propio solo lo que se mide dentro del tramo', async () => {
  const config = JSON.parse(await readFile(new URL('./gauge-references.json', import.meta.url), 'utf8'));
  const u = 'http://www2.meteogalicia.gal/servizos/AugasdeGalicia/estacionsinfo.asp?Nest=30552';
  const sec = (id) => ({ id, kind: 'river', river: 'Deza', flow: { gauge: 'Deza', gaugeUrl: u, station: { src: 'augas-galicia', id: '30552', api: true }, stations: gaugeStations(u, 'Deza'), ranges: [{ src: 'whitewater.guide', on: 'q', min: 12, max: 50 }] } });
  const t4 = sec('deza-t4-canon-del-deza-clasico-clase-iv'), t5 = sec('deza-t5-bajo-deza');
  const list = [t4, t5];
  applyGaugeReferences(list, config);
  applyGaugeReferences(list, config); // repetirlo no cambia nada
  assert.equal(hasApiGauge(t4.flow), false);
  assert.equal(t4.flow.references.length, 1);
  assert.equal(t4.flow.references[0].direct, undefined);
  assert.equal(t5.flow.references, undefined);
  assert.deepEqual(flowAlertList(list).map((x) => x.id), [t5.id]);
  assert.deepEqual(flowStationList(list).map((s) => [s.id, s.tramos, s.referenceTramos]), [['30552', [t5.id], [t4.id]]]);
});

test('las referencias gallegas apuntan a tramos que existen', async () => {
  const config = JSON.parse(await readFile(new URL('./gauge-references.json', import.meta.url), 'utf8'));
  for (const [id, refs] of Object.entries(config)) {
    if (refs[0].url.includes('meteogalicia')) await readFile(new URL(`../public/data/sections/${id}.json`, import.meta.url));
  }
});
