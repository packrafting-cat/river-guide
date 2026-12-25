/** Vista previa de una propuesta: misma plantilla que las fichas publicadas, y que se pueda compilar para el navegador. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sectionOf } from '../public/js/propuesta-seccion.js';
import { previewMain } from './section-pages.mjs';
import { loopBadge, trackFact } from '../public/js/tramo-info.js';

const SITE = 'https://t.example', fields = { river: 'Arquillo', section: 'Perímetro', km: '9,1', difficulty: 'I', water: 'lake', highlights: 'Ojo con los sedales <b>', startLat: '40.364672', startLon: '-1.207047', endLat: '40.363765', endLon: '-1.206907' };
const ring = Array.from({ length: 60 }, (_, i) => [40.3647 + 0.02 * Math.sin((i / 59.6) * 2 * Math.PI), -1.207 + 0.02 * Math.cos((i / 59.6) * 2 * Math.PI), 970]);

test('un embalse circular: AT, por el agua, sin repetir la distancia', () => {
  const { s, track } = sectionOf({ id: 11, gpx: 'p11', fields, stats: { loop: true, wpts: [{ name: 'Presa', lat: 40.38, lon: -1.2 }] } }, { pts: ring, author: { name: 'Carlos', id: 'carlos' } });
  assert.deepEqual([s.id, s.kind, s.grade, s.track.loop, s.split, track.coords.length], ['propuesta-11', 'lake', 'AT', true, null, 60]);
  assert.match(loopBadge(s), /por el agua/); assert.equal(trackFact({ ...s, km: s.track.km }, String), null);
  assert.equal(s.points[0].name, 'Presa');
  const html = previewMain(s, [], { site: SITE });
  assert.match(html, /<h1>.*Arquillo.*Perímetro/s); assert.match(html, /por el agua/); assert.match(html, /sedales &lt;b&gt;/); assert.match(html, /href="\/companeros\/carlos\/"/);
  assert.match(html, /id="tramo-data">{"id":"propuesta-11"/);
});
test('una mejora: cambia solo lo propuesto', () => {
  const sec = { id: 'x-y', river: 'X', section: 'Y', kind: 'river', grade: 'III', gmin: 3, gmax: 3, km: 8, description: 'Antes', start: [42, 1], end: [42.05, 1], links: { blog: 'https://b' }, flow: { ranges: [{ src: 'Rivermap', on: 'q', min: 1, gmin: 2, gmax: 3, max: 4 }] }, track: { km: 8, source: 'gpx' }, verified: true, done: true, companions: [] };
  const { s, track } = sectionOf({ id: 3, kind: 'edit', fields: {} }, { sec, fields: { description: 'Después', takeOut: '(vacío)', flowMin: '5', flowGoodMin: '6', flowGoodMax: '7', flowMax: '8' } });
  assert.deepEqual([s.id, s.description, s.grade, s.km, s.takeOut, s.track.km, track], ['x-y', 'Después', 'III', 8, null, 8, null]);
  assert.deepEqual(s.flow.ranges.map((r) => [r.src, r.min]), [['Rivermap', 1], ['Packrafting.cat', 5]]);
  assert.match(previewMain(s, [], { site: SITE }), /Después/);
});
test('sin GPX ni puntos no falla', () => {
  const { s } = sectionOf({ id: 4, fields: { river: 'Ésera' } });
  assert.deepEqual([s.start, s.track, s.verified], [null, null, false]);
  assert.match(previewMain(s, [], { site: SITE }), /Tramo sin nombre/);
});
const ready = await import('esbuild').then(() => true, () => false);
test('se compila sin arrastrar nada de Node', { skip: !ready && 'falta npm install' }, async (t) => {
  const { buildSite } = await import('./build.mjs'), pub = new URL('../public/', import.meta.url).pathname, dir = await mkdtemp(path.join(tmpdir(), 'vista-'));
  t.after(() => rm(dir, { recursive: true }));
  for (const d of ['js', 'css']) await cp(path.join(pub, d), path.join(dir, d), { recursive: true });
  const page = 'admin/propuestas/vista/index.html'; await mkdir(path.join(dir, path.dirname(page)), { recursive: true }); await cp(path.join(pub, page), path.join(dir, page));
  await buildSite(dir);
  const [, file] = (await readFile(path.join(dir, page), 'utf8')).match(/src="(\/b\/vista-propuesta-[^"]+)"/), code = await readFile(path.join(dir, file), 'utf8');
  assert.doesNotMatch(code, /(?:from|import)\s*["']node:/);
});
