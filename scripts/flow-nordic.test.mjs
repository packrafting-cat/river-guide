import test from 'node:test';
import assert from 'node:assert/strict';
import { smhi, syke, nve, parseSyke, parseNve } from '../functions/_lib/flow-nordic.js';
import { gaugeStations } from './gauges.mjs';

/** Sustituye fetch durante una prueba: route(url, init) devuelve el JSON, o null para un 404. */
async function withFetch(route, fn) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); const b = route(String(url)); return new Response(JSON.stringify(b), { status: b ? 200 : 404 }); };
  try { return await fn(calls); } finally { globalThis.fetch = real; }
}
const H = 36e5;

test('SMHI: usa el caudal de 15 min y no mezcla la media diaria', async () => {
  const now = Date.now();
  await withFetch((u) => (u.includes('/2/station/957/period/latest-day') ? { value: [{ date: now - H, value: 2.23 }, { date: now - 2 * H, value: null }] } : u.includes('/1/') ? { value: [{ date: now - 9 * H, value: 99 }] } : null), async () => {
    assert.deepEqual((await smhi.fetch('957', now - 48 * H)).points, [{ t: now - H, q: 2.23, h: null }]);
  });
});

test('SMHI: sin datos de 15 min recurre a la media diaria, y sin nada da error', async () => {
  const now = Date.now();
  await withFetch((u) => (u.includes('/1/station/740/period/latest-day') ? { value: [{ date: now - 9 * H, value: 25.1 }] } : null), async () => {
    assert.equal((await smhi.fetch('740', now - 48 * H)).points[0].q, 25.1);
  });
  await withFetch(() => null, () => assert.rejects(smhi.fetch('740', now), /SMHI: sin datos/));
});

// Valores de la API del SYKE el 22/12/2026 (Oulankajoki).
const sykeJson = { value: [{ Paikka_Id: 1426, Aika: '2026-12-21T00:00:00', Arvo: '15.54', Lippu_id: 108 }, { Paikka_Id: 1426, Aika: '2026-12-20T00:00:00', Arvo: 15.45 }, { Paikka_Id: 1426, Aika: '2026-12-19T00:00:00', Arvo: null }] };
test('SYKE: media diaria en orden, sin huecos y en su día', async () => {
  const want = [{ t: Date.UTC(2026, 11, 20), q: 15.45, h: null }, { t: Date.UTC(2026, 11, 21), q: 15.54, h: null }];
  assert.deepEqual(parseSyke(sykeJson), want);
  await withFetch(() => sykeJson, async (calls) => {
    assert.deepEqual((await syke.fetch('1426', Date.UTC(2026, 11, 21))).points, want);
    assert.match(decodeURIComponent(calls[0].url), /Paikka_Id eq 1426 and Aika ge datetime'2026-12-18T00:00:00'/);
  });
});

const nveJson = { data: [
  { stationId: '2.145.0', parameter: 1001, observations: [{ time: '2026-12-22T04:00:00Z', value: 101.5 }, { time: '2026-12-22T05:00:00Z', value: null }] },
  { stationId: '2.145.0', parameter: 1000, observations: [{ time: '2026-12-22T04:00:00Z', value: 1.2 }] },
] };
test('NVE: junta caudal y nivel; la clave va en la cabecera y nunca en la URL', async () => {
  assert.deepEqual(parseNve(nveJson), [{ t: Date.UTC(2026, 11, 22, 4), q: 101.5, h: 1.2 }]);
  await withFetch(() => nveJson, async (calls) => {
    await nve.fetch('2.145.0', Date.now(), { NVE_API_KEY: 'prueba' });
    assert.equal(calls[0].init.headers['X-API-Key'], 'prueba');
    assert.ok(!calls[0].url.includes('prueba'));
  });
  await assert.rejects(nve.fetch('2.145.0', 0, {}), /NVE_API_KEY/);
});

test('Los enlaces de la hoja dan la estación', () => {
  const of = (u) => { const [s] = gaugeStations(u, 'x'); return [s.src, s.id, s.api]; };
  assert.deepEqual(of(syke.page('1426')), ['syke', '1426', true]);
  assert.deepEqual(of(smhi.page('2159')), ['smhi', '2159', true]);
  assert.deepEqual(of(nve.page('2.145.0')), ['nve', '2.145.0', false]); // sin API hasta que haya clave
});
