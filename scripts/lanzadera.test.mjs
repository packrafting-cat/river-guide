import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { minutesText, shuttleHtml, shuttleModes, shuttleUrl, slowRoute } from '../public/js/lanzadera.js';
import { applyShuttle, readRoute, routeKey, updateShuttle, walkIn } from './lanzadera.mjs';

const s = { id: 'x', verified: true, start: [42.1, 0.5], end: [42, 0.6], transport: 'Dos coches' };
const ok = (km, min, off = 10) => ({ code: 'Ok', routes: [{ distance: km * 1000, duration: min * 60 }], waypoints: [{ distance: off }, { distance: 5 }] });

test('el modo sale del transporte del tramo', () => {
  for (const [t, want] of [['Dos coches', ['car']], [null, ['car']], ['Packraft Solo', ['foot']], ['Raft+Bike, Dos coches', ['car', 'bike']], ['Trainrafting', ['transit']], ['Avioneta', []], ['Packraft MultiDay', ['car']], ['Packraft MultiDay, Packraft trek', ['foot']]]) assert.deepEqual(shuttleModes({ ...s, transport: t }), want, t);
});
test('sin los dos puntos, circular o con los puntos juntos no hay lanzadera', () => {
  for (const x of [{ end: null }, { start: null }, { track: { loop: true } }, { slalom: true }, { end: [42.1001, 0.5] }]) assert.equal(shuttleHtml({ ...s, ...x }), '');
});
test('el enlace va del desembarque al embarque', () => {
  const u = new URL(shuttleUrl(s, 'car'));
  assert.deepEqual([u.searchParams.get('origin'), u.searchParams.get('destination'), u.searchParams.get('travelmode')], ['42,0.6', '42.1,0.5', 'driving']);
});
test('tiempo redondeado, y sin tiempo queda el enlace', () => {
  assert.deepEqual([2, 21, 58, 92, 130].map(minutesText), ['5 min', '20 min', '1 h', '1 h 30 min', '2 h 15 min']);
  assert.match(shuttleHtml({ ...s, shuttle: { car: { km: 14.2, min: 21 } } }), /14,2 km · .*≈ 20 min.*en coche.*Entre embarque y desembarque/);
  assert.doesNotMatch(shuttleHtml(s), /≈/);
  assert.match(shuttleHtml(s), /Ver la ruta en coche/);
});
test('en una ruta en coche muy lenta no se enseña el tiempo, y se dice por qué', () => {
  const html = shuttleHtml({ ...s, shuttle: { car: { km: 40.9, min: 103 } } }); // Turia, Las Rinconadas – Zagra
  assert.match(html, /≈ <\/span>41 km<\/b> <span>en coche/);
  assert.match(html, /Ruta lenta/);
  assert.match(shuttleHtml({ ...s, shuttle: { car: { km: 40.9, min: 103 } } }, (k) => `${k.toFixed(1).replace('.', ',')} km`), /<\/span>41 km</, 'sin «41,0»');
  assert.doesNotMatch(html, /1 h|min</);
  assert.doesNotMatch(shuttleHtml({ ...s, shuttle: { car: { km: 14.2, min: 21 } } }), /Ruta lenta/);
  assert.equal(slowRoute({ km: 1.2, min: 5 }, 'car'), false, 'muy corta');
  assert.equal(slowRoute({ km: 12, min: 50 }, 'bike'), false, 'en bici ir despacio es lo normal');
});
test('se descartan los puntos lejos del camino y los rodeos imposibles', () => {
  assert.deepEqual(readRoute(ok(18, 25), s), { km: 18, min: 25 });
  assert.ok(readRoute(ok(18, 25, 900), s).no);
  assert.ok(readRoute(ok(900, 600), s).no);
  assert.ok(readRoute({ code: 'NoRoute' }, s).no);
  assert.equal(readRoute({ code: 'InvalidUrl' }, s), null);
});
test('cada ruta se pide una vez, y con el servidor caído no se pierde lo guardado', async () => {
  const file = path.join(await mkdtemp(path.join(tmpdir(), 'lz-')), 'l.json');
  let calls = 0;
  const get = async () => { calls++; return { ok: true, status: 200, json: async () => ok(18, 25) }; };
  const list = [{ ...s }];
  await updateShuttle(list, { get, pause: 0, file });
  await updateShuttle(list, { get, pause: 0, file });
  assert.equal(calls, 1);
  assert.deepEqual(list[0].shuttle, { car: { km: 18, min: 25 } });
  const down = async () => { calls++; throw new Error('caído'); };
  const more = [{ ...s }, ...[1, 2, 3, 4, 5].map((i) => ({ ...s, id: `y${i}`, end: [42, 0.6 + i / 10] }))];
  calls = 0;
  await updateShuttle(more, { get: down, pause: 0, file });
  assert.equal(calls, 3);
  assert.ok(JSON.parse(await readFile(file, 'utf8'))[routeKey(s, 'car')]);
});
test('lejos de la carretera y junto a un sendero, la ficha lo dice; sin sendero o en una travesía, no', async () => {
  assert.deepEqual(walkIn({ start: [860, 65], end: [0, 0] }), { start: 860 });
  assert.equal(walkIn({ start: [2905, 2905], end: [10, 10] }), null);
  const file = path.join(await mkdtemp(path.join(tmpdir(), 'lz-')), 'l.json');
  const get = async (u) => ({ ok: true, status: 200, json: async () => (u.includes('/nearest/') ? { waypoints: [{ distance: u.includes('0.5,42.1') ? (u.includes('car') ? 860 : 65) : 3 }] } : ok(9, 15, 860)) });
  const a = { ...s };
  const routes = await updateShuttle([a], { get, pause: 0, file });
  assert.deepEqual(a.walkIn, { start: 860 });
  assert.match(shuttleHtml(a), /El embarque queda a unos 850 m de la carretera/);
  assert.doesNotMatch(shuttleHtml(a), /El desembarque queda/);
  const camp = { ...s, transport: 'Packraft MultiDay' };
  applyShuttle([camp], routes);
  assert.equal(camp.walkIn, undefined);
  assert.doesNotThrow(() => applyShuttle([{ ...s, start: null, end: null }], routes));
});
