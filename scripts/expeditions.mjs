// Lo que cuenta de una expedición: sus descensos, sus cifras y los álbumes de cada tramo.
/**
 * ids: tramos de la hoja («Tramos (ids)»). fix(id): id de la ficha que queda si se ha unido a otra.
 * entries: calendario de descensos. owner: titular de la hoja; un descenso aportado desde la web (cm) cuenta si iba en él.
 * → { ids (sin repetir, solo con ficha), descents, albums: Map(id → [{ d, u }]) }
 */
export function expeditionData({ ids, entries, start, end, has, fix = (id) => id, owner = null }) {
  const own = [...new Set(ids.map(fix))].filter(has);
  const set = new Set(own);
  const inside = entries.filter((e) => e.id && !e.v && set.has(e.id) && (!start || e.d >= start) && (!end || e.d <= end));
  const descents = inside.filter((e) => !e.cm || (owner && (e.p || []).includes(owner)));
  const albums = new Map(), seen = new Set();
  for (const e of [...inside].sort((a, b) => a.d.localeCompare(b.d))) {
    for (const u of e.f || []) {
      if (seen.has(`${e.id}|${u}`)) continue;
      seen.add(`${e.id}|${u}`);
      if (!albums.has(e.id)) albums.set(e.id, []);
      albums.get(e.id).push({ d: e.d, u });
    }
  }
  return { ids: own, descents, albums };
}
