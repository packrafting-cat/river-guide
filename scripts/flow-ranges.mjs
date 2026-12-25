/**
 * Rangos de navegación de cada fuente, normalizados a { src, on, min, gmin, gmax, max }: caudal (on 'q', m³/s) o nivel
 * (on 'h', metros). La hoja trae muchas cifras sin unidad, y darlas por m³/s podía decir que falta agua en una crecida.
 * Aquí se decide la unidad de cada fuente, y si no se puede saber, la fuente no se usa:
 *   1. la de la celda («0,55m», «40 cm»), que vale para toda la fuente;
 *   2. en RiverMap, la de su columna o la del extracto oficial;
 *   3. en whitewater.guide y RiverApp, la que cuadra con una fuente de unidad conocida;
 *   4. si no cuadra con nada, m³/s, salvo que las cifras parezcan un nivel o que las demás fuentes hablen de nivel.
 */
const NUM = /-?\d+(?:\.\d+)?/;
const text = (v) => String(v ?? '').trim().replace(/,/g, '.');

/** 'q' (m³/s), 'm', 'cm' o null si no lo dice. */
export function unitOf(v) {
  const t = text(v).toLowerCase(), m = t.match(NUM);
  const u = m ? t.replace(/-?\d+(?:\.\d+)?/g, ' ') : t;
  if (/m³|m3|m\^3|cumec/.test(m ? t.slice(m.index + m[0].length) : t)) return 'q';
  if (/cm/.test(u)) return 'cm';
  if (/(^|[^a-z])m([^a-z]|$)|metro/.test(u)) return 'm';
  return null;
}
const num = (v) => { const m = text(v).match(NUM); return m ? Number(m[0]) : null; };
const put = (v, u) => (v == null ? null : u === 'cm' ? +(v / 100).toFixed(4) : v);
const known = (list) => list.map(unitOf).find(Boolean) || null;
const top = (r) => r.max ?? r.gmax ?? r.gmin ?? r.min;

/** ¿Dicen lo mismo? El valor más alto y, si lo hay, el mínimo, a menos del doble uno del otro. */
function agree(a, b) {
  const near = (x, y) => x === y || (x > 0 && y > 0 && x / y <= 2 && y / x <= 2);
  return a.on === b.on && near(top(a), top(b)) && (!(a.min > 0 && b.min > 0) || near(a.min, b.min));
}
export const ordered = (r) => !!r && [r.min, r.gmin, r.gmax, r.max].filter((x) => x != null).every((x, i, a) => i === 0 || x >= a[i - 1]);

/** whitewater.guide y RiverApp dan mínimo, óptimo y máximo: la zona ideal va de medio camino a medio camino. */
function threePoints(src, [a, o, z], u) {
  const [mn, op, mx] = [a, o, z].map((v) => put(num(v), u)), on = u === 'q' ? 'q' : 'h';
  if (mn == null && op == null && mx == null) return null;
  const mid = (x, y) => +((x + y) / 2).toFixed(3);
  return { src, on, min: mn, max: mx, gmin: op == null ? null : mn == null ? op : mid(mn, op), gmax: op == null ? null : mx == null ? op : mid(op, mx) };
}

/**
 * rivermap: [min, ideal «20-70» o valor medio «50», max, unidad de la hoja] · rmBand: [ideal mín, ideal máx] que dé RiverMap, si solo hay valor medio · rmUnits: unidad del extracto oficial · ww, riverapp: [min, óptimo, max]
 * sheet: [min, max, ideal min, ideal max]. El primero de `ranges` es el que manda en la ficha, el mapa y los avisos.
 * → { ranges, units (de RiverMap: 'm³/s', 'cm', 'm' o null), doubtful: [fuentes sin unidad clara] }
 */
export function flowRanges({ rivermap = [], rmBand = [], rmUnits = null, ww = [], riverapp = [], sheet = [] }) {
  const out = [], doubtful = [];
  const [mn, good, mx, col] = rivermap;
  const unit = known([mn, good, mx]) || unitOf(`1 ${col || ''}`) || unitOf(`1 ${rmUnits || ''}`);
  {
    const u = unit || 'q', one = /^-?[\d.]+\s*(?:c?m)?$/i.test(text(good)); // «-25» es un nivel bajo cero; «20-70», un intervalo
    // «-20-0» o «-80--60»: intervalos con niveles bajo cero. El guion que separa no es un signo.
    const pair = text(good).match(/^(-?\d+(?:\.\d+)?)\s*[-–]\s*(-?\d+(?:\.\d+)?)/);
    const g = one ? [num(good)] : pair ? [Number(pair[1]), Number(pair[2])] : text(good).match(/\d+(?:\.\d+)?/g)?.map(Number);
    // Un máximo de 0 es una celda vacía mal copiada.
    let r = { src: 'Rivermap', on: u === 'q' ? 'q' : 'h', min: put(num(mn), u), gmin: put(g?.[0] ?? null, u), gmax: put(g?.at(-1) ?? null, u), max: put(num(mx) || null, u) };
    // Solo un valor medio: la zona ideal es la que enseña RiverMap. El límite que dé, y si falta, medio camino hasta el mínimo o el máximo.
    if (one && r.gmin != null) {
      const v = r.gmin, mid = (x) => (x == null ? v : +((x + v) / 2).toFixed(4)), [lo, hi] = rmBand.map((x) => put(num(x), u));
      const z = { ...r, gmin: lo ?? mid(r.min), gmax: hi ?? mid(r.max) };
      if (ordered(z)) r = z;
    }
    if (top(r) != null && ordered(r)) out.push(r);
  }
  const sources = [['whitewater.guide', ww], ['RiverApp', riverapp]].map(([src, v]) => ({ src, v, u: known(v) })).filter((s) => s.v.some((x) => num(x) != null));
  const sure = [...(unit ? out : []), ...sources.filter((s) => s.u).map((s) => threePoints(s.src, s.v, s.u)).filter(ordered)];
  for (const s of sources) {
    if (!s.u) {
      const hi = Math.max(...s.v.map(num).filter((x) => x != null));
      const other = sources.find((x) => x !== s), otherHi = other && Math.max(...other.v.map(num).filter((x) => x != null));
      // Ningún río se baja con un máximo de 3 m³/s: son metros. Y si la otra fuente da lo mismo en metros, esto son centímetros.
      const level = hi <= 3 || (otherHi > 0 && otherHi <= 3 && hi / otherHi >= 60 && hi / otherHi <= 160);
      const fits = (level ? ['cm', 'm'] : ['q', 'cm', 'm']).filter((u) => { const r = threePoints(s.src, s.v, u); return ordered(r) && sure.some((x) => agree(r, x)); });
      s.u = fits[0] || (level || (sure.length && sure.every((x) => x.on === 'h')) ? null : 'q');
    }
    const r = s.u && threePoints(s.src, s.v, s.u);
    if (!s.u) doubtful.push(s.src);
    else if ((r.min != null || r.max != null) && ordered(r)) out.push(r);
  }
  // Columnas propias de la hoja (Caudal Min / Max y, opcionales, Caudal Ideal Min / Max).
  {
    const u = known(sheet) || 'q', [a, z, i, j] = sheet.map((v) => put(num(v), u));
    let r = { src: 'Packrafting.cat', on: u === 'q' ? 'q' : 'h', min: a ?? null, gmin: i ?? j ?? null, gmax: j ?? i ?? null, max: z ?? null };
    // Un ideal que no cuadra no debe tirar el mínimo y el máximo.
    if (!ordered(r)) r = { ...r, gmin: null, gmax: null };
    // El nuestro está validado: manda sobre los demás. Si le falta algo (también el ideal: sin él todo el rango sale en verde), va el último.
    if (top(r) != null && ordered(r)) out[[r.min, r.gmin, r.gmax, r.max].every((x) => x != null) ? 'unshift' : 'push'](r);
  }
  return { ranges: out, units: unit === 'q' ? 'm³/s' : unit, doubtful };
}

/** Fuentes del rango que se escribe en las columnas «Caudal» de la hoja: es siempre para el medidor de esa fila. */
const BOOK_RANGES = ['Al sur del Pirineo'];
export const SHEET_SRC = ['Packrafting.cat', ...BOOK_RANGES];
export const fromSheet = (r) => SHEET_SRC.includes(r?.src);
/** «Najerilla en Mansilla: desde 10 m³/s (Al sur del Pirineo, 2013)» → 'Al sur del Pirineo': la celda Medidor acaba citando el libro del rango. */
export function citedBook(gauge) {
  const m = String(gauge ?? '').trim().match(/\(([^()]+?)(?:, *\d{4})?(?:, *p\. *\d+)?\)\.?$/);
  return m ? BOOK_RANGES.find((b) => b.toLowerCase() === m[1].trim().toLowerCase()) || null : null;
}
