#!/usr/bin/env node
/**
 * Caudales del SAIH Ebro (Confederación Hidrográfica del Ebro) con su API Open Data.
 *
 * Su servidor no acepta peticiones desde Cloudflare, así que esto corre en GitHub Actions
 * (.github/workflows/flow-collect.yml) y entrega las lecturas a la guía con POST /api/flow/ingest.
 *
 * La API (ejemplos PHP oficiales de la web de Open Data, 18/12/2026):
 *   GET https://www.saihebro.com/datos/apiopendata?tipo_senal=NRIO&inicio=&apikey=<clave>
 *   GET https://www.saihebro.com/datos/apiopendata?senal=A001L17NRIO1,A001L65QRIO1,…&inicio=&apikey=<clave>
 *   - `tipo_senal`: todas las señales de un tipo (QRIO caudal, NRIO nivel…) de todas las estaciones.
 *   - `senal`: lista de códigos separados por comas, como mucho 100 por llamada.
 *     Código = estación + letra + número + tipo + índice: A001L17NRIO1, A001L65QRIO1, A383K17NRIO1, A004T66NRIO3.
 *   - `inicio` vacío = datos del día. Con fecha, los de ese día (hasta 365 días atrás).
 *   - Límite: 5 llamadas por minuto (aquí se respeta con una ventana deslizante de 61 s).
 *
 * Qué hace:
 *   1. Por cada tipo de señal (QRIO y NRIO) UNA llamada con `tipo_senal` e `inicio` vacío: 2 llamadas para todas
 *      las estaciones. Justo después de medianoche (o con --dias N) también los días anteriores, con fecha.
 *   2. Si alguna estación de la hoja se queda sin datos, otra pasada con `senal=` y los códigos conocidos de esa
 *      estación: los de su enlace en la hoja (…/grafica-senal-A383K17NRIO1-…), los de la variable SAIH_EBRO_SENALES
 *      y, como último recurso, los candidatos habituales ({id}{L|T|K|Y}17NRIO1, {id}{L|T|K|Y}65QRIO1).
 *   Condición de uso: citar en lugar visible el origen «SAIH Ebro» (el pie del bloque Caudal de la ficha lo hace).
 *
 * Variables: SAIH_EBRO_API_KEY (secreto de GitHub), OIDC del workflow (sin secreto de ingestión),
 * SITE (por defecto la web), SAIH_EBRO_SENALES (opcional, códigos extra separados por comas),
 * SAIH_EBRO_FECHA (formato de `inicio` para días anteriores: «iso» AAAA-MM-DD, por defecto, o «es» DD/MM/AAAA).
 * Opciones: --dry (no envía nada, solo muestra lo leído) · --dias N (recupera N días, máx. 3) · --sin-tipo
 * (salta el paso 1, para probar el paso 2).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { ingestPost, waitForIngest } from './ingest-oidc.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.SAIH_EBRO_API_KEY;
const SITE = process.env.SITE || 'https://kayak-whitewater-river-guide.packrafting.cat';
const BASE = process.env.SAIH_EBRO_BASE || 'https://www.saihebro.com/datos/apiopendata';
const DRY = process.argv.includes('--dry');
const NO_TYPE = process.argv.includes('--sin-tipo');
const DAYS = Math.min(Number((process.argv.join(' ').match(/--dias\s+(\d)/) || [])[1]) || 0, 3);
const DATE_FMT = (process.env.SAIH_EBRO_FECHA || 'iso').toLowerCase();
const MAX_PER_CALL = 100;
const PER_MINUTE = 5;

const TYPES = { QRIO: 'q', NRIO: 'h' };
const TAG = /^([A-Z]\d{3})[A-Z0-9]*?(QRIO|NRIO)(\d?)$/;
const TAG_IN_URL = /([A-Z]\d{3}[A-Z]\d{2}(?:QRIO|NRIO)\d)/gi;

if (!KEY) { console.error('SAIH Ebro: falta SAIH_EBRO_API_KEY, no se lee nada.'); process.exit(1); }
const ingestURL = SITE.replace(/\/$/, '') + '/api/flow/ingest';
const audience = 'river-guide-saih-ebro';
if (!DRY) await waitForIngest(ingestURL, audience);

const stations = JSON.parse(await readFile(path.join(ROOT, 'public/data/flow-stations.json'), 'utf8')).filter((s) => s.src === 'saih-ebro' && s.id);
const wanted = new Set(stations.map((s) => s.id));
console.log(`SAIH Ebro: ${wanted.size} estaciones en la hoja${wanted.size ? ` (${[...wanted].join(', ')})` : ''}.`);
if (!wanted.size) process.exit(0);

// ───────────────────────── utilidades ─────────────────────────

const madridParts = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  .formatToParts(d).map((x) => [x.type, x.value]));

/** Valor de `inicio`: '' para hoy; fecha para los días anteriores. */
function days() {
  const now = new Date();
  const out = [''];
  const extra = Math.max(DAYS - 1, Number(madridParts(now).hour) < 2 ? 1 : 0);
  for (let i = 1; i <= extra; i++) {
    const p = madridParts(new Date(now - i * 864e5));
    out.push(DATE_FMT === 'es' ? `${p.day}/${p.month}/${p.year}` : `${p.year}-${p.month}-${p.day}`);
  }
  return out;
}

/** Hora local de España → milisegundos UTC. Acepta «dd/mm/aaaa hh:mm», «aaaa-mm-dd hh:mm» y similares. */
function madridToUtc(str) {
  const s = String(str || '').trim();
  if (/Z$|[+-]\d{2}:?\d{2}$/.test(s)) return Date.parse(s);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) { const d = s.match(/^(\d{2})\/(\d{2})\/(\d{4})[ T](\d{2}):(\d{2})/); if (d) m = [d[0], d[3], d[2], d[1], d[4], d[5]]; }
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const p = madridParts(new Date(guess));
  return guess - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess);
}
const num = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) ? n : null; };

/**
 * Filas { tag, t, v } de la respuesta, sin depender de los nombres exactos de los campos: se busca en
 * cada objeto un valor con forma de código de señal, uno con forma de fecha y uno numérico.
 */
function rows(data) {
  const out = [];
  const walk = (x, tagHint) => {
    if (Array.isArray(x)) {
      // Serie como pares [fecha, valor] bajo una señal.
      if (tagHint && x.length === 2 && !Array.isArray(x[0]) && typeof x[0] !== 'object') {
        const t = typeof x[0] === 'number' ? x[0] : madridToUtc(x[0]);
        if (t && num(x[1]) != null) out.push({ tag: tagHint, t, v: num(x[1]) });
        return;
      }
      for (const y of x) walk(y, tagHint);
      return;
    }
    if (!x || typeof x !== 'object') return;
    const vals = Object.entries(x);
    const tag = vals.map(([, v]) => String(v)).find((v) => TAG.test(v));
    const tKey = vals.find(([k, v]) => /fecha|hora|time|date|instante/i.test(k) && madridToUtc(v));
    const vKey = vals.find(([k, v]) => /valor|value|dato|medida/i.test(k) && num(v) != null);
    if (tag && tKey && vKey) { out.push({ tag, t: madridToUtc(tKey[1]), v: num(vKey[1]) }); return; }
    for (const [k, v] of vals) walk(v, TAG.test(k) ? k : tag || tagHint);
  };
  walk(data, null);
  return out;
}

// 5 llamadas por minuto: ventana deslizante (61 s de margen).
const stamps = [];
async function throttle() {
  while (stamps.length >= PER_MINUTE) {
    const wait = stamps[0] + 61e3 - Date.now();
    if (wait > 0) { console.log(`  (límite de ${PER_MINUTE} llamadas/min: espero ${Math.ceil(wait / 1000)} s)`); await new Promise((r) => setTimeout(r, wait)); }
    stamps.shift();
  }
  stamps.push(Date.now());
}

let shownSample = false;
/** Una llamada. `query` es «tipo_senal=NRIO» o «senal=A,B,C» (las comas sin codificar, como en el ejemplo PHP). */
async function call(query, inicio) {
  await throttle();
  const url = `${BASE}?${query}&inicio=${encodeURIComponent(inicio)}&apikey=${encodeURIComponent(KEY)}`;
  const r = await fetch(url, { headers: { accept: 'application/json', 'cache-control': 'no-cache', 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)' }, signal: AbortSignal.timeout(60e3) });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 160)}`);
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`la respuesta no es JSON: ${text.slice(0, 160)}`); }
  const rs = rows(data);
  // La primera vez se enseña un trozo de la respuesta: sirve para ajustar el lector si el formato cambia.
  if (!shownSample || !rs.length) { console.log(`  muestra de la respuesta (${text.length} bytes):`, text.slice(0, 400)); shownSample = true; }
  return rs;
}

// ───────────────────────── lectura ─────────────────────────

const byTag = new Map();      // señal → Map(t → v)
const errors = [];
function keep(rs, onlyTipo) {
  let n = 0;
  for (const { tag, t, v } of rs) {
    const m = tag.match(TAG);
    if (!m || !wanted.has(m[1]) || (onlyTipo && m[2] !== onlyTipo)) continue;
    (byTag.get(tag) || byTag.set(tag, new Map()).get(tag)).set(t, v);
    n++;
  }
  return n;
}
const label = (inicio) => inicio || 'hoy';
/** Mensaje de error con la causa de red (fetch solo dice «fetch failed»). */
const why = (e) => [e.message, e.cause?.code, e.cause?.message].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · ');
let diagnosed = false;
/** Si falla la conexión, se mira con curl (sin la clave) qué pasa: DNS, conexión, certificado… */
function diagnose() {
  if (diagnosed) return; diagnosed = true;
  try {
    const host = new URL(BASE).origin + '/';
    const out = execFileSync('curl', ['-sS', '-v', '-o', '/dev/null', '--max-time', '30', '-w', 'HTTP %{http_code} · IP %{remote_ip} · %{time_total}s\\n', host], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    console.log('  diagnóstico curl:', out.trim());
  } catch (e) {
    const err = String(e.stderr || e.message).split('\n').filter((l) => /^\* |curl:/.test(l)).slice(-12).join('\n    ');
    console.log('  diagnóstico curl (falla):\n    ' + err);
  }
}

// 1. Por tipo de señal: 2 llamadas para todas las estaciones.
if (!NO_TYPE) {
  for (const inicio of days()) {
    for (const tipo of Object.keys(TYPES)) {
      try {
        const rs = await call(`tipo_senal=${tipo}`, inicio);
        console.log(`  tipo_senal=${tipo} (${label(inicio)}): ${rs.length} lecturas, ${keep(rs, tipo)} de nuestras estaciones`);
      } catch (e) { errors.push(`tipo_senal=${tipo} ${label(inicio)}: ${why(e)}`); if (e.cause) diagnose(); }
    }
  }
}

// 2. Estaciones sin datos: por código de señal, en lotes de 100.
const stationsWithData = () => new Set([...byTag.keys()].map((t) => t.match(TAG)[1]));
const missing = [...wanted].filter((id) => !stationsWithData().has(id));
if (missing.length) {
  const extra = String(process.env.SAIH_EBRO_SENALES || '').split(/[\s,;]+/).map((x) => x.trim().toUpperCase()).filter((x) => TAG.test(x));
  const codes = new Set();
  for (const id of missing) {
    const st = stations.find((s) => s.id === id);
    const known = [...String(st?.url || '').matchAll(TAG_IN_URL)].map((m) => m[1].toUpperCase()).concat(extra.filter((x) => x.startsWith(id)));
    if (known.length) known.forEach((c) => codes.add(c));
    else for (const l of ['L', 'T', 'K', 'Y']) { codes.add(`${id}${l}17NRIO1`); codes.add(`${id}${l}65QRIO1`); }
  }
  const list = [...codes];
  console.log(`  ${missing.length} estaciones sin datos por tipo (${missing.join(', ')}): ${list.length} señales por código`);
  for (let i = 0; i < list.length; i += MAX_PER_CALL) {
    const chunk = list.slice(i, i + MAX_PER_CALL);
    try {
      const rs = await call(`senal=${chunk.join(',')}`, '');
      console.log(`  senal= (${chunk.length} códigos): ${rs.length} lecturas, ${keep(rs)} de nuestras estaciones`);
    } catch (e) { errors.push(`senal= lote ${i / MAX_PER_CALL + 1}: ${why(e)}`); if (e.cause) diagnose(); }
  }
}

// Por estación, la señal de caudal y la de nivel de número más bajo (A017…QRIO1 antes que …QRIO2).
const byStation = new Map();   // A017 → Map(t → { t, q, h })
for (const tag of [...byTag.keys()].sort().reverse()) {
  const [, id, tipo] = tag.match(TAG);
  const field = TYPES[tipo];
  const pts = byStation.get(id) || byStation.set(id, new Map()).get(id);
  for (const p of pts.values()) p[field] = null;   // gana la señal de número más bajo, que llega la última
  for (const [t, v] of byTag.get(tag)) (pts.get(t) || pts.set(t, { t, q: null, h: null }).get(t))[field] = v;
}
if (errors.length) console.log('Errores:\n - ' + errors.join('\n - '));

const payload = { src: 'saih-ebro', stations: {}, errors: {} };
for (const id of wanted) {
  const pts = [...(byStation.get(id)?.values() || [])].sort((a, b) => a.t - b.t);
  if (pts.length) payload.stations[id] = pts;
  else payload.errors[id] = errors.length ? `SAIH Ebro: ${errors[0]}` : 'SAIH Ebro: la estación no tiene señal de caudal (QRIO) ni de nivel (NRIO) en Open Data';
}
const ok = Object.keys(payload.stations);
console.log(`Con datos: ${ok.length}/${wanted.size} estaciones` + (ok.length ? ` (${ok.join(', ')})` : ''));
for (const id of ok) { const l = payload.stations[id].at(-1); console.log(`  ${id}: ${payload.stations[id].length} lecturas, última ${new Date(l.t).toISOString()} q=${l.q} h=${l.h}`); }

if (DRY) process.exit(errors.length && !ok.length ? 1 : 0);
// Lotes pequeños para no agotar el límite de subpeticiones de Cloudflare/D1.
const allIds = [...wanted];
let stored = 0, readings = 0, failed = 0;
for (let i = 0; i < allIds.length; i += 6) {
  const ids = allIds.slice(i, i + 6);
  const batch = { src: 'saih-ebro', stations: {}, errors: {} };
  for (const id of ids) {
    if (payload.stations[id]) batch.stations[id] = payload.stations[id];
    else if (payload.errors[id]) batch.errors[id] = payload.errors[id];
  }
  const result = await ingestPost(ingestURL, audience, batch);
  for (const id of Object.keys(batch.stations)) {
    const r = result.out?.[id];
    if (r?.ok && r.n > 0) { stored++; readings += r.n; }
    else { failed++; console.error('SAIH Ebro: estación sin confirmación de lecturas: ' + id); }
  }
  console.log(`Guardado en la guía: HTTP 200 (OIDC), lote ${Math.floor(i / 6) + 1}, ${result.stations} estaciones.`);
}
console.log(`SAIH Ebro: D1 confirmada, ${stored}/${wanted.size} estaciones, ${readings} lecturas guardadas.`);
if (failed || !stored) process.exit(1);
