import test from 'node:test';
import assert from 'node:assert/strict';
import { gaugeStations } from './gauges.mjs';
import { augasGalicia as G } from '../functions/_lib/flow-galicia.js';

const env = { METEOGALICIA_KEY: 'clave+de/prueba' };
const row = (x) => ({ idEstacion: 30552, dataUTC: '2026-12-23T12:10:00', valorCaudal: 14.2, valorNivel: 85, ...x });
async function read(fn, e = env) {
  const old = globalThis.fetch;
  globalThis.fetch = fn;
  try { return await G.fetch('30552', 0, e); } finally { globalThis.fetch = old; }
}
const reply = (list) => async () => new Response(JSON.stringify({ listEstadoActual: list }));

test('el enlace antiguo de MeteoGalicia da una estación con API; el buscador, no', () => {
  const [st] = gaugeStations('http://www2.meteogalicia.gal/servizos/AugasdeGalicia/estacionsinfo.asp?Nest=30552', 'Deza');
  assert.deepEqual([st.src, st.id, st.api], ['augas-galicia', '30552', true]);
  assert.equal(gaugeStations('https://servizos.meteogalicia.gal/mgafos/estacionshistorico/consultar.action')[0].api, false);
});

test('lee caudal y nivel (cm → m) y descarta los valores nulos', async () => {
  assert.deepEqual((await read(reply([row({ idEstacion: 1, valorCaudal: 99 }), row()]))).points, [{ t: Date.UTC(2026, 11, 23, 12, 10), q: 14.2, h: 0.85 }]);
  assert.equal((await read(reply([row({ valorCaudal: -9999 })]))).points[0].q, null);
});

test('no usa la lectura de otra estación ni una sin fecha', async () => {
  await assert.rejects(read(reply([row({ idEstacion: 1 })])), /sin datos/);
  await assert.rejects(read(reply([row({ dataUTC: null })])), /sin fecha/);
});

test('sin clave avisa, y un error nunca enseña la clave', async () => {
  await assert.rejects(read(reply([row()]), {}), /Falta la clave/);
  for (const f of [async (u) => { throw new Error(`fallo en ${u}`); }, async () => new Response('no', { status: 403 }), async (u) => new Response(`<html>${u}`)]) {
    await assert.rejects(read(f), (e) => /^MeteoGalicia/.test(e.message) && !/clave|prueba/.test(e.message));
  }
});
