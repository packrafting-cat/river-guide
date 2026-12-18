#!/usr/bin/env node
/**
 * Caudales del SAIH Ebro (Confederación Hidrográfica del Ebro) con su API Open Data.
 *
 * Su servidor no acepta peticiones desde Cloudflare, así que esto corre en GitHub Actions
 * (.github/workflows/flow-collect.yml) y entrega las lecturas a la guía con POST /api/flow/ingest.
 *
 *   - Estaciones: las del SAIH Ebro que salen en public/data/flow-stations.json (columna medidorUrl de la hoja).
 *   - Por cada tipo de señal (QRIO caudal, NRIO nivel) se hace UNA llamada con la fecha de hoy: devuelve las
 *     lecturas cada 15 min de todas las estaciones. La API permite 5 llamadas por minuto: aquí se hacen 2
 *     (4 si hay que recuperar también el día anterior, justo después de medianoche o con --dias 2).
 *   - Condición de uso: citar en lugar visible que el origen es el SAIH Ebro (la ficha lo hace en el pie del
 *     bloque de caudal: «Datos de SAIH Ebro · Confederación Hidrográfica del Ebro»).
 *
 * Variables: SAIH_EBRO_API_KEY (secreto de GitHub), FLOW_INGEST_TOKEN (secreto de GitHub y de Cloudflare),
 * SITE (por defecto la web). Con --dry no envía nada: solo muestra lo que ha leído.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = process.env.SAIH_EBRO_API_KEY;
const INGEST = process.env.FLOW_INGEST_TOKEN;
const SITE = process.env.SITE || 'https://kayak-whitewater-river-guide.packrafting.cat';
const DRY = process.argv.includes('--dry');
const DAYS = Math.min(Number((process.argv.join(' ').match(/--dias\s+(\d)/) || [])[1]) || 0, 3);

// Petición por tipo de señal y día. Se puede cambiar sin tocar el código con la variable SAIH_EBRO_URL
// ({tipo}, {fecha} AAAA-MM-DD y {apikey}), por si la API cambia el nombre de los parámetros.
const URL_TPL = process.env.SAIH_EBRO_URL || 'https://www.saihebro.com/datos/apiopendata?tipo_senal={tipo}&inicio={fecha}&apikey={apikey}';
const TYPES = { QRIO: 'q', NRIO: 'h' };
const TAG = /^([A-Z]\d{3})[A-Z0-9]*?(QRIO|NRIO)(\d?)$/;

if (!KEY) { console.log('SAIH Ebro: falta SAIH_EBRO_API_KEY, no se lee nada.'); process.exit(0); }
if (!INGEST && !DRY) { console.log('SAIH Ebro: falta FLOW_INGEST_TOKEN, no se puede guardar nada.'); process.exit(0); }

const stations = JSON.parse(await readFile(path.join(ROOT, 'public/data/flow-stations.json'), 'utf8')).filter((s) => s.src === 'saih-ebro');
const wanted = new Set(stations.map((s) => s.id));
console.log(`SAIH Ebro: ${wanted.size} estaciones en la hoja.`);
if (!wanted.size) process.exit(0);

/** «Hoy» y los días anteriores en hora de España. */
function days() {
  const fmt = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d);
  const now = new Date();
  const out = [fmt(now)];
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(now));
  const extra = Math.max(DAYS - 1, hour < 2 ? 1 : 0);
  for (let i = 1; i <= extra; i++) out.push(fmt(new Date(now - i * 864e5)));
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
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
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

const byTag = new Map();      // señal → [{ t, v }]
let calls = 0, errors = [];
for (const day of days()) {
  for (const [tipo, field] of Object.entries(TYPES)) {
    if (calls && calls % 5 === 0) await new Promise((r) => setTimeout(r, 61e3)); // 5 llamadas por minuto
    const url = URL_TPL.replace('{tipo}', tipo).replace('{fecha}', day).replace('{apikey}', encodeURIComponent(KEY));
    calls++;
    let data;
    try {
      const r = await fetch(url, { headers: { accept: 'application/json', 'cache-control': 'no-cache', 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)' }, signal: AbortSignal.timeout(60e3) });
      const text = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 160)}`);
      try { data = JSON.parse(text); } catch { throw new Error(`la respuesta no es JSON: ${text.slice(0, 160)}`); }
    } catch (e) {
      errors.push(`${tipo} ${day}: ${e.message}`);
      continue;
    }
    const rs = rows(data);
    console.log(`  ${tipo} ${day}: ${rs.length} lecturas`);
    if (!rs.length) console.log('  (respuesta sin lecturas reconocibles; muestra):', JSON.stringify(data).slice(0, 400));
    for (const { tag, t, v } of rs) {
      const m = tag.match(TAG);
      if (!m || !wanted.has(m[1]) || m[2] !== tipo) continue;
      (byTag.get(tag) || byTag.set(tag, []).get(tag)).push({ t, v });
    }
  }
}
// Por estación, la señal de caudal y la de nivel de número más bajo (A017…QRIO1 antes que …QRIO2).
const byStation = new Map();   // A017 → Map(t → { t, q, h })
for (const tag of [...byTag.keys()].sort().reverse()) {
  const [, id, tipo] = tag.match(TAG);
  const field = TYPES[tipo];
  const pts = byStation.get(id) || byStation.set(id, new Map()).get(id);
  for (const p of pts.values()) p[field] = null;   // gana la señal de número más bajo, que llega la última
  for (const { t, v } of byTag.get(tag)) (pts.get(t) || pts.set(t, { t, q: null, h: null }).get(t))[field] = v;
}
if (errors.length) console.log('Errores:\n - ' + errors.join('\n - '));

const payload = { src: 'saih-ebro', stations: {}, errors: {} };
for (const id of wanted) {
  const pts = [...(byStation.get(id)?.values() || [])].sort((a, b) => a.t - b.t);
  if (pts.length) payload.stations[id] = pts;
  else payload.errors[id] = errors.length ? `SAIH Ebro: ${errors[0]}` : 'SAIH Ebro: la estación no tiene señal de caudal (QRIO) ni de nivel (NRIO) en Open Data';
}
const ok = Object.keys(payload.stations);
console.log(`Con datos: ${ok.length}/${wanted.size} estaciones` + (ok.length ? ` (${ok.slice(0, 12).join(', ')}${ok.length > 12 ? '…' : ''})` : ''));
for (const id of ok.slice(0, 3)) { const l = payload.stations[id].at(-1); console.log(`  ${id}: ${new Date(l.t).toISOString()} q=${l.q} h=${l.h}`); }

if (DRY) process.exit(errors.length && !ok.length ? 1 : 0);
const r = await fetch(`${SITE}/api/flow/ingest`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${INGEST}` }, body: JSON.stringify(payload) });
console.log(`Guardado en la guía: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
if (!r.ok || (errors.length && !ok.length)) process.exit(1);
