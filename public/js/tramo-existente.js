// ¿Este río o este tramo ya están en la guía? Compara el nombre del río (sin acentos ni «río/riu/river»)
// y la posición del embarque y del desembarque con /data/index.json. Nunca bloquea: solo avisa.
import { lineKm } from './point-picker.js?v=2';

export const riverKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').replace(/\b(rio|riu|river|riviere|fiume|reka|the)\b/g, ' ').replace(/\s+/g, ' ').trim();

let cache = null;
export const loadIndex = () => (cache ||= fetch('/data/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []));

const SAME = 1.5; // km

/**
 * → { river: tramos de ese río, same: tramos que empiezan y acaban en el mismo sitio, near: comparten uno de los dos puntos }
 */
export function findSections(index, { river = '', country = '', start = null, end = null } = {}) {
  const k = riverKey(river);
  let mine = k ? index.filter((s) => riverKey(s.r) === k) : [];
  // Ríos con el mismo nombre en países distintos: si alguno es del país indicado, solo esos.
  const c = riverKey(country);
  const inCountry = c ? mine.filter((s) => riverKey(s.c) === c || (s.cs || []).some((x) => riverKey(x) === c)) : [];
  if (inCountry.length) mine = inCountry;
  const d = (a, b) => (a && b ? lineKm(a, b) : Infinity);
  const same = [], near = [];
  for (const s of index) {
    const a = d(start, s.p), b = d(end, s.e);
    if (a < SAME && b < SAME) same.push(s);
    else if ((a < SAME || b < SAME) && mine.includes(s)) near.push(s);
  }
  return { river: mine, same, near };
}

/** Países en los que la guía ya tiene un río con ese nombre. */
export const countriesOf = (index, river) => [...new Set(findSections(index, { river }).river.map((s) => s.c).filter(Boolean))];

/** Nombres de río de la guía, sin repetir, para sugerir mientras se escribe. */
export function riverNames(index) {
  const m = new Map();
  for (const s of index) if (s.r && !m.has(`${s.r}|${s.c}`)) m.set(`${s.r}|${s.c}`, { r: s.r, c: s.c || '' });
  return [...m.values()].sort((a, b) => a.r.localeCompare(b.r, 'es'));
}
