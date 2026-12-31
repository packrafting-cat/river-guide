// Capas guardadas en el navegador: quien solo tenía las de entrada antiguas pasa a ver los trazados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, migrateBase, migrateLayers } from '../public/js/settings.js';

const store = (o) => ({ o: { ...o }, getItem(k) { return this.o[k] ?? null; }, setItem(k, v) { this.o[k] = String(v); }, removeItem(k) { delete this.o[k]; } });

test('«puntos» guardado solo al abrir el mapa cuenta como sin elegir', () => {
  const s = store({ 'rg-capa': 'puntos', 'rg-settings': '{"layers":["puntos"],"theme":"dark"}' });
  assert.equal(migrateLayers(s), true);
  assert.equal(s.getItem('rg-capa'), null);
  assert.deepEqual(JSON.parse(s.getItem('rg-settings')), { theme: 'dark' });
});
test('las combinaciones elegidas no se tocan', () => {
  const s = store({ 'rg-capa': 'trazados', 'rg-settings': '{"layers":["puntos","vueltas"]}' });
  assert.equal(migrateLayers(s), false);
  assert.equal(s.getItem('rg-capa'), 'trazados');
  assert.deepEqual(JSON.parse(s.getItem('rg-settings')).layers, ['puntos', 'vueltas']);
});
test('solo se hace una vez: después se respeta quitar los trazados', () => {
  const s = store({});
  migrateLayers(s);
  s.setItem('rg-capa', 'puntos');
  migrateLayers(s);
  assert.equal(s.getItem('rg-capa'), 'puntos');
});
test('mapa de entrada: el topográfico claro; el callejero que se guardó sin elegirlo se quita una sola vez', () => {
  assert.equal(DEFAULTS.base, 'esri');
  const s = store({ 'rg-settings': '{"base":"osm","fade":60}' });
  assert.equal(migrateBase(s), true);
  assert.deepEqual(JSON.parse(s.getItem('rg-settings')), { fade: 60 });
  s.setItem('rg-settings', '{"base":"osm"}');
  assert.equal(migrateBase(s), false);
  assert.equal(JSON.parse(s.getItem('rg-settings')).base, 'osm');
});
test('mapa de entrada: un fondo elegido no se toca', () => {
  for (const o of [{ 'rg-settings': '{"base":"sat"}' }, { 'rg-settings': '{"base":"osm"}', 'rg-guardado': '{"doc":{"set":{"base":["osm",5]}}}' }]) {
    const s = store(o); assert.equal(migrateBase(s), false); assert.equal(s.getItem('rg-settings'), o['rg-settings']);
  }
});
