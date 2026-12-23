import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sections, zones, zoneOf, splitName } from './external/mayan-whitewater.mjs';
import { zonesIn } from '../public/js/mayan-layer.js';

// Ríos inventados: los datos reales tienen autor y no se copian aquí.
const run = (n, lon, lat, page = '') => `<Placemark id="1"><name>${n}</name><description><![CDATA[<a href="${page}">x</a>]]></description><Point><coordinates>${lon},${lat},0</coordinates></Point></Placemark>`;
const line = (n, c) => `<Placemark><name>${n}</name><LineString><coordinates>\n ${c} </coordinates></LineString></Placemark>`;
const kml = `<kml><Document><Folder><name>MayanWhiteWater</name>
<Folder><name>gauges</name>${run('Estación', -90, 15)}</Folder>
<Folder><name>tracelines</name>
 <Folder><name>class III</name><Folder><name>III-GT</name>${line('Prueba, upper', '-90.1,15.1,0 -90.2,15.2,0')}</Folder><Folder><name>III-HN</name>${line('Prueba, upper', '-87.1,15.1,0 -87.2,15.2,0')}</Folder></Folder>
 <Folder><name>class IV</name><Folder><name>IV-MX</name>${line('Ficticio, main', '-91.99,16.5,0 -92.05,16.6,0')}</Folder></Folder></Folder>
<Folder><name>rivers X</name><Folder><name>class III Chiapas-Belize</name>
 ${run('Prueba, upper', -87.1, 15.1)}${run('Prueba, upper', -90.1, 15.1, 'https://www.mayanwhitewater.com/rivers/chipas/a.html')}${run('Prueba, upper', -90.1001, 15.1)}<Placemark><name>Sin punto</name></Placemark></Folder>
 <Folder><name>class IV</name>${run('Ficticio, lower', -91.99, 16.5, 'https://otra.example/rivers/x.html')}${run('Lejano &amp; Cía', -85, 13, 'https://www.mayanwhitewater.com/rivers/nicaragua/b.html')}</Folder></Folder></Folder></Document></kml>`;

test('saca los tramos, no las estaciones, y empareja cada trazado con el río de su país', () => {
  const { list, stats } = sections(kml);
  assert.deepEqual(list.map((s) => [s.id, s.c, s.g1, !!s.line]), [['mw-prueba-upper', 'Honduras', 3, true], ['mw-prueba-upper-2', 'Guatemala', 3, true], ['mw-ficticio-lower', 'México', 4, true], ['mw-lejano-cia', 'Nicaragua', 4, false]]);
  assert.deepEqual([stats.repetidos, stats.sinPunto, stats.trazadosSueltos], [1, 1, 0]);
});
test('solo enlaza a la web de la fuente y corrige su errata', () => {
  const by = Object.fromEntries(sections(kml).list.map((s) => [s.id, s.u]));
  assert.equal(by['mw-prueba-upper-2'], 'https://www.mayanwhitewater.com/rivers/chiapas/a.html');
  assert.equal(by['mw-ficticio-lower'], undefined);
});
test('los que ya están en la guía no salen', () => assert.ok(!sections(kml, { repetidos: { 'mw-ficticio-lower': 'x' } }).list.some((s) => s.id === 'mw-ficticio-lower')));
test('un trazado va entero en todas las zonas que toca', () => {
  const z = zones(sections(kml).list);
  assert.equal(z['16_-92']['mw-ficticio-lower'].length, 2);
  assert.deepEqual(z['16_-94']['mw-ficticio-lower'], z['16_-92']['mw-ficticio-lower']);
  assert.equal(zoneOf([-0.5, -90]), '-2_-90');
});
test('desde Europa no se pide ninguna zona', () => {
  const have = ['14_-92', '14_-90', '16_-92'];
  assert.deepEqual(zonesIn({ s: 36, w: -10, n: 60, e: 30 }, 2, have), []);
  assert.deepEqual(zonesIn({ s: 14.5, w: -91.5, n: 15.5, e: -90.5 }, 2, have), ['14_-92']);
});
test('nombre → río y tramo', () => assert.deepEqual([splitName('Uno, upper middle'), splitName('Dos')], [['Uno', 'Upper middle'], ['Dos', '']]));
test('sin permiso no hay datos en public/', async () => {
  const conf = JSON.parse(await readFile(new URL('./external/mayan-whitewater.json', import.meta.url)));
  const pub = JSON.parse(await readFile(new URL('../public/data/mayan/tramos.json', import.meta.url)));
  if (!conf.publicar) assert.equal(pub.sections.length, 0);
});
