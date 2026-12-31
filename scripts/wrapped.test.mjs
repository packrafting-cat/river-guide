// Wrapped del año (/wrapped/): cifras, lugares, aventuras y lo que se puede cambiar.
import { podiums } from '../public/js/podios-model.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { FLAGS, arranged, example, goalOf, isUsable, portraits, wrapped, placesOf, communityOf, defaultYear, slidesFor, cleanDesign, photosFor, isOwnPhoto, yearsOf, rowsOf } from '../public/js/wrapped-modelo.js';
import { summary } from '../public/js/cifras.js';
import { fit, polygons, shapes, spots, zones } from '../public/js/wrapped-mapa.js';
import { RATE, compose, score } from '../public/js/wrapped-musica.js';
import { readFile } from 'node:fs/promises';
import { traerFoto } from '../functions/_lib/laminas.js';

const people = [{ id: 'ana', name: 'Ana', owner: 1, km: 900, descents: 50, first: '2010-05-01' }, { id: 'leo', name: 'Leo' }, { id: 'mar', name: 'Mar' }];
const row = (d, r, kp, x = {}) => ({ d, r, c: 'España', kp, n: 1, ...x });
const cal = [
  row('2026-05-02', 'Segre', 10, { cs: ['España', 'Catalunya'], rg: 'Lleida', p: ['leo'], po: 2 }), row('2026-05-02', 'Segre', 5.25, { cs: ['España', 'Catalunya'], rg: 'Lleida', p: ['leo'] }),
  row('2026-09-03', 'Tay', 20, { c: 'Reino Unido', cs: ['Reino Unido', 'Escocia'], rg: 'Escocia', id: 'tay', p: ['leo', 'mar'] }),
  row('2026-10-01', 'Ésera', 7, { rg: 'Huesca', p: ['leo'], cm: 1 }), row('2026-11-01', 'Pindar', 99, { c: 'India', v: 1, p: ['leo'] }), row('2025-03-01', 'Sil', 8, { rg: 'Galicia', n: 2 }),
];
const trips = [{ id: 'esc', status: 'hecha', name: 'Escocia 2026: Tay', start: '2026-09-01', end: '2026-09-06', countries: ['Reino Unido'], sections: [{ id: 'tay' }] }];

test('las cifras son las del registro: sin visitas, y sin contar dos veces el día', () => {
  const w = wrapped(cal, people[1], people, trips, '2026');
  assert.deepEqual([w.km, w.n, w.days, w.rivers, w.active], [42.25, 4, 3, 3, 3]);
  assert.equal(w.months[4], 15.25);
  assert.deepEqual(w.crew.map((c) => [c.id, c.days]), [['ana', 2], ['mar', 1]]); // la titular no iba en el de la comunidad
});
test('España y Reino Unido llevan todo lo suyo; Catalunya y Escocia salen aparte, y solas si no hay más', () => {
  const w = wrapped(cal, people[1], people, trips, '2026');
  assert.deepEqual(w.places.map((p) => [p.name, p.km]), [['España', 22.25], ['Escocia', 20], ['Catalunya', 15.25]]);
  assert.equal(Math.round(w.abroad * 1000), Math.round(20 / 42.25 * 1000));
  const cat = wrapped(cal.slice(0, 2), people[1], people, trips, '2026'); assert.deepEqual([cat.places.map((p) => p.name), cat.abroad], [['Catalunya'], 0]); // todo en Catalunya: España no se repite
  assert.deepEqual(placesOf({ c: 'Suiza-Francia', cs: ['Suiza-Francia', 'Suiza', 'Francia'] }), ['Suiza', 'Francia']);
  assert.equal(communityOf({ c: 'España', rg: 'Pirineos Lleida' }), 'Catalunya'); assert.equal(communityOf({ c: 'España', rg: 'Castellón' }), 'Comunitat Valenciana'); assert.equal(communityOf({ c: 'Francia', rg: 'Pais Vasco Frances' }), '');
});
test('las aventuras juntan expediciones y ríos, por fecha', () => {
  assert.deepEqual(wrapped(cal, people[1], people, trips, '2026').adventures.map((a) => [a.name, a.trip]), [['Segre', false], ['Escocia', true], ['Ésera', false]]);
});
test('año sin descensos, año propuesto y lo de siempre', () => {
  assert.equal(wrapped(cal, people[2], people, trips, '2024'), null);
  assert.deepEqual(yearsOf(rowsOf(cal, people[0])), ['2026', '2025']);
  assert.equal(defaultYear(['2027', '2026'], new Date(2027, 0, 3)), '2026'); assert.equal(defaultYear(['2026', '2025'], new Date(2026, 11, 27)), '2026');
  const w = wrapped(cal, people[0], people, trips, '2026'); assert.equal(w.ever.km, 900); assert.equal(w.ever.since, '2010');
  assert.ok(!slidesFor(wrapped(cal, people[2], people, trips, '2026')).some((s) => ['rios', 'siempre'].includes(s.id)));
});
test('todos los años juntos', () => {
  const w = wrapped(cal, people[0], people, trips, 'todos');
  assert.deepEqual([w.all, w.km, w.ever.years.map((y) => y.y)], [true, 900, ['2025', '2026']]);
  assert.deepEqual(wrapped(cal, people[1], people, trips, 'todos').adventures.map((a) => a.years), [['2026'], ['2026'], ['2026']]);
});
test('medallas y comparativa: con pocos compañeros no se compara, y la titular solo ve medallas en el suyo', () => {
  const many = [...people, ...['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id }))], c2 = [...cal, ...['a', 'b', 'c', 'd', 'e'].map((id) => row('2026-06-01', 'Tay', 2, { p: [id] }))];
  assert.equal(wrapped(cal, people[1], people, trips, '2026').versus, null);
  const w = wrapped(c2, many[1], many, trips, '2026'); assert.ok(w.medals.some((m) => m.id === 'km' && m.place === 1)); assert.ok(w.versus[0].beats > 0.8 && w.versus[0].mine > w.versus[0].mean);
  // La titular ve las suyas en su Wrapped, contando solo lo que remó, y no le quita el puesto a nadie en el de los demás.
  const own = wrapped(c2, many[0], many, trips, '2026'); assert.equal(own.medals.find((m) => m.id === 'km')?.v, Math.round(own.km));
  // Cada uno, con su puesto: contando a la titular solo en el suyo.
  assert.equal(own.ranks.list[0].place, 1); assert.equal(w.ranks.list.find((r) => r.id === 'km').place, 1); assert.equal(own.ranks.of, w.ranks.of + 1);
  assert.ok(!podiums(c2, trips, many, '2026').some((p) => p.list.some((x) => x.id === many[0].id)));
});
test('año anterior, estrenos, el más largo y el reto', () => {
  const now = new Date(2026, 11, 27), c2 = [...cal, row('2025-06-01', 'Segre', 3, { p: ['leo'], cs: ['España', 'Catalunya'] })], w = wrapped(c2, people[1], people, trips, '2026', now);
  assert.deepEqual([w.prev.y, w.prev.km], ['2025', 3]);
  assert.deepEqual(w.firsts.rivers.map((r) => r.name), ['Tay', 'Ésera']); assert.deepEqual(w.firsts.places, ['Escocia']); // Segre y España ya los conocía
  assert.deepEqual([w.best.row.r, w.best.km, w.best.crew], ['Tay', 20, ['Mar', 'Ana']]);
  assert.equal(w.next, 2027); assert.deepEqual(goalOf(w), { kind: 'km', value: 50 }); assert.deepEqual(goalOf(w, { kind: 'rivers', value: '12' }), { kind: 'rivers', value: 12 });
  assert.equal(wrapped(c2, people[1], people, trips, '2025', now).next, 2026);
  assert.equal(wrapped(cal, people[1], people, trips, '2026', now).firsts.rivers.length, 0); // en la primera temporada todo es estreno: ya lo dice la personalidad
});
test('fotos en las que sale la persona: solo las de su ficha que se pueden dibujar', () => {
  const lh = `https://lh3.googleusercontent.com/pw/${'a'.repeat(30)}`, av = `/api/companions/avatar/leo/${'0'.repeat(32)}`;
  assert.deepEqual(portraits({ gallery: [{ url: `${lh}=w900` }, { url: 'https://otra.com/x.jpg' }, { url: av }] }), [lh, av]); assert.deepEqual(portraits({}), []); assert.ok(!isUsable('/api/companions/avatar/../x'));
  assert.ok(example(2026).places.length >= 4);
});
test('el orden de cada uno: lo desconocido fuera y lo nuevo en su sitio', () => {
  const l = ['a', 'b', 'c', 'd'].map((id) => ({ id })), ids = (o) => arranged(l, o).map((s) => s.id).join('');
  assert.equal(ids([]), 'abcd'); assert.equal(ids(['d', 'b', 'a', 'c']), 'dbac'); assert.equal(ids(['c', 'a']), 'cdab');
  assert.deepEqual(cleanDesign({ order: ['meses', 'x', 'meses', 'portada'] }).order, ['meses', 'portada']);
});
test('mapa: un punto por tramo, zonas separadas y encuadre dentro de la caja', () => {
  const index = [{ id: 'a', r: 'Segre', c: 'España', p: [42, 1], e: [42.2, 1.2] }, { id: 'b', r: 'Tara', c: 'Montenegro', p: [43, 19] }, { id: 'c', r: 'Colorado', c: 'Estados Unidos', p: [36, -112] }], line = Array.from({ length: 9 }, (_, i) => [42 + i / 100, 1]);
  const { list, lost } = spots([{ id: 'a', r: 'Segre', d: '1', kp: 5 }, { id: 'a', r: 'Segre', d: '2', kp: 5 }, { r: 'Tara', c: 'Montenegro', d: '3', kp: 9 }, { id: 'c', r: 'Colorado', d: '4', kp: 9 }, { r: 'Inventado', c: 'España', d: '5', kp: 1 }], index, { a: { c: line } });
  assert.deepEqual([list.length, list[0].n, list[0].km, lost], [3, 2, 10, 1]); assert.deepEqual(zones(list, 2000).map((g) => g.length), [2, 1]);
  const f = fit(list.slice(0, 2), 900, 500); for (const p of list.slice(0, 2)) { const [x, y] = f.to(p.lat, p.lon); assert.ok(x > 0 && x < 900 && y > 0 && y < 500); }
  assert.deepEqual(shapes(list).map((s) => s.r), ['Segre']);
  const far = Array.from({ length: 12 }, (_, i) => ({ lat: 40, lon: i * 8 })); assert.ok(zones(far).length > 1); // una cadena que cruza medio mundo se parte
  assert.equal(polygons({ transform: { scale: [1, 1], translate: [0, 0] }, arcs: [[[0, 0], [2, 0], [0, 2], [-2, -2]]], objects: { countries: { geometries: [{ type: 'Polygon', arcs: [[0]] }] } } })[0].box.join(), '0,0,2,2');
});
test('la música sale de los km de cada mes y es de cada persona', () => {
  const w = wrapped(cal, people[1], people, trips, '2026'), a = score(w);
  assert.equal(a.tune.filter((n) => n !== null).length, 3); assert.ok(a.tune[8] > a.tune[9]); assert.deepEqual(a, score(w));
  for (const kind of ['ritmo', 'calma']) { const t0 = performance.now(), { l, r } = compose(w, kind, 62, 3.4); assert.equal(l.length, 62 * RATE); let top = 0, sum = 0; for (const v of l) { top = Math.max(top, Math.abs(v)); sum += v * v; } assert.ok(top > 0.5 && top <= 0.9 && Math.sqrt(sum / l.length) > 0.05); assert.ok(r.every((v) => Number.isFinite(v))); assert.ok(performance.now() - t0 < 5000, 'la música no puede hacer esperar'); }
  assert.equal(cleanDesign({}).music, 'ritmo'); assert.equal(cleanDesign({ music: 'no' }).music, 'no');
});
test('solo se proponen fotos de los álbumes de la guía', () => {
  const lh = 'https://lh3.googleusercontent.com/pw/abc';
  assert.deepEqual(photosFor([{ im: 'https://www.eauxvives.org/img/x.jpg' }, { im: `${lh}=w200`, d: '', r: '' }]).map((p) => p.src), [lh]);
  assert.ok(!isOwnPhoto('https://lh3.googleusercontent.com.evil.com/pw/abc'));
});
test('lo guardado no puede cambiar cifras ni traer fotos de fuera', () => {
  const d = cleanDesign({ km: 9999, titles: { portada: 'x'.repeat(41), meses: 'Hola' }, hidden: ['meses', 'nada'], photos: { 'portada-0': { src: 'https://otra.com/a.jpg', x: 0, y: 0, z: 1 } }, persona: 'inventada' });
  assert.equal(d.km, undefined); assert.deepEqual([d.titles, d.on, d.photos, d.persona, d.goal], [{ meses: 'Hola' }, { meses: false }, {}, '', null]);
});
test('cada país tiene su bandera y el servicio de fotos no abre otras webs', async () => {
  for (const c of Object.values(FLAGS)) assert.ok(existsSync(new URL(`../public/img/banderas/${c}.png`, import.meta.url)), c);
  assert.equal((await traerFoto('https://otra.com/a.jpg', 1440)).status, 400);
});

test('«Remado por compañeros»: cuenta para quien iba, no para quien lleva el registro, y en un río frontera los dos países', () => {
  const mino = row('2026-04-10', 'Miño', 0, { c: 'España-Portugal', cs: ['España-Portugal', 'España', 'Portugal'], rg: 'Galicia', k: 2.2, n: 0, v: 1, cp: 1, p: ['leo', 'mar'] });
  const l = rowsOf([mino], people[1]); assert.equal(l.length, 1); assert.deepEqual(rowsOf([mino], people[0]), []);
  const w = wrapped([mino], people[1], people, trips, '2026');
  assert.deepEqual([w.n, w.km], [1, 2.2]); assert.deepEqual(w.places.map((p) => p.name).sort(), ['España', 'Portugal']); assert.deepEqual(w.crew.map((c) => c.id), ['mar']);
  assert.deepEqual(rowsOf([{ ...mino, cp: 0 }], people[1]), [], 'sin la marca sigue siendo una visita');
});
test('un río frontera suma dos países, no tres', () => {
  const s = summary([row('2026-01-01', 'Doubs', 5, { c: 'Suiza-Francia', cs: ['Suiza-Francia', 'Suiza', 'Francia'] })]); assert.equal(s.countries, 2);
  assert.equal(summary([row('2026-01-01', 'Segre', 5, { cs: ['España', 'Catalunya'] })]).countries, 2);
});

test('ritmo del vídeo: tres opciones, con los cambios de lámina en compás', async () => {
  assert.equal(cleanDesign({}).pace, 'normal'); assert.equal(cleanDesign({ pace: 'rapido' }).pace, 'rapido'); assert.equal(cleanDesign({ pace: 'x' }).pace, 'normal');
  const src = (await readFile(new URL('../public/js/wrapped-video.js', import.meta.url), 'utf8')).match(/export const PACES = [\s\S]*?;\n[\s\S]*?export const bars = .*?;\n[\s\S]*?export const seconds = .*?;\n/)[0].replace(/export /g, '');
  const { PACES, bars, seconds } = new Function(`const END = 0.8; ${src}; return { PACES, bars, seconds };`)();
  for (const [k, p] of Object.entries(PACES)) assert.ok(Math.abs(bars(k) / 8 * p.beats - p.hold) < 1e-9, k); // un número entero de pulsos por lámina
  const list = [{}, { span: 2 }, {}];
  assert.equal(seconds(list), seconds(list, 'normal')); assert.ok(seconds(list, 'rapido') < seconds(list, 'normal') && seconds(list, 'normal') < seconds(list, 'tranquilo'));
  assert.equal(seconds(list, 'normal'), 14);
});
