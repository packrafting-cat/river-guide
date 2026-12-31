// «Elige tus ríos»: categorías, puntos y top de la comunidad. Sin DOM: lo usan la página /participa/ y la API /api/preferidos.
export const SIZE = 5;
/** Personas que hacen falta para enseñar el top de una categoría: se ve desde la primera (Sergi, 31/12/2026). */
export const MIN_VOTERS = 1;
/** Para el premio del año sí hacen falta cinco: con menos sería el gusto de una o dos personas. */
export const MIN_AWARD = 5;
/** Cuántos puestos se enseñan. */
export const SHOWN = 10;
/** Primer año con premios. El resultado se guarda al acabar el año y el top sigue abierto. */
export const FIRST_AWARDS = 2027;
/** type: qué se elige. Aguas bravas pregunta por el que más gusta, no por el más difícil. */
export const CATS = [
  { id: 'rio', type: 'river', icon: '🏞️', title: 'Mejor río' },
  { id: 'tramo', type: 'section', icon: '🛶', title: 'Mejor tramo' },
  { id: 'bravas', type: 'section', icon: '🌊', title: 'Mejor tramo de aguas bravas' },
  { id: 'paisaje', type: 'section', icon: '⛰️', title: 'Mejor paisaje' },
  { id: 'iniciarse', type: 'section', icon: '🌱', title: 'Mejor para iniciarse' },
  { id: 'travesia', type: 'section', icon: '🏕️', title: 'Mejor travesía' },
  { id: 'expedicion', type: 'expedition', icon: '🌍', title: 'Mejor expedición' },
];
export const catOf = (id) => CATS.find((c) => c.id === id) || null;
/** Aguas tranquilas y mar: fuera de «aguas bravas». */
export const fits = (cat, s) => cat !== 'bravas' || !(s.g === 'AT' || s.at || s.t === 'sea' || s.t === 'lake');
/** Igual que la dirección /rios/<río>/ (slug de scripts/section-pages.mjs). */
export const riverId = (r) => String(r ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'rio';
/** Categoría que se abre al entrar: la primera sin nada elegido; si no hay, la primera a medias; con todas llenas, la primera. */
export const nextCat = (picks) => {
  const n = (c) => (picks?.[c.id] || []).length;
  return (CATS.find((c) => !n(c)) || CATS.find((c) => n(c) < SIZE) || CATS[0]).id;
};
/** 5 puntos al primero, 1 al quinto. */
export const pointsFor = (pos) => SIZE + 1 - pos;

/** rows: [{ uid, item, pos }] de una categoría → { voters, top: [{ item, points, n, place }] } · top null si faltan personas. */
export function rank(rows) {
  const voters = new Set(rows.map((r) => r.uid)).size;
  if (voters < MIN_VOTERS) return { voters, top: null };
  const by = new Map();
  for (const r of rows) { const x = by.get(r.item) || { item: r.item, points: 0, n: 0 }; x.points += pointsFor(r.pos); x.n++; by.set(r.item, x); }
  const list = [...by.values()].sort((a, b) => b.points - a.points || b.n - a.n || a.item.localeCompare(b.item));
  // Quien empata a puntos comparte puesto.
  return { voters, top: list.map((x) => ({ ...x, place: 1 + list.filter((y) => y.points > x.points).length })).slice(0, SHOWN) };
}

/**
 * «Qué puedes hacer hoy»: propuestas por orden. Nunca se pregunta el caudal.
 * rides: tramos bajados, el más reciente primero · rated: ids ya valorados · picks: { categoría: [ids] } o null sin cuenta.
 */
export function suggestions({ rides = [], rated = new Set(), picks = null, account = false, voted = 0 }) {
  const out = [], seen = new Set();
  for (const sid of rides) if (!rated.has(sid) && !seen.has(sid) && out.length < 5) { seen.add(sid); out.push({ kind: 'rate', sid }); }
  if (!out.length) out.push({ kind: 'find' });
  if (!account) out.push({ kind: 'account' });
  else { const empty = CATS.find((c) => !(picks?.[c.id] || []).length); if (empty) out.splice(1, 0, { kind: 'pick', cat: empty.id }); }
  if (!voted) out.push({ kind: 'vote' });
  out.push({ kind: 'descent' }, { kind: 'challenge' });
  return out;
}
