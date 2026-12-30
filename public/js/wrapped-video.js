// Vídeo vertical del Wrapped, hecho en el propio dispositivo: MP4 (H.264) con WebCodecs y, si el navegador no puede, lo que grabe MediaRecorder.
// La música, si se quiere, la compone wrapped-musica.js.
import { W, H, draw } from '/js/wrapped-lienzo.js';
import { RATE, compose, toBuffer } from '/js/wrapped-musica.js';

const FPS = 30, PUSH = 0.4, END = 0.8;
/** Ritmo del vídeo. hold: segundos por lámina (el mapa, el doble: span). beats: pulsos de música por lámina, para que los cambios caigan siempre en compás. */
export const PACES = { tranquilo: { name: 'Más tranquilo', hold: 4.8, beats: 8 }, normal: { name: 'Normal', hold: 3.4, beats: 8 }, rapido: { name: 'Más rápido', hold: 2.2, beats: 4 } };
const paceOf = (k) => PACES[k] || PACES.normal;
/** Lo que duran 8 pulsos: es lo que pide compose(). */
export const bars = (pace) => paceOf(pace).hold * 8 / paceOf(pace).beats;
const units = (list) => list.reduce((a, s) => a + (s.span || 1), 0);
export const seconds = (list, pace) => Math.round(units(list) * paceOf(pace).hold + END);
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ease = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);

/** Pinta el instante «sec» del vídeo: cada lámina entra empujando a la anterior y sus cifras crecen. */
export function frame(cv, tmp, scenes, sec, pace) {
  const { hold } = paceOf(pace);
  let i = 0, start = 0; while (i < scenes.length - 1 && sec >= start + (scenes[i].span || 1) * hold) { start += (scenes[i].span || 1) * hold; i++; }
  const into = sec - start, at = (k, s) => ({ ...scenes[k], t: Math.min(1, Math.max(0, s / hold / (scenes[k].span || 1))), flow: sec * 0.35 });
  const paint = (c, s) => (s.paint || draw)(c, s); // cada escena puede traer su propio dibujo (compartir-lienzo.js)
  paint(cv, at(i, into));
  if (!i || into >= PUSH) return;
  const x = cv.getContext('2d'), dx = ease(into / PUSH) * cv.width; x.setTransform(1, 0, 0, 1, 0, 0);
  tmp.getContext('2d').drawImage(cv, 0, 0); paint(cv, at(i - 1, 99)); x.setTransform(1, 0, 0, 1, 0, 0);
  const g = cv.getContext('2d'); g.drawImage(cv, -dx, 0); g.drawImage(tmp, cv.width - dx, 0);
}

const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
/** Nada puede quedarse esperando para siempre: pasado el plazo, se sigue por otro camino. */
export const within = (p, ms, what) => Promise.race([p, wait(ms).then(() => { throw new Error(`tarda demasiado: ${what}`); })]);

/** Maneras de codificar, de mejor a peor. Hay móviles que dicen que pueden y luego se paran: por eso se prueban en orden. */
async function configs(secs) {
  const out = []; if (!('VideoEncoder' in window)) return out;
  for (const [w, h, bitrate, codecs] of [[W, H, 7e6, ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']], [720, 1280, 4e6, ['avc1.64001f', 'avc1.4d001f', 'avc1.42e01f']]]) for (const codec of codecs) {
    // Los móviles no dejan compartir más de 50 MB de una vez: los vídeos largos van algo más comprimidos.
    const c = { codec, width: w, height: h, bitrate: Math.round(Math.min(bitrate, 38e6 * 8 / secs)), framerate: FPS, latencyMode: 'realtime', avc: { format: 'avc' } };
    try { if ((await within(VideoEncoder.isConfigSupported(c), 3000, 'codec')).supported) { out.push(c); break; } } catch { /* el siguiente */ }
  }
  return out;
}
const MP4_AAC = 'video/mp4;codecs=avc1.42E01E,mp4a.40.2';
/** Instagram pide AAC. Si el navegador no lo codifica por su cuenta, puede que sí al grabar (Safari). Opus, el último recurso. */
async function audioConfig() {
  if (!('AudioEncoder' in window)) return null;
  for (const [codec, name] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) { const c = { codec, sampleRate: RATE, numberOfChannels: 2, bitrate: 160000 }; try { if ((await within(AudioEncoder.isConfigSupported(c), 3000, 'audio')).supported) return { c, name }; } catch { /* el siguiente */ } }
  return null;
}
const recordsAac = () => 'MediaRecorder' in window && MediaRecorder.isTypeSupported(MP4_AAC);
/** El sonido, codificado aparte antes de dibujar nada: si falla, el vídeo sale sin audio en vez de no salir. */
async function encodeSound(song, c) {
  const out = []; let bad = null; const enc = new AudioEncoder({ output: (chunk, meta) => out.push([chunk, meta]), error: (e) => { bad = e; } }); enc.configure(c); const { l, r } = song, step = RATE / 5;
  for (let i = 0; i < l.length && !bad; i += step) { const n = Math.min(step, l.length - i), data = new Float32Array(n * 2); data.set(l.subarray(i, i + n)); data.set(r.subarray(i, i + n), n); const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / RATE), data }); enc.encode(a); a.close(); }
  if (!bad) await enc.flush(); if (enc.state !== 'closed') enc.close(); if (bad) throw bad; return out;
}
export const canRecord = () => 'VideoEncoder' in window || ('MediaRecorder' in window && 'captureStream' in HTMLCanvasElement.prototype);

/** → Blob de vídeo. `progress` recibe de 0 a 1; `signal` lo cancela. */
/** → { blob, sound }: `sound` es 'aac', 'opus', 'otro' o '' (sin audio). `ctx`: AudioContext abierto con el toque, por si hay que grabar.
 *  progress({ step: 'musica' | 'dibujo' | 'final', p, i, cv }): p de 0 a 1; i, la lámina por la que va; cv, lo que se está dibujando. */
export async function makeVideo(scenes, { progress = () => {}, signal, music = 'no', pace = 'normal', ctx = null } = {}) {
  const { hold } = paceOf(pace);
  const total = Math.round((units(scenes) * hold + END) * FPS), stop = () => { if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError'); };
  const slideAt = (sec) => { let i = 0, t = 0; while (i < scenes.length - 1 && sec >= t + (scenes[i].span || 1) * hold) t += (scenes[i++].span || 1) * hold; return i; };
  let song = null, au = null, sound = null;
  if (music !== 'no') { progress({ step: 'musica', p: 0 }); await wait(30); song = compose(scenes[0].w, music, total / FPS, bars(pace)); au = await audioConfig(); }
  stop();
  const list = song && au?.name !== 'aac' && ctx && (recordsAac() || !au) ? [] : await configs(total / FPS);
  if (song && au && list.length) try { sound = await within(encodeSound(song, au.c), 20000, 'sonido'); } catch (e) { console.warn('Wrapped, audio:', e.message); }
  const { Muxer, ArrayBufferTarget } = list.length ? await import('/vendor/mp4-muxer/mp4-muxer.mjs') : {};
  for (const c of list) try {
    const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: c.width, height: c.height, frameRate: FPS }, ...(sound ? { audio: { codec: au.name, numberOfChannels: 2, sampleRate: RATE } } : {}), fastStart: 'in-memory' });
    let bad = null, got = 0; const enc = new VideoEncoder({ output: (chunk, meta) => { got++; muxer.addVideoChunk(chunk, meta); }, error: (e) => { bad = e; } }); enc.configure(c);
    const cv = canvas(c.width, c.height), tmp = canvas(c.width, c.height);
    try {
      sound?.forEach(([chunk, meta]) => muxer.addAudioChunk(chunk, meta));
      let last = 0;
      for (let n = 0; n < total; n++) {
        stop(); if (bad) throw bad;
        frame(cv, tmp, scenes, n / FPS, pace);
        const f = new VideoFrame(cv, { timestamp: Math.round(n * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(f, { keyFrame: n % (FPS * 2) === 0 }); f.close();
        const now = performance.now(); if (now - last > 90) { last = now; progress({ step: 'dibujo', p: n / total, i: slideAt(n / FPS), cv }); await wait(0); }
        for (let t0 = performance.now(), g0 = got; enc.encodeQueueSize > 8 && !bad;) { await wait(4); if (got > g0) { g0 = got; t0 = performance.now(); } else if (performance.now() - t0 > 9000) throw new Error('el codificador se ha parado'); stop(); }
      }
      progress({ step: 'final', p: 1, i: scenes.length - 1, cv }); await within(enc.flush(), 30000, 'final'); if (bad) throw bad; muxer.finalize();
    } finally { if (enc.state !== 'closed') enc.close(); cv.width = 0; tmp.width = 0; }
    return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), sound: sound ? au.name : '' };
  } catch (e) { if (e.name === 'AbortError') throw e; console.warn(`Wrapped, vídeo ${c.width}×${c.height}:`, e.message); } // se prueba con la siguiente
  // Último recurso: grabar el lienzo mientras se reproduce. Tarda lo que dura.
  const type = 'MediaRecorder' in window && [...(song ? [MP4_AAC] : []), 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('sin vídeo');
  const cv = canvas(720, 1280), tmp = canvas(720, 1280), parts = []; frame(cv, tmp, scenes, 0, pace);
  const stream = cv.captureStream(FPS); let src = null;
  if (song && ctx) { if (ctx.state !== 'running') await within(ctx.resume(), 2000, 'audio').catch(() => {}); const dest = ctx.createMediaStreamDestination(); src = ctx.createBufferSource(); src.buffer = toBuffer(ctx, song); src.connect(dest); stream.addTrack(dest.stream.getAudioTracks()[0]); }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5e6 }); rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const done = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = (e) => no(e.error || new Error('grabación')); }); rec.start(1000);
  src?.start(); const t0 = performance.now(), len = total / FPS; let last = 0;
  try { for (let s = 0; s < len; s = (performance.now() - t0) / 1000) { stop(); frame(cv, tmp, scenes, s, pace); if (s - last > 0.1) { last = s; progress({ step: 'dibujo', p: s / len, i: slideAt(s), cv }); } await new Promise((ok) => { requestAnimationFrame(ok); }); } } finally { if (rec.state !== 'inactive') rec.stop(); stream.getTracks().forEach((t) => t.stop()); }
  await within(done, 15000, 'final'); return { blob: new Blob(parts, { type: type.split(';')[0] }), sound: !src ? '' : type === MP4_AAC ? 'aac' : 'otro' };
}
