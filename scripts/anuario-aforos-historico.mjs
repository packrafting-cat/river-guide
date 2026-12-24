#!/usr/bin/env node
/**
 * Histórico diario del Anuario de Aforos del Ministerio (red ROEA, desde 1911) → public/data/caudal-historico/<fuente>/<estación>.json
 *
 *   node scripts/anuario-aforos-historico.mjs <afliq.csv> --src saih-jucar [--dry]
 *
 * afliq.csv es la tabla de caudales diarios de una demarcación, dentro del ZIP «Anuario-21-22-csv.zip» de
 * https://www.miteco.gob.es/es/agua/temas/evaluacion-de-los-recursos-hidricos/sistema-informacion-anuario-aforos.html
 * (lo baja .github/workflows/anuario-aforos.yml). Solo salen las estaciones emparejadas en functions/_lib/flow-gota.js, por su código `roea`.
 *
 * Mismo formato que el histórico del SAIH Ebro: [AAAAMMDD, q, qmin, qmax, h, hmin, hmax], en m³/s. El Anuario solo da la media del día.
 * El nivel no se guarda: el cero de la escala puede haber cambiado en tantos años y no sería comparable con el de ahora.
 * Condición de uso: citar al Ministerio como autor (© Ministerio para la Transición Ecológica y el Reto Demográfico).
 */
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GOTA } from '../functions/_lib/flow-gota.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/data/caudal-historico');
export const CREDIT = 'Anuario de Aforos · © Ministerio para la Transición Ecológica y el Reto Demográfico';

/** Líneas de afliq.csv y códigos ROEA que interesan → Map(roea → [[AAAAMMDD, q, null…]]), por orden y sin días repetidos. */
export async function parseDaily(lines, wanted) {
  const st = new Map([...wanted].map((id) => [String(id), new Map()]));
  let head = null;
  for await (const raw of lines) {
    const f = raw.replace(/^\uFEFF/, '').split(';').map((x) => x.trim());
    if (!head) {
      head = f;
      if (f[0] !== 'indroea' || f[1] !== 'fecha' || f[3] !== 'caudal') throw new Error(`cabecera desconocida: ${raw.slice(0, 80)}`);
      continue;
    }
    const days = st.get(f[0]);
    if (!days || !f[3]) continue;
    const m = f[1].match(/^(\d{2})\/(\d{2})\/(\d{4})/), q = Number(f[3].replace(',', '.'));
    if (!m || !Number.isFinite(q) || q < 0) continue;
    const d = Number(m[3] + m[2] + m[1]);
    days.set(d, [d, q, null, null, null, null, null]);
  }
  return new Map([...st].map(([id, days]) => [id, [...days.values()].sort((a, b) => a[0] - b[0])]));
}

async function main() {
  const args = process.argv.slice(2), src = args[args.indexOf('--src') + 1], file = args[0], dry = args.includes('--dry');
  if (!file || !args.includes('--src') || !GOTA[src]) { console.error('Uso: node scripts/anuario-aforos-historico.mjs <afliq.csv> --src saih-jucar [--dry]'); process.exit(1); }
  const pairs = Object.entries(GOTA[src]).filter(([, s]) => s.roea);
  const st = await parseDaily(createInterface({ input: createReadStream(file, 'latin1') }), pairs.map(([, s]) => s.roea));
  if (!dry) await mkdir(path.join(OUT, src), { recursive: true });
  for (const [id, s] of pairs) {
    const days = st.get(String(s.roea));
    if (!days.length) { console.log(`${id} ${s.name}: sin datos en el Anuario`); continue; }
    console.log(`${id} ${s.name} (ROEA ${s.roea}): ${days[0][0]}–${days.at(-1)[0]}, ${days.length} días, máx. ${Math.max(...days.map((r) => r[1]))} m³/s`);
    if (!dry) await writeFile(path.join(OUT, src, `${id}.json`), JSON.stringify({ source: src, credit: CREDIT, until: days.at(-1)[0], days }).replace(/\],\[/g, '],\n[') + '\n');
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
