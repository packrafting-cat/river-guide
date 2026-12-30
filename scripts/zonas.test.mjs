import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { applyZones, zonesAt } from './zonas.mjs';
import { byLevel, currentZone, inZone, zoneInfo, zonesOf, zoneTrail } from '../public/js/zonas.js';
import { filterPlace, placesOf } from '../public/js/places.js';
import { placeGroups, zoneLines } from './section-pages.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8'));
const own = read('index'), all = [...own, ...read('rivermap').sections, ...read('wwguide').sections];
const MONTREBEI = { country: 'España', region: 'Lleida', start: [42.119422, 0.702446], end: [42.082747, 0.682979] };

test('un río frontera es de los dos lados, con sus comunidades y Pirineos', () => {
  const { zones, main } = zonesAt(MONTREBEI);
  assert.equal(main, 'Lleida');
  assert.deepEqual([...zones].sort(), ['Aragón', 'Cataluña', 'Huesca', 'Lleida', 'Pirineos']);
  assert.deepEqual(zoneTrail({ zones }, ['España', 'Catalunya']), [['Lleida'], ['Aragón', 'Huesca'], ['Pirineos']]);
});

test('la hoja añade zonas y no quita; los nombres mal escritos y los que no son zona se resuelven', () => {
  assert.equal(zonesAt({ ...MONTREBEI, region: 'Norte' }).main, 'Cataluña');
  assert.ok(zonesAt({ ...MONTREBEI, region: 'La Franja' }).zones.includes('La Franja'));
  assert.equal(zonesAt({ country: 'Francia', region: 'Ecrins. Alps Franceses', start: [44.87, 6.48] }).main, 'Ecrins');
  assert.deepEqual(zonesAt({ country: 'Francia', region: 'Occitanie' }).zones, ['Occitania']); // sin coordenadas, lo escrito
  assert.equal(zonesAt({ country: 'Italia', region: 'Alpes Italianos', start: [45, 7] }), null);
  assert.equal(currentZone('Occitanie'), 'Occitania');
  assert.equal(currentZone('Laponia'), 'Laponia');
  const s = applyZones({ ...MONTREBEI }), again = applyZones(structuredClone(s));
  assert.deepEqual(again, s);
});

test('cada tramo de España y Francia tiene comunidad, sin zonas repetidas, y su provincia va siempre con ella', () => {
  for (const s of all.filter((x) => ['España', 'Francia', 'Catalunya'].includes(x.c))) {
    const z = zonesOf(s);
    assert.equal(new Set(z).size, z.length, s.id);
    assert.ok(z.some((n) => zoneInfo(n)?.kind === 'comunidad'), `${s.id}: ${z}`);
    for (const n of z) if (zoneInfo(n)?.parent) assert.ok(z.includes(zoneInfo(n).parent), `${s.id}: ${n}`);
  }
});

test('ningún tramo se pierde ni cuenta dos veces', () => {
  assert.equal(new Set(all.map((s) => s.id)).size, all.length);
  const pages = placeGroups(own.map((s) => ({ id: s.id, river: s.r, section: s.s, country: s.c, countries: s.cs, region: s.rg, zones: s.z, verified: s.ok })));
  for (const g of pages) {
    const ids = (l) => l.map((s) => s.id);
    assert.equal(new Set(ids(g.list)).size, g.list.length, g.name);
    const inside = new Set(ids(g.list));
    for (const r of g.regions.values()) {
      assert.equal(new Set(ids(r.list)).size, r.list.length, r.path);
      assert.ok(ids(r.list).every((id) => inside.has(id)), r.path);
    }
    if (g.name === 'España' || g.name === 'Francia') { // las comunidades, juntas, son todo el país
      const tops = [...g.regions.values()].filter((r) => zoneInfo(r.name)?.kind === 'comunidad');
      assert.equal(new Set(tops.flatMap((r) => ids(r.list))).size, g.list.length, g.name);
    }
  }
});

test('filtrar por una zona da los tramos de su página, y los de Lleida están en Cataluña', () => {
  const lleida = own.filter((s) => inZone(s, 'Lleida'));
  assert.ok(lleida.length > 25 && lleida.every((s) => inZone(s, 'Cataluña')));
  assert.ok(all.some((s) => s.ww && inZone(s, 'Lleida')));
  assert.deepEqual(filterPlace(all, '', 'Pirineos'), { name: 'Pirineos', href: '/paises/espana/pirineos/' });
  assert.deepEqual(filterPlace(all, 'Francia', 'Pirineos'), { name: 'Pirineos', href: '/paises/francia/pirineos/' });
  assert.deepEqual(filterPlace(all, 'Catalunya', 'Huesca'), { name: 'Catalunya', href: '/paises/catalunya/' });
  const seen = new Set();
  for (const [c, z] of own.flatMap(placesOf)) {
    if (seen.has(c + z)) continue;
    seen.add(c + z);
    const p = filterPlace(own, c, z);
    assert.ok(existsSync(new URL(`../public${p.href}index.html`, import.meta.url)), `${c} / ${z}: ${p.href}`);
  }
  assert.deepEqual(byLevel(['Lleida', 'Pirineos', 'Aragón'], (x) => x, 'España').map(([t]) => t), ['Comunidades autónomas', 'Provincias', 'Zonas']);
});

test('las direcciones antiguas llevan a una página que existe', () => {
  const l = readFileSync(new URL('../public/_redirects', import.meta.url), 'utf8').split('\n').filter((x) => x.startsWith('/paises/'));
  assert.ok(l.some((x) => x === '/paises/francia/occitanie/ /paises/francia/occitania/ 301'));
  assert.equal(new Set(l.map((x) => x.split(' ')[0])).size, l.length);
  for (const x of l) {
    const [from, to] = x.split(' ');
    assert.ok(existsSync(new URL(`../public${to}index.html`, import.meta.url)), to);
    assert.ok(!existsSync(new URL(`../public${from}index.html`, import.meta.url)), from);
  }
  assert.match(zoneLines([]), /^# Regiones/);
});
