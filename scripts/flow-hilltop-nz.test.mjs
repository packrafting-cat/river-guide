import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHilltopSeries, horizonsRequest, normalizeHorizons } from '../functions/_lib/flow-hilltop-nz.js';

const site = 'Whanganui at Pipiriki';
function fixture(measurement, units, entries, station = site) {
  return `<Hilltop><Agency>Example</Agency><Measurement SiteName="${station}"><DataSource Name="Water Level" NumItems="1"><DataType>SimpleTimeSeries</DataType><ItemInfo ItemNumber="1"><ItemName>${measurement}</ItemName><Units>${units}</Units></ItemInfo></DataSource><Data DateFormat="Calendar" NumItems="1">${entries.map(([t, v]) => `<E><T>${t}</T><I1>${v}</I1></E>`).join('')}</Data></Measurement></Hilltop>`;
}
const from = Date.parse('2026-12-23T08:00:00Z');
const to = Date.parse('2026-12-23T09:00:00Z');
test('normalizes L/s and mm, uses fixed NZST even in December, preserves missing measurements', () => {
  const q = fixture('Flow', 'l/s', [['2026-12-23T20:00:00', '120000'], ['2026-12-23T20:05:00', '125000']]);
  const h = fixture('Stage', 'mm', [['2026-12-23T20:05:00', '1250'], ['2026-12-23T20:10:00', '1260']]);
  assert.deepEqual(normalizeHorizons('pipiriki', q, h, from, to).points, [
    {t: from, q: 120, h: null}, {t: from+300000, q:125, h:1.25}, {t: from+600000, q:null,h:1.26},
  ]);
});
test('honors explicit offset and SI native units', () => {
  const xml = fixture('Flow', 'm³/s', [['2026-12-23T21:00:00+13:00', '25']]);
  assert.deepEqual(parseHilltopSeries(xml, site, 'Flow'), [[from,25]]);
});
test('rejects unknown station, measurement, units, error and entity', () => {
  const entries = [['2026-12-23T20:00:00', '30']];
  for (const xml of [fixture('Flow','ft/s',entries), fixture('Flow','l/s',entries,'Wrong'), fixture('Stage','mm',entries), '<Hilltop><Error>no data</Error></Hilltop>', '<!DOCTYPE x><Hilltop/>']) {
    assert.throws(() => parseHilltopSeries(xml, site, 'Flow', 43200000));
  }
});
test('skips missing, invalid, negative flow and out of range values without converting blanks to zero', () => {
  const xml = fixture('Flow','m3/s', [['2026-12-23T20:00:00',''], ['2026-12-23T20:05:00','-9999'], ['2026-12-23T20:10:00','-3'], ['2026-12-23T20:15:00','0'], ['2026-12-23T22:00:00','12'], ['bad','12']]);
  assert.deepEqual(normalizeHorizons('pipiriki', xml, null, from,to).points,[{t:from+900000,q:0,h:null}]);
});
test('uses explicit station, correct local query window, no uncontrolled requests', () => {
  const u = horizonsRequest('pipiriki','Flow',from,to);
  assert.equal(u.origin,'https://envirodata.horizons.govt.nz');
  assert.equal(u.searchParams.get('Site'),site);
  assert.equal(u.searchParams.get('From'),'2026-12-23T20:00:00');
  assert.equal(u.searchParams.get('To'),'2026-12-23T21:00:00');
  assert.throws(()=>horizonsRequest('unknown','Flow',from,to));
  assert.throws(()=>horizonsRequest('pipiriki','Flow',from,from+8*86400000));
});
