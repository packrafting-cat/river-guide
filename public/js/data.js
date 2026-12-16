import { CONFIG } from './config.js';

export const norm = (s) =>
  (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

let cache;
/** Carga index.json una vez y prepara el texto de búsqueda de cada tramo. */
export async function loadIndex() {
  if (cache) return cache;
  const res = await fetch(CONFIG.dataUrl, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`No se pudo cargar ${CONFIG.dataUrl}`);
  const list = await res.json();
  for (const s of list) s._q = norm([s.r, s.s, s.c, s.rg, s.a, s.pi, s.to].filter(Boolean).join(' '));
  cache = list;
  return list;
}

const sectionCache = new Map();
export async function loadSection(id) {
  if (!sectionCache.has(id)) {
    sectionCache.set(id, fetch(CONFIG.sectionUrl(id)).then((r) => {
      if (!r.ok) throw new Error('Tramo no encontrado');
      return r.json();
    }));
  }
  return sectionCache.get(id);
}

/** Búsqueda simple sin acentos: todas las palabras deben aparecer. */
export function matches(s, q) {
  if (!q) return true;
  return norm(q).split(/\s+/).filter(Boolean).every((w) => s._q.includes(w));
}

export const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n)) : '');

export const esc = (s) =>
  (s ?? '').toString().replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
