// ¿Este río o este tramo ya están en la guía? Compara el nombre del río (sin acentos ni «río/riu/river»)
// y la posición del embarque y del desembarque con /data/index.json y con los tramos importados de RiverMap
// (/data/rivermap.json, ids «rm-…»). Nunca bloquea: solo avisa.
import { lineKm } from './point-picker.js?v=2';
import { mainCountry } from './places.js';

export const riverKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').replace(/\b(rio|riu|river|riviere|fiume|reka|the)\b/g, ' ').replace(/\s+/g, ' ').trim();

const LETTERS = { ß: 'ss', ø: 'o', ł: 'l', đ: 'd', ð: 'd', æ: 'ae', œ: 'oe' };
const fold = (s) => String(s).toLowerCase().replace(/[ßøłđðæœ]/g, (c) => LETTERS[c]);
const keysOf = new Map();
/** Todas las formas de un nombre: «Rhône / Rotten» también es «Rhône» y «Rotten»; «Rißbach», «Rissbach». */
export function riverKeys(name) {
  const t = String(name || '');
  if (!keysOf.has(t)) {
    const parts = t.split(/[/()]/).map((x) => x.trim()).filter((x) => x && x !== t.trim());
    keysOf.set(t, new Set([riverKey(t), riverKey(fold(t)), ...parts.flatMap((x) => [riverKey(x), riverKey(fold(x))]).filter((k) => k.length > 2)].filter(Boolean)));
  }
  return keysOf.get(t);
}
/** ¿Son el mismo río? Basta con que coincida uno de sus nombres. */
export const sameRiver = (a, b) => { const x = riverKeys(a), y = riverKeys(b); for (const k of x) if (y.has(k)) return true; return false; };

export const isRm = (s) => /^rm-\d+$/.test(s?.id || '');
/** Dirección de la ficha de un tramo. Los importados no tienen página en /t/. */
export const sectionHref = (s) => (isRm(s) ? `/?t=${s.id}` : `/t/${encodeURIComponent(s.id)}/`);

const getJson = (url, none) => fetch(url).then((r) => (r.ok ? r.json() : none)).catch(() => none);
let cache = null;
/** Tramos de la guía y, detrás, los importados de RiverMap. Si estos fallan, se sigue solo con la guía. */
export const loadIndex = () => (cache ||= Promise.all([getJson('/data/index.json', []), getJson('/data/rivermap.json', {})])
  .then(([own, rm]) => (own.length ? [...own, ...(rm.sections || [])] : [])));

let waiting = null;
/** Solo para administración: tramos de RiverMap en naranja (sin validar), que no están publicados. */
export const loadCandidates = () => (waiting ||= getJson('/data/rivermap-candidatos.json', {}).then((d) => candidates(d.sections || [])));
export const candidates = (list) => list.filter((x) => x.light === 'naranja' && !['enlazado', 'mismo'].includes(x.kind))
  .map((x) => ({ id: `rmc-${x.id}`, rm: x.id, wait: 1, r: x.r, s: x.s, c: x.c, p: x.p?.[0] ? x.p : null, e: x.e?.[0] ? x.e : null, k: x.km, g: x.g }));

const SAME = 1.5; // km

/**
 * → { river: tramos de ese río, same: tramos que empiezan y acaban en el mismo sitio, near: comparten uno de los dos puntos }
 */
export function findSections(index, { river = '', country = '', start = null, end = null } = {}) {
  let mine = riverKey(river) ? index.filter((s) => sameRiver(s.r, river)) : [];
  // Ríos con el mismo nombre en países distintos: si alguno es del país indicado, solo esos.
  const c = riverKey(country);
  const inCountry = c ? mine.filter((s) => inCountries(s, c)) : [];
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

const inCountries = (s, k) => riverKey(s.c) === k || (s.cs || []).some((x) => riverKey(x) === k);

/** Ríos de la guía (nombre y país, sin repetir) con sus tramos, para el desplegable. */
export function riverNames(index) {
  const m = new Map();
  for (const s of index) {
    if (!s.r) continue;
    const c = mainCountry(s.c, s.cs), id = `${riverKey(s.r)}|${c}`; // el Ter sale una vez, no en España y en Catalunya
    if (!m.has(id)) m.set(id, { r: s.r, c, cs: s.cs || [], n: 0, k: riverKey(s.r) });
    m.get(id).n++;
  }
  return [...m.values()].sort((a, b) => a.r.localeCompare(b.r, 'es') || b.n - a.n);
}

/** Letras de diferencia entre dos nombres (Levenshtein). */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** Ríos que se escriben casi igual o que contienen lo escrito («Noguera» → «Noguera Pallaresa»). */
export function similarRivers(names, text, max = 3) {
  const k = riverKey(text);
  if (k.length < 3) return [];
  const seen = new Set();
  return names.map((n) => [` ${n.k} `.includes(` ${k} `) || ` ${k} `.includes(` ${n.k} `) ? 0 : distance(k, n.k), n])
    .filter(([d, n]) => n.k !== k && n.k.length > 2 && d <= (k.length < 5 ? 0 : k.length < 8 ? 1 : 2))
    .sort((a, b) => a[0] - b[0] || b[1].n - a[1].n)
    .filter(([, n]) => !seen.has(n.k) && seen.add(n.k)).slice(0, max).map(([, n]) => n);
}
/** Ríos que coinciden con lo escrito: primero los que empiezan así, luego los que tienen una palabra que empieza así. */
export function searchRivers(names, text) {
  const k = riverKey(text);
  if (!k) return names;
  const rank = (n) => (n.k === k || riverKeys(n.r).has(k) ? 0 : n.k.startsWith(k) ? 1 : ` ${n.k}`.includes(` ${k}`) ? 2 : 9);
  return names.map((n) => [rank(n), n]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).map(([, n]) => n);
}

/**
 * ¿El río o el país serían nuevos en la guía? Sin datos de la guía no se afirma nada.
 * → { river: '' | 'known' | 'new' | 'abroad' (existe, pero en otro país), where: países donde existe, similar, country: '' | 'known' | 'new' }
 */
export function whatIsNew(index, { river = '', country = '' } = {}) {
  const out = { river: '', where: [], similar: [], country: '' };
  if (!index.length) return out;
  const k = riverKey(river), c = riverKey(country);
  if (c) out.country = index.some((s) => inCountries(s, c)) ? 'known' : 'new';
  if (!k) return out;
  const mine = index.filter((s) => sameRiver(s.r, river));
  if (!mine.length) { out.river = 'new'; out.similar = similarRivers(riverNames(index), river); }
  else if (c && !mine.some((s) => inCountries(s, c))) { out.river = 'abroad'; out.where = [...new Set(mine.map((s) => s.c).filter(Boolean))]; }
  else out.river = 'known';
  return out;
}

/** Países en los que la guía ya tiene un río con ese nombre. Los ríos frontera («Suiza-Francia») cuentan en los dos; Catalunya y Escocia, con España y Reino Unido, son el mismo río. */
export function countriesOf(index, river) {
  const k = riverKey(river);
  if (!k || /^(mar|lago|lake|lac|estany|embalse|pantano)$/.test(k)) return []; // nombres genéricos: no son un río
  const out = new Set(index.filter((s) => s.c && sameRiver(s.r, river)).flatMap((s) => (s.c.includes('-') ? (s.cs?.some((x) => !x.includes('-')) ? s.cs.filter((x) => !x.includes('-')) : s.c.split('-')) : [s.c])));
  if (out.has('España')) out.delete('Catalunya');
  if (out.has('Reino Unido')) out.delete('Escocia');
  return [...out];
}
