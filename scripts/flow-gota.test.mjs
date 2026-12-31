// SAIH Júcar: lecturas del Observatorio GOTA e histórico del Anuario de Aforos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { onRequest } from '../functions/api/flow/[[path]].js';
import { GOTA, gotaFetch, gotaRows, sumRows } from '../functions/_lib/flow-gota.js';
import { gaugeStations } from './gauges.mjs';
import { parseDaily } from './anuario-aforos-historico.mjs';
import { build, parseSai } from './sai-cantabrico-historico.mjs';
import { mountFlow, mountFlowStatus } from '../public/js/flow-live.js';

const HOUR = 36e5, T = Math.floor(Date.now() / 6e5) * 6e5;
const chart = (unit, v, n = 280) => ({ dates: Array.from({ length: n }, (_, i) => new Date(T - (n - i) * 6e5).toISOString().replace('.000Z', '+00:00')), values: Array(n).fill(v), productUnits: unit });
async function withFetch(fn, run) { const old = globalThis.fetch; globalThis.fetch = fn; try { return await run(); } finally { globalThis.fetch = old; } }
const gota = async (u) => Response.json(String(u).includes('75e6-bddc') ? chart('m³/s', 5.4) : chart('m', 0.7));

test('junta caudal y nivel, y pide como mucho 48 h', async () => {
  const urls = [];
  const { points } = await withFetch((u) => { urls.push(String(u)); return gota(u); }, () => gotaFetch('saih-jucar')('13670', Date.now() - 7 * 24 * HOUR));
  assert.equal(points.length, 280);
  assert.deepEqual([points[0].q, points[0].h], [5.4, 0.7]);
  const q = new URL(urls[0]).searchParams;
  assert.ok(Date.parse(q.get('to')) - Date.parse(q.get('from')) <= 48 * HOUR);
});
test('sin nivel vale igual; sin caudal, da error', async () => {
  const only = (ok) => async (u) => (String(u).includes('75e6-bddc') === ok ? gota(u) : new Response('', { status: 403 }));
  assert.equal((await withFetch(only(true), () => gotaFetch('saih-jucar')('13670', 0))).points[0].h, null);
  await assert.rejects(withFetch(only(false), () => gotaFetch('saih-jucar')('13670', 0)), /HTTP 403/);
  await assert.rejects(gotaFetch('saih-jucar')('1', 0), /no está emparejada/);
});
test('otra unidad u otra forma se rechaza; los valores vacíos o negativos no son caudal', () => {
  assert.throws(() => gotaRows(chart('l/s', 1), 'm³/s'), /unidad/);
  assert.throws(() => gotaRows({}, 'm³/s'), /no válida/);
  assert.deepEqual(gotaRows({ dates: ['2026-12-24T16:00:00+00:00', '2026-12-24T16:10:00+00:00', '2026-12-24T16:20:00+00:00'], values: [null, -1, 0], productUnits: 'm³/s' }, 'm³/s'), [[Date.UTC(2026, 11, 24, 16, 20), 0]]);
});
test('solo las estaciones emparejadas tienen datos; las demás del Júcar siguen como enlace', () => {
  const [a, b] = gaugeStations('https://saih.chj.es/aforos/13670/chart https://saih.chj.es/aforos/12901/chart', 'Aforo');
  assert.deepEqual([a.api, a.label], [true, 'Zagra']);
  assert.equal(b.api, false);
});
test('Cantábrico: una estación que solo da nivel, y el Sella por debajo del mínimo del libro', async () => {
  const only = async (u) => Response.json(String(u).includes('75e6-bddc') ? { dates: [], values: [], productUnits: 'm³/s' } : chart('m', 0.64));
  const { points } = await withFetch(only, () => gotaFetch('saih-cantabrico')('1298', 0));
  assert.deepEqual([points.at(-1).q, points.at(-1).h], [null, 0.64]);
  const e = env();
  await withFetch(gota, async () => {
    assert.equal((await call('saih-cantabrico/1293?days=7', e)).last.q, 5.4);
    await call('saih-cantabrico/1276?days=7', e);
    const l = (await call('levels', e)).tramos;
    assert.equal(l['sella-los-beyos-arrudo'].l, 'vlow'); // 5,4 con mínimo 20
    assert.equal(l['cares-t2-bajo-cares'].l, 'norange');
    const all = await call('saih-cantabrico/1276?days=all', e);
    assert.equal(new Date(all.daily.from).getUTCFullYear(), 1969);
    // Sobre el mínimo y sin máximo conocido, la ficha no puede decir «Dentro del rango».
    const body = { innerHTML: '', clientWidth: 600, querySelectorAll: () => [], querySelector: () => null };
    const root = { innerHTML: '', classList: { add() {} }, querySelector: (s) => (s === '.fl-body' ? body : null) };
    globalThis.fetch = async () => ({ json: async () => ({ ...all, last: { ...all.last, q: 60 } }) });
    mountFlow(root, JSON.parse(await readFile(new URL('../public/data/sections/sella-los-beyos-arrudo.json', import.meta.url), 'utf8')));
    await new Promise((r) => setTimeout(r, 20));
    assert.match(body.innerHTML, /60/);
    assert.doesNotMatch(body.innerHTML, /Dentro del rango/);
  });
});
test('Tajo: enlaces antiguos y nuevos, y las estaciones sin emparejar siguen como enlace', () => {
  const at = (u) => gaugeStations(u, 'Aforo')[0];
  assert.deepEqual(['https://saihtajo.chtajo.es/index.php?url=/tr/mapas/estacion:AR21#nav', 'https://saihtajo.chtajo.es/#estacion=30628', 'https://saihtajo.chtajo.es/#estacion=AR35-AR06-AR37']
    .map((u) => { const x = at(u); return [x.id, x.api]; }), [['AR21', true], ['30628', true], ['AR35-AR06-AR37', true]]);
  assert.equal(at('https://saihtajo.chtajo.es/index.php?url=/tr/mapas/estacion:AR47#nav').api, false);
  assert.equal(at('https://saihtajo.chtajo.es/index.php?url=/tr/mapas/ambito:AR/mapa:H1').api, false);
});
test('Tajo: la suma solo vale con todas las estaciones a la misma hora', async () => {
  assert.deepEqual(sumRows([[[1, 2], [2, 3], [3, 4]], [[1, 10], [3, 0.5]], [[3, 1], [1, 0]]]), [{ t: 1, q: 12, h: null }, { t: 3, q: 5.5, h: null }]);
  for (const s of Object.values(GOTA['saih-tajo'])) if (s.sum) assert.ok(s.sum.every((k) => GOTA['saih-tajo'][k].el));
  assert.equal((await withFetch(gota, () => gotaFetch('saih-tajo')('AR35-AR06-AR37', 0))).points.at(-1).q, 16.2);
  const one = async (u) => (String(u).includes(GOTA['saih-tajo'].AR06.el) ? new Response('', { status: 500 }) : gota(u));
  await assert.rejects(withFetch(one, () => gotaFetch('saih-tajo')('AR35-AR06-AR37', 0)), /HTTP 500/); // nunca una suma a medias
});
test('Tajo con los datos del repositorio: valor, crédito e histórico', async () => {
  const e = env();
  await withFetch(gota, async () => {
    const x = await call('saih-tajo/AR21?days=all', e);
    assert.equal(x.last.q, 5.4);
    assert.equal(x.daily.credit, 'Anuario de Aforos, MITECO');
    assert.equal(new Date(x.daily.from).getUTCFullYear(), 1974);
    assert.equal((await call('saih-tajo/AR35-AR06-AR37?days=7', e)).last.q, 16.2);
    const l = (await call('levels', e)).tramos;
    assert.equal(l['alberche-california'].l, 'vlow'); // 5,4 con mínimo 7
    assert.equal(l['alagon-camping-francia-cabaloria'].v, 16.2); // el rango 20–40 es de la suma de los tres ríos
  });
});
test('el Anuario: fechas, huecos, repetidos y estaciones ajenas', async () => {
  const st = await parseDaily(['indroea;fecha;altura;caudal', '8018;02/01/1950;0.1;3.5', '8018;01/01/1950;0.1;3', '8018;03/01/1950;0.1;', '8018;02/01/1950;0.1;4', '9999;01/01/1950;1;1'], [8018]);
  assert.deepEqual(st.get('8018').map((r) => r.slice(0, 2)), [[19500101, 3], [19500102, 4]]);
  await assert.rejects(parseDaily(['a;b;c;d'], [8018]), /cabecera/);
});
test('SAI Cantábrico: suma el día que falta, manda el Anuario y las que no tienen caudal guardan el nivel', () => {
  const st = parseSai('### 1293_caudal_medio_diario.csv\nValor;Fecha\n9;2022-09-28\n5;2022-09-30\n6;2024-02-28\n7;2026-12-23\n### 1298_nivel_medio_diario.csv\nValor;Fecha\n0.5;2023-12-31\n');
  const old = { credit: 'Anuario de Aforos · © M', days: [[20220929, 1, null, null, null, null, null], [20220930, 2, null, null, null, null, null]] };
  const j = build(old, st['1293'], 20261223);
  assert.deepEqual(j.days.map((r) => r.slice(0, 2)), [[20220929, 1], [20220930, 2], [20221001, 5], [20240229, 6]]);
  assert.deepEqual([j.anuario, j.until], [20220930, 20240229]);
  assert.deepEqual(build(j, st['1293'], 20261223), j); // repetirlo no cambia nada
  assert.deepEqual(build(null, st['1298'], 20261223).days, [[20240101, null, null, null, 0.5, null, null]]);
  assert.throws(() => parseSai('### otra.csv'), /bloque/);
});
test('Cantábrico con los datos del repositorio: sin hueco hasta hoy, y nivel donde no hay caudal', async () => {
  const e = env();
  await withFetch(gota, async () => {
    const x = await call('saih-cantabrico/1293?days=all', e);
    assert.equal(x.daily.credit, 'Anuario de Aforos, MITECO, y SAI Cantábrico');
    assert.ok(x.stats.q.days > 5800);
    const l = await call('saih-cantabrico/1298?days=all', e);
    assert.equal(l.daily.credit, 'SAI Cantábrico');
    assert.ok(l.stats.h.days > 2700);
    assert.ok((await call('day?t=sella-los-beyos-arrudo&d=2024-12-09', e)).readings[0].q.v > 50);
  });
});

function env() {
  const sql = new DatabaseSync(':memory:');
  const st = (q, a = []) => ({ bind: (...b) => st(q, b), run: async () => { const r = sql.prepare(q).run(...a); return { meta: { rows_written: Number(r.changes) } }; }, all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) || null });
  return { DB: { prepare: (q) => st(q), batch: async (l) => { const o = []; for (const x of l) o.push(await x.run()); return o; } },
    ASSETS: { fetch: async (u) => readFile(new URL(`../public${new URL(u).pathname}`, import.meta.url), 'utf8').then((x) => new Response(x, { headers: { 'content-type': 'application/json' } }), () => new Response('<html>', { headers: { 'content-type': 'text/html' } })) } };
}
const call = async (path, e) => (await onRequest({ request: new Request(`https://x/api/flow/${path}`), env: e, params: { path: path.split('?')[0].split('/') }, waitUntil() {} })).json();

test('con los datos del repositorio: valor actual, histórico con su hueco, día pasado, mapa y ficha', async () => {
  const e = env();
  await withFetch(gota, async () => {
    const x = await call('saih-jucar/13670?days=7', e);
    assert.equal(x.last.q, 5.4);
    assert.equal(x.stale, false);
    const all = await call('saih-jucar/13670?days=all', e);
    assert.equal(new Date(all.daily.from).getUTCFullYear(), 1946);
    assert.equal(new Date(all.daily.until).toISOString().slice(0, 10), '2022-09-30');
    assert.equal(all.stats.q.max, 107.2); // las estadísticas cuentan también lo anterior a 1970
    assert.ok(all.daily.gapTo > Date.now() - 4 * 24 * HOUR);
    const day = await call('day?t=turia-la-caballera-zagra&d=2020-05-01', e);
    assert.ok(day.readings[0].q.v > 0 && day.readings[0].q.mean);
    assert.equal((await call('levels', e)).tramos['turia-la-caballera-zagra'].l, 'low'); // 5,4 con mínimo 5 e ideal 8–10
    const body = { innerHTML: '', clientWidth: 600, querySelectorAll: (s) => (s === '[data-days]' ? [{ dataset: { days: 'all' }, addEventListener: (_, f) => { all.pick ||= f; } }] : []), querySelector: () => null };
    const root = { innerHTML: '', classList: { add() {} }, querySelector: (s) => (s === '.fl-body' ? body : null) };
    globalThis.fetch = async () => ({ json: async () => all });
    mountFlow(root, JSON.parse(await readFile(new URL('../public/data/sections/turia-la-caballera-zagra.json', import.meta.url), 'utf8')));
    await new Promise((r) => setTimeout(r, 20));
    all.pick(); // «Todo»
    await new Promise((r) => setTimeout(r, 20));
    assert.match(body.innerHTML, /sin datos hasta el/);
    assert.ok((body.innerHTML.match(/class="line" d="([^"]+)"/)[1].match(/M/g) || []).length >= 2, 'la línea se corta en el hueco');
  });
});
test('cada estación con código ROEA tiene su histórico guardado', async () => {
  for (const src of Object.keys(GOTA)) for (const [id, s] of Object.entries(GOTA[src])) if (s.roea) assert.ok(JSON.parse(await readFile(new URL(`../public/data/caudal-historico/${src}/${id}.json`, import.meta.url), 'utf8')).days.length > 300, `${src} ${id}`);
});

test('cuenca entera sin datos en GOTA: la API lo dice, la ficha avisa con la web de la confederación y se quita al volver', async () => {
  const e = env(), LAST = Date.now() - 50 * HOUR;
  const at = (t) => async (u) => Response.json(String(u).includes('75e6-bddc') ? { dates: [new Date(t).toISOString()], values: [5.4], productUnits: 'm³/s' } : { dates: [], values: [], productUnits: '' });
  const expire = (key) => e.DB.prepare('UPDATE flow_stations SET fetched = ?1 WHERE key LIKE ?2').bind(Date.now() - 2 * HOUR, key).run();
  await withFetch(at(LAST), () => call('saih-tajo/AR21?days=1', e));
  await withFetch(at(LAST), async () => {
    assert.equal((await call('saih-tajo/AR21?days=1', e)).basinOut, undefined); // una sola estación conocida no basta
    await call('saih-tajo/31279?days=1', e);
    const x = await call('saih-tajo/AR21?days=1', e);
    assert.equal(x.basinOut, true);
    const d = JSON.parse(await readFile(new URL('../public/data/sections/alberche-california.json', import.meta.url), 'utf8'));
    globalThis.fetch = async () => ({ json: async () => x });
    for (const [where, text] of [['page', /no está enviando datos de esta cuenca/], ['map', /fs-mini[\s\S]*El Ministerio no envía datos/]]) {
      const root = { innerHTML: '', querySelector: () => null };
      await mountFlowStatus(root, d, where);
      assert.match(root.innerHTML, text); assert.match(root.innerHTML, /href="https:\/\/saihtajo\.chtajo\.es\/[^"]*"[^>]*>SAIH Tajo ↗/);
    }
  });
  // GOTA caído (error) no es lo mismo: no se le echa la culpa a la cuenca.
  await expire('saih-tajo:%');
  await e.DB.prepare("UPDATE flow_stations SET error = 'GOTA: HTTP 500'").bind().run();
  await withFetch(async () => new Response('', { status: 500 }), async () => assert.equal((await call('saih-tajo/AR21?days=1', e)).basinOut, undefined));
  // Vuelve otra estación de la cuenca: el aviso se quita también en la que sigue parada.
  await expire('saih-tajo:31279');
  await withFetch(at(Date.now() - 2 * HOUR), () => call('saih-tajo/31279?days=1', e));
  await expire('saih-tajo:AR21');
  await withFetch(at(LAST), async () => { const x = await call('saih-tajo/AR21?days=1', e); assert.equal(x.error, null); assert.equal(x.basinOut, undefined); });
});
