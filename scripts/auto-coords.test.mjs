import test from 'node:test';
import assert from 'node:assert/strict';
import { autoRows, gpxRules, gpxDoubt } from './auto-coords.mjs';
import { findIssues } from './sheet-issues.mjs';

const H = ['Río', 'Tramo', 'País', 'km', 'Latitud_inicio', 'Longitud_inicio', 'LatitudFin', 'LongitudFin', 'Map', '#', 'Publish', 'Categoría', 'wikilocUrl', 'GPX', 'id', '__inicioLink', '__finLink'];
const row = (o) => H.map((h) => o[h] ?? '');
const line = (n, up = 0) => Array.from({ length: n + 1 }, (_, i) => [42 - i * 0.005, 1, 500 + (up ? i : -i) * 5]);
const G = line(20), KM = 11.1; // unos 11,1 km hacia el sur, bajando
const at = (r, n) => r[H.indexOf(n)];
const W = 'https://es.wikiloc.com/x/ruta-1234567';

test('sin embarque: manda el GPX y, si lo hemos bajado y tiene dificultad, sale en el mapa', () => {
  const rows = [H, row({ Río: 'A', Tramo: 'a', km: '11', Map: '0', '#': '1', Categoría: 'Packraft WW III', wikilocUrl: W, __inicioLink: 'u' })];
  const r = autoRows(rows, { gpx: { 'wl:1234567': G }, links: { u: [41.99, 1] } });
  assert.deepEqual([at(r.rows[1], 'Latitud_inicio'), at(r.rows[1], 'LatitudFin'), at(r.rows[1], 'Map')], ['42', '41.9', '1']);
  assert.equal(at(rows[1], 'Latitud_inicio'), '', 'no cambia la hoja leída');
  const o = findIssues(rows, { fixes: r.fixes });
  assert.deepEqual([o.rows.filter((x) => x.issues.some((q) => q.k === 'sin-inicio')).length, o.auto.length], [0, 1]);
});
test('sin dificultad conocida no pasa al mapa', () => {
  const r = autoRows([H, row({ Río: 'A', Tramo: 'a', km: '11', Map: '0', '#': '1', Categoría: 'Kayak', wikilocUrl: W })], { gpx: { 'wl:1234567': G } });
  assert.equal(at(r.rows[1], 'Map'), '0');
});
test('misma ruta de Wikiloc y mismos km: es el mismo tramo', () => {
  const r = autoRows([H, row({ Río: 'A', Tramo: 'a', km: '11', Latitud_inicio: '42', Longitud_inicio: '1', wikilocUrl: W }), row({ Río: 'A', Tramo: 'a con lluvia', km: '11', wikilocUrl: W })]);
  assert.equal(r.fixes.get(3).from, 2);
  assert.deepEqual([...r.alias], [['a|a con lluvia', 'a|a']]);
});
test('GPX con km muy distintos: se usa el sitio de «Inicio»', () => {
  const r = autoRows([H, row({ Río: 'A', Tramo: 'a', km: '4', wikilocUrl: W, __inicioLink: 'u' })], { gpx: { 'wl:1234567': G }, links: { u: [42, 1] } });
  assert.equal(r.fixes.get(2).src, 'sitio');
});
const T = { source: 'GPX', km: KM, coords: G.map((p) => [p[0], p[1]]), ele: G.map((p) => p[2]) };
const S = (o) => ({ id: 'x', kind: 'river', km: 11, start: [42, 1], end: [41.9, 1], ...o });
test('los puntos de la hoja que están en el río pasan a alternativos', () => {
  const s = S({ start: [41.98, 1.0005], end: [41.92, 1], putIn: 'Puente', takeOut: 'Playa' });
  assert.deepEqual(gpxRules(s, T), { start: true, end: true, alts: 2 });
  assert.deepEqual([s.start, s.end], [[42, 1], [41.9, 1]]);
  assert.deepEqual(s.autoAlts.map((a) => [a.type, a.name]), [['putin', 'Puente'], ['takeout', 'Playa']]);
});
test('un punto lejos del río se descarta y manda el GPX', () => {
  const s = S({ end: [41.5, 2] });
  assert.equal(gpxRules(s, T).alts, 0);
  assert.deepEqual(s.end, [41.9, 1]);
});
test('si todo cuadra no se toca nada', () => assert.equal(gpxRules(S({ start: [42.001, 1] }), T), null));
test('casos en los que el GPX no manda', () => {
  assert.match(gpxDoubt(S({}), T, { shared: 2 }), /compartido/);
  assert.match(gpxDoubt(S({ km: 5 }), T), /km/);
  assert.match(gpxDoubt(S({}), { ...T, ele: line(20, 1).map((p) => p[2]) }), /arriba/);
  assert.match(gpxDoubt(S({}), { ...T, coords: [...T.coords, ...[...T.coords].reverse()], ele: null }), /circular/);
  assert.match(gpxDoubt(S({}), T, { circular: true }), /circular/);
  assert.match(gpxDoubt(S({ kind: 'lake' }), T), /lago/);
  assert.match(gpxDoubt(S({ section: 'Campo slalom', end: null }), T), /slalom/);
});
