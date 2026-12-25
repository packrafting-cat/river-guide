// De dónde sale cada dato de una propuesta: lo que ha escrito el autor, lo que se ha rellenado solo y lo que ha cambiado el equipo.
// /proponer/ lo apunta al enviar y /admin/propuestas/ lo enseña, con los avisos de lo que conviene mirar. Sin DOM: scripts/origen-campos.test.mjs.

import { durationText } from './gpx-stats.js';

/** Clave → [icono, qué significa]. En este orden se enseñan. */
export const ORIGIN = {
  autor: ['✍️', 'Lo ha escrito el autor'],
  gpx: ['📍', 'Calculado del GPX'],
  mapa: ['🗺️', 'Puesto solo con los nombres del mapa (OpenStreetMap)'],
  guia: ['📚', 'Copiado de otra guía'],
  ia: ['✨', 'Rellenado por la IA'],
  defecto: ['⚙️', 'Valor por defecto: nadie lo ha elegido'],
  equipo: ['🛠️', 'Cambiado por el equipo'],
  duda: ['❔', 'Sin apuntar: del autor o puesto solo'],
};
/** Lo que puede decir el navegador de quien propone; «equipo» y «duda» los pone la guía. */
export const SENT = ['autor', 'gpx', 'mapa', 'guia', 'ia', 'defecto'];
/** Campos que no son un dato de la ficha. */
const SKIP = new Set(['pointsFrom', 'sources', 'descent', 'days', 'privateNotes', 'story', 'flowSource']);
const PLACES = ['country', 'region', 'area', 'putIn', 'takeOut', 'section'];

const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const plain = (v) => norm(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return String(v ?? '').trim() && Number.isFinite(n) ? n : null; };
const text = (n, d = 1) => n.toLocaleString('es-ES', { maximumFractionDigits: d });
const point = (f, k) => { const a = num(f[`${k}Lat`]), b = num(f[`${k}Lon`]); return a == null || b == null ? null : [a, b]; };
function metres(a, b) {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos(((a[0] + b[0]) / 2) * r), y = (b[0] - a[0]) * r;
  return Math.hypot(x, y) * 6371000;
}

/** auto: { campo: { v, s } }, lo que se ha rellenado solo. Si el autor lo ha cambiado después, es suyo. */
export function originOf(fields, auto = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if (SKIP.has(k) || k.startsWith('_') || !norm(v)) continue;
    out[k] = auto[k] && norm(auto[k].v) === norm(v) ? auto[k].s : 'autor';
  }
  return out;
}

/** Propuestas anteriores a que se apuntara (25/12/2026): se deduce comparando con el GPX, y lo que no se puede saber se dice. */
export function inferOrigin({ fields = {}, stats = null, ai = false }) {
  const out = {}, s = stats || {}, same = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-5;
  const located = !!(s.start || (fields.startLat && fields.endLat));
  for (const [k, v] of Object.entries(fields)) {
    if (SKIP.has(k) || k.startsWith('_') || !norm(v)) continue;
    const at = { startLat: s.start?.[0], startLon: s.start?.[1], endLat: s.end?.[0], endLon: s.end?.[1] }[k];
    if (same(num(v), at)) out[k] = 'gpx';
    else if (k === 'km' && s.km != null && num(v) === s.km) out[k] = 'gpx';
    else if (k === 'date' && s.dateStart && v === s.dateStart) out[k] = 'gpx';
    else if (k === 'loop' && s.loop && v === 's') out[k] = 'gpx';
    else if (k === 'duration' && s.movingHours && [durationText(s.movingHours), `${Math.max(1, Math.round(s.movingHours))} h`].includes(v)) out[k] = 'gpx';
    else if (k === 'water' && v === 'river') out[k] = 'duda';
    else if ((k === 'river' || PLACES.includes(k)) && located) out[k] = 'duda';
    else if (ai && !['ratingWW', 'ratingScenery'].includes(k)) out[k] = 'duda';
    else out[k] = 'autor';
  }
  return out;
}

/** Lo apuntado al enviar y, donde falte, lo deducido. p: propuesta de la API (origin, fields, stats, ai). */
export function originView(p) {
  const guess = inferOrigin(p), known = p.origin || {}, out = {};
  for (const k of Object.keys(guess)) out[k] = ORIGIN[known[k]] ? known[k] : guess[k];
  return out;
}

/** «s»/«n» solo se escriben así en la hoja. */
export const shown = (k, v) => (k === 'loop' ? { s: 'sí', n: 'no' }[v] || v : v);
/** El recorrido es circular: lo dice la ficha («s»/«n») o, si no dice nada, el GPX. */
export const isLoop = (f = {}, stats = null) => (f.loop === 's' || (f.loop !== 'n' && !!stats?.loop));

/**
 * Lo que conviene mirar antes de aprobar una ruta nueva → [{ level: 'warn' | 'info', text }].
 * «warn» es algo que falta o no cuadra; «info», algo que la guía ha supuesto.
 */
export function alertsOf({ fields: f = {}, stats: s = null, gpx = null }) {
  const out = [], warn = (t) => out.push({ level: 'warn', text: t }), info = (t) => out.push({ level: 'info', text: t });
  const flat = f.water === 'lake' || f.water === 'sea', loop = isLoop(f, s), a = point(f, 'start'), b = point(f, 'end');
  if (loop) {
    const gap = s?.loop && s.start && s.end ? ` El GPX empieza y acaba a ${Math.round(metres(s.start, s.end))} m.` : '';
    if (flat) info(`Ruta circular por el agua.${gap} No hace falta lanzadera.`);
    else {
      info(`Ruta circular.${gap} La distancia incluye la vuelta; en la ficha, la guía separa el río de la parte en tierra.`);
      if (!f.transport) warn('Es circular, pero no dice cómo se vuelve (a pie, en bici…). Si no se indica, la guía supone que a pie.');
    }
  } else if (s?.loop) warn('El GPX empieza y acaba en el mismo sitio, pero la ficha dice que no es circular.');
  if (!f.section) warn('Falta el nombre del tramo: es el título y la dirección de la ficha.');
  if (f.putIn && plain(f.putIn) === plain(f.takeOut)) warn(`Embarque y desembarque se llaman igual («${f.putIn}»): suele ser el municipio. Mejor el nombre del sitio.`);
  const km = num(f.km);
  if (km && s?.km && Math.abs(km - s.km) > Math.max(0.5, s.km * 0.1)) warn(`La ficha dice ${text(km)} km y el GPX mide ${text(s.km)} km.`);
  for (const [p, q, name] of [[a, s?.start, 'embarque'], [b, s?.end, 'desembarque']]) {
    if (p && q && metres(p, q) > 300) warn(`El ${name} está a ${text(metres(p, q) / 1000)} km del ${name === 'embarque' ? 'principio' : 'final'} del GPX.`);
  }
  if (f.date && s?.dateStart && f.date !== s.dateStart) warn(`La fecha no es la del GPX (${s.dateStart.split('-').reverse().join('/')}).`);
  if (s?.speed > 12) warn(`Va a ${text(s.speed)} km/h de media: el GPX puede incluir un trozo en coche.`);
  if (flat && f.difficulty && !/^AT/.test(f.difficulty)) info(`En lagos, embalses y mar la guía pone «AT» (aguas tranquilas) en vez de la dificultad «${f.difficulty}».`);
  if (gpx && s && !s.movingHours && !f.duration) info('El GPX no trae horas: la duración de la ficha será una estimación. Puedes preguntar al autor cuánto tardó.');
  if (!gpx && a && b && !flat) info('Sin GPX: el trazado se dibujará por el cauce.');
  return [...out.filter((x) => x.level === 'warn'), ...out.filter((x) => x.level === 'info')];
}
