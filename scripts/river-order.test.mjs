import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { upstream, sortRiver, splitHomonyms, orderRivers, compareSections, setOrder, decodeTerrarium, fetchAltitudes, pointKey } from './river-order.mjs';

const s = (id, start, alt, o = {}) => ({ id, section: id, start, alt, ...o });
const ids = (l) => l.map((x) => x.id);

test('sin trazado manda la altitud; con diferencias pequeñas no se decide', () => {
  assert.deepEqual(ids(sortRiver([s('bajo', [40, 0], 100), s('alto', [40.2, 0], 500), s('medio', [40.1, 0], 300)])), ['alto', 'medio', 'bajo']);
  assert.equal(upstream(s('a', [40, 0], 100), s('b', [40.1, 0], 104)), null);
});

test('la posición sobre el trazado pesa más que una altitud mal tomada', () => {
  const line = [[40.3, 0], [40.2, 0], [40.1, 0], [40, 0]];
  assert.ok(upstream(s('t1', [40.3, 0], 640, { end: [40, 0], line }), s('t2', [40.1, 0], 700)) < 0);
});

test('un GPX grabado al revés o que vuelve al embarque no decide', () => {
  const up = [[40, 0], [40.1, 0], [40.2, 0]], loop = [...up, [40.1, 0], [40, 0]];
  const low = s('bajo', [40, 0], 100);
  assert.ok(upstream(s('alto', [40.2, 0], 500, { end: [40, 0], line: up }), low) < 0);
  assert.ok(upstream(s('alto', [40.2, 0], 500, { line: loop }), low) < 0);
});

test('con el mismo embarque va antes el más corto', () => {
  assert.deepEqual(ids(sortRiver([s('integral', [40.2, 0], 500, { km: 30 }), s('T2', [40.1, 0], 300, { km: 10 }), s('T1', [40.2, 0], 500, { km: 12 })])), ['T1', 'integral', 'T2']);
});

test('ríos distintos con el mismo nombre no se mezclan y los nuestros van primero', () => {
  const l = [s('rm-1', [57, -3], 400, { rivermap: true }), s('gales', [53, -3], 100), s('rm-2', [57.1, -3], 50, { rivermap: true })];
  assert.deepEqual(splitHomonyms(l, 60).map(ids), [['gales'], ['rm-1', 'rm-2']]);
});

test('las correcciones a mano solo mueven los tramos citados; mar y lagos no se ordenan', () => {
  const sec = (id, lat, o = {}) => ({ id, section: id, river: 'X', kind: 'river', start: [lat, 0], ...o });
  const list = [sec('a', 40.4), sec('b', 40.3), sec('c', 40.2), sec('d', 40.1)];
  const alts = Object.fromEntries(list.map((x, i) => [pointKey(x.start), 400 - i * 100]));
  const keyOf = (x) => x.river;
  assert.deepEqual(orderRivers(list, { keyOf, alts }).X, ['a', 'b', 'c', 'd']);
  assert.deepEqual(orderRivers(list, { keyOf, alts, rules: { orden: { X: ['d', 'b', 'ya-no-existe'] } } }).X, ['a', 'd', 'c', 'b']);
  assert.deepEqual(orderRivers(list.map((x) => ({ ...x, kind: 'sea' })), { keyOf, alts }), {});
});

test('compareSections usa el orden del río y, si no lo hay, el nombre', () => {
  setOrder({ x: ['z', 'a'] });
  assert.ok(compareSections({ id: 'z', section: 'z' }, { id: 'a', section: 'a' }) < 0);
  assert.ok(compareSections({ id: 'q', section: 'T10' }, { id: 'p', section: 'T2' }) > 0);
  setOrder({});
});

test('altitudes: lee el PNG, toma el punto más bajo, no repite peticiones y aguanta un fallo', async () => {
  const w = 256, raw = Buffer.alloc((w * 3 + 1) * w);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 128; raw[o + 1] = x % 2 ? 200 : 90; }
  const chunk = (type, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(type, 4, 'latin1'); d.copy(b, 8); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(w, 4); head[8] = 8; head[9] = 2;
  const png = Buffer.concat([Buffer.alloc(8), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  assert.equal(decodeTerrarium(png).at(0, 0), 90);
  let n = 0;
  const get = async () => { n++; return { ok: true, arrayBuffer: async () => png }; }, known = {};
  await fetchAltitudes([[40, 0.01]], known, { get });
  await fetchAltitudes([[40, 0.01]], known, { get });
  assert.deepEqual([known['40.0000,0.0100'], n], [90, 1]);
  assert.deepEqual(await fetchAltitudes([[41, 1]], known, { get: async () => { throw new Error('red'); } }), { added: 0, failed: 1 });
});

test('los datos publicados: cada T va antes que la siguiente (menos el Allier, donde P11 y P12 son trozos de P7)', async () => {
  const read = async (f) => JSON.parse(await readFile(new URL(f, import.meta.url), 'utf8'));
  const order = await read('../public/data/orden-rios.json'), name = new Map((await read('../public/data/index.json')).map((x) => [x.id, x.s || '']));
  const num = (id) => { const t = name.get(id) || '', m = /^(?:T|P|Tramo )\s?(\d+)/.exec(t); return m && !t.slice(0, 30).includes('+') ? Number(m[1]) : null; };
  const bad = [];
  for (const [river, list] of Object.entries(order)) {
    if (river === 'allier') continue;
    const l = list.map(num).filter((n) => n != null);
    if (l.some((n, i) => i && n < l[i - 1])) bad.push(river);
  }
  assert.deepEqual(bad, [], 'revisa el embarque en la hoja o fija el orden en scripts/orden-rios.json');
  assert.deepEqual(order.cabriel.slice(-2), ['cabriel-aldea-de-los-carceles-al-parking-del-tete', 'cabriel-tete-villatoya']);
});
