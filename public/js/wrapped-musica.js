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

/** → AudioBuffer de `len` segundos. `slide`: lo que dura cada lámina; son 8 pulsos, así que los cambios caen en compás. */
export async function compose(w, kind, len, slide) {
  const ac = new OfflineAudioContext(2, Math.ceil(len * RATE), RATE), beat = slide / 8, { root, tune } = score(w), lively = kind === 'ritmo', slides = Math.round((len - 0.8) / slide);
  const out = ac.createGain(), comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3.5; out.connect(comp); comp.connect(ac.destination);
  out.gain.setValueAtTime(0.0001, 0); out.gain.exponentialRampToValueAtTime(0.8, 0.06); out.gain.setValueAtTime(0.8, len - 1.5); out.gain.linearRampToValueAtTime(0, len - 0.03);
  // Eco corto, como entre las paredes de un cañón.
  const echo = ac.createDelay(2), back = ac.createGain(), wet = ac.createGain(), soft = ac.createBiquadFilter(); echo.delayTime.value = beat * 1.5; back.gain.value = 0.36; wet.gain.value = 0.32; soft.type = 'lowpass'; soft.frequency.value = 2600;
  echo.connect(soft); soft.connect(back); back.connect(echo); soft.connect(wet); wet.connect(out);
  const noise = ac.createBuffer(1, RATE * 2, RATE), nd = noise.getChannelData(0); let r = 12345; for (let i = 0; i < nd.length; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; nd[i] = r / 0x3fffffff - 1; }
  const tone = (t, m, dur, { type = 'triangle', vol = 0.2, cut = 0, pan = 0, attack = 0.006, send = 0 }) => {
    if (t >= len) return; const o = ac.createOscillator(), g = ac.createGain(), p = ac.createStereoPanner(); o.type = type; o.frequency.value = hz(m); p.pan.value = pan;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.02, dur));
    let n = o; if (cut) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(200, cut / 4), t + dur); o.connect(f); n = f; }
    n.connect(g); g.connect(p); p.connect(out); if (send) { const s = ac.createGain(); s.gain.value = send; p.connect(s); s.connect(echo); } o.start(t); o.stop(t + dur + 0.05);
  };
  const hiss = (t, dur, { type = 'highpass', freq = 7000, to = freq, vol = 0.1, attack = 0.002, q = 0.7 }) => {
    if (t >= len || t < 0) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(out); s.start(t); s.stop(t + dur + 0.02);
  };
  const kick = (t) => { if (t >= len) return; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.11); g.gain.setValueAtTime(0.75, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.3); };

  const halves = slides * 2, notes = tune.filter((n) => n !== null); let k = 0;
  for (let h = 0; h < halves; h++) {
    const t = h * beat * 4, last = h >= halves - 1, c = last ? CHORDS[0] : CHORDS[h % CHORDS.length], full = h >= 2 && !last;
    for (const [i, n] of c.entries()) tone(t, root - 12 + n + (i ? 0 : 12), beat * 4.6, { type: 'sawtooth', vol: lively ? 0.045 : 0.06, cut: lively ? 1500 : 900, pan: (i - 1) * 0.5, attack: lively ? 0.05 : 0.5, send: 0.2 });
    for (const b of lively && full ? [0, 1.5, 2, 3.5] : [0]) tone(t + b * beat, root - 24 + c[0], beat * (lively && full ? 0.85 : 3.6), { type: 'triangle', vol: 0.34, attack: 0.012 });
    // Arpegio: el agua que corre.
    for (let s = 0; s < 8; s++) tone(t + s * beat / 2, root + [c[0], c[1], c[2], c[1] + 12][(s * (h % 2 ? 3 : 1)) % 4], beat * 0.55, { vol: lively ? 0.075 : 0.06, cut: 3200, pan: s % 2 ? 0.45 : -0.45, send: 0.35 });
    // Melodía: los meses del año, en orden, una y otra vez.
    if (h >= 1) for (const b of lively ? [0, 1.5, 2.5] : [0, 2]) { const n = notes[k++ % notes.length]; tone(t + b * beat, root + 12 + n, beat * (lively ? 1.3 : 2.2), { type: lively ? 'square' : 'sine', vol: lively ? 0.075 : 0.16, cut: lively ? 2400 : 0, attack: 0.012, send: 0.55 }); }
    if (lively && full) for (let b = 0; b < 4; b++) { if (b % 2 === 0 || h % 4 === 3) kick(t + b * beat); if (b === 2) hiss(t + b * beat, 0.17, { type: 'bandpass', freq: 1900, vol: 0.34 }); hiss(t + b * beat, 0.04, { vol: 0.07 }); hiss(t + (b + 0.5) * beat, 0.07, { vol: 0.1 }); }
    if (h % 2 === 0 && h) hiss(t - 0.5, 0.95, { type: 'bandpass', freq: 500, to: 2600, vol: 0.13, attack: 0.5, q: 0.9 }); // una ola en cada cambio de lámina
  }
  if (!lively) hiss(0, len, { type: 'lowpass', freq: 900, to: 700, vol: 0.05, attack: 1.5 }); // río de fondo
  const buf = await ac.startRendering(); let peak = 0;
  for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) if (Math.abs(v) > peak) peak = Math.abs(v);
  if (peak) for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch), g = 1.7 / peak; for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * g) * 0.9; } // más presencia, sin saturar
  return buf;
}
