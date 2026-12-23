#!/usr/bin/env node
// Recalcula sin leer la hoja el reparto río / tierra de las rutas circulares (s.split y la duración
// estimada de cada ficha) y la capa ligera de trazados (tracks-all.json), a partir de lo que ya hay en
// public/data. Útil tras cambiar track-split.mjs; la próxima sincronización completa (con --force)
// regenera además las páginas HTML.
//   node scripts/rebuild-splits.mjs
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gpsSplit, sectionDuration, tracksLayerEntry } from './track-split.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'data');
const SECTIONS = path.join(OUT, 'sections');
const TRACKS = path.join(OUT, 'tracks');

const readJson = async (f) => JSON.parse(await readFile(f, 'utf8'));
let changed = 0;
const layer = {};
for (const f of (await readdir(SECTIONS)).filter((x) => x.endsWith('.json')).sort()) {
  const file = path.join(SECTIONS, f);
  const s = await readJson(file);
  const tf = path.join(TRACKS, `${s.id}.json`);
  const t = s.track && existsSync(tf) ? await readJson(tf) : null;
  const split = gpsSplit(s, t);
  const before = JSON.stringify([s.split ?? null, s.durationEst ?? null]);
  s.split = split;
  if (!s.rivermap) s.durationEst = sectionDuration(s, t);
  if (JSON.stringify([s.split, s.durationEst ?? null]) !== before) {
    await writeFile(file, JSON.stringify(s, null, 2) + '\n');
    changed++;
    console.log(`${s.id}: ${split ? `${split.river} km de río + ${Math.round((split.before + split.after) * 10) / 10} km ${split.mode}` : 'sin reparto'} · ${s.durationEst?.text || s.duration || '—'}`);
  }
  if (t) layer[s.id] = tracksLayerEntry(t, split, !!s.track?.loop);
}
const sorted = Object.fromEntries(Object.keys(layer).sort().map((k) => [k, layer[k]]));
const json = JSON.stringify(sorted) + '\n';
const file = path.join(OUT, 'tracks-all.json');
if (!existsSync(file) || (await readFile(file, 'utf8')) !== json) await writeFile(file, json);
console.log(`Fichas con el reparto o la duración cambiados: ${changed}. Capa de trazados: ${Object.keys(sorted).length} tramos, ${(json.length / 1024).toFixed(0)} KB.`);
