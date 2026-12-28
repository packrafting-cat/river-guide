// «Remanso» (/remanso/): salidas, fotos del día, tarjetas intercaladas y gotas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { outings, brief, caption, pickPhotos, cards, weave, shuffle, DROPS } from '../public/js/el-rio-modelo.js';

const lh = (n) => `https://lh3.googleusercontent.com/pw/${n.repeat(24)}`, alb = 'https://photos.app.goo.gl/a';
const people = [{ id: 'ana', name: 'Ana Pi', owner: 1, descents: 9 }, { id: 'leo', name: 'Leo Roca', descents: 4 }];
const row = (d, r, x = {}) => ({ d, r, s: 'T1', c: 'España', kp: 5, n: 1, g: 'II', g1: 2, im: lh('a'), p: ['leo'], id: `${r}-1`, ...x });
const cal = [row('2026-12-20', 'Segre', { f: [alb] }), row('2026-12-20', 'Segre', { kp: 7, po: 2, id: 'Segre-2' }), row('2025-12-26', 'Ésera', { im: lh('b') }), row('2024-05-01', 'Ter', { im: 'https://otra.com/x.jpg' }), row('2023-05-01', 'Ulla', { im: lh('c') }), row('2026-11-01', 'Tay', { v: 1 })];

test('un post por salida, solo con fotos propias', () => {
  const p = outings(cal, people); assert.deepEqual(p.map((o) => o.d), ['2026-12-20', '2025-12-26', '2023-05-01']);
  assert.deepEqual([p[0].km, p[0].who, p[0].others, p[0].photos.length, p[0].sections.length], [12, ['ana', 'leo'], 2, 1, 2]);
  assert.equal(caption(p[0], new Map(people.map((x) => [x.id, x]))), '12 km en el río Segre, con Ana, Leo y 2 más.'); assert.equal(brief('Uno. Dos tres. Cuatro cinco seis.', 14), 'Uno. Dos tres.');
});
test('dos ríos el mismo día son dos salidas, cada una con su gente y sus km', () => {
  const p = outings([row('2026-12-13', 'Segre', { kp: 20 }), row('2026-12-13', 'Ter', { kp: 6.2, im: lh('b'), p: ['leo'], cm: 1 })], people);
  assert.deepEqual(p.map((o) => [o.id, o.rivers, o.km, o.who]), [['2026-12-13-segre', ['Segre'], 20, ['ana', 'leo']], ['2026-12-13-ter', ['Ter'], 6.2, ['leo']]]);
});
test('del álbum, solo fotos de ese día: ni vídeos ni otros años', () => {
  const t = Date.UTC(2026, 11, 20, 12), a = [{ u: lh('d'), t }, { u: lh('e'), t, v: 1 }, { u: lh('f'), t: t - 400 * 864e5 }, { u: lh('g') }];
  assert.deepEqual(pickPhotos(a, '2026-12-20', [lh('z')]), { photos: [lh('d')], tramo: false }, 'la foto del tramo no se cuela si hay de la salida');
  assert.deepEqual(pickPhotos(a, '2020-01-01', [lh('z')]), { photos: [lh('z')], tramo: true }, 'sin ninguna de la salida, la del tramo, y se dice');
  assert.ok(pickPhotos(a, '2020-01-01', [lh('z')], 10, true).photos.length > 1, 'un álbum que es solo de esta salida vale aunque las fechas fallen');
  assert.equal(pickPhotos(Array.from({ length: 50 }, (_, i) => ({ u: `${lh('h')}${i}`, t })), '2026-12-20').photos.length, 10);
});
const base = (levels, now) => ({ posts: outings(cal, people), cal, index: [{ id: 'Segre-1', r: 'Segre', s: 'T1', t: 'river', g: 'II', g1: 2, k: 5 }, { id: 'x', r: 'Duro', s: 'T9', t: 'river', g: 'V', g1: 5 }], people, events: [{ id: 'E', name: 'Pasado', start: '2026-01-01' }, { id: 'F', name: 'Galicia', start: '2027-02-08', own: true }], blogs: { latest: [] }, trips: [], levels, today: '2026-12-27', now });
test('caudal: solo lecturas recientes, dentro de rango y hasta grado III', () => {
  const now = Date.now(), f = (o = {}) => ({ v: 9, t: now - 6e5, on: 'q', l: 'good', ...o }), n = (l) => cards(base(l, now)).caudal.length;
  assert.equal(n({ 'Segre-1': f(), x: f() }), 1); assert.equal(n({ 'Segre-1': f({ t: now - 7 * 36e5 }) }), 0); assert.equal(n({ 'Segre-1': f({ l: 'high' }) }), 0); assert.equal(n({ 'Segre-1': f({ reference: 1 }) }), 0); assert.equal(n(null), 0);
});
test('recuerdos de esta semana y eventos por venir', () => {
  const c = cards(base(null)); assert.deepEqual(c.recuerdo.map((r) => [r.post.d, r.years]), [['2025-12-26', 1]]); assert.deepEqual(c.evento.map((e) => e.e.id), ['F']);
  for (const j of c.juego) { assert.equal(j.options.length, 3); assert.ok(j.options.includes(j.answer)); }
});
test('se intercala sin repetir y siempre igual en el mismo día', () => {
  const posts = Array.from({ length: 12 }, (_, i) => ({ kind: 'salida', id: i })), w = weave(posts, { aportar: [{ kind: 'aportar', id: 'a' }], juego: [{ kind: 'juego', id: 'j' }] });
  assert.deepEqual(w.map((x) => x.kind[0]).join(''), 'sssasssjssssss'); assert.deepEqual(shuffle([1, 2, 3, 4], 'x'), shuffle([1, 2, 3, 4], 'x'));
});
test('las gotas que se anuncian son las de /gotas/', () => {
  const t = readFileSync(new URL('../public/gotas/index.html', import.meta.url), 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const [k, n] of [['Aviso de peligro confirmado', DROPS.peligro], ['Rango de caudal con su fuente', DROPS.rango], ['Corrección de una ficha', DROPS.dato], ['GPX o puntos de acceso', DROPS.gpx], ['Descenso, según los datos que lleve hasta', DROPS.descenso]]) assert.ok(t.includes(`${k} ${n}`), k);
});

test('caudal: colores del mapa, y un rango solo vale para su medidor', async () => {
  const { COLORS, thatDay, rightNow, gauge } = await import('../public/js/el-rio-caudal.js'), { readFile } = await import('node:fs/promises'), src = await readFile(new URL('../public/js/flow-levels.js', import.meta.url), 'utf8');
  for (const [id, c, l] of COLORS) assert.ok(src.includes(`{ id: '${id}', color: '${c}', label: '${l}'`), id);
  const flow = { rangeStation: 'saih-ebro:A1', ranges: [{ src: 'Rivermap', on: 'q', min: 10, gmin: 20, gmax: 70, max: 200 }] }, r = (key, v, x) => [{ key, q: { v }, ...x }];
  assert.deepEqual(thatDay(r('saih-ebro:A1', 45), flow), { v: 45, on: 'q', l: 'good' }); assert.equal(thatDay(r('saih-ebro:A2', 45), flow).l, null); assert.equal(thatDay(r('otra:9', 250), flow).l, 'vhigh');
  assert.equal(thatDay(r('otra:9', 45, { reference: true }), flow), null); assert.equal(thatDay([], flow), null);
  const now = Date.now(); assert.equal(rightNow({ v: 5, on: 'q', t: now - 9 * 36e5, l: 'good' }, now), null); assert.match(gauge(rightNow({ v: 5, on: 'q', t: now, l: 'low' }, now), 'Ahora'), /5 m³\/s · En mínimos/);
});

test('parada en la orilla y seguir donde se quedó', async () => {
  const { withStops, resume } = await import('../public/js/el-rio-modelo.js'), l = Array.from({ length: 50 }, (_, i) => ({ kind: 'salida', id: `s${i}` })); l.splice(5, 0, { kind: 'juego', id: 'j', answer: 'Lor' });
  for (const d of ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']) { const w = withStops(l, d), p = w.filter((x) => x.kind === 'pausa'); assert.equal(p.length, 2); assert.equal(w[w.indexOf(p[0]) - 1].id, 's14'); assert.notEqual(p[0].what, p[1].what); assert.equal(w.filter((x) => x.id === 'j').length, 1); }
  assert.equal(new Set(['2026-12-27', '2026-12-28', '2026-12-29'].map((d) => withStops(l, d).find((x) => x.kind === 'pausa').what)).size, 3, 'cada día, otra');
  assert.equal(withStops(l.slice(0, 9), '2026-12-27').length, 9);
  const now = 1e12, s = { id: 's20', i: 21, t: now - 36e5 }; assert.equal(resume(s, l, now), 21); assert.equal(resume({ ...s, t: now - 6e4 }, l, now), -1); assert.equal(resume({ ...s, t: now - 9e8 }, l, now), -1); assert.equal(resume(null, l, now), -1); assert.equal(resume({ ...s, id: 'ya-no' }, l, now), -1);
});

test('fecha y grado cortos: caben en una línea', async () => {
  const { shortDay, shortGrade } = await import('../public/js/el-rio-modelo.js'), t = '2026-12-28';
  assert.deepEqual(['2026-12-28', '2026-12-27', '2026-12-20', '2025-12-27'].map((d) => shortDay(d, t)), ['hoy', 'ayer', '20 dic', '27 dic 2025']);
  assert.deepEqual(['III-IV (IV)', 'II-III (III-IV en eslalom según nivel)', ''].map(shortGrade), ['III-IV (IV)', 'II-III', '']);
});
test('relanzar, escondido hasta que se decida', () => {
  const js = readFileSync(new URL('../public/js/el-rio.js', import.meta.url), 'utf8'); assert.match(js, /const RELAY = false;/); assert.match(js, /RELAY \? `<button type="button" data-relay=/); assert.match(js, /\(RELAY && rio\?\.relanzadas\)/);
});
