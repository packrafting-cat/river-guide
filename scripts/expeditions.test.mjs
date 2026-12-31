import test from 'node:test';
import assert from 'node:assert/strict';
import { expeditionData, flatExpeditions, nestParts } from './expeditions.mjs';
import { expeditionPage, expeditionsPage } from './index-pages.mjs';
import { dayLevel, joinRest, nowLevel, sample, swing, tripPosts, viewerPhotos } from '../public/js/expedicion-modelo.js';

const entries = [
  { id: 'ulla', r: 'Ulla', s: 'T3', d: '2026-12-28', n: 1, kp: 7.9, p: ['ana'], f: ['https://a/u1', 'https://a/u1'] },
  { id: 'lor', r: 'Lor', s: 'Bajo', d: '2026-12-27', n: 1, kp: 10, cm: 1, p: ['sergi', 'ana'], f: ['https://a/l1'] },
  { id: 'lor', r: 'Lor', s: 'Bajo', d: '2025-02-24', n: 2, kp: 10, f: ['https://a/viejo'] },
  { id: 'mino', r: 'Miño', s: 'T2', d: '2026-12-29', cm: 1, p: ['ana'] },
  { id: 'deza', r: 'Deza', s: 'Bajo', d: '2026-12-30', v: 1, f: ['https://a/visita'] },
];
const base = { entries, start: '2026-12-27', end: '2026-12-30', has: (id) => id !== 'nada', fix: (id) => id.replace(/-2$/, ''), owner: 'sergi' };

test('día a día: por fecha, con los km y los álbumes de cada descenso', () => {
  assert.deepEqual(expeditionData({ ...base, ids: ['ulla', 'lor', 'deza'] }).log, [
    { d: '2026-12-27', id: 'lor', r: 'Lor', s: 'Bajo', k: 10, p: ['sergi', 'ana'], f: ['https://a/l1'] },
    { d: '2026-12-28', id: 'ulla', r: 'Ulla', s: 'T3', k: 7.9, p: ['sergi', 'ana'], f: ['https://a/u1'] },
    { d: '2026-12-30', id: 'deza', r: 'Deza', s: 'Bajo', k: 0, f: ['https://a/visita'], v: 1 },
  ]);
});
test('un río que solo remaron los compañeros sale en el día a día, sin el titular y sin sumar en las cifras', () => {
  const pindar = { id: 'pindar', r: 'Pindar', s: 'T1', d: '2026-12-29', k: 16.7, kp: 0, v: 1, cp: 1, p: ['ana'] };
  const o = expeditionData({ ...base, entries: [...entries, pindar], ids: ['ulla', 'pindar'] });
  assert.deepEqual(o.log.at(-1), { d: '2026-12-29', id: 'pindar', r: 'Pindar', s: 'T1', k: 16.7, p: ['ana'], v: 1, cp: 1 });
  assert.deepEqual(o.descents.map((e) => e.id), ['ulla']);
  const html = expeditionPage(mk('i', '2026-12-29', { log: o.log }), [], T, 'https://x');
  assert.match(html, /Lo remaron los compañeros/);
});
test('un descenso aportado desde la web cuenta si iba el titular', () => {
  assert.deepEqual(expeditionData({ ...base, ids: ['lor', 'ulla', 'mino'] }).descents.map((e) => e.id), ['ulla', 'lor']);
});
test('los tramos unidos a otra ficha siguen en su expedición, una sola vez', () => {
  assert.deepEqual(expeditionData({ ...base, ids: ['ulla-2', 'ulla', 'nada'] }).ids, ['ulla']);
});

const T = { head: '<head><title>x</title><link rel="canonical" href="x"></head>', foot: '<script type="module" src="/js/indice.js?v=9"></script>' };
const mk = (id, start, extra = {}) => ({ id, name: `Viaje ${id}`, status: 'hecha', start, end: start, countries: ['España'], rivers: ['Lor'], days: 1, descents: 1, km: 10, companions: [], image: null, posts: 0, description: '', sections: [{ id: 'lor', r: 'Lor', s: 'Bajo', page: '/rios/lor/bajo/', g: 'III', k: 9, b: 0 }], log: [{ d: start, id: 'lor', k: 10, f: ['https://a/l1'] }], ...extra });
const list = [mk('c', '2026-12-27'), mk('b', '2025-02-01'), mk('a', '2024-03-01')];

test('de la lista a la página y de la página a la lista, con la anterior y la siguiente', () => {
  assert.match(expeditionsPage(list, T, 'https://x'), /href="\/expediciones\/b\/"/);
  const html = expeditionPage(list[1], list, T, 'https://x');
  assert.match(html, /href="\/expediciones\/#b"/);
  assert.match(html, /rel="prev" href="\/expediciones\/a\/"/);
  assert.match(html, /rel="next" href="\/expediciones\/c\/"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/x\/expediciones\/b\/"/);
});
test('la fecha, el tramo y su álbum van en el mismo recuadro', () => {
  const box = expeditionPage(list[0], list, T, 'https://x').match(/<li class="exp-day".*?<\/li>/s)[0];
  assert.match(box, /27.*diciembre.*Lor.*10 km.*https:\/\/a\/l1/s);
});

test('los socios van delante, y la coorganización sale con su enlace', () => {
  const people = new Map([['ana', { id: 'ana', name: 'Ana Ruiz' }], ['zoe', { id: 'zoe', name: 'Zoe Gil', socio: true }]]);
  const e = mk('d', '2026-12-28', { log: [{ d: '2026-12-28', id: 'lor', k: 10, p: ['ana', 'zoe'] }], with: ['govin'] });
  const html = expeditionPage(e, [e], T, 'https://x', people, { partners: [{ id: 'govin', name: 'Govin Kayak', web: 'https://kayakgalicia.es/' }] });
  const day = html.match(/<li class="exp-day".*?<\/li>/s)[0];
  assert.ok(day.indexOf('Zoe') < day.indexOf('Ana'));
  assert.match(html, /Organizada con.*href="https:\/\/kayakgalicia\.es\/".*Govin Kayak/s);
});
test('el mapa lleva los tramos con ficha', () => {
  const e = mk('m', '2026-12-28'), s = { id: 'lor', river: 'Lor', section: 'Bajo', page: '/rios/lor/bajo/', start: [42.5, -7.3], end: [42.4, -7.3], track: true };
  const html = expeditionPage(e, [e], T, 'https://x', new Map(), { sections: new Map([['lor', s]]) });
  assert.match(html, /id="rio-map"/); assert.match(html, /id="rio-data">.*"id":"lor"/); assert.match(html, /\/js\/rio\.js/);
  assert.doesNotMatch(expeditionPage(e, [e], T, 'https://x'), /rio-map/);
});
test('la muestra del álbum: las escogidas y otras repartidas, sin vídeos ni repetidas', () => {
  const l = viewerPhotos([{ photos: [...Array(20)].map((_, i) => ({ u: `u${i}`, ...(i === 3 ? { v: 1 } : {}) })) }, null, { photos: [{ u: 'u0' }] }]);
  assert.equal(l.length, 19);
  const s = sample(l, 6, ['u7']);
  assert.equal(s.length, 6); assert.ok(s.map((i) => l[i].key).includes('u7'));
  assert.deepEqual(sample(l.slice(0, 2), 6), [0, 1]); assert.deepEqual(sample([], 6), []);
});
test('las fotos escogidas salen en la lista y en la página', () => {
  const e = mk('f', '2026-12-28', { photos: ['https://lh3.googleusercontent.com/pw/A', 'https://lh3.googleusercontent.com/pw/B', 'https://lh3.googleusercontent.com/pw/C'] });
  assert.match(expeditionsPage([e], T, 'https://x'), /exp-mini.*pw\/B=.*pw\/C=/s);
  assert.match(expeditionPage(e, [e], T, 'https://x'), /exp-picked.*pw\/B=.*pw\/C=/s);
});
test('cada tramo se puede valorar, ampliar y corregir desde la expedición', () => {
  const html = expeditionPage(list[0], list, T, 'https://x');
  assert.match(html, /class="exp-cm" data-sid="lor"/);
  assert.match(html, /href="\/proponer\/\?descenso=lor&dia=2026-12-27"/);
  assert.match(html, /href="\/editar\/\?t=lor"/);
  assert.match(html, /id="colabora".*data-cover-key="expedition:c"/s);
});
test('caudal del día: con rango en su medidor, sin rango en uno orientativo y con él si mide en el tramo', () => {
  const flow = { ranges: [{ src: 'whitewater.guide', on: 'q', min: 15, max: 100, gmin: 22.5, gmax: 65 }], references: [{ src: 'a', id: '1', note: 'Mide lejos.' }, { src: 'a', id: '2', direct: true }] };
  const q = (key, v, reference) => [{ key, name: 'M', reference, q: { v, min: v, max: v * 2 } }];
  assert.equal(dayLevel(q('a:9', 30, false), flow).x.l, 'good');
  assert.deepEqual([dayLevel(q('a:1', 30, true), flow).x.l, dayLevel(q('a:1', 30, true), flow).note], [null, 'Mide lejos.']);
  const d = dayLevel(q('a:2', 6.84, true), flow);
  assert.equal(d.x.l, 'vlow'); assert.deepEqual(swing(d), [6.84, 13.68]);
  assert.equal(nowLevel({ q: 30, tq: 1e12 }, d, flow, 1e12 + 1).l, 'good');
  assert.equal(nowLevel({ q: 30, tq: 1e12 }, d, flow, 1e12 + 13 * 36e5), null);
  assert.equal(dayLevel([], flow), null);
});
test('«Yo estuve»: las salidas del viaje, sin repetir, y los demás días hasta el primer fallo', async () => {
  const posts = [{ id: 'b', d: '2026-12-28', sections: [{ id: 'ulla' }] }, { id: 'a', d: '2026-12-27', sections: [{ id: 'lor' }, { id: 'sil' }] }, { id: 'z', d: '2025-01-01', sections: [{ id: 'lor' }] }];
  assert.deepEqual(tripPosts(posts, [{ d: '2026-12-28', id: 'ulla' }, { d: '2026-12-27', id: 'lor' }, { d: '2026-12-27', id: 'sil' }, { d: '2026-12-29', id: 'x' }]).map((o) => o.id), ['a', 'b']);
  const r = { 1: { ok: true }, 2: { ok: false, code: 'ya' }, 3: { ok: true }, 4: { ok: false, status: 429 }, 5: { ok: true } };
  assert.deepEqual(await joinRest([1, 2, 3, 4, 5], {}, async (o) => r[o]), { sent: 2, failed: [4, 5] });
});

test('organizador sin web: su nombre lleva a su Instagram', () => {
  const e = mk('w', '2026-11-09', { with: ['wet'] }), ig = 'https://www.instagram.com/wet/';
  assert.ok(expeditionPage(e, [e], T, 'https://x', new Map(), { partners: [{ id: 'wet', name: 'WET', instagram: ig }] }).includes(`<h3><a href="${ig}" target="_blank" rel="noopener">WET</a></h3>`));
});

test('«Visita, sin remar» solo si no hay nadie apuntado', () => {
  const page = (x) => expeditionPage(mk('v', '2025-08-18', { log: [{ d: '2025-08-18', id: 'lor', k: 0, v: 1, ...x }] }), [], T, 'https://x');
  assert.match(page({}), /Visita, sin remar/); assert.doesNotMatch(page({ p: ['borja'] }), /exp-off/);
});

test('organizador con logo propio: sale en grande; sin él, el icono pequeño', () => {
  const e = mk('w', '2026-11-09', { with: ['wet'] });
  const html = (c) => expeditionPage(e, [e], T, 'https://x', new Map(), { partners: [{ id: 'wet', name: 'WET', ...c }] });
  assert.match(html({ logo: 'https://x/img/marcas/wet.webp' }), /exp-partner-logo"><img class="exp-logo" src="https:\/\/x\/img\/marcas\/wet\.webp" alt="" width="144"/);
  assert.match(html({ web: 'https://wet.example/' }), /class="exp-partner"><img class="exp-logo"[^>]* width="72"/);
});

test('una subexpedición va dentro de su viaje: destacada, con sus días marcados y sin contar dos veces', () => {
  const log = ['2026-10-21', '2026-10-23', '2026-10-23', '2026-10-31'].map((d) => ({ d, id: 'lor', k: 5 }));
  const out = nestParts([mk('zlot', '2026-10-22', { name: 'Zlot 2026', end: '2026-10-26', within: 'tour', with: ['org'] }), mk('tour', '2026-10-21', { end: '2026-10-31', log }), mk('suelta', '2026-01-01', { within: 'no-esta' })]);
  assert.deepEqual(out.map((e) => e.id), ['tour', 'suelta']);
  assert.ok(out.every((e) => !('within' in e)));
  const html = expeditionPage(out[0], out, T, 'https://x', new Map(), { partners: [{ id: 'org', name: 'Los de la casa', web: 'https://www.org.pl/' }] });
  assert.match(html, /exp-part" id="zlot".*Zlot 2026.*Los de la casa.*href="\/expediciones\/zlot\/".*href="#dia-2026-10-23"/s);
  assert.equal(html.match(/class="exp-tag"/g).length, 2);
  assert.equal(html.match(/id="dia-2026-10-23"/g).length, 1);
  const [, zlot] = flatExpeditions(out), own = expeditionPage(zlot, out, T, 'https://x', new Map(), { partners: [{ id: 'org', name: 'Los de la casa', web: 'https://www.org.pl/' }] });
  assert.match(own, /<h1>Zlot 2026<\/h1>.*Dentro de<\/span> <a href="\/expediciones\/tour\/".*Organizada con.*org\.pl/s);
  const page = expeditionsPage(out, T, 'https://x');
  assert.match(page, /id="tour".*Incluye<\/span> <a href="\/expediciones\/zlot\/".*id="zlot".*Dentro de/s);
  assert.match(page, /<dt>Expediciones<\/dt><dd>3<.*<dt>Km remados<\/dt><dd>20</s);
});
