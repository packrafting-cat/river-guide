// Vídeo vertical del Wrapped, hecho en el propio dispositivo: MP4 (H.264) con WebCodecs y, si el navegador no puede, lo que grabe MediaRecorder.
// La música, si se quiere, la compone wrapped-musica.js.
import { W, H, draw } from '/js/wrapped-lienzo.js';
import { RATE, compose } from '/js/wrapped-musica.js';

const FPS = 30, HOLD = 3.4, PUSH = 0.4, END = 0.8;
export { HOLD };
export const seconds = (n) => Math.round(n * HOLD + END);
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ease = (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);

/** Pinta el instante «sec» del vídeo: cada lámina entra empujando a la anterior y sus cifras crecen. */
export function frame(cv, tmp, scenes, sec) {
  const i = Math.min(scenes.length - 1, Math.floor(sec / HOLD)), into = sec - i * HOLD, at = (k, s) => ({ ...scenes[k], t: Math.min(1, Math.max(0, s / HOLD)), flow: sec * 0.35 });
  draw(cv, at(i, into));
  if (!i || into >= PUSH) return;
  const x = cv.getContext('2d'), dx = ease(into / PUSH) * cv.width; x.setTransform(1, 0, 0, 1, 0, 0);
  tmp.getContext('2d').drawImage(cv, 0, 0); draw(cv, at(i - 1, HOLD)); x.setTransform(1, 0, 0, 1, 0, 0);
  const g = cv.getContext('2d'); g.drawImage(cv, -dx, 0); g.drawImage(tmp, cv.width - dx, 0);
}

async function config() {
  if (!('VideoEncoder' in window)) return null;
  for (const [w, h, bitrate] of [[W, H, 9e6], [720, 1280, 5e6]]) for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    const c = { codec, width: w, height: h, bitrate, framerate: FPS, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch { /* el siguiente */ }
  }
  return null;
}
const MP4_AAC = 'video/mp4;codecs=avc1.42E01E,mp4a.40.2';
/** Instagram pide AAC. Si el navegador no lo codifica por su cuenta, puede que sí al grabar (Safari). Opus, el último recurso. */
async function audioConfig() {
  if (!('AudioEncoder' in window)) return null;
  for (const [codec, name] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) { const c = { codec, sampleRate: RATE, numberOfChannels: 2, bitrate: 160000 }; try { if ((await AudioEncoder.isConfigSupported(c)).supported) return { c, name }; } catch { /* el siguiente */ } }
  return null;
}
const recordsAac = () => 'MediaRecorder' in window && MediaRecorder.isTypeSupported(MP4_AAC);
async function addSound(muxer, buf, c) {
  let bad = null; const enc = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: (e) => { bad = e; } }); enc.configure(c);
  const l = buf.getChannelData(0), r = buf.getChannelData(1), step = RATE / 10;
  for (let i = 0; i < l.length && !bad; i += step) { const n = Math.min(step, l.length - i), data = new Float32Array(n * 2); data.set(l.subarray(i, i + n)); data.set(r.subarray(i, i + n), n); const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i * 1e6 / RATE), data }); enc.encode(a); a.close(); }
  if (!bad) await enc.flush(); if (enc.state !== 'closed') enc.close(); if (bad) throw bad;
}
export const canRecord = () => 'VideoEncoder' in window || ('MediaRecorder' in window && 'captureStream' in HTMLCanvasElement.prototype);

/** → Blob de vídeo. `progress` recibe de 0 a 1; `signal` lo cancela. */
/** → { blob, sound }: `sound` es 'aac', 'opus', 'otro' o '' (sin audio). `ctx`: AudioContext abierto con el toque, por si hay que grabar. */
export async function makeVideo(scenes, { progress = () => {}, signal, music = 'no', ctx = null } = {}) {
  const total = Math.round((scenes.length * HOLD + END) * FPS), song = music === 'no' ? null : await compose(scenes[0].w, music, total / FPS, HOLD), au = song && await audioConfig();
  const c = song && au?.name !== 'aac' && ctx && (recordsAac() || !au) ? null : await config();
  const stop = () => { if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError'); };
  if (c) {
    const { Muxer, ArrayBufferTarget } = await import('/vendor/mp4-muxer/mp4-muxer.mjs');
    const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: c.width, height: c.height, frameRate: FPS }, ...(au ? { audio: { codec: au.name, numberOfChannels: 2, sampleRate: RATE } } : {}), fastStart: 'in-memory' });
    let bad = null; const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { bad = e; } }); enc.configure(c);
    const cv = canvas(c.width, c.height), tmp = canvas(c.width, c.height);
    try {
      if (au) await addSound(muxer, song, au.c);
      for (let n = 0; n < total; n++) {
        stop(); if (bad) throw bad;
        frame(cv, tmp, scenes, n / FPS);
        const f = new VideoFrame(cv, { timestamp: Math.round(n * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(f, { keyFrame: n % (FPS * 2) === 0 }); f.close();
        if (n % 3 === 0) { progress(n / total); await new Promise((ok) => { setTimeout(ok); }); }
        while (enc.encodeQueueSize > 6 && !bad) await new Promise((ok) => { setTimeout(ok, 8); });
      }
      await enc.flush(); if (bad) throw bad; muxer.finalize();
    } finally { if (enc.state !== 'closed') enc.close(); cv.width = 0; tmp.width = 0; }
    return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), sound: au?.name || '' };
  }
  const type = [...(song ? [MP4_AAC] : []), 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('sin vídeo');
  const cv = canvas(720, 1280), tmp = canvas(720, 1280), parts = []; frame(cv, tmp, scenes, 0);
  const stream = cv.captureStream(FPS); let src = null;
  if (song && ctx) { const dest = ctx.createMediaStreamDestination(); src = ctx.createBufferSource(); src.buffer = song; src.connect(dest); stream.addTrack(dest.stream.getAudioTracks()[0]); }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5e6 }); rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const done = new Promise((ok, no) => { rec.onstop = ok; rec.onerror = (e) => no(e.error || new Error('grabación')); }); rec.start(1000);
  src?.start(); const t0 = performance.now(), len = total / FPS;
  try { for (let s = 0; s < len; s = (performance.now() - t0) / 1000) { stop(); frame(cv, tmp, scenes, s); progress(s / len); await new Promise((ok) => { requestAnimationFrame(ok); }); } } finally { if (rec.state !== 'inactive') rec.stop(); stream.getTracks().forEach((t) => t.stop()); }
  await done; return { blob: new Blob(parts, { type: type.split(';')[0] }), sound: !src ? '' : type === MP4_AAC ? 'aac' : 'otro' };
}
