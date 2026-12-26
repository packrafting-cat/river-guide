import test from 'node:test';
import assert from 'node:assert/strict';
import { shortKey, shortLinks, withRivers } from './enlaces-cortos.mjs';

test('el nombre vale solo o como dirección completa', () => {
  for (const v of ['Soca', ' soca ', '/soca/', 'go.packrafting.cat/Soca', 'https://go.packrafting.cat/soca/']) assert.equal(shortKey(v), 'soca');
});

test('publica las filas buenas y avisa de las malas', () => {
  const { links, issues } = shortLinks([
    { Nombre: 'ter', Destino: 'https://example.com/ter' },
    { Nombre: 'Soca', Destino: 'https://example.com/a?b=1' },
    { Nombre: 'soca', Destino: 'https://example.com/otro' },
    { Nombre: 'bucle', Destino: 'https://go.packrafting.cat/soca' },
    { Nombre: 'script', Destino: 'javascript:alert(1)' },
    { Nombre: 'dos palabras', Destino: 'https://example.com/' },
    { Nombre: '', Destino: '' },
  ]);
  assert.deepEqual(Object.entries(links), [['soca', 'https://example.com/a?b=1'], ['ter', 'https://example.com/ter']]);
  assert.deepEqual(issues.map((x) => x.split(' (')[0]), ['fila 4', 'fila 5', 'fila 6', 'fila 7']);
});

test('cada río tiene su enlace, pero manda la pestaña', () => {
  const links = withRivers({ soca: 'https://example.com/articulo', app: 'https://example.com/app' }, ['ter', 'soca', 'ter', 'aar'], 'https://guia.example');
  assert.deepEqual(Object.entries(links), [
    ['aar', 'https://guia.example/rios/aar/'], ['app', 'https://example.com/app'],
    ['soca', 'https://example.com/articulo'], ['ter', 'https://guia.example/rios/ter/'],
  ]);
});
