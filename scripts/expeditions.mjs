// Lo que cuenta de una expedición: sus tramos, sus descensos día a día (con km y álbumes) y sus cifras.
/**
 * ids: tramos de la hoja («Tramos (ids)»). fix(id): id de la ficha que queda si se ha unido a otra.
 * entries: calendario de descensos. owner: titular de la hoja; un descenso aportado desde la web (cm) cuenta si iba en él.
 * → { ids (sin repetir, solo con ficha), descents, log: [{ d, id, r, s, k, p?, f?, v?, cp? }] por fecha, uno por tramo y día }
 * El día a día lleva todos los ríos del viaje, los haya remado o no el titular (pedido por Sergi, 31/12/2026):
 * v = no lo remó (no suma en descents ni en las cifras); cp = además, lo remaron los compañeros.
 */
export function expeditionData({ ids, entries, start, end, has, fix = (id) => id, owner = null }) {
  const own = [...new Set(ids.map(fix))].filter(has);
  const set = new Set(own);
  const inTrip = entries.filter((e) => e.id && set.has(e.id) && (!start || e.d >= start) && (!end || e.d <= end)
    && (!e.cm || (owner && (e.p || []).includes(owner))));
  const descents = inTrip.filter((e) => !e.v);
  const rowed = new Set(descents.map((e) => `${e.d}|${e.id}`));
  const log = new Map();
  for (const e of [...descents, ...inTrip.filter((x) => x.v)]) {
    const key = `${e.d}|${e.id}`, x = log.get(key) || { d: e.d, id: e.id, r: e.r, s: e.s, k: 0, p: [], f: [] };
    if (!e.v) x.k = Math.round((x.k + (e.kp || 0)) * 100) / 100;
    else if (!rowed.has(key)) { x.v = 1; if (e.cp) { x.cp = 1; x.k = Math.max(x.k, e.k || 0); } }
    // El titular va en todas las filas que remó, aunque no salga en la lista de compañeros.
    x.p = [...new Set([...x.p, ...(owner && !e.cm && !e.v ? [owner] : []), ...(e.p || [])])];
    x.f = [...new Set([...x.f, ...(e.f || [])])];
    log.set(key, x);
  }
  const days = [...log.values()].sort((a, b) => a.d.localeCompare(b.d) || own.indexOf(a.id) - own.indexOf(b.id));
  return { ids: own, descents, log: days.map(({ p, f, ...x }) => ({ ...x, ...(p.length ? { p } : {}), ...(f.length ? { f } : {}) })) };
}

/**
 * Subexpediciones: las filas con «Dentro de» van en su expedición (parts), con todos sus datos. Tienen su propia página y su tarjeta,
 * pero sus km y descensos ya están en los de la grande: en los totales solo se suma la lista de arriba.
 * Si la expedición no está publicada, la fila se queda como una más.
 */
export function nestParts(list) {
  const top = new Map(list.filter((e) => !e.within).map((e) => [e.id, e]));
  const out = [];
  for (const { within, ...e } of list) {
    const up = within && top.get(within);
    if (up) (up.parts ||= []).push(e); else out.push(top.get(e.id) || e);
  }
  for (const e of out) e.parts?.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  return out;
}
/** Todas las expediciones, cada subexpedición detrás de la suya y con inside: { id, name }. */
export const flatExpeditions = (list) => list.flatMap((e) => [e, ...(e.parts || []).map((x) => ({ ...x, inside: { id: e.id, name: e.name } }))]);
