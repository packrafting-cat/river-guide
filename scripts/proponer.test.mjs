// Aportar sin GPX: lectura de coordenadas y aviso de tramo existente. node --test scripts/proponer.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePoint } from '../public/js/point-picker.js';
import { canonicalCountry, searchCountries, countries } from '../public/js/paises.js';
import { findSections, riverKey, riverNames, searchRivers, similarRivers, whatIsNew, countriesOf, riverKeys, sameRiver, isRm, sectionHref, candidates } from '../public/js/tramo-existente.js';

test('parsePoint: coordenadas y enlaces largos de Google Maps', () => {
  assert.deepEqual(parsePoint('42.1234, 1.5'), [42.1234, 1.5]);
  assert.deepEqual(parsePoint('42,1234 1,5678'), [42.1234, 1.5678]);
  assert.deepEqual(parsePoint('https://www.google.com/maps/place/X/@42.1,1.2,15z/data=!3d42.333!4d1.444'), [42.333, 1.444]);
  assert.deepEqual(parsePoint('https://maps.google.com/?q=42.5,-1.25'), [42.5, -1.25]);
  const near = (t, a, b) => { const p = parsePoint(t); assert.ok(p && Math.abs(p[0] - a) < 1e-4 && Math.abs(p[1] - b) < 1e-4, `${t} → ${p}`); };
  for (const t of ['40°23\'13.7"N 4°53\'50.9"W', '40° 23’ 13,7” N, 4° 53’ 50,9” O', '40º23′13.7″N 4º53′50.9″W', '40°23.2283\'N 4°53.8483\'W', 'N40 23 13.7 W4 53 50.9', '40.387139°N 4.897472°W', "40°23'13.7''N 4°53'50.9''W",
    'https://www.google.com/maps/place/40%C2%B023\'13.7%22N+4%C2%B053\'50.9%22W/@40.38,-4.89,17z']) near(t, 40.387139, -4.897472);
  near('33°51\'25"S 151°12\'55"E', -33.856944, 151.215278);
  assert.equal(parsePoint('40°73\'N 4°53\'W'), null);
  for (const bad of ['https://maps.app.goo.gl/abc', 'Sort', '95.1, 3.2', '']) assert.equal(parsePoint(bad), null);
});

test('findSections: mismo río, mismo tramo y ríos con el mismo nombre', () => {
  const index = [
    { id: 'a', r: 'Sella', c: 'España', p: [43.388, -5.185], e: [43.432, -5.063] },
    { id: 'b', r: 'Dee', c: 'Reino Unido', p: [57, -3], e: [57, -2.9] }, { id: 'c', r: 'Dee', c: 'Irlanda', p: [53, -6], e: [53, -6.1] },
  ];
  assert.equal(riverKey('Riu Sèlla'), 'sella');
  assert.deepEqual(findSections(index, { river: 'río sella' }).river.map((s) => s.id), ['a']);
  assert.deepEqual(findSections(index, { river: 'Dee', country: 'Irlanda' }).river.map((s) => s.id), ['c']);
  assert.deepEqual(findSections(index, { river: 'otro', start: [43.389, -5.186], end: [43.431, -5.064] }).same.map((s) => s.id), ['a']);
  assert.equal(findSections(index, { river: 'Sella', start: [43.388, -5.185], end: [43.40, -5.15] }).near.length, 1);
  assert.equal(findSections(index, {}).river.length, 0);
});

test('países: filtro sin acentos, otros idiomas y nombres de la hoja', async () => {
  const { readFile } = await import('node:fs/promises');
  assert.equal(searchCountries('espa')[0].es, 'España');
  assert.equal(searchCountries('mex')[0].es, 'México');
  assert.equal(searchCountries('unid')[0].es.includes('Unid'), true);
  assert.equal(canonicalCountry('spain'), 'España');
  assert.equal(canonicalCountry('EEUU'), 'Estados Unidos');
  assert.equal(canonicalCountry('Suiza-Francia'), 'Suiza-Francia');
  assert.equal(searchCountries('zzz').length, 0);
  const es = new Set(countries().map((c) => c.es));
  const index = JSON.parse(await readFile(new URL('../public/data/index.json', import.meta.url)));
  assert.deepEqual([...new Set(index.map((s) => s.c))].filter((c) => c && !c.includes('-') && !es.has(c)), []);
});

test('puntos de whitewater.guide: mismo río, licencia abierta y dos puntos', async () => {
  const { pick, openLicense } = await import('../functions/api/puntos.js');
  const cc = { name: 'CC BY-NC 4.0', url: 'https://creativecommons.org/licenses/by-nc/4.0/' };
  const n = (river, name, license, extra = {}) => ({ id: name, name, river: { name: river }, region: { id: 'r', name: 'R', license }, putIn: { coordinates: [0.4, 42.5, 900] }, takeOut: { coordinates: [0.3, 42.4, 800] }, ...extra });
  const got = pick([n('Ésera', 'a', cc), n('Ésera', 'b', { name: 'Copyrighted license', url: null }), n('Ésera', 'c', null), n('Chiusella', 'd', cc), n('Ésera', 'e', cc, { takeOut: null }), n('Ésera', 'f', null, { license: cc }), n('Ésera Alto', 'g', cc)], 'Río Esera');
  assert.deepEqual(got.map((x) => x.name), ['a', 'f']);
  assert.deepEqual(got[0].start, [42.5, 0.4]);
  assert.equal(openLicense({ url: 'https://creativecommons.org/licenses/by-nd/4.0/' }), false);
});

test('whatIsNew: río nuevo, mismo nombre en otro país, país nuevo y parecidos', () => {
  const index = [
    { r: 'Sella', c: 'España' }, { r: 'Noguera Pallaresa', c: 'España', cs: ['España', 'Catalunya'] }, { r: 'Noguera Pallaresa', c: 'España', cs: ['España', 'Catalunya'] },
    { r: 'Dee', c: 'Reino Unido', cs: ['Reino Unido', 'Escocia'] }, { r: 'Doubs', c: 'Suiza-Francia', cs: ['Suiza', 'Francia'] }, { r: 'Ter', c: 'España' },
  ];
  const w = (river, country) => { const x = whatIsNew(index, { river, country }); return [x.river, x.country]; };
  assert.deepEqual(w('Río Sella', 'España'), ['known', 'known']);
  assert.deepEqual(w('Noguera Pallaresa', 'Catalunya'), ['known', 'known']);
  assert.deepEqual(w('Doubs', 'Francia'), ['known', 'known']);
  assert.deepEqual(w('Dee', 'Irlanda'), ['abroad', 'new']);
  assert.deepEqual(whatIsNew(index, { river: 'Dee', country: 'Irlanda' }).where, ['Reino Unido']);
  assert.deepEqual(w('Valira', 'Andorra'), ['new', 'new']);
  assert.deepEqual(w('Sella', ''), ['known', '']);
  assert.deepEqual(whatIsNew([], { river: 'Sella', country: 'España' }).river, ''); // sin datos no se afirma nada
  const names = riverNames(index);
  assert.equal(names.find((n) => n.r === 'Noguera Pallaresa').n, 2);
  assert.deepEqual(similarRivers(names, 'Selle').map((n) => n.r), ['Sella']);
  assert.deepEqual(similarRivers(names, 'Noguera').map((n) => n.r), ['Noguera Pallaresa']);
  assert.deepEqual(similarRivers(names, 'Tera').map((n) => n.r), []);
  assert.deepEqual(searchRivers(names, 'pall').map((n) => n.r), ['Noguera Pallaresa']);
});

test('countriesOf: ríos frontera, Catalunya con España y nombres genéricos', () => {
  const index = [{ r: 'Doubs', c: 'Suiza-Francia', cs: ['Suiza', 'Francia'] }, { r: 'Doubs', c: 'Francia' }, { r: 'Ter', c: 'España' }, { r: 'Ter', c: 'Catalunya', cs: ['Catalunya', 'España'] }, { r: 'Mar', c: 'Omán' }];
  assert.deepEqual(countriesOf(index, 'Doubs').sort(), ['Francia', 'Suiza']);
  assert.deepEqual(countriesOf(index, 'riu Ter'), ['España']);
  assert.deepEqual(countriesOf(index, 'Mar'), []);
});

test('publicGpx: sin horas, extensiones ni metadatos, con puntos y waypoints', async () => {
  const { publicGpx, onRequest } = await import('../functions/api/gpx/[[path]].js');
  const raw = '<gpx creator="x"><metadata><name>Casa</name><author><name>Ana</name></author><time>2026-01-01T08:00:00Z</time></metadata><wpt lat="1" lon="2"><time>2026-01-01T08:00:00Z</time><name>Presa</name></wpt><trk><name>T</name><trkseg><trkpt lat="1" lon="2"><ele>5</ele><time>2026-01-01T08:00:00Z</time><extensions><gpxtpx:hr>90</gpxtpx:hr></extensions></trkpt></trkseg></trk></gpx>';
  assert.equal(publicGpx(raw), '<gpx creator="x"><wpt lat="1" lon="2"><name>Presa</name></wpt><trk><name>T</name><trkseg><trkpt lat="1" lon="2"><ele>5</ele></trkpt></trkseg></trk></gpx>');
  assert.equal(typeof onRequest, 'function');
});

test('nombres de otras guías: códigos con el río y al final, y sin restos cortados', async () => {
  const { fullName, byName } = await import('../public/js/puntos-fuentes.js').catch(() => ({}));
  const { cleanName } = await import('./external/rivers-index.mjs');
  assert.equal(cleanName('Golette de Mollia o,'), 'Golette de Mollia');
  assert.equal(cleanName('Mollia-Piode 4 ou'), 'Mollia-Piode 4');
  assert.equal(cleanName('Isère'), 'Isère');
  if (!fullName) return; // sus import son rutas de la web
  assert.equal(fullName('Ésera', 'P4'), 'Ésera · P4');
  assert.deepEqual(byName([{ name: 'P4' }, { name: 'Congosto' }]).map((x) => x.name), ['Congosto', 'P4']);
});

test('RiverMap: ningún tramo publicado se toma por un río o un país nuevo, y todos se reconocen por sus puntos', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = async (f) => JSON.parse(await readFile(new URL(`../public/data/${f}.json`, import.meta.url)));
  const rm = (await read('rivermap')).sections, index = [...await read('index'), ...rm];
  assert.ok(rm.length > 1000);
  for (const s of rm) {
    const w = whatIsNew(index, { river: s.r, country: s.c });
    assert.deepEqual([w.river, w.country], ['known', 'known'], `${s.r} (${s.c})`);
    // Con otro nombre de río, basta con los puntos.
    if (s.p && s.e) assert.ok(findSections(index, { river: 'otro', start: s.p, end: s.e }).same.includes(s), s.id);
  }
});

test('RiverMap: ríos con dos nombres y letras de otros idiomas', () => {
  assert.ok(sameRiver('Rhône / Rotten', 'Rotten') && sameRiver('rio rhone', 'Rhône / Rotten') && sameRiver('Adige/Etsch', 'Etsch'));
  assert.ok(sameRiver('Rissbach', 'Rißbach') && sameRiver('Bovra', 'Bøvra') && sameRiver('Maltsch (Malše)', 'Malse'));
  assert.ok(!sameRiver('Rhône / Rotten', 'Rodano') && !sameRiver('', '') && !sameRiver('Alp/Sihl', 'Alpe'));
  assert.deepEqual([...riverKeys('Sella')], ['sella']);
  const names = riverNames([{ r: 'Drôme', c: 'Francia' }, { r: 'Drome', c: 'Francia', id: 'rm-1' }, { r: 'Rhône / Rotten', c: 'Suiza', id: 'rm-2' }]);
  assert.deepEqual(names.map((n) => [n.r, n.n]), [['Drôme', 2], ['Rhône / Rotten', 1]]);
  assert.equal(searchRivers(names, 'rotten')[0].r, 'Rhône / Rotten');
});

test('RiverMap: enlace de cada ficha y tramos sin validar', () => {
  assert.ok(isRm({ id: 'rm-7' }) && !isRm({ id: 'rmc-7' }) && !isRm({ id: 'sella' }) && !isRm(null));
  assert.equal(sectionHref({ id: 'rm-7' }), '/?t=rm-7');
  assert.equal(sectionHref({ id: 'sella' }), '/t/sella/');
  const x = { id: 1, r: 'A', s: 'b', c: 'Italia', p: [45, 9], e: null };
  const got = candidates([{ ...x, light: 'naranja', kind: 'rio-nuevo' }, { ...x, light: 'verde', kind: 'rio-nuevo' }, { ...x, light: 'naranja', kind: 'enlazado' }, { ...x, p: null, light: 'naranja', kind: 'sin-coordenadas' }]);
  assert.deepEqual(got.map((s) => [s.id, s.wait, s.p]), [['rmc-1', 1, [45, 9]], ['rmc-1', 1, null]]);
});
