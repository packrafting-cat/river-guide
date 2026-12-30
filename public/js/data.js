import { CONFIG, isWw } from './config.js';

export const norm = (s) =>
  (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

let cache;
/** Carga index.json una vez y prepara el texto de búsqueda de cada tramo. */
export async function loadIndex() {
  if (cache) return cache;
  const res = await fetch(CONFIG.dataUrl);
  if (!res.ok) throw new Error(`No se pudo cargar ${CONFIG.dataUrl}`);
  const list = await res.json();
  for (const s of list) s._q = norm([s.r, s.s, s.c, ...(s.cs || []), s.rg, ...(s.z || []), s.a, s.pi, s.to, s.tg?.includes('slalom') && 'canal slalom eslalom eslalon'].filter(Boolean).join(' '));
  cache = list;
  return list;
}

const sectionCache = new Map();
export async function loadSection(id) {
  if (!sectionCache.has(id)) {
    sectionCache.set(id, fetch(CONFIG.sectionUrl(id)).then((r) => {
      if (!r.ok) throw new Error('Tramo no encontrado');
      return r.json();
    }).then((j) => {
      if (isWw(id) && !j[id]) throw new Error('Tramo no encontrado');
      return isWw(id) ? j[id] : j;
    }).then(async (s) => {
      // Miniaturas de las crónicas; si no llegan, la ficha sale igual.
      if (!s.chronicles?.length) return s;
      const { items = {} } = await fetch('/data/blogs.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      return { ...s, chronicles: s.chronicles.map((c) => ({ ...c, ...items[c.url] })) };
    }));
  }
  return sectionCache.get(id);
}

/** Búsqueda simple sin acentos: todas las palabras deben aparecer. */
export function matches(s, q) {
  if (!q) return true;
  return norm(q).split(/\s+/).filter(Boolean).every((w) => s._q.includes(w));
}

const trackCache = new Map();
/** Trazado por el cauce (OpenStreetMap) generado en la sincronización. */
export async function loadTrack(id) {
  if (!trackCache.has(id)) {
    trackCache.set(id, isWw(id) ? loadSection(id).then((s) => (s.line ? { coords: s.line, km: s.km, source: 'whitewater.guide' } : null)).catch(() => null) : fetch(CONFIG.trackUrl(id)).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return trackCache.get(id);
}

export const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n)) : '');

export const esc = (s) =>
  (s ?? '').toString().replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
