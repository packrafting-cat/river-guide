// Los días que remó una persona y qué fotos son de cada día. Solo reglas, sin DOM: las prueba scripts/avatares-candidatas.test.mjs.
// En la hoja, cada fila lleva los álbumes de su TRAMO, también los de otros años: el día lo dicen las fotos, no la fila.
const DAY = 864e5, num = (d) => Date.parse(d + 'T00:00:00Z');
export const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '');
/** Día en que se hizo una foto («t» de /api/album ya viene con la hora de allí). */
export const photoDay = (t) => (t ? new Date(t).toISOString().slice(0, 10) : '');
/** rows: filas de descensos de esa persona → [{ d, people, group, trips: [{ r, s, page, v }], albums }], una por día; las que no tienen fecha, cada una aparte. */
export function daysOf(rows) {
  const by = new Map();
  for (const r of rows) {
    const key = isDay(r.d) ? r.d : 'fila-' + r.row, x = by.get(key) || { d: r.d || '', people: Infinity, trips: [], albums: [] };
    x.people = Math.min(x.people, Math.max(1, r.people || 1));
    x.trips.push({ r: r.r || '', s: r.s || '', page: r.page || '', v: !!r.v });
    for (const u of r.albums || []) if (!x.albums.includes(u)) x.albums.push(u);
    by.set(key, x);
  }
  return [...by.values()].map((x) => ({ ...x, group: x.people >= 10 }));
}
/** «gente»: primero donde iba menos gente (es más fácil saber quién es) y, al final, los días sin álbum. «fecha»: lo más reciente. */
export function sortDays(days, order) {
  const late = (a, b) => b.d.localeCompare(a.d);
  return [...days].sort(order === 'fecha' ? late : (a, b) => !a.albums.length - !b.albums.length || a.people - b.people || late(a, b));
}
/** Google solo da las 300 primeras fotos de un álbum. */
export const FULL = 300;
/**
 * photos: las de un álbum ({ t }) · d: el día del descenso · taken: todos los días con descenso que llevan ese álbum.
 * → { list, near, undated, others: [{ d, n }] }. Si no hay de ese día, valen las del día de antes o de después cuando no son
 * de otro descenso («near»: la fecha de la hoja o la de la cámara puede bailar). Un álbum sin ninguna fecha se enseña y se avisa.
 */
export function photosOn(photos, d, taken = []) {
  const count = new Map();
  for (const p of photos) { const k = photoDay(p.t); if (k) count.set(k, (count.get(k) || 0) + 1); }
  if (!count.size) return { list: photos, near: '', undated: photos.length > 0, others: [] };
  let use = '';
  if (isDay(d)) use = count.has(d) ? d : [-1, 1].map((n) => new Date(num(d) + n * DAY).toISOString().slice(0, 10)).find((x) => count.has(x) && !taken.includes(x)) || '';
  return {
    list: use ? photos.filter((p) => photoDay(p.t) === use) : [], near: use && use !== d ? use : '', undated: false,
    others: [...count].filter(([k]) => k !== use).map(([k, n]) => ({ d: k, n })).sort((a, b) => b.d.localeCompare(a.d)),
  };
}
/** Añade la foto a las candidatas, o la quita si ya estaba. */
export const toggle = (list, p) => (list.some((x) => x.url === p.url) ? list.filter((x) => x.url !== p.url) : [...list, p]);
export const MAX_CANDIDATES = 40;
