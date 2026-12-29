import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { countryList, filterPlace, regionCountries, regionIsCountry, mainCountry } from '../public/js/places.js';
import { countriesOf } from './countries.mjs';
import { placeGroups, placeIndexable } from './section-pages.mjs';
import { riverNames } from '../public/js/tramo-existente.js';

const sec = (id, country, region) => { const s = { id, river: 'Ter', section: id, country, region, verified: true }; const cs = countriesOf(s); return { ...s, countries: cs.length > 1 ? cs : null }; };

test('un tramo de Catalunya sale en España y en Catalunya, lo ponga la hoja como lo ponga', () => {
  for (const s of [sec('a', 'España', 'Girona'), sec('b', 'Catalunya', 'Girona')]) assert.deepEqual(countryList(s.country, s.countries), ['España', 'Catalunya']);
  assert.deepEqual(countryList('Escocia', ['Escocia', 'Reino Unido']), ['Reino Unido', 'Escocia']);
  assert.deepEqual(countryList('Suiza-Francia', ['Suiza-Francia', 'Suiza', 'Francia']), ['Suiza', 'Francia']);
  assert.deepEqual(countryList('Italia', null), ['Italia']);
  assert.deepEqual(countryList(undefined, undefined), []);
});

test('regiones: en los dos países, sin «Cataluña» dentro de Catalunya', () => {
  const cs = ['España', 'Catalunya'];
  assert.deepEqual(regionCountries('España', cs, 'Lleida'), cs);
  assert.deepEqual(regionCountries('España', cs, 'Cataluña'), ['España']);
  assert.deepEqual(regionCountries('Suiza-Francia', ['Suiza-Francia', 'Suiza', 'Francia'], 'Suiza'), ['Suiza-Francia']);
  assert.equal(regionIsCountry('Cataluña', cs), true);
  assert.equal(regionIsCountry('Lleida', cs), false);
});

test('páginas de país: mismos tramos y regiones, y las de Catalunya sin duplicar en Google', () => {
  const g = new Map(placeGroups([sec('a', 'España', 'Girona'), sec('b', 'Catalunya', 'Girona'), sec('c', 'España', 'Cataluña'), sec('d', 'España', 'Huesca')]).map((x) => [x.name, x]));
  assert.equal(g.get('España').list.length, 4);
  assert.equal(g.get('Catalunya').list.length, 3);
  const es = [...g.get('España').regions.values()].find((r) => r.name === 'Girona'), ca = [...g.get('Catalunya').regions.values()];
  assert.equal(es.list.length, 2);
  assert.deepEqual(ca.map((r) => [r.name, r.list.length]), [['Girona', 2]]);
  assert.equal(placeIndexable(es), true);
  assert.equal(placeIndexable(ca[0]), false);
  assert.equal(placeIndexable(g.get('Catalunya')), true);
});

test('el Ter es un solo río en el buscador de /proponer/', () => {
  assert.equal(mainCountry('Catalunya', ['Catalunya', 'España']), 'España');
  const n = riverNames([{ r: 'Ter', c: 'España', cs: ['España', 'Catalunya'] }, { r: 'Ter', c: 'Catalunya', cs: ['Catalunya', 'España'] }]);
  assert.deepEqual(n.map((x) => [x.r, x.c, x.n]), [['Ter', 'España', 2]]);
});

test('mapa filtrado por país o región: el enlace lleva siempre a una página que existe', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8'));
  const list = read('index').concat(read('rivermap').sections);
  const countriesIn = (s) => s.cs || (s.c ? [s.c] : []);
  const picks = new Map([['', '']].concat(list.flatMap((s) => ['', ...countriesIn(s)].flatMap((c) => [[c, ''], [c, s.rg || '']]))).map((x) => [x.join('|'), x]));
  for (const [country, region] of picks.values()) {
    const place = filterPlace(list, country, region);
    if (!country && !region) { assert.equal(place, null); continue; }
    assert.ok(place && existsSync(new URL(`../public${place.href}index.html`, import.meta.url)), `${country} / ${region}: ${place?.href}`);
  }
  assert.deepEqual(filterPlace(list, 'Georgia', ''), { name: 'Georgia', href: '/paises/georgia/' });
  assert.deepEqual(filterPlace(list, 'Catalunya', 'Cataluña'), { name: 'Catalunya', href: '/paises/catalunya/' });
  assert.equal(filterPlace(list, 'Atlántida', ''), null);
});
test('el mapa solo enlaza la página de un país si existe: whitewater.guide va solo en el mapa', () => {
  const js = readFileSync(new URL('../public/js/map.js', import.meta.url), 'utf8');
  assert.match(js, /const paged = \(\) => \(rmAll \? all\.concat\(rmAll\.filter\(\(s\) => !s\.ww\)\) : all\)/);
  assert.ok(!/filterPlace\((?!paged\(\))/.test(js));
});
