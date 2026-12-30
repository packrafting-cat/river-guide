// Lo que cuenta de una expedición: sus tramos, sus descensos día a día (con km y álbumes) y sus cifras.
/**
 * ids: tramos de la hoja («Tramos (ids)»). fix(id): id de la ficha que queda si se ha unido a otra.
 * entries: calendario de descensos. owner: titular de la hoja; un descenso aportado desde la web (cm) cuenta si iba en él.
 * → { ids (sin repetir, solo con ficha), descents, log: [{ d, id, r, s, k, p?, f? }] por fecha, uno por tramo y día }
 */
export function expeditionData({ ids, entries, start, end, has, fix = (id) => id, owner = null }) {
  const own = [...new Set(ids.map(fix))].filter(has);
  const set = new Set(own);
  const descents = entries.filter((e) => e.id && !e.v && set.has(e.id) && (!start || e.d >= start) && (!end || e.d <= end)
    && (!e.cm || (owner && (e.p || []).includes(owner))));
  const log = new Map();
  for (const e of descents) {
    const key = `${e.d}|${e.id}`;
    const x = log.get(key) || { d: e.d, id: e.id, r: e.r, s: e.s, k: 0, p: [], f: [] };
    x.k = Math.round((x.k + (e.kp || 0)) * 100) / 100;
    // El titular va en todas sus filas de la hoja, aunque no salga en la lista de compañeros.
    x.p = [...new Set([...x.p, ...(owner && !e.cm ? [owner] : []), ...(e.p || [])])];
    x.f = [...new Set([...x.f, ...(e.f || [])])];
    log.set(key, x);
  }
  const days = [...log.values()].sort((a, b) => a.d.localeCompare(b.d) || own.indexOf(a.id) - own.indexOf(b.id));
  return { ids: own, descents, log: days.map(({ p, f, ...x }) => ({ ...x, ...(p.length ? { p } : {}), ...(f.length ? { f } : {}) })) };
}
