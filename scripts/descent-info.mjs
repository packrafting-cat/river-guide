/**
 * 123 · Lo que tiene de propio cada descenso. Varias filas de la hoja pueden ser descensos del mismo tramo: la
 * ficha es una, y aquí se guarda en qué se diferencia cada fila (recorrido, km, dificultad, embarque,
 * transporte, valoración, Wikiloc, artículo, vídeos y texto) para enseñarlo junto a su fecha.
 *
 * Criterio de Sergi (22/12/2026): se publican también las «Notas» y los textos que nombran a personas. De las
 * notas solo se quitan las frases de gestión de la hoja (filas, km por confirmar…), enlaces y datos de contacto.
 */
import { transportHtml } from '../public/js/tramo-info.js';

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const norm = (v) => clean(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const MANAGE = /confirmad[oa]|\bSergi\b|\bfilas?\b|\bficha\b|provisional|asignados|contabiliz|no sumar|no duplicar|sin duplicar|Km1|\bGPX\b|\bOSM\b|\bMap\b|backlog|auditor[ií]a|geometr[ií]a|duplicad|documental|wikiloc|pendientes? de|verificad|verificar|sin umbrales|registro de actividad|scouting original|subdivisi[oó]n|distancia (?:de referencia|personal|provisional)|kilometraje|km personales|álbum|fecha corregida|interpretaci[oó]n|según longitud|medici[oó]n|sustitu|estimaci[oó]n|cartogr[aá]fic|waypoint|sin cambios|consultado|\btrack\b|EVO|Eaux Vives|4-paddlers|geolocalizad|caudal elaborado|fotograf[ií]a original|foto original|fotos y capturas|confirmar|^descenso (?:personal|realizado el) [\d/]+\.?$|^realizado el [\d/]+\.?$|https?:|@|(?:\+?\d[ .-]?){9,}/i;
/** Nota de un descenso sin las frases que solo sirven para llevar la hoja. */
export function publicNote(v) {
  const s = clean(v).split(/(?<=[.!?;])\s+(?=[\p{Lu}¡¿#\d])/u).filter((t) => !MANAGE.test(t)).join(' ').replace(/;$/, '.').trim();
  if (!/\p{L}{3}/u.test(s)) return null;
  return s.length > 600 ? s.slice(0, 600).replace(/\s+\S*$/, '') + '…' : s;
}
/** Una nota copiada de una fila a otra vale para el primer día (y para otros tramos de ese mismo viaje). */
export function dropCopiedNotes(entries) {
  const first = new Map(), day = (e) => Date.parse(e.d), done = new Set();
  for (const e of [...entries].filter((q) => q.x?.o).sort((a, b) => day(a) - day(b))) {
    const k = norm(e.x.o), f = first.get(k), here = `${e.id}|${k}`;
    if (f === undefined) first.set(k, day(e));
    if ((f !== undefined && !(day(e) - f <= 30 * 864e5)) || done.has(here)) { delete e.x.o; if (!Object.keys(e.x).length) delete e.x; }
    done.add(here);
  }
}
const urlKey = (u) => { try { const x = new URL(u); return x.host.replace(/^\w{2,3}\.(?=wikiloc)/, '').replace(/^www\./, '') + x.pathname.replace(/\/$/, '') + x.hash; } catch { return ''; } };
const wid = (u) => (String(u || '').match(/-(\d{4,})(?:[/?#]|$)/) || [])[1] || urlKey(u);

const VAGUE = /^(?:(?:punto de )?(?:embarque|desembarque|salida|inicio|fin|final|puente|playa|entrada)|playa puente|puente de (?:inicio|salida|entrada)|salida en puente)$/i;

/**
 * @param row  datos de la fila: { section, km, grade, putIn, takeOut, transport, duration, rating, wikiloc, blog, blogState, videos, description, highlights, notes }
 * @param card la ficha en la que cuenta el descenso
 * @returns lo que cambia, con claves cortas para calendar.json, o null
 */
export function descentInfo(row, card) {
  if (!row || !card) return null;
  const o = {}, differs = (a, b) => a && norm(a) && norm(a) !== norm(b);
  if (differs(row.section, card.section)) { const s = clean(row.section); if (s) o.nm = s.slice(0, 140); }
  if (row.km > 0 && !(card.km > 0 && Math.abs(row.km - card.km) / card.km <= 0.1)) o.k = Math.round(row.km * 10) / 10;
  if (row.grade && row.grade !== card.grade) o.g = row.grade;
  if (differs(row.putIn, card.putIn)) { const s = clean(row.putIn); if (s && !VAGUE.test(s)) o.a = s.slice(0, 90); }
  if (differs(row.takeOut, card.takeOut)) { const s = clean(row.takeOut); if (s && !VAGUE.test(s)) o.b = s.slice(0, 90); }
  if (differs(row.transport, card.transport)) o.t = row.transport;
  if (differs(row.duration, card.duration)) o.h = row.duration;
  if (row.rating > 0 && row.rating !== card.rating) o.s = row.rating;
  if (row.wikiloc && wid(row.wikiloc) !== wid(card.links?.wikiloc)) o.w = row.wikiloc;
  if (row.blog && urlKey(row.blog) !== urlKey(card.links?.blog)) { o.u = row.blog; if (row.blogState !== 'published') o.ud = 1; }
  const seen = new Set((card.videos || []).map((v) => urlKey(v.url || v.u) + (String(v.url || v.u).match(/[?&]v=([\w-]+)/) || [])[1]));
  const vid = (row.videos || []).filter((v) => !seen.has(urlKey(v.url || v.u) + (String(v.url || v.u).match(/[?&]v=([\w-]+)/) || [])[1])).map((v) => v.url || v.u).filter(Boolean);
  if (vid.length) o.v = vid.slice(0, 4);
  if (differs(row.description, card.description)) { const s = clean(row.description); if (s && !/https?:/.test(s) && s.length > 25) o.x = s.slice(0, 400); }
  if (differs(row.highlights, card.highlights)) { o.p = clean(row.highlights).slice(0, 300); }
  const note = publicNote(row.notes);
  if (note && ![row.description, card.description, row.section].some((t) => norm(t) === norm(note))) o.o = note;
  return Object.keys(o).length ? o : null;
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** HTML de lo propio de un descenso, debajo de su fecha. */
export function descentInfoHtml(o) {
  if (!o) return '';
  const row = (t, v) => `<span class="tr-dx"><span class="muted tr-dl">${t}</span> <span>${v}</span></span>`;
  const facts = [
    o.k && row('Distancia', `${String(o.k).replace('.', ',')} km`), o.g && row('Dificultad', esc(o.g)), o.h && row('Duración', esc(o.h)),
    o.a && row('Embarque', esc(o.a)), o.b && row('Desembarque', esc(o.b)), o.t && row('Transporte', transportHtml(o.t)),
    o.s && row('Valoración', `<span role="img" aria-label="${o.s} de 5">${'★'.repeat(o.s)}${'☆'.repeat(Math.max(0, 5 - o.s))}</span>`),
  ].filter(Boolean);
  const a = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`;
  const links = [o.w && a(o.w, 'Track en Wikiloc'), o.u && a(o.u, o.ud ? 'Artículo en construcción' : 'Artículo en el blog'), ...(o.v || []).map((u, i) => a(u, `Vídeo${o.v.length > 1 ? ` ${i + 1}` : ''}`))].filter(Boolean);
  return `${o.nm ? `<p class="tr-dname">${esc(o.nm)}</p>` : ''}${facts.length ? `<p class="tr-dfacts">${facts.join('')}</p>` : ''}${o.x ? `<p>${esc(o.x)}</p>` : ''}${o.o ? `<p>${esc(o.o)}</p>` : ''}${o.p ? `<p><span class="muted tr-dl">Rápidos y peligros</span> <span>${esc(o.p)}</span></p>` : ''}${links.length ? `<p class="tr-albums">${links.join('')}</p>` : ''}`;
}

/** Álbumes de un descenso sin artículo propio que se pueden enseñar: solo los que ya son públicos en la ficha de su tramo (links.photos y links.photos2). */
export const shownAlbums = (albums = [], links = {}) => [...new Set(albums)].filter((u) => u && (u === links?.photos || u === links?.photos2));
