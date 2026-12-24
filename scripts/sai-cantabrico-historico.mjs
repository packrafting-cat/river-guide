#!/usr/bin/env node
/**
 * Histórico diario del SAI de la CH Cantábrico → completa public/data/caudal-historico/saih-cantabrico/<estación>.json
 *
 *   node scripts/sai-cantabrico-historico.mjs <fichero.txt> --until AAAAMMDD [--dry]
 *
 * El fichero sale de su descarga oficial (https://visor.saichcantabrico.es/descarga-de-historicos/, reutilizable citando la fuente):
 * los CSV «Valor;Fecha» diarios, uno detrás de otro, cada uno con su línea «### 1293_caudal_medio_diario.csv» (o «_nivel_»).
 * --until es el último día completo (el de la descarga está a medias y no se guarda).
 *
 * Sus fechas van un día atrasadas: en las 8 estaciones que están también en el Anuario de Aforos, el dato coincide con el del día
 * siguiente (y en ninguna con el del mismo día). Por eso se suma un día.
 * Manda el Anuario, que está revisado: de aquí solo se coge lo posterior a su último día. Las estaciones sin caudal guardan el nivel.
 * Se puede repetir: al volver a generar el Anuario hay que pasar después este script.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GOTA } from '../functions/_lib/flow-gota.js';

const SRC = 'saih-cantabrico', DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/data/caudal-historico', SRC);
export const CREDIT = 'SAI de la Confederación Hidrográfica del Cantábrico';

/** Texto → { '1293': { caudal: Map(AAAAMMDD → valor), nivel: Map } }, ya con el día corregido. */
export function parseSai(text) {
  const out = {};
  let cur = null, flow = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\uFEFF/, '').trim();
    if (!line || line === 'Valor;Fecha') continue;
    if (line.startsWith('###')) {
      const m = line.match(/^### (\d{4})_(caudal|nivel)_medio_diario\.csv$/);
      if (!m) throw new Error(`bloque desconocido: ${line.slice(0, 80)}`);
      cur = (out[m[1]] ||= {})[m[2]] = new Map();
      flow = m[2] === 'caudal';
      continue;
    }
    const m = line.match(/^(-?\d+(?:\.\d+)?);(\d{4})-(\d{2})-(\d{2})$/);
    if (!m || !cur) throw new Error(`línea desconocida: ${line.slice(0, 80)}`);
    const v = Number(m[1]);
    if (flow && v < 0) continue;
    cur.set(Number(new Date(Date.UTC(+m[2], m[3] - 1, +m[4] + 1)).toISOString().slice(0, 10).replaceAll('-', '')), v);
  }
  return out;
}

/** Fichero de una estación: los días del Anuario (si los hay) y, después, los del SAI hasta `until`. */
export function build(anuario, st, until) {
  const base = anuario?.anuario ? anuario.days.filter((r) => r[0] <= anuario.anuario) : anuario?.credit?.startsWith('Anuario') ? anuario.days : [];
  const last = base.at(-1)?.[0] || 0, flow = !!st.caudal?.size;
  const more = [...(flow ? st.caudal : st.nivel || new Map())].filter(([d]) => d > last && d <= until).sort((a, b) => a[0] - b[0])
    .map(([d, v]) => (flow ? [d, v, null, null, null, null, null] : [d, null, null, null, v, null, null]));
  const days = [...base, ...more];
  if (!days.length) return null;
  const credit = base.length ? `${anuario.credit.split(' + ')[0]}${more.length ? ` + ${CREDIT}` : ''}` : CREDIT;
  return { source: SRC, credit, ...(base.length ? { anuario: last } : {}), until: days.at(-1)[0], days };
}

async function main() {
  const args = process.argv.slice(2), until = Number(args[args.indexOf('--until') + 1]), dry = args.includes('--dry');
  if (!args[0] || !args.includes('--until') || !(until > 2e7)) { console.error('Uso: node scripts/sai-cantabrico-historico.mjs <fichero.txt> --until AAAAMMDD [--dry]'); process.exit(1); }
  const all = parseSai(await readFile(args[0], 'utf8'));
  if (!dry) await mkdir(DIR, { recursive: true });
  for (const [id, st] of Object.entries(all)) {
    if (!GOTA[SRC][id]) { console.log(`${id}: no está emparejada en flow-gota.js, no se guarda`); continue; }
    const file = path.join(DIR, `${id}.json`), old = await readFile(file, 'utf8').then(JSON.parse, () => null);
    const j = build(old, st, until);
    if (!j) continue;
    console.log(`${id} ${GOTA[SRC][id].name}: ${j.days[0][0]}–${j.until}, ${j.days.length} días (${j.anuario ? `Anuario hasta ${j.anuario}` : 'solo SAI'}), ${j.days.at(-1)[1] == null ? 'nivel' : 'caudal'}`);
    if (!dry) await writeFile(file, JSON.stringify(j).replace(/\],\[/g, '],\n[') + '\n');
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
