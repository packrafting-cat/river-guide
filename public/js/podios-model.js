// Podios del año: medallas por lo que ha hecho cada persona. Sin DOM. No dan gotas y no hay clasificación por dificultad,
// caudal ni velocidad. Solo perfiles públicos; quien administra la guía no compite (competitors).
import { forCrew } from './cifras.js';
import { competitors, descents, distance, riverKey } from './dashboard-model.js';
import { countryList, isInnerCountry, mainCountry } from './places.js';

const set = (f) => (rows) => new Set(rows.flatMap(f).filter(Boolean)).size;
export const PODIUMS = [
  { id: 'descents', of: (r) => r.reduce((n, e) => n + descents(e), 0) },
  { id: 'km', of: (r) => Math.round(r.reduce((n, e) => n + (distance(e) || 0), 0)) },
  { id: 'rivers', of: set((e) => [riverKey(e)]) },
  { id: 'sections', of: set((e) => [e.id]) },
  { id: 'countries', of: set((e) => countryList(e.c, e.cs).filter((c) => !isInnerCountry(c))) },
  { id: 'regions', of: set((e) => (e.rg ? [`${mainCountry(e.c, e.cs)} · ${e.rg}`] : [])) },
];
/** Si empatan más, esa medalla no se da: una expedición cada uno no es un podio. */
const MAX_TIED = 3;
/** Todos los puestos, del primero al último. Quien empata comparte puesto, y el siguiente se salta. Con cero no se clasifica. */
function ranking(scores) {
  const list = [...scores].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  return list.map(([id, v]) => ({ id, v, place: 1 + list.filter(([, x]) => x > v).length }));
}
const hasMedal = (x, all) => x.place <= 3 && all.filter((y) => y.v === x.v).length <= MAX_TIED;
/** Puestos 1 a 3. Quien empata comparte medalla, y la siguiente se salta: dos oros, ninguna plata y un bronce. */
export const medals = (scores) => ranking(scores).filter((x, _, all) => hasMedal(x, all));
/** list: las medallas · rest: los demás clasificados, para «Ver toda la clasificación». */
const board = (id, scores) => ({ id, list: medals(scores), rest: ranking(scores).filter((x, _, all) => !hasMedal(x, all)) });
function byPerson(events, profiles, year) {
  const rows = new Map();
  for (const e of forCrew(events)) if (!e.v && String(e.d || '').startsWith(`${year}`)) for (const p of competitors(e, profiles)) { if (!rows.has(p)) rows.set(p, []); rows.get(p).push(e); }
  return rows;
}
/** Puesto de una persona en km, descensos y ríos, con las mismas reglas que las medallas. → { of: cuántas compiten, list: [{ id, place, v }] } del mejor al peor. */
export function ranks(events, profiles, year, person) {
  const rows = byPerson(events, profiles, year); if (!rows.has(person)) return { of: rows.size, list: [] };
  return { of: rows.size, list: ['km', 'descents', 'rivers'].map((id) => { const { of } = PODIUMS.find((p) => p.id === id), v = of(rows.get(person)); return { id, v, place: 1 + [...rows.values()].filter((r) => of(r) > v).length }; }).sort((a, b) => a.place - b.place) };
}
export function podiums(events, expeditions, profiles, year) {
  const rows = byPerson(events, profiles, year);
  const out = PODIUMS.map(({ id, of }) => board(id, [...rows].map(([p, r]) => [p, of(r)])));
  const owners = new Set(profiles.filter((p) => p.owner).map((p) => p.id)), known = new Set(profiles.map((p) => p.id)), n = new Map();
  for (const x of expeditions) if (x.status === 'hecha' && String(x.start || '').startsWith(`${year}`)) for (const p of new Set(x.companions || [])) if (known.has(p) && !owners.has(p)) n.set(p, (n.get(p) || 0) + 1);
  return [...out, board('expeditions', [...n])];
}
export const years = (events) => [...new Set(events.filter((e) => !e.v).map((e) => String(e.d || '').slice(0, 4)).filter((y) => /^\d{4}$/.test(y)))].sort().reverse();
