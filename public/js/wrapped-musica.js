// Música del vídeo del Wrapped: se compone y se sintetiza aquí, nota a nota. Sin muestras, sin canciones de nadie y sin IA: no hay licencias que pedir.
// La melodía sale de los km de cada mes (más km, nota más alta) y el tono, de quien es: cada persona tiene la suya.
export const MUSIC = { ritmo: 'Con ritmo', calma: 'Tranquila', no: 'Sin audio' };
export const RATE = 48000;
const SCALE = [0, 2, 4, 7, 9]; // pentatónica mayor: suena bien con todos los acordes
const CHORDS = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12], [0, 4, 7], [4, 7, 11], [5, 9, 12], [7, 11, 14]];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

/** Partitura sin sonido (la comprueban las pruebas): tono, y una nota por mes con descensos. */
export function score(w) {
  const seed = [...w.person.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), max = Math.max(...w.months, 1);
  return { root: 57 + (seed % 7), tune: w.months.map((v) => { if (!v) return null; const i = Math.round(Math.sqrt(v / max) * 9); return SCALE[i % 5] + 12 * Math.floor(i / 5); }) };
}

/** Un bloque de 8 compases (4 láminas) con su cola, sintetizado a mano: tarda décimas de segundo donde Web Audio tardaba medio minuto. */
function block(w, lively, beat) {
  const { root, tune } = score(w), notes = tune.filter((n) => n !== null), bars = 8, len = Math.round(bars * 4 * beat * RATE), tail = Math.round(3 * RATE), size = len + tail;
  const L = new Float32Array(size), R = new Float32Array(size), E = new Float32Array(size); // E: lo que va al eco
  const tone = (t, m, dur, { type = 'tri', vol = 0.2, cut = 0, pan = 0, attack = 0.006, send = 0 }) => {
    const a = Math.round(t * RATE), n = Math.min(size - a, Math.round(dur * RATE)), f = hz(m) / RATE, at = attack * RATE, drop = Math.exp(Math.log(1e-3) / Math.max(1, n - at)), gl = vol * Math.cos((pan + 1) * Math.PI / 4) * 1.41, gr = vol * Math.sin((pan + 1) * Math.PI / 4) * 1.41;
    let ph = 0, env = 1, y1 = 0, y2 = 0, c = cut ? 1 - Math.exp(-2 * Math.PI * cut / RATE) : 0; const down = cut ? Math.exp(Math.log(0.25) / n) : 1;
    for (let i = 0; i < n; i++) {
      let v = type === 'sin' ? Math.sin(ph * 2 * Math.PI) : type === 'saw' ? 2 * ph - 1 : type === 'sq' ? (ph < 0.5 ? 0.8 : -0.8) : 4 * Math.abs(ph - 0.5) - 1;
      if (cut) { y1 += c * (v - y1); y2 += c * (y1 - y2); v = y2; c *= down; }
      if (i < at) v *= i / at; else { v *= env; env *= drop; }
      L[a + i] += v * gl; R[a + i] += v * gr; if (send) E[a + i] += v * vol * send; ph += f; if (ph >= 1) ph -= 1;
    }
  };
  let r = 12345; const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x3fffffff - 1; };
  const hiss = (t, dur, { lo = 0, hi = 0, to = lo, vol = 0.1, attack = 0.002 }) => { // lo: deja pasar por debajo; hi: por encima
    const a = Math.round(t * RATE), n = Math.min(size - a, Math.round(dur * RATE)), at = attack * RATE, drop = Math.exp(Math.log(1e-3) / Math.max(1, n - at)); let y = 0, z = 0, env = 1;
    for (let i = 0; i < n; i++) { let v = rnd(); if (lo) { y += (1 - Math.exp(-2 * Math.PI * (lo + (to - lo) * i / n) / RATE)) * (v - y); v = y * 1.8; } if (hi) { z += (1 - Math.exp(-2 * Math.PI * hi / RATE)) * (v - z); v -= z; } if (i < at) v *= i / at; else { v *= env; env *= drop; } v *= vol; if (a + i >= 0) { L[a + i] += v; R[a + i] += v; } }
  };
  const kick = (t) => { const a = Math.round(t * RATE), n = Math.min(size - a, Math.round(0.28 * RATE)); let ph = 0; for (let i = 0; i < n; i++) { const q = i / RATE; ph += (46 + 104 * Math.exp(-q * 28)) / RATE; const v = Math.sin(ph * 2 * Math.PI) * 0.75 * Math.exp(-q * 15) * Math.min(1, i / 60); L[a + i] += v; R[a + i] += v; } };
  let k = 0;
  for (let h = 0; h < bars; h++) {
    const t = h * beat * 4, c = CHORDS[h];
    for (const [i, n] of c.entries()) tone(t, root - 12 + n + (i ? 0 : 12), beat * 4.6, { type: 'saw', vol: lively ? 0.06 : 0.085, cut: lively ? 1500 : 900, pan: (i - 1) * 0.5, attack: lively ? 0.05 : 0.5, send: 0.2 });
    for (const b of lively ? [0, 1.5, 2, 3.5] : [0]) tone(t + b * beat, root - 24 + c[0], beat * (lively ? 0.85 : 3.6), { vol: 0.34, attack: 0.012 });
    // Arpegio: el agua que corre.
    for (let s = 0; s < 8; s++) tone(t + s * beat / 2, root + [c[0], c[1], c[2], c[1] + 12][(s * (h % 2 ? 3 : 1)) % 4], beat * 0.55, { vol: lively ? 0.085 : 0.07, cut: 3200, pan: s % 2 ? 0.45 : -0.45, send: 0.35 });
    // Melodía: los meses del año, en orden, una y otra vez.
    for (const b of lively ? [0, 1.5, 2.5] : [0, 2]) { const n = notes[k++ % notes.length]; tone(t + b * beat, root + 12 + n, beat * (lively ? 1.3 : 2.2), { type: lively ? 'sq' : 'sin', vol: lively ? 0.1 : 0.17, cut: lively ? 2600 : 0, attack: 0.012, send: 0.55 }); }
    if (lively) for (let b = 0; b < 4; b++) { if (b % 2 === 0 || h % 4 === 3) kick(t + b * beat); if (b === 2) hiss(t + b * beat, 0.17, { lo: 3800, hi: 900, vol: 0.4 }); hiss(t + b * beat, 0.04, { hi: 7000, vol: 0.09 }); hiss(t + (b + 0.5) * beat, 0.07, { hi: 7000, vol: 0.13 }); }
    if (h % 2 === 1) hiss(t + 4 * beat - 0.5, 0.95, { lo: 500, to: 2600, hi: 300, vol: 0.16, attack: 0.5 }); // una ola en cada cambio de lámina
  }
  // Eco corto, como entre las paredes de un cañón.
  const d = Math.round(beat * 1.5 * RATE); let soft = 0; for (let i = d; i < size; i++) { soft += 0.29 * (E[i - d] - soft); E[i] += soft * 0.36; L[i] += soft * 0.34; R[i] += soft * 0.34; }
  return { L, R, len };
}

/** → { l, r, rate } de `len` segundos. `slide`: lo que duran 8 pulsos (una lámina, o dos con el ritmo rápido), así que los cambios caen en compás. */
export function compose(w, kind, len, slide) {
  const b = block(w, kind === 'ritmo', slide / 8), n = Math.ceil(len * RATE), out = [new Float32Array(n), new Float32Array(n)];
  // El bloque se repite y la cola de cada vuelta suena encima de la siguiente: no se nota la unión.
  for (let at = 0; at < n; at += b.len) for (const [c, src] of [b.L, b.R].entries()) { const o = out[c], m = Math.min(src.length, n - at); for (let i = 0; i < m; i++) o[at + i] += src[i]; }
  let peak = 1e-6; for (const o of out) for (let i = 0; i < n; i++) { const v = Math.abs(o[i]); if (v > peak) peak = v; }
  const g = 1.7 / peak, inn = 0.5 * RATE, end = 1.5 * RATE; for (const o of out) for (let i = 0; i < n; i++) o[i] = Math.tanh(o[i] * g) * 0.9 * Math.min(1, i / inn) * Math.min(1, Math.max(0, (n - 1 - i) / end)); // más presencia, sin saturar
  return { l: out[0], r: out[1], rate: RATE };
}
export function toBuffer(ctx, { l, r, rate }) { const b = ctx.createBuffer(2, l.length, rate); b.copyToChannel(l, 0); b.copyToChannel(r, 1); return b; }
