// Descensos aportados (desde la ficha de un tramo, /mi/ o /proponer/): validación de lo que llega del formulario.
import { dayFlow, compareFlow } from './flow-day.js';

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanText = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
export const nameKey = (s) => clean(s, 200).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const CRAFT = ['packraft', 'kayak', 'raft', 'canoe', 'other'];

export async function ensureDescents(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS descents (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL, date TEXT NOT NULL, companions TEXT NOT NULL, albums TEXT NOT NULL, status TEXT NOT NULL, created TEXT NOT NULL, updated TEXT, ip TEXT, cid TEXT)').run();
  try { await db.prepare('ALTER TABLE descents ADD COLUMN data TEXT').run(); } catch { /* ya existe */ }
}

/** Día (2026-05-03), mes (2026-05), año (2026) o '' si no se recuerda. null = no válida. */
function readDate(v, unknown, today) {
  const date = String(v || '').trim();
  if (!date) return unknown ? { date: '' } : { error: 'Indica la fecha del descenso o marca que no la recuerdas.' };
  const m = date.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  const t = m ? Date.parse(`${m[1]}-${m[2] || '01'}-${m[3] || '01'}T00:00:00Z`) : NaN;
  if (Number.isNaN(t) || !new Date(t).toISOString().startsWith(date) || date < '1950') return { error: 'La fecha no es válida.' };
  // Margen de 14 h: en otros husos horarios ya puede ser mañana.
  if (t > today + 14 * 3600e3) return { error: 'La fecha no puede ser futura.' };
  return { date };
}

/**
 * → { date, companions, albums, extra: { time?, feel?, flow?, notes?, portage?, portages?, hazards?, minutes?, craft? } } o { error }.
 * Compañeros: lista o texto separado por comas. Álbumes: enlaces a fotos y vídeos.
 * flow: { station } (del histórico) o { on: 'q' | 'h', v } en m³/s o metros (lo escribe la persona).
 */
export function normalizeDescent(b, today = Date.now()) {
  const { date, error } = readDate(b.date, b.unknown === true, today);
  if (error) return { error };
  const seen = new Set();
  const names = Array.isArray(b.companions) ? b.companions.slice(0, 60) : String(b.companions || '').slice(0, 2000).split(/[,;\n]/);
  const companions = names.map((x) => clean(x, 60)).filter((x) => x && !seen.has(nameKey(x)) && seen.add(nameKey(x))).slice(0, 30);
  const albums = [];
  for (const raw of String(b.albums || '').slice(0, 5000).split(/[\s,]+/).filter(Boolean)) {
    let u;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`); } catch { u = null; }
    if (!u || u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.') || u.href.length > 600) return { error: 'Algún enlace de fotos o vídeos no es válido: tiene que empezar por https://' };
    if (!albums.includes(u.href)) albums.push(u.href);
  }
  if (albums.length > 8) return { error: 'Como mucho 8 enlaces de fotos o vídeos por descenso.' };
  const extra = {};
  if (date.length === 10 && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time || '')) extra.time = b.time;
  if (['low', 'ok', 'high'].includes(b.feel)) extra.feel = b.feel;
  const notes = cleanText(b.notes, 1500);
  if (notes) extra.notes = notes;
  // Porteos: 'no' o 'yes' (y cuántos); sin respuesta no se guarda nada: vacío no es «no hubo».
  if (['no', 'yes'].includes(b.portage)) {
    extra.portage = b.portage;
    const n = Number(b.portages);
    if (b.portage === 'yes' && Number.isInteger(n) && n > 0 && n <= 50) extra.portages = n;
  }
  const hazards = cleanText(b.hazards, 600);
  if (hazards) extra.hazards = hazards;
  const min = Math.round(Number(b.minutes));
  if (min > 0 && min <= 60 * 24 * 60) extra.minutes = min;
  const craft = CRAFT.filter((x) => Array.isArray(b.craft) && b.craft.includes(x));
  if (craft.length) extra.craft = craft;
  const f = b.flow;
  if (f && typeof f === 'object') {
    if (typeof f.station === 'string' && f.station) {
      if (date.length === 10) extra.flow = { station: f.station.slice(0, 100), on: f.on === 'h' ? 'h' : 'q' };
    } else if (f.v != null && f.v !== '') {
      const v = Number(f.v), on = f.on === 'h' ? 'h' : 'q';
      if (!Number.isFinite(v) || (on === 'q' ? v <= 0 || v > 50000 : v < -10 || v > 100)) return { error: 'El caudal no es válido: escribe solo el número.' };
      extra.flow = { on, v: Math.round(v * 1000) / 1000 };
    }
  }
  return { date, companions, albums, extra };
}

/** Corrige los textos de un descenso ya enviado (obstáculos y notas) sin tocar lo demás. Vacío = sin dato. */
export function withTexts(extra, b) {
  const out = { ...extra };
  for (const [k, max] of [['hazards', 600], ['notes', 1500]]) {
    if (!(k in b)) continue;
    const v = cleanText(b[k], max);
    if (v) out[k] = v; else delete out[k];
  }
  return out;
}

/** Pone el valor del histórico (nunca el que diga el navegador) o compara con él el que escribe la persona. */
export async function resolveFlow(d, ctx) {
  const f = d.extra.flow;
  if (!f || d.date.length !== 10) return d;
  const { readings } = await dayFlow({ ...ctx, day: d.date, time: d.extra.time }).catch(() => ({ readings: [] }));
  if (f.station) {
    const r = readings.find((x) => x.key === f.station && x[f.on]);
    if (r) d.extra.flow = { src: 'hist', on: f.on, v: r[f.on].v, min: r[f.on].min, max: r[f.on].max, name: r.name, credit: r.credit, ...(r[f.on].at ? { at: r[f.on].at } : {}), ...(r.reference ? { reference: true } : {}) };
    else delete d.extra.flow;
  } else {
    const check = compareFlow(f, readings);
    d.extra.flow = { src: 'own', ...f, ...(check ? { check } : {}) };
  }
  return d;
}
