#!/usr/bin/env node
/**
 * Histórico diario del SAIH Ebro (desde 1997) → public/data/caudal-historico/saih-ebro/<estación>.json
 *
 * El servidor del SAIH no responde a GitHub ni a Cloudflare, así que los datos se descargan a mano, con usuario, de
 * https://www.saihebro.com/datos/historicos («Datos estadísticos diarios», CSV con punto decimal) y se pasan aquí.
 *
 *   node scripts/saih-ebro-historico.mjs <fichero> [--dry]
 *
 * <fichero> (.txt o .gz): los CSV uno detrás de otro, cada uno precedido de una línea «### <nombre del CSV>»
 * (DatosHistoricos_20261224_A064Y65QRIO1.csv). Si ya hay fichero de la estación, se añaden y corrigen días, no se borra nada.
 *
 * Salida: { source, credit, until, days: [[AAAAMMDD, q, qmin, qmax, h, hmin, hmax], …] }, en m³/s y m; null = sin dato.
 * Condición de uso: citar «SAIH Ebro – Confederación Hidrográfica del Ebro» y la fecha de actualización, sin alterar los datos.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/data/caudal-historico/saih-ebro');
const TAG = /_([A-Z]\d{3})[A-Z0-9]*?(QRIO|NRIO)(\d)\.csv/;
const num = (s) => { const t = String(s ?? '').trim(); const n = Number(t); return t === '' || !Number.isFinite(n) ? null : n; };

/** Un CSV → [{ d: 20270131, v, min, max }]. Las columnas se buscan por su nombre y se comprueba la unidad. */
export function parseCsv(csv, tipo) {
  const lines = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const head = lines[0].split(';').map((x) => x.trim());
  const col = (re) => head.findIndex((x) => re.test(x));
  const c = { d: col(/^FECHA_GRUPO$/), v: col(/^MEDIA /), min: col(/^MINIMO /), max: col(/^MAXIMO /) };
  if (Object.values(c).some((i) => i < 0)) throw new Error(`cabecera desconocida: ${lines[0]}`);
  const unit = head[c.v].match(/\((.+)\)/)?.[1];
  if (unit !== (tipo === 'QRIO' ? 'm3/s' : 'm')) throw new Error(`unidad inesperada (${unit}) en ${tipo}`);
  const out = [];
  for (const l of lines.slice(1)) {
    const f = l.split(';'), m = f[c.d]?.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (!m) continue;
    const r = { d: Number(m[3] + m[2] + m[1]), v: num(f[c.v]), min: num(f[c.min]), max: num(f[c.max]) };
    // Un caudal negativo es un fallo del sensor: se deja sin dato (el nivel sí puede ser negativo).
    if (tipo === 'QRIO') for (const k of ['v', 'min', 'max']) if (r[k] < 0) r[k] = null;
    // Hay días (Cinca en Fraga, 1997-2009) en que la media no cuadra con el mínimo y el máximo de la propia fuente:
    // se conserva la media y los extremos quedan sin dato. Las diferencias de redondeo no cuentan.
    const tol = tipo === 'QRIO' ? Math.max(0.05, 0.02 * r.v) : 0.02;
    if (r.v != null && ((r.min != null && r.min > r.v + tol) || (r.max != null && r.max < r.v - tol))) { r.min = null; r.max = null; out.dudosos = (out.dudosos || 0) + 1; }
    if (r.v != null) out.push(r);
  }
  return out;
}

/** Fichero combinado → Map(estación → Map(día → [d, q, qmin, qmax, h, hmin, hmax])). Gana la señal de número más bajo. */
export function parseAll(text) {
  const parts = text.split(/^### /m).slice(1).map((p) => { const i = p.indexOf('\n'); return { name: p.slice(0, i).trim(), csv: p.slice(i + 1) }; });
  const st = new Map();
  const tagged = parts.map((p) => ({ ...p, m: p.name.match(TAG) }));
  const bad = tagged.filter((p) => !p.m);
  if (bad.length) throw new Error(`ficheros sin código de señal: ${bad.map((p) => p.name).join(', ')}`);
  for (const { csv, m: [, id, tipo] } of tagged.sort((a, b) => Number(b.m[3]) - Number(a.m[3]))) {
    const days = st.get(id) || st.set(id, new Map()).get(id);
    const o = tipo === 'QRIO' ? 1 : 4;
    const list = parseCsv(csv, tipo);
    if (list.dudosos) console.log(`${id} ${tipo}: ${list.dudosos} días con extremos que no cuadran con la media (sin mínimo ni máximo)`);
    for (const r of list) {
      const row = days.get(r.d) || days.set(r.d, [r.d, null, null, null, null, null, null]).get(r.d);
      row[o] = r.v; row[o + 1] = r.min; row[o + 2] = r.max;
    }
  }
  return st;
}

async function main() {
  const [file] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!file) { console.error('Uso: node scripts/saih-ebro-historico.mjs <fichero.txt|.gz> [--dry]'); process.exit(1); }
  const raw = await readFile(file);
  const st = parseAll((raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString('utf8'));
  if (!process.argv.includes('--dry')) await mkdir(OUT, { recursive: true });
  for (const [id, days] of [...st].sort()) {
    const p = path.join(OUT, `${id}.json`);
    const old = await readFile(p, 'utf8').then(JSON.parse).catch(() => ({ days: [] }));
    const all = new Map(old.days.map((r) => [r[0], r]));
    for (const [d, r] of days) { const o = all.get(d); all.set(d, o ? r.map((v, i) => v ?? o[i]) : r); }
    const rows = [...all.values()].sort((a, b) => a[0] - b[0]);
    const nq = rows.filter((r) => r[1] != null).length, nh = rows.filter((r) => r[4] != null).length;
    console.log(`${id}: ${rows[0][0]}–${rows.at(-1)[0]}, ${nq} días con caudal, ${nh} con nivel`);
    if (process.argv.includes('--dry')) continue;
    await writeFile(p, JSON.stringify({ source: 'saih-ebro', credit: 'SAIH Ebro – Confederación Hidrográfica del Ebro', until: rows.at(-1)[0], days: rows }).replace(/\],\[/g, '],\n[') + '\n');
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
