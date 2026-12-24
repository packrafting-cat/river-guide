/**
 * Crónicas de compañeros: artículos de sus blogs enlazados en la hoja (columnas «Blog1», «blog2», «blog3» y «Crónicas»).
 *  - El autor se reconoce por la dirección del blog: scripts/cronicas.json → «autores».
 *  - Solo título y enlace: ni textos ni fotos. El título sale de «titulos» o, si falta, de la dirección.
 *  - Para añadir otro blog basta con una entrada en «autores» (id = el de /companeros/).
 */
import { readFileSync } from 'node:fs';

const CONFIG = JSON.parse(readFileSync(new URL('./cronicas.json', import.meta.url), 'utf8'));
export const AUTHORS = CONFIG.autores;
const TITLES = new Map(Object.entries(CONFIG.titulos));

/** Dirección limpia: https, sin parámetros de seguimiento ni «comment-page». Las búsquedas del blog conservan «q». */
export function cleanUrl(value) {
  let u;
  try { u = new URL(String(value || '').trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username) return null;
  const q = u.pathname === '/search' ? u.searchParams.get('q') : null;
  return `https://${u.host}${u.pathname.replace(/\/comment-page-\d+\/?$/, '/')}${q ? `?q=${encodeURIComponent(q)}` : ''}`;
}

/** Crónica a partir de un enlace, o null si no es de un blog conocido. */
export function chronicle(value) {
  const url = cleanUrl(value);
  if (!url) return null;
  const u = new URL(url);
  const a = AUTHORS.find((x) => x.dominio === u.host.replace(/^www\./, ''));
  if (!a) return null;
  const q = u.searchParams.get('q');
  if (q) return { a: a.id, n: a.nombre, b: a.blog, url, q };
  const year = (u.pathname.match(/^\/((?:19|20)\d\d)\//) || [])[1];
  const slug = decodeURIComponent(u.pathname.replace(/\/+$/, '').split('/').pop()).replace(/\.html?$/, '').replace(/[-_]+/g, ' ').trim();
  if (!slug) return null; // la portada del blog no es una crónica
  return { a: a.id, n: a.nombre, b: a.blog, url, title: TITLES.get(`${u.host}${u.pathname}`) || slug.replace(/^./, (c) => c.toUpperCase()), ...(year ? { y: Number(year) } : {}) };
}

/** Sin repetidas: primero los artículos, del más nuevo al más antiguo; al final, las búsquedas («todas sus entradas»). */
export function mergeChronicles(...lists) {
  const seen = new Map();
  for (const c of lists.flat()) if (c && !seen.has(c.url)) seen.set(c.url, c);
  return [...seen.values()].sort((a, b) => Number(!!a.q) - Number(!!b.q) || (b.y || 0) - (a.y || 0) || a.url.localeCompare(b.url));
}

/** Enlaces de una celda con varias líneas. */
export const urlsIn = (text) => String(text || '').match(/https?:\/\/[^\s<>"]+/g) || [];

/** /data/cronicas.json: blogs y artículos, con los tramos de cada uno. Solo personas con ficha pública. */
export function chronicleIndex(sections, people) {
  const pub = new Set(people.map((p) => p.id));
  const items = new Map();
  for (const s of sections) for (const c of s.chronicles || []) {
    if (!pub.has(c.a)) continue;
    if (!items.has(c.url)) items.set(c.url, { ...c, secs: [] });
    items.get(c.url).secs.push(s.id);
  }
  const list = mergeChronicles([...items.values()]);
  return { authors: AUTHORS.filter((a) => list.some((c) => c.a === a.id)).map((a) => ({ id: a.id, blog: a.blog, url: a.web })), items: list };
}
