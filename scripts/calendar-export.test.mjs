import test from 'node:test';
import assert from 'node:assert/strict';
import { googleUrl, toIcs, isAddable } from '../public/js/calendar-export.js';
const e = { id: 'EV1', name: 'Encuentro; río, packraft', start: '2027-01-30', end: '2027-01-31', status: 'estimated', org: 'Org', url: 'https://example.org/' };
test('Google Calendar: fin exclusivo y aviso de fecha estimada', () => {
  const p = new URL(googleUrl(e, 'España')).searchParams;
  assert.equal(p.get('dates'), '20270130/20270201');
  assert.match(p.get('text'), /\(fecha estimada\)$/);
  assert.equal(p.get('location'), 'España');
});
test('.ics: fechas, escapes, CRLF y líneas de 75 octetos', () => {
  const ics = toIcs([{ ...e, description: 'ñ'.repeat(200) }]);
  assert.match(ics, /DTEND;VALUE=DATE:20270201\r\n/);
  assert.match(ics, /SUMMARY:Encuentro\\; río\\, packraft/);
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(!/[^\r]\n/.test(ics));
});
test('los periodos orientativos no se exportan', () => {
  assert.equal(isAddable({ ...e, status: 'window' }), false);
  assert.ok(!toIcs([{ ...e, status: 'window' }]).includes('VEVENT'));
});
