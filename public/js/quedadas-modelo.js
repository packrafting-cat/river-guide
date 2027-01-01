// Quedadas «Hoy vamos a remar»: textos, fechas y validación. Sin DOM: lo usan la web, el servidor y las pruebas.
export const LIMITS = { place: 120, map: 300, note: 500, gear: 160, lend: 120, need: 120, want: 200 };
/** open: quedadas por delante de una persona · day: las que puede convocar en 24 h · ahead: días de antelación. */
export const RULES = { open: 5, day: 3, ahead: 180, people: 60, seats: 8, wants: 3, wantDays: 60, confirmDays: 30 };
/** Gotas al confirmar quién fue. */
export const GOTAS = { lead: 20, go: 5 };
export const STATUS = { open: ['Se busca gente', 'busca'], sure: ['Sale seguro', 'segura'], cancelled: ['Cancelada', 'cancelada'], done: ['Hecha', 'hecha'], pending: ['En revisión', 'revision'] };
export const GRADES = ['', 'I', 'II', 'III', 'IV', 'V'];
/** Zonas de «Tengo ganas de remar» que no son una región. */
export const ANYWHERE = 'Donde sea';

const DAY = 864e5;
export const isDay = (s) => { const t = /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? Date.parse(s) : NaN; return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s; };
export const isHour = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s || '');
export const plusDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const daysTo = (day, today) => Math.round((Date.parse(day) - Date.parse(today)) / DAY);
/** El día en España: «hoy» es el mismo para quien convoca y para el servidor. */
export const todayIn = (d = new Date()) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

const fmt = (day, o, lang = 'es-ES') => new Date(`${day}T12:00:00Z`).toLocaleDateString(lang, { timeZone: 'UTC', ...o });
/** «sábado, 2 de enero» */
export const longDay = (day, lang) => fmt(day, { weekday: 'long', day: 'numeric', month: 'long' }, lang);
export const shortDay = (day, lang) => fmt(day, { day: 'numeric', month: 'short' }, lang);
/** Cuándo, como se dice en el grupo: «Hoy», «Mañana», «El sábado», «El 14 de marzo». */
export function whenOf(day, today) {
  const n = daysTo(day, today);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  if (n > 1 && n < 7) return `El ${fmt(day, { weekday: 'long' })}`;
  return `El ${fmt(day, { day: 'numeric', month: 'long' })}`;
}
/** «el río» solo delante de un río que no lo lleve ya en el nombre. En el mar y los lagos, «en»; «en el» si solo se llaman «Mar» o «Lago». */
const wordOf = (m) => (m.kind && m.kind !== 'river' ? (/^(mar|lago|embalse|pantano)$/i.test(m.river) ? ' en el' : ' en') : /^r[ií]o\s/i.test(m.river) ? '' : ' el río');
/** El principio del título; detrás va el nombre del río, que no se traduce. */
export const leadOf = (m, today) => `${whenOf(m.day, today)} ${daysTo(m.day, today) < 0 ? 'remamos' : 'vamos a remar'}${wordOf(m)}`;
/** Día que sale puesto al convocar: hoy por la mañana; desde las 12, mañana. */
export const firstDay = (now = new Date()) => { const t = todayIn(now), h = Number(now.toLocaleTimeString('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).slice(0, 2)); return h < 12 ? t : plusDays(t, 1); };
export const titleOf = (m, today) => `${leadOf(m, today)} ${m.river}`;

/** Quedada para el grupo de WhatsApp. El punto de encuentro no va: se ve al entrar en la guía. El enlace de la quedada va antes que el del tramo: WhatsApp enseña la vista previa del primero. */
export function shareText(m, today, url, section = '') {
  return [`🛶 ${titleOf(m, today)}`, m.section, `📅 ${longDay(m.day)}${m.time ? ` · ${m.time}` : ''}`, m.level ? `Nivel mínimo: grado ${GRADES[m.level]}` : '',
    m.status === 'cancelled' ? '❌ Cancelada' : m.status === 'sure' ? '✅ Sale seguro' : '¿Quién se apunta?', `\n👉 La quedada: ${url}`, section && `🗺️ El tramo: ${section}`].filter(Boolean).join('\n');
}
/** WhatsApp con el mensaje escrito, para elegir el chat. No usar wa.me: al redirigir puede cambiar los emojis por «�». */
export const whatsappUrl = (text) => `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
/** Enlace para añadirla a Google Calendar. No sabemos la hora de vuelta: se reservan seis horas, o el día entero si falta la hora. */
export function calendarUrl(m, url) {
  const from = new Date(`${m.day}T${m.time || '10:00'}:00Z`), at = (d) => d.toISOString().slice(0, 19).replace(/[-:]/g, '');
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: `Remar${wordOf(m)} ${m.river}`, dates: m.time ? `${at(from)}/${at(new Date(+from + 6 * 3600e3))}` : `${m.day.replace(/-/g, '')}/${plusDays(m.day, 1).replace(/-/g, '')}`, ctz: 'Europe/Madrid', location: m.place || '', details: `${m.section}\n${url}` })}`;
}

const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const text = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
/** Solo mapas: es un enlace que abrirá todo el grupo. */
export function mapUrl(v) {
  let u; try { u = new URL(String(v || '').trim()); } catch { return ''; }
  const ok = /^(maps\.app\.goo\.gl|goo\.gl|maps\.google\.[a-z.]{2,6}|(www\.)?google\.[a-z.]{2,6}|(www\.)?openstreetmap\.org|osm\.org|(www\.)?waze\.com|maps\.apple\.com)$/i.test(u.hostname);
  return u.protocol === 'https:' && ok && !u.username && !u.port && u.href.length <= LIMITS.map && (!/google\.|goo\.gl$/i.test(u.hostname) || /^maps\.|\/maps/.test(u.hostname + u.pathname)) ? u.href : '';
}
/** Lo que llega del formulario de convocar → { m } o { error }. */
export function readMeet(b, today) {
  const m = { day: String(b.day || ''), time: String(b.time || ''), place: line(b.place, LIMITS.place), map: '', note: text(b.note, LIMITS.note), who: b.who === 'todos' ? 'todos' : 'socios',
    level: Number(b.level) || 0, gear: line(b.gear, LIMITS.gear), cars: b.cars ? 1 : 0, lending: b.lending ? 1 : 0 };
  if (!isDay(m.day)) return { error: 'Pon el día.' };
  if (m.day < today) return { error: 'El día ya ha pasado.' };
  if (daysTo(m.day, today) > RULES.ahead) return { error: 'Es demasiado pronto: convoca con seis meses de antelación como mucho.' };
  // La convocatoria exprés es solo tramo y día: la hora y el sitio se pueden poner después.
  if (m.time && !isHour(m.time)) return { error: 'Revisa la hora.' };
  if (b.map) { m.map = mapUrl(b.map); if (!m.map) return { error: 'El enlace del punto de encuentro tiene que ser de Google Maps, OpenStreetMap, Waze o Apple Maps.' }; }
  if (!Number.isInteger(m.level) || m.level < 0 || m.level > 5) return { error: 'Hay una opción no válida.' };
  return { m };
}
/** Respuesta de quien se apunta → { a } o { error }. m: la quedada. */
export function readAnswer(b, m) {
  if (!['yes', 'maybe'].includes(b.answer)) return { error: 'Hay una opción no válida.' };
  if ((m.level || m.gear) && b.answer === 'yes' && b.ready !== true) return { error: 'Confirma que cumples lo que pide esta quedada.' };
  const seats = m.cars && b.car ? Math.min(RULES.seats, Math.max(0, Math.trunc(Number(b.seats) || 0))) : 0;
  return { a: { answer: b.answer, car: m.cars && b.car ? 1 : 0, seats, ride: m.cars && !b.car && b.ride ? 1 : 0, lend: m.lending ? line(b.lend, LIMITS.lend) : '', need: m.lending ? line(b.need, LIMITS.need) : '' } };
}
export function readWant(b, today) {
  const w = { start: String(b.start || ''), end: String(b.end || b.start || ''), zone: line(b.zone, 80), note: line(b.note, LIMITS.want) };
  if (!isDay(w.start) || !isDay(w.end)) return { error: 'Pon qué días puedes.' };
  if (w.end < w.start) return { error: 'El último día es anterior al primero.' };
  if (w.end < today) return { error: 'El día ya ha pasado.' };
  if (daysTo(w.end, today) > RULES.wantDays) return { error: 'Como mucho, a dos meses vista.' };
  if (!w.zone) return { error: 'Elige la zona.' };
  return { w };
}
/** ¿Coinciden dos «tengo ganas»? Algún día en común y la misma zona, o alguien a quien le da igual. */
export const coincide = (a, b) => a.start <= b.end && b.start <= a.end && (a.zone === b.zone || a.zone === ANYWHERE || b.zone === ANYWHERE);
/** Coches: plazas libres menos quien busca sitio. */
export function carsOf(people) {
  const go = people.filter((p) => p.answer === 'yes');
  return { cars: go.filter((p) => p.car).length, seats: go.reduce((n, p) => n + (p.seats || 0), 0), riders: go.filter((p) => p.ride).length };
}
