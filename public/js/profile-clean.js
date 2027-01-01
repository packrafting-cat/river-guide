// Limpieza del perfil altimétrico de un río. Sin DOM: lo usan la ficha (tramo.js) y la sincronización.
//
// Un río siempre baja. Las subidas que salen en un perfil son ruido: el GPS pierde la altitud en los
// cañones (picos de decenas de metros), el modelo del terreno mezcla el cauce con las laderas…
// Pasos:
//   1. Reparto en puntos a la misma distancia (para que una parada larga no pese más).
//   2. Picos fuera de lugar (filtro de Hampel): un punto que se aleja de la mediana de su entorno más
//      de 3 desviaciones (y más de 8 m) se sustituye por esa mediana.
//   3. Mediana móvil para el ruido pequeño.
//   4. Ajuste monótono (regresión isotónica): la curva que solo baja y más se parece a los datos.
//      Es una «media» que respeta que el agua no sube; no se deja arrastrar por un único punto bajo
//      como haría quedarse con el mínimo acumulado.
// En una ruta circular solo es río hasta el punto más bajo; la vuelta (a pie o en bici) se deja tal
// cual, suavizada, y no cuenta para el desnivel ni la pendiente.

/** ¿Trae altitud de verdad? Un GPX dibujado o de un reloj sin altímetro la lleva a cero: con menos de 1 m de diferencia no vale. */
export function hasEle(e) {
  const v = (e || []).filter((x) => x != null);
  return v.length > 5 && v.reduce((m, x) => Math.max(m, x), -Infinity) - v.reduce((m, x) => Math.min(m, x), Infinity) >= 1;
}

/** Puntos a distancias iguales: d = km acumulados, e = altitud. */
export function resampleProfile(d, e, n) {
  const total = d[d.length - 1];
  if (!(total > 0)) return { d: [...d], e: [...e] };
  const N = n || Math.max(30, Math.min(400, Math.round(total / 0.05))); // ~cada 50 m
  const od = [], oe = [];
  let j = 1;
  for (let k = 0; k < N; k++) {
    const x = (total * k) / (N - 1);
    while (j < d.length - 1 && d[j] < x) j++;
    const f = d[j] > d[j - 1] ? (x - d[j - 1]) / (d[j] - d[j - 1]) : 0;
    od.push(x);
    oe.push(e[j - 1] + Math.max(0, Math.min(1, f)) * (e[j] - e[j - 1]));
  }
  return { d: od, e: oe };
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

/** Filtro de Hampel: sustituye los picos por la mediana de su entorno. */
export function despike(e, half = 6, nSigma = 3, minM = 8) {
  return e.map((v, i) => {
    const w = e.slice(Math.max(0, i - half), i + half + 1);
    const m = median(w);
    const mad = 1.4826 * median(w.map((x) => Math.abs(x - m)));
    return Math.abs(v - m) > Math.max(nSigma * mad, minM) ? m : v;
  });
}

export const medianSmooth = (e, half = 3) => e.map((_, i) => median(e.slice(Math.max(0, i - half), i + half + 1)));

/** Regresión isotónica decreciente (algoritmo PAVA): la serie que nunca sube más cercana a e. */
export function monotoneDown(e) {
  const blocks = []; // { sum, n }
  for (const v of e) {
    blocks.push({ sum: v, n: 1 });
    // Decreciente: la media de cada bloque no puede ser mayor que la del anterior.
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1], a = blocks[blocks.length - 2];
      if (b.sum / b.n <= a.sum / a.n) break;
      a.sum += b.sum; a.n += b.n; blocks.pop();
    }
  }
  const out = [];
  for (const b of blocks) for (let i = 0; i < b.n; i++) out.push(b.sum / b.n);
  return out;
}

/** Media móvil (mantiene la serie monótona y quita los escalones de la regresión isotónica). */
export function movingAverage(e, half) {
  if (half < 1) return [...e];
  const out = [];
  let sum = 0, n = 0;
  for (let i = 0; i < Math.min(e.length, half); i++) { sum += e[i]; n++; }
  for (let i = 0; i < e.length; i++) {
    if (i + half < e.length) { sum += e[i + half]; n++; }
    if (i - half - 1 >= 0) { sum -= e[i - half - 1]; n--; }
    out.push(sum / n);
  }
  return out;
}

/**
 * Perfil limpio de un río a partir de distancias (km acumulados) y altitudes.
 *
 * Primero se decide qué parte del GPX es río:
 *  - ruta circular: o se baja el río y se vuelve subiendo (río = del principio al punto más bajo) o se sube
 *    y se baja el río (río = del punto más alto al final); se elige la parte más larga
 *  - aproximación: el GPX empieza subiendo desde el primer momento → río = del punto más alto al final
 *  - si no, todo es río.
 * En la parte de río, un tramo que sube por encima de lo ya recorrido es un error del GPS (típico en
 * cañones, por los rebotes de la señal): se recorta a ese nivel. Luego se ajusta para que solo baje y
 * se suaviza.
 *
 * Devuelve { d, e, from, to, approach }: el río va de from a to (índices); lo demás es aproximación o vuelta.
 */
export function riverProfile(d, e, { loop = false, river = true } = {}) {
  const r = resampleProfile(d, e);
  const clean = medianSmooth(despike(r.e));
  // Lagos y mar: solo se quitan los picos (el agua no «baja»).
  if (!river) return { d: r.d, e: clean, from: 0, to: clean.length - 1, approach: false };
  const n = clean.length;
  let from = 0, to = n - 1, approach = false;
  let kMin = 0, kMax = 0;
  for (let i = 1; i < n; i++) { if (clean[i] < clean[kMin]) kMin = i; if (clean[i] > clean[kMax]) kMax = i; }
    if (loop) {
    // Dos posibilidades: bajar el río y volver subiendo (río = principio → punto más bajo) o subir y
    // bajar el río (río = punto más alto → final). Se queda la más larga: la vuelta suele ser más corta
    // y más empinada que el río.
    const L = r.d[n - 1];
    const inside = (k) => r.d[k] > 0.05 * L && r.d[k] < 0.95 * L; // un extremo en la punta no separa nada
    const lenA = inside(kMin) ? r.d[kMin] : 0;           // bajar y volver
    const lenB = inside(kMax) ? L - r.d[kMax] : 0;       // subir y bajar
    if (lenB > lenA) { from = kMax; approach = true; } else if (lenA > 0) to = kMin;
  } else {
    // Mayor subida sostenida (suavizado de ~1 km): si arranca al principio del GPX, es una aproximación.
    const wide = medianSmooth(clean, 10);
    let lo = 0, best = { rise: 0, lo: 0, hi: 0 };
    for (let i = 1; i < n; i++) {
      if (wide[i] < wide[lo]) lo = i;
      if (wide[i] - wide[lo] > best.rise) best = { rise: wide[i] - wide[lo], lo, hi: i };
    }
    if (best.rise >= 100 && r.d[best.lo] <= 0.1 * r.d[n - 1] && kMax < n - 2 && clean[kMax] - clean[n - 1] >= 100) { from = kMax; approach = true; }
  }
  if (to - from < 2) { from = 0; to = n - 1; approach = false; }
  // Parte de río: recorta lo que sube por encima de lo ya recorrido (+10 m de margen), ajuste que solo
  // baja y media móvil de ~1 km (o una décima parte del río si es corto).
  const seg = clean.slice(from, to + 1);
  let floor = seg[0];
  const clipped = seg.map((v) => { const c = Math.min(v, floor + 10); floor = Math.min(floor, c); return c; });
  const step = r.d[1] - r.d[0] || 0.05;
  const half = Math.max(1, Math.round(Math.min(0.5, (r.d[to] - r.d[from]) / 20) / step));
  const iso = monotoneDown(clipped);
  const fit = movingAverage(iso, half);
  fit[0] = iso[0]; fit[fit.length - 1] = iso[iso.length - 1]; // los extremos no se mueven
  return { d: r.d, e: clean.slice(0, from).concat(fit, clean.slice(to + 1)), from, to, approach };
}

/**
 * Pendiente máxima (m/km) en una ventana de 1 km (o un cuarto del tramo si es corto) sobre una serie
 * ya limpia. d en km desde el embarque.
 */
export function topGradient(d, e, km) {
  if (!km || e.length < 5) return null;
  const win = Math.min(1, km / 4);
  let best = null;
  for (let i = 0, j = 0; i < d.length; i++) {
    while (j < d.length && d[j] - d[i] < win) j++;
    if (j >= d.length) break;
    const g = (e[i] - e[j]) / (d[j] - d[i]);
    if (!best || g > best.g) best = { g, from: d[i], win: d[j] - d[i] };
  }
  return best && best.g > 0 ? best : null;
}

/** Desnivel, pendiente media y máxima de la parte de río de un perfil de riverProfile(). */
export function profileStats(pr) {
  const km = pr.d[pr.to] - pr.d[pr.from];
  if (!(km > 0)) return null;
  const drop = pr.e[pr.from] - pr.e[pr.to];
  const d = pr.d.slice(pr.from, pr.to + 1).map((x) => x - pr.d[pr.from]);
  const top = topGradient(d, pr.e.slice(pr.from, pr.to + 1), km);
  return { km, drop, grad: drop / km, top: top ? top.g : null, topFrom: top ? top.from : null, topWin: top ? top.win : null };
}

/** Clase del tramo para comparar pendientes: II-III → 2, III(4) → 3, IV → 4… (null si no hay). */
export const gradeBucket = (gmin, gmax) => (gmin ? Math.floor((gmin + (gmax || gmin)) / 2) : null);
