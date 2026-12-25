// Con qué rango se decide el color del caudal cuando un tramo tiene varios. Sin DOM: lo usan la ficha (flow-live.js), el mapa
// (flow-levels.js), el servidor (functions/api/flow y _lib/flow-alerts.js) y las pruebas.

/** Rangos nuestros: los de la hoja y los de los libros de los que se han tomado. */
export const OWN = ['Packrafting.cat', 'Al sur del Pirineo', 'Rutas SUP en embalses y ríos'];
/** Opciones de «Rango según» en la capa de caudal. auto: el primero de cada tramo (scripts/flow-ranges.mjs); mix: «Combinado». */
export const SOURCES = [['auto', 'Automático'], ['mix', 'Combinado'], ['own', 'Packrafting.cat y libros'], ['Rivermap', 'RiverMap'], ['whitewater.guide', 'whitewater.guide'], ['RiverApp', 'RiverApp']];
export const isSource = (v) => SOURCES.some(([k]) => k === v);
const fits = (src, pick) => (pick === 'own' ? OWN.includes(src) : src === pick);

export function levelOf(v, r) {
  if (v == null || !r) return null;
  if (r.min != null && v < r.min) return 'vlow';
  if (r.max != null && v > r.max) return 'vhigh';
  if (r.gmin != null && v < r.gmin) return 'low';
  if (r.gmax != null && v > r.gmax) return 'high';
  // Sin ningún tope conocido no se puede decir que esté bien: podría ir en crecida.
  if (r.max == null && r.gmax == null) return null;
  if (r.gmin != null || r.gmax != null) return 'good';
  return 'in';
}

/**
 * «Combinado»: un rango a partir de los de una misma magnitud. En cada tope, con tres valores o más, el central; con dos que se parecen
 * (hasta 1,5 veces), la media; si no se parecen, el de la fuente que va primero. null si no hay al menos dos rangos.
 */
export function combine(ranges) {
  if (ranges.length < 2) return null;
  const at = (k) => {
    const v = ranges.map((r) => r[k]).filter((x) => x != null);
    if (v.length < 2) return v[0] ?? null;
    if (v.length > 2) { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : +((s[m - 1] + s[m]) / 2).toFixed(3); }
    const [a, b] = v;
    return a === b || (Math.min(a, b) > 0 && Math.max(a, b) / Math.min(a, b) <= 1.5) ? +((a + b) / 2).toFixed(3) : a;
  };
  const r = { src: 'Combinado', on: ranges[0].on, min: at('min'), gmin: at('gmin'), gmax: at('gmax'), max: at('max') };
  const v = [r.min, r.gmin, r.gmax, r.max].filter((x) => x != null);
  return v.every((x, i) => !i || x >= v[i - 1]) ? r : { ...ranges[0], src: 'Combinado' };
}
/** Nivel con «Combinado». Si alguna fuente lo da por pasado, nunca baja de «Alto»: una mezcla no puede poner en verde un río que otra da en rojo. */
export function mixLevel(v, ranges) {
  const l = levelOf(v, combine(ranges)), over = ranges.some((r) => levelOf(v, r) === 'vhigh');
  return over && l !== 'vhigh' ? 'high' : l;
}

const shown = (l) => (!l ? 'norange' : l === 'in' ? 'good' : l);
/**
 * Lo que da cada fuente para una lectura { q, h }: { s: la que manda, a?: { fuente: nivel | [nivel, magnitud, valor] }, m?: combinado, d?: 1 si no
 * coinciden }. main: resultado de judge (magnitud y rango que mandan). null si el tramo no tiene rango para esa lectura.
 */
export function bySource(last, ranges, main) {
  if (!main?.r) return null;
  const out = { s: main.r.src }, usable = ranges.filter((r) => last[r.on] != null);
  if (usable.length < 2) return out;
  out.a = {};
  for (const r of usable) {
    if (out.a[r.src] && r.on !== main.on) continue;
    const l = shown(levelOf(last[r.on], r));
    out.a[r.src] = r.on === main.on ? l : [l, r.on, last[r.on]];
  }
  const same = usable.filter((r) => r.on === main.on);
  if (same.length > 1) {
    out.m = shown(mixLevel(last[main.on], same));
    if (new Set(same.map((r) => shown(levelOf(last[main.on], r)))).size > 1) out.d = 1;
  }
  return out;
}

/** x: tramo de /api/flow/levels; pick: opción elegida → el mismo tramo visto con esa fuente. Sin rango de ella, «norange» con `no`. */
export function viewBy(x, pick) {
  if (!x?.s || !pick || pick === 'auto' || x.l === 'stale') return x;
  if (pick === 'mix') return x.m ? { ...x, l: x.m, s: 'Combinado' } : x;
  if (fits(x.s, pick)) return x;
  const src = Object.keys(x.a || {}).find((k) => fits(k, pick));
  if (!src) return { ...x, l: 'norange', no: pick };
  const [l, on, v] = [x.a[src]].flat();
  return { ...x, l, s: src, on: on || x.on, v: v ?? x.v };
}
/** Rango de la ficha según lo elegido, o undefined si ninguno es de esa fuente. */
export const pickRange = (ranges, pick) => (pick === 'mix' ? combine(ranges) || undefined : ranges.find((r) => fits(r.src, pick)));
/**
 * ¿Enseña ya el rango el bloque «Caudal» en vivo (flow-live.js)? Entonces la fila «Mín. · Óptimo · Máx.» no se pone: repetía el rango con
 * el valor medio de RiverMap en lugar de la zona ideal. Hace falta un medidor del tramo que se pueda leer y un rango normalizado.
 */
export const rangeInBlock = (f) => !!f?.ranges?.length && !!f.stations?.some((s) => !s.reference && (s.api || (s.src === 'saih-ebro' && s.id)));
