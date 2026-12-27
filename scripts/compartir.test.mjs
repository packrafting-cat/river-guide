// Compartir una salida (/compartir/): textos, horas y aviso.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS, whatsappText, instagramText, slots, reminder, recent } from '../public/js/compartir-modelo.js';

const o = { d: '2026-12-27', rivers: ['Lor'], rg: 'Galicia', c: 'España', km: 10, grade: 'III-IV', crew: ['Ana Pi', 'Leo Roca'], others: 1, sections: [{ id: 'lor-bajo', s: 'Bajo Lor' }] };
test('WhatsApp: negrita, un dato por línea y el enlace al final', () => {
  const l = whatsappText(o, 'Agua fría.').split('\n'); assert.equal(l[0], '🛶 *Lor* · Galicia, España'); assert.ok(l.includes('📏 10 km   🌊 III-IV')); assert.ok(l.includes('👥 Ana Pi, Leo Roca y 1 más')); assert.ok(l.at(-1).endsWith('/t/lor-bajo/'));
  const min = whatsappText({ d: '2026-12-27', rivers: ['Lor'], rg: '', c: '', km: 0, grade: '', crew: [], others: 0, sections: [] }); assert.equal(min, '🛶 *Lor*\n\n📅 27 de diciembre de 2026');
});
test('Instagram: etiquetas sin tildes ni repetidas y sin enlaces, que allí no funcionan', () => {
  const t = instagramText({ ...o, rivers: ['Noguera Pallaresa'], rg: 'Aragón' }); assert.match(t, /#nogueraPallaresa/i); assert.match(t, /#aragon/); assert.ok(!t.includes('https://')); assert.ok(!/#\s|#$/.test(instagramText({ ...o, rg: '', c: '' })));
});
test('horas: nunca pasadas, y de noche avisa', () => {
  const n = new Date(2026, 11, 27, 23, 5), s = slots(n); assert.equal(s.late, true); assert.deepEqual(s.list.map((x) => x.label), ['Mañana a las 13:30', 'Mañana a las 20:00', 'Martes a las 13:30']); assert.ok(s.list.every((x) => x.at > n)); assert.equal(slots(new Date(2026, 11, 27, 12, 0)).list[0].label, 'Hoy a las 13:30');
});
test('aviso para el calendario', () => {
  const r = reminder(o, new Date(Date.UTC(2026, 11, 28, 19)), 'https://x/compartir/?salida=1'); assert.ok(r.google.includes('20261228T190000Z%2F20261228T191500Z')); assert.ok(r.ics.includes('DTSTART:20261228T190000Z\r\n') && r.ics.includes('BEGIN:VALARM'));
});
test('salidas recientes y formatos', () => {
  const p = [{ d: '2026-12-26', who: ['a'] }, { d: '2026-12-25', who: ['b'] }, { d: '2026-10-01', who: ['a'] }]; assert.equal(recent(p, 'a', '2026-12-27').length, 1); assert.equal(recent(p, '', '2026-12-27').length, 2);
  for (const f of Object.values(FORMATS)) assert.ok(f.photos <= 9); // el móvil comparte diez archivos como mucho
});
