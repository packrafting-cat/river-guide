/**
 * 123 · Lo que tiene de propio cada descenso. Varias filas de la hoja pueden ser descensos del mismo tramo: la
 * ficha es una, y aquí se guarda en qué se diferencia cada fila (recorrido, km, dificultad, embarque,
 * transporte, valoración, Wikiloc, artículo, vídeos y texto) para enseñarlo junto a su fecha.
 *
 * Solo columnas públicas: nunca «Notas». Un texto que nombra a una persona («Bajada con Luis») no se publica,
 * porque puede no haber aceptado salir; los compañeros van aparte, con su permiso.
 */
import { transportHtml } from '../public/js/tramo-info.js';

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const norm = (v) => clean(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const WITH = /(?:^|[^\p{L}])(?:con|amb|with|gent d['’]?|gente de)\s*(?:(?:el|la|los|las|en|na)\s+)?\p{Lu}/u;
/** Nombre de tramo publicable: «de Sort a Rialp» son lugares; «con Luis», no. */
export const safeName = (v) => { const s = clean(v); return s && !WITH.test(s) ? s : null; };
/** Texto libre publicable (más estricto: también «Fredy y Jose»). */
export const safeText = (v) => { const s = clean(v); return s && !WITH.test(s) && !/\p{Ll}\s(?:y|i)\s\p{Lu}\p{Ll}+/u.test(s) ? s : null; };
const urlKey = (u) => { try { const x = new URL(u); return x.host.replace(/^\w{2,3}\.(?=wikiloc)/, '').replace(/^www\./, '') + x.pathname.replace(/\/$/, '') + x.hash; } catch { return ''; } };
const wid = (u) => (String(u || '').match(/-(\d{4,})(?:[/?#]|$)/) || [])[1] || urlKey(u);

/** Nombres de pila que salen en las columnas de compañeros: un texto que los contiene no se publica. */
export function namesIn(...cells) {
  const out = new Set();
  for (const c of cells) for (const m of clean(c).matchAll(/(?<![\p{L}@.])\p{Lu}\p{Ll}{2,}/gu)) out.add(m[0]);
  return out;
}
const named = (t, names) => names?.size && [...String(t).matchAll(/(?<!\p{L})\p{Lu}\p{Ll}{2,}/gu)].some((m) => names.has(m[0]));
const VAGUE = /^(?:(?:punto de )?(?:embarque|desembarque|salida|inicio|fin|final|puente|playa|entrada)|playa puente|puente de (?:inicio|salida|entrada)|salida en puente)$/i;

/**
 * @param row  datos de la fila: { section, km, grade, putIn, takeOut, transport, duration, rating, wikiloc, blog, blogState, videos, description, highlights }
 * @param card la ficha en la que cuenta el descenso
 * @param names nombres de compañeros (namesIn)
 * @returns lo que cambia, con claves cortas para calendar.json, o null
 */
export function descentInfo(row, card, names = null) {
  if (!row || !card) return null;
  const o = {}, differs = (a, b) => a && norm(a) && norm(a) !== norm(b);
  if (differs(row.section, card.section)) { const s = safeName(row.section); if (s) o.nm = s.slice(0, 140); }
  if (row.km > 0 && !(card.km > 0 && Math.abs(row.km - card.km) / card.km <= 0.1)) o.k = Math.round(row.km * 10) / 10;
  if (row.grade && row.grade !== card.grade) o.g = row.grade;
  if (differs(row.putIn, card.putIn)) { const s = safeName(row.putIn); if (s && !VAGUE.test(s)) o.a = s.slice(0, 90); }
  if (differs(row.takeOut, card.takeOut)) { const s = safeName(row.takeOut); if (s && !VAGUE.test(s)) o.b = s.slice(0, 90); }
  if (differs(row.transport, card.transport)) o.t = row.transport;
  if (differs(row.duration, card.duration)) o.h = row.duration;
  if (row.rating > 0 && row.rating !== card.rating) o.s = row.rating;
  if (row.wikiloc && wid(row.wikiloc) !== wid(card.links?.wikiloc)) o.w = row.wikiloc;
  if (row.blog && urlKey(row.blog) !== urlKey(card.links?.blog)) { o.u = row.blog; if (row.blogState !== 'published') o.ud = 1; }
  const seen = new Set((card.videos || []).map((v) => urlKey(v.url || v.u) + (String(v.url || v.u).match(/[?&]v=([\w-]+)/) || [])[1]));
  const vid = (row.videos || []).filter((v) => !seen.has(urlKey(v.url || v.u) + (String(v.url || v.u).match(/[?&]v=([\w-]+)/) || [])[1])).map((v) => v.url || v.u).filter(Boolean);
  if (vid.length) o.v = vid.slice(0, 4);
  if (differs(row.description, card.description)) { const s = safeText(row.description); if (s && !named(s, names) && !/https?:/.test(s) && s.length > 25) o.x = s.slice(0, 400); }
  if (differs(row.highlights, card.highlights)) { const s = safeText(row.highlights); if (s && !named(s, names)) o.p = s.slice(0, 300); }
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
  return `${o.nm ? `<p class="tr-dname">${esc(o.nm)}</p>` : ''}${facts.length ? `<p class="tr-dfacts">${facts.join('')}</p>` : ''}${o.x ? `<p>${esc(o.x)}</p>` : ''}${o.p ? `<p><span class="muted tr-dl">Rápidos y peligros</span> <span>${esc(o.p)}</span></p>` : ''}${links.length ? `<p class="tr-albums">${links.join('')}</p>` : ''}`;
}
