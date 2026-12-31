#!/usr/bin/env node
/**
 * Cauces de los tramos de RiverMap.
 *  1. Los que RiverMap no trae se calculan con OpenStreetMap (river-tracks.mjs) a partir del embarque y el desembarque,
 *     pocos por ejecución. Solo se aceptan con las comprobaciones estrictas de trackDoubt; el resto queda, con su motivo,
 *     en public/data/rivermap-sin-cauce.json (se ve en /admin/rivermap/). Nunca se inventa un trazado.
 *  2. Capa ligera de todos ellos para el mapa: public/data/rivermap/trazados-mapa.json (id → coordenadas, ODbL).
 *
 *   node scripts/rivermap-cauces.mjs [--max=8]     (lo lanzan «Sincronizar datos de la hoja» y «Auditorías externas»)
 *   node scripts/rivermap-cauces.mjs --capa        (solo rehace la capa ligera, sin conexión)
 */
import { readFile, writeFile, readdir, appendFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { updateTracks, simplify } from './river-tracks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
const save = async (f, text) => { if (!existsSync(f) || await readFile(f, 'utf8') !== text) await writeFile(f, text); };
const dirOf = (cache) => path.join(cache, 'rivermap-cauces');

/** Cauces calculados por nosotros: { 'rm-<id>': { km, coords } }. */
export async function computedTracks(cache) {
  const dir = dirOf(cache), out = {};
  if (existsSync(dir)) for (const f of await readdir(dir)) { const t = await readJson(path.join(dir, f), null); if (t?.coords?.length > 1) out[t.id] = { km: t.km, coords: t.coords }; }
  return out;
}

/** Capa «Trazados» del mapa: una línea simplificada por tramo. */
export async function writeRiverMapTracksLayer(out) {
  const dir = path.join(out, 'rivermap', 'tracks'), layer = {};
  const files = existsSync(dir) ? (await readdir(dir)).sort() : [];
  for (const f of files) {
    const t = await readJson(path.join(dir, f), null);
    if (t?.coords?.length > 1) layer[t.id] = simplify(t.coords, 40).map(([a, b]) => [+a.toFixed(4), +b.toFixed(4)]);
  }
  await save(path.join(out, 'rivermap', 'trazados-mapa.json'), `${JSON.stringify({ license: 'ODbL 1.0', attribution: 'RiverMap; © OpenStreetMap contributors', tracks: layer })}\n`);
  return Object.keys(layer).length;
}

/**
 * Tramos cuyo cauce lleva otro nombre en OpenStreetMap y que alguien que conoce el río ha confirmado: no se les exige el
 * nombre, pero sí el resto (extremos junto al río, aguas abajo y longitud plausible).
 */
const CONFIRMED = {
  'rm-5043': 'Irati, de Chalet Pedro al embalse de Irabia (confirmado por Sergi el 31/12/2026)',
};
export const nameCheck = (id) => (Object.hasOwn(CONFIRMED, id) ? { dataSource: 'RiverMap' } : { strictTrack: true });

/** Tramos publicados que RiverMap da sin trazado. */
export const withoutPath = (sections, paths) => sections.filter((s) => !(paths[s.uuid]?.length > 1));

async function main() {
  const out = path.join(ROOT, 'public', 'data'), cache = path.join(ROOT, 'data-cache');
  if (process.argv.includes('--capa')) { console.log(`Capa de RiverMap: ${await writeRiverMapTracksLayer(out)} cauces.`); return; }
  const max = Number((process.argv.find((a) => a.startsWith('--max=')) || '').slice(6)) || 8;
  const list = (await readJson(path.join(out, 'rivermap.json'), {})).sections || [];
  const paths = (await readJson(path.join(out, 'rivermap-trazados.json'), {})).paths;
  if (!list.length || !paths) { console.log('RiverMap: sin datos publicados; no se calcula nada.'); return; }
  const todo = withoutPath(list, paths);
  const cacheFile = path.join(cache, 'rivermap-cauces.json');
  const ok = await updateTracks(todo.filter((s) => s.p && s.e).map((s) => ({ id: s.id, river: s.r, start: s.p, end: s.e, kind: 'river', km: s.k || null, ...nameCheck(s.id) })),
    { outDir: dirOf(cache), cacheFile, max, budgetMin: 6, maxWaitH: 24 * 30 });
  const state = await readJson(cacheFile, {});
  const review = todo.filter((s) => !ok.has(s.id)).map((s) => ({ id: s.id, rm: s.rm, r: s.r, s: s.s, c: s.c, p: s.p, e: s.e || null,
    why: !s.e ? 'RiverMap no da el desembarque' : state[s.id]?.error || 'pendiente de calcular' }));
  await save(path.join(out, 'rivermap-sin-cauce.json'), `${JSON.stringify(review, null, 1)}\n`);
  console.log(`Cauces de RiverMap: ${todo.length} sin trazado en origen, ${ok.size} calculados, ${review.length} para revisar.`);
  for (const x of review) console.log(`  ${x.id} ${x.r} · ${x.s}: ${x.why}`);
  // Hay cauces calculados que las fichas aún no tienen: la sincronización debe rehacerlas aunque la hoja no cambie.
  const apply = todo.some((s) => ok.has(s.id) !== !!s.tr);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `aplicar=${apply}\n`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
