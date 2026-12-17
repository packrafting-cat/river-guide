// Utilidades de las auditorías externas (Eaux-Vives, whitewater.guide, RiverApp).
// Se ejecutan en GitHub Actions (.github/workflows/external-audits.yml), que sí tiene acceso a internet.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
export const CACHE = path.join(ROOT, 'data-cache', 'external');
const UA = 'TheRiverGuide-audit/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat; info@packrafting.cat)';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };
export async function writeJson(f, data) { await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, `${JSON.stringify(data, null, 1)}\n`); }

let last = 0;
/** fetch educado: una petición cada `gap` ms, con identificación y reintento. */
export async function get(url, { gap = 1200, json = false, method = 'GET', body = null, headers = {} } = {}) {
  const wait = last + gap - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { method, body, headers: { 'user-agent': UA, 'accept-language': 'fr,es;q=0.8,en;q=0.6', ...headers } });
      if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return json ? await r.json() : await r.text();
    } catch (e) { if (i === 2) throw e; await sleep(2000); }
  }
  throw new Error('sin respuesta');
}

/** Texto plano de un trozo de HTML. */
export const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

const STOP = new Set(['rio', 'riu', 'river', 'riviere', 'la', 'le', 'les', 'l', 'el', 'los', 'las', 'de', 'del', 'des', 'du', 'd', 'a', 'al', 'au', 'y', 'et', 'i', 'en', 'the', 'of', 'tramo', 'tram', 'parcours', 'basse', 'haute', 'superieur', 'inferieur', 'alto', 'bajo', 'gorges', 'gorge']);
export const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const tokens = (s, keepStop = false) => norm(s).split(' ').filter((w) => w.length > 1 && (keepStop || !STOP.has(w)) && !/^t\d+$|^p\d+$|^\d+$/.test(w));
/** Nombre de río comparable: sin artículos ni «río». */
export const riverKey = (s) => tokens(String(s || '').split(/[/(+]/)[0]).join(' ');

export function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/** Parecido entre 0 y 1 de dos nombres (Levenshtein normalizado). */
export const similar = (a, b) => { const x = riverKey(a), y = riverKey(b); if (!x || !y) return 0; return 1 - lev(x, y) / Math.max(x.length, y.length); };
/** Parte de palabras de `a` que aparecen en `b` (0–1). */
export function overlap(a, b) {
  const A = new Set(tokens(a)), B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w) || [...B].some((v) => v.length > 4 && w.length > 4 && (v.startsWith(w.slice(0, 5)) || w.startsWith(v.slice(0, 5))))) n++;
  return n / Math.min(A.size, B.size);
}

export function km(a, b) {
  if (!a || !b) return null;
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Tramos publicados por la sincronización (public/data/sections). */
export async function ourSections() {
  const dir = path.join(ROOT, 'public', 'data', 'sections');
  const out = [];
  for (const f of (await readdir(dir)).filter((x) => x.endsWith('.json'))) {
    const s = await readJson(path.join(dir, f), null);
    if (s?.id) out.push(s);
  }
  return out;
}
