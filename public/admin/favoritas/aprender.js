// Aprender del criterio de quien elige: con las fotos con nivel y las descartadas, cuánto se parece una foto nueva a las que gustan.
// Una regresión logística sobre los rasgos que da vision.js. Sin DOM: lo prueba scripts/favoritas-aprender.test.mjs.

/** Con cuántas se empieza, cuántas de cada clase como poco y cada cuántas nuevas se vuelve a aprender. */
export const HACEN_FALTA = 200, DE_CADA = 40, REPASO = 20;
/** Por debajo de este acierto no se propone nada: 0,5 es echarlo a suertes. */
export const ACIERTO = 0.65;

/** Lo que enseña: con nivel, sí; descartada, no. Descartada por un defecto no cuenta: la escena podía gustar. Estar en un calendario no cuenta: muchas candidatas se cargaron de golpe. */
export const ejemplos = (marcas) => marcas.filter((m) => m.nivel > 0 || (m.nivel < 0 && !m.defecto));
/** { si, no, n, faltan, texto } */
export function progreso(marcas) {
  const l = ejemplos(marcas), si = l.filter((m) => m.nivel > 0).length, no = l.length - si, a = Math.max(0, DE_CADA - si), b = Math.max(0, DE_CADA - no), faltan = Math.max(HACEN_FALTA - l.length, a + b, 0);
  const pide = [a && `${a} elegida${a > 1 ? 's' : ''}`, b && `${b} descartada${b > 1 ? 's' : ''}`].filter(Boolean).join(' y ');
  return { si, no, n: l.length, faltan, texto: faltan ? `Para aprender de tu criterio ${faltan === 1 ? 'falta 1 foto' : `faltan ${faltan} fotos`}${pide ? `; entre ellas, al menos ${pide}` : ''}.` : '' };
}

/** Rasgos de una foto → vector: lo que se ve, con longitud 1, más la forma y la nitidez. */
export function vector(rasgos, f, medida) {
  const n = rasgos.length, v = new Float32Array(n + 3); let s = 0;
  for (let i = 0; i < n; i++) s += rasgos[i] ** 2;
  s = Math.sqrt(s) || 1; for (let i = 0; i < n; i++) v[i] = rasgos[i] / s;
  v[n] = Math.max(-1, Math.min(1, Math.log(f.w / f.h))) * 0.1; v[n + 1] = ((medida?.b ?? 0.35) - 0.35) * 0.3; v[n + 2] = medida?.a === 'oscura' ? 0.1 : 0;
  return v;
}
const punto = (w, x) => { let s = 0; for (let i = 0; i < x.length; i++) s += w[i] * x[i]; return s; }, sigma = (z) => 1 / (1 + Math.exp(-z));
/** x: vectores · y: 1 o 0. Las dos clases pesan lo mismo, haya las que haya. */
export function ajustar(x, y, { vueltas = 250, freno = 0.003, paso = 6 } = {}) {
  const d = x[0].length, n = x.length, si = y.reduce((a, b) => a + b, 0), media = new Float32Array(d), w = new Float32Array(d), m = new Float32Array(d); let b = 0, mb = 0;
  for (const v of x) for (let i = 0; i < d; i++) media[i] += v[i] / n;
  const c = x.map((v) => v.map((q, i) => q - media[i])), peso = y.map((q) => (q ? 0.5 / si : 0.5 / (n - si)));
  for (let k = 0; k < vueltas; k++) {
    const g = new Float32Array(d); let gb = 0;
    for (let j = 0; j < n; j++) { const e = (sigma(punto(w, c[j]) + b) - y[j]) * peso[j]; gb += e; for (let i = 0; i < d; i++) g[i] += e * c[j][i]; }
    for (let i = 0; i < d; i++) { m[i] = 0.9 * m[i] + g[i] + freno * w[i]; w[i] -= paso * m[i]; }
    mb = 0.9 * mb + gb; b -= mb;
  }
  return { w, b: b - punto(w, media) };
}
/** De 0 a 1: cuánto se parece a las que gustan. */
export const puntuar = (m, v) => sigma(punto(m.w, v) + m.b);
/** De cada pareja de una elegida y una descartada, en cuántas puntúa más la elegida (AUC). */
export function acierto(p, y) {
  let bien = 0, n = 0;
  for (let i = 0; i < p.length; i++) if (y[i]) for (let j = 0; j < p.length; j++) if (!y[j]) { n++; bien += p[i] > p[j] ? 1 : p[i] === p[j] ? 0.5 : 0; }
  return n ? bien / n : 0.5;
}
/**
 * l: [{ v, si, dia }] → { w, b, umbral, acierto, n }. El acierto se mide con fotos que no ha visto: se aprende con cuatro quintas partes de los días
 * y se prueba con el resto (por días enteros, porque las de un mismo día se parecen). umbral: lo que puntúa la mitad de las elegidas.
 */
export async function aprender(l, respiro = async () => {}) {
  const x = l.map((e) => e.v), y = l.map((e) => (e.si ? 1 : 0)), dias = [...new Set(l.map((e) => e.dia))].sort(), por = dias.length >= 5, p = new Float32Array(l.length).fill(-1);
  for (let k = 0; k < 5; k++) {
    const fuera = l.map((e, i) => (por ? dias.indexOf(e.dia) : i) % 5 === k), dentro = l.map((_, i) => i).filter((i) => !fuera[i]), yd = dentro.map((i) => y[i]);
    if (new Set(yd).size < 2) continue;
    const m = ajustar(dentro.map((i) => x[i]), yd); l.forEach((_, i) => { if (fuera[i]) p[i] = puntuar(m, x[i]); });
    await respiro();
  }
  const ok = l.map((_, i) => i).filter((i) => p[i] >= 0), notas = ok.filter((i) => y[i]).map((i) => p[i]).sort((a, b) => a - b);
  return { ...ajustar(x, y), umbral: Math.max(0.5, notas[Math.floor(notas.length / 2)] ?? 1), acierto: acierto(ok.map((i) => p[i]), ok.map((i) => y[i])), n: l.length };
}
export const toca = (m, n) => !m || Math.abs(n - m.n) >= REPASO;
