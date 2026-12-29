import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isCourse, slalomBody } from './canales-slalom.mjs';
import { isSlalom } from './slalom.mjs';
import { creditsHtml } from './section-pages.mjs';
import rows from '../i18n/canales.mjs';

const INFO = JSON.parse(readFileSync(new URL('./canales-slalom.json', import.meta.url), 'utf8'));
const s = (o) => ({ id: 'x', river: 'Segre', section: 'Slalom X', area: 'X', country: 'España', slalom: true, page: '/rios/segre/x/', ...o });

test('datos: solo valores conocidos', () => {
  for (const [id, x] of Object.entries(INFO)) {
    assert.ok(['libre', 'pago', undefined].includes(x.acceso), id);
    assert.ok(['s', 'n', 'o', undefined].includes(x.puertas), id);
    assert.ok((x.agua || []).every((w) => ['anual', 'bombeo', 'presa', 'deshielo', 'invierno'].includes(w)), id);
  }
});
test('entran los campos de slalom, no los tramos largos que pasan por uno', () => {
  assert.ok(isCourse(s({})));
  assert.ok(!isCourse(s({ km: 15 })));
  assert.ok(isCourse(s({ id: 'nive-irrobi-stade-d-eaux-vives-itxassou', slalom: undefined })));
  assert.ok(!isCourse(s({ slalom: undefined })));
  assert.ok(isSlalom({ river: 'Segre', section: 'Slalom Arfa', start: [42, 1], end: null }));
});
test('la página ordena por país, escapa los datos y lleva los filtros', () => {
  const html = slalomBody([s({ country: 'Francia', id: 'garona-slalom-saint-gaudens-valentine' }), s({ area: '<img>' })]);
  assert.ok(html.indexOf('España') < html.indexOf('Francia'));
  assert.ok(!html.includes('<img>'));
  assert.match(html, /data-acceso="libre" data-agua="anual"/);
});
test('textos fijos traducidos a los cinco idiomas y crédito del autor en la ficha', () => {
  const known = new Set(rows.map((r) => r[0]));
  for (const r of rows) assert.equal(r.filter(Boolean).length, 6, r[0]);
  for (const t of ['Acceso libre', 'De pago', 'Bombeo', 'Sin puertas', 'Puertas a veces', 'No hay canales con esos filtros.']) assert.ok(known.has(t), t);
  assert.match(creditsHtml({ links: {}, flow: {}, source: { row: 2 }, dataSource: 'slalom-fernando-alonso' }), /Fernando Alonso Gutiérrez \(2021\), con permiso de su autor/);
});
