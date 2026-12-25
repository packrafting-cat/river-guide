// Qué álbumes enseñar de un compañero y en qué orden. Solo reglas, sin DOM: las prueba scripts/avatares-candidatas.test.mjs.
/** rows: filas de descensos de esa persona → [{ url, people, group, trips: [{ r, s, d }] }]. Primero donde iba menos gente (es más fácil que salga y saber quién es) y, a igualdad, lo más reciente. */
export function rankAlbums(rows) {
  const byUrl = new Map();
  for (const r of rows) for (const url of new Set(r.albums || [])) {
    const a = byUrl.get(url) || { url, people: Infinity, trips: [] };
    a.people = Math.min(a.people, Math.max(1, r.people || 1));
    a.trips.push({ r: r.r || '', s: r.s || '', d: r.d || '' });
    byUrl.set(url, a);
  }
  const last = (a) => a.trips[0].d;
  const list = [...byUrl.values()];
  for (const a of list) { a.trips.sort((x, y) => y.d.localeCompare(x.d)); a.group = a.people >= 10; }
  return list.sort((a, b) => a.people - b.people || last(b).localeCompare(last(a)));
}
/** Añade la foto a las candidatas, o la quita si ya estaba. */
export const toggle = (list, p) => (list.some((x) => x.url === p.url) ? list.filter((x) => x.url !== p.url) : [...list, p]);
export const MAX_CANDIDATES = 40;
