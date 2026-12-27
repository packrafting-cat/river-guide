import { embedHtml } from './incrustado.js';
import { riverMapUrl } from './rivermap-enlace.js';
// Datos de tramo que se pintan igual en la ficha del mapa (navegador) y en la ficha completa
// (generada en Node por la sincronización): transporte y duración. Sin dependencias del navegador.

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Columna «Transporte» (V) de la hoja: cómo se hace la lanzadera o el acceso. */
export const TRANSPORT = {
  'Dos coches': ['🚗', 'Dos coches', 'Lanzadera con dos coches: uno en el desembarque y otro en el embarque.'],
  'Packraft Solo': ['🎒', 'Vuelta a pie u otros medios', 'Sin lanzadera: se vuelve a pie, con el material a cuestas, o por otros medios.'],
  'Packraft MultiDay': ['⛺', 'Travesía de varios días', 'Descenso de varios días con el material a bordo.'],
  'Packraft trek': ['🥾', 'Con aproximación a pie', 'Se llega o se vuelve caminando con el material a la espalda.'],
  'Raft+Bike': ['🚲', 'Vuelta en bici', 'La bici hace la lanzadera: se deja en el desembarque (o se lleva) para volver al coche.'],
  'Bikeraft': ['🚵', 'Bikerafting', 'Bici y packraft juntos: la bici viaja en el bote y el recorrido combina pedalear y remar.'],
  'BusRafting': ['🚌', 'Autobús', 'Lanzadera en autobús de línea.'],
  'Trainrafting': ['🚆', 'Tren', 'Lanzadera en tren.'],
  'Avioneta': ['🛩️', 'Avioneta', 'Se llega al río o se vuelve en avioneta, a una pista, un lago o una barra de grava. Hay que reservarla y contar con el peso del equipo y el mal tiempo.'],
  'Patinete-Packraft': ['🛴', 'Patinete', 'Lanzadera en patinete.'],
  'Autostop': ['👍', 'Autostop', 'Lanzadera en autostop.'],
};

const TKEYS = Object.keys(TRANSPORT);
/**
 * Un tramo puede tener varios transportes, separados por comas («Avioneta, Packraft MultiDay»).
 * También se admiten «;», «|» y « + » con espacios («Raft+Bike» es un solo valor).
 * Devuelve la lista sin repetidos y siempre en el mismo orden; lo que no se conoce, al final y tal cual.
 */
export function splitTransport(v) {
  const low = (x) => x.toLowerCase();
  const parts = String(v ?? '').split(/\s*[,;|\n]\s*|\s+\+\s+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)
    .map((x) => TKEYS.find((k) => low(k) === low(x) || low(TRANSPORT[k][1]) === low(x)) || x);
  const rank = (x) => { const i = TKEYS.indexOf(x); return i < 0 ? TKEYS.length : i; };
  return [...new Set(parts)].sort((a, b) => rank(a) - rank(b));
}

/** Normaliza el texto de la hoja (quita anotaciones como «Planes de futuro»). */
export function cleanTransport(v) {
  const t = String(v ?? '').replace(/planes de futuro/i, '');
  return splitTransport(t).join(', ') || null;
}

export function transportHtml(v) {
  return splitTransport(v).map((t) => {
    const [icon, label, help] = TRANSPORT[t] || ['🚐', t, ''];
    return `<span class="transport"${help ? ` title="${esc(help)}"` : ''}><span aria-hidden="true">${icon}</span> ${esc(label)}</span>`;
  }).join(' <span aria-hidden="true">+</span> ');
}

// ----------------------------------------------------------------- duración
const half = (h) => Math.max(0.5, Math.round(h * 2) / 2);
const fmtH = (h) => String(h).replace('.', ',');

/**
 * Tiempo de río estimado (sin contar lanzadera ni preparar el material).
 * Velocidad = (remada + corriente) × factor de dificultad (exploraciones, porteos, rescates).
 * La corriente sale de la pendiente del track GPS si la hay; si no, de la dificultad.
 *
 * @param {{km?:number, kind?:string, flatwater?:boolean, gmax?:number|null, gmin?:number|null}} s
 * @param {number|null} gradient  pendiente media en m/km (o null)
 */
const LAND_SPEED = { walk: 4, bike: 12, scooter: 10, canal: 3.5 };
export const LAND_MODE = { walk: ['🥾', 'a pie'], bike: ['🚲', 'en bici'], scooter: ['🛴', 'en patinete'], canal: ['🛶', 'por el canal'], car: ['🚗', 'en coche'], train: ['🚆', 'en tren'], bus: ['🚌', 'en autobús'], plane: ['🛩️', 'en avioneta'] };

/**
 * Distancia repartida entre el río y la parte en tierra (rutas circulares y aproximaciones, 93).
 * fmt: función que formatea los km (unidades del usuario en el navegador).
 */
export function splitHtml(sp, fmt = (k) => `${String(k).replace('.', ',')} km`) {
  if (!sp) return '';
  const [icon, how] = LAND_MODE[sp.mode] || LAND_MODE.walk;
  const land = Math.round((sp.before + sp.after) * 10) / 10;
  const km = (k) => `${String(k).replace('.', ',')} km`;
  const parts = [sp.before >= 0.3 && `aproximación ${km(sp.before)}`, sp.after >= 0.3 && `vuelta ${km(sp.after)}`].filter(Boolean).join(' y ');
  const tip = `Calculado con el GPX: ${sp.src === 'hoja' ? 'el río va del embarque al desembarque de la ficha' : sp.src === 'manual' ? 'la parte de río está marcada a mano' : 'la parte de río se detecta por el perfil (punto más bajo o subida inicial)'}; el resto es ${how} (${parts}). El modo sale del transporte del tramo.`;
  if (sp.mode === 'canal') return `<span class="split" title="${esc(`Calculado con el GPX: se baja el río y se vuelve remando por el canal (${km(land)}). Todo el recorrido es en el agua.`)}">🚣 ${fmt(sp.river)} en el río <span class="split-land">${icon} ${fmt(land)} de vuelta por el canal (todo en el agua)</span></span>`;
  return `<span class="split" title="${esc(tip)}">🚣 ${fmt(sp.river)} en el río <span class="split-land">${icon} ${fmt(land)} ${how}</span></span>`;
}

/**
 * Etiqueta «↻ Ruta circular» de la fila «Track» (ficha del mapa y ficha completa). Si el GPX está
 * repartido entre el río y la vuelta, el mapa muestra solo el río y un botón al lado añade la vuelta.
 */
export function loopBadge(s) {
  if (!s.track?.loop || s.slalom) return '';
  if (s.kind === 'lake' || s.kind === 'sea') return '<span class="loop-badge" title="Se sale y se llega al mismo sitio: todo el recorrido es en el agua.">↻ Ruta circular por el agua</span>';
  if (s.split?.mode === 'canal') return '<span class="loop-badge" title="Se baja el río y se vuelve remando por el canal: todo el recorrido es en el agua.">↻ Ruta circular por el agua</span>';
  if (s.split && (s.split.before || 0) + (s.split.after || 0) > 0) return '<span class="loop-badge" title="El GPX empieza y acaba en el mismo sitio: incluye la vuelta (a pie, en bici…). En el mapa se ve solo el tramo por el río; con el botón de al lado se ve también la vuelta.">↻ Ruta circular</span>';
  return '<span class="loop-badge" title="El GPX empieza y acaba en el mismo sitio: incluye la vuelta (a pie, en bici…), no solo el descenso. El trazado solo por el cauce está pendiente.">↻ Ruta circular</span>';
}

/**
 * Caja con la distancia del trazado, junto a «Distancia»:
 *  - ruta circular o con aproximación → «Total» (río + tierra, todo el GPX)
 *  - si coincide con la distancia de la hoja (±10 %, mínimo 0,5 km) no se muestra: serían dos cajas iguales
 *  - si no, «Track GPS» o «Por el cauce» según de dónde sale el trazado.
 */
export function trackFact(s, fmt) {
  const t = s.track;
  if (!t?.km) return null;
  if (s.split || (t.loop && s.kind !== 'lake' && s.kind !== 'sea')) return ['Total', `<span title="${esc('Distancia total del GPX: el río más la aproximación o la vuelta.')}">${fmt(t.km)}</span>`];
  if (s.km && Math.abs(t.km - s.km) <= Math.max(0.5, 0.1 * s.km)) return null;
  const gps = /gpx/i.test(t.source || '') || !!s.gpxId || !!s.links?.gpx;
  // El GPX es de una ruta que incluye este tramo y sigue más allá: sin decirlo, los km parecen un error.
  if (gps && s.km && t.km > 1.5 * s.km && t.km - s.km > 3) return ['Track GPS', `<span class="fact-note fact-long"><span>Es de una ruta más larga:</span> ${fmt(t.km)}</span>`];
  return [gps ? 'Track GPS' : 'Por el cauce', fmt(t.km)];
}

export function estimateDuration(s, gradient = null, split = null) {
  const km = Number(s.km);
  if (!Number.isFinite(km) || km <= 0) return null;
  const g = s.gmax ?? s.gmin ?? null;
  let speed, basis;
  if (s.kind === 'lake' || s.kind === 'sea') { speed = 3.5; basis = 'aguas sin corriente'; }
  else if (s.flatwater) { speed = 4.5; basis = 'río de aguas tranquilas'; }
  else {
    let current;
    if (Number.isFinite(gradient) && gradient > 0) {
      current = gradient < 1 ? 1 : gradient < 3 ? 2 : gradient < 8 ? 3 : 3.5;
      basis = `pendiente media de ${fmtH(Math.round(gradient * 10) / 10)} m/km y dificultad`;
    } else {
      current = g == null || g <= 1 ? 1.5 : g === 2 ? 2.5 : 3;
      basis = 'distancia y dificultad';
    }
    const factor = g == null || g <= 2 ? 1 : g === 3 ? 0.8 : g === 4 ? 0.6 : 0.45;
    speed = (3 + current) * factor;
  }
  // Solo suma tiempo la parte a pie, en bici o en patinete (la lanzadera en coche, tren, bus o avioneta no es tiempo de ruta).
  const land = split && LAND_SPEED[split.mode] ? split.before + split.after : 0;
  const h = km / speed + (land ? land / LAND_SPEED[split.mode] : 0);
  if (land) basis += ` y ${String(Math.round(land * 10) / 10).replace('.', ',')} km ${(LAND_MODE[split.mode] || LAND_MODE.walk)[1]}`;
  const min = half(h * 0.85), max = Math.max(half(h * 1.2), min + 0.5);
  return { min, max, text: `${fmtH(min)}–${fmtH(max)} h${max > 9 ? ' (varias jornadas)' : ''}`, basis };
}

/** «Duración» para la lista de datos: la de la hoja manda; si no, la estimada. */
export function durationHtml(s) {
  if (s.duration) return esc(s.duration);
  const e = s.durationEst;
  if (!e) return '';
  return `≈ ${esc(e.text)} <small class="est" title="Estimación automática del tiempo en el agua (sin lanzadera) a partir de ${esc(e.basis)}. Depende mucho del caudal y del grupo.">estimada</small>`;
}

// ------------------------------------------------- información práctica (tarea 40)
// Columnas de «Rutas»: «Club o contacto local o posibles guías», «Alojamiento recomendado»,
// «Donde comer?», «Park4Night», «Actividades complementarias».
const URL_RE = /https?:\/\/[^\s|,]+/i;
// «Logis hotel BellevueLogis Hotel Bellevue» → «Logis hotel Bellevue» (texto pegado dos veces).
const undouble = (t) => { const h = t.length / 2; return Number.isInteger(h) && t.slice(0, h).toLowerCase() === t.slice(h).toLowerCase() ? t.slice(0, h) : t; };
const tidy = (v) => undouble(String(v ?? '').replace(/\s+/g, ' ').trim());
// Solo se publican contactos que son entidades (club, guías, empresa, camping…) o llevan web:
// los nombres de particulares y las notas internas de la hoja no salen en la web.
const ORG_RE = /club|kayak|caiac|cano[eë]|rafting|guide|gu[ií]as|camping|packraft|adventure|aventura|cent(re|er|ro)|base ?camp|escuela|school|rowild|river ?guru|eaurizon|totem|whitewater|n[aà]utic|\bck\b|\bckc\b|hike2river|kanot|gite|g[iî]te|albergue|refugi|outdoor/i;

/** Lee las cinco columnas y devuelve un objeto limpio (o null si no hay nada publicable). */
export function cleanExtra(get) {
  const out = {};
  const raw = tidy(get('Club o contacto local o posibles guías'));
  if (raw && !/\?\s*$/.test(raw)) {
    const u = raw.match(URL_RE)?.[0];
    if (/sergi tur|packrafting\.cat/i.test(raw)) out.contact = { name: 'Packrafting.cat', url: 'mailto:info@packrafting.cat' };
    else if (u) {
      const name = tidy(raw.replace(URL_RE, '').replace(/[|·\-–]+\s*$/, '').replace(/^\s*[|·\-–]+/, ''));
      let host = ''; try { host = new URL(u).hostname.replace(/^www\./, ''); } catch {}
      out.contact = { name: name || host, url: u };
    } else if (ORG_RE.test(raw)) out.contact = { name: raw };
  }
  for (const [k, col] of [['stay', 'Alojamiento recomendado'], ['eat', 'Donde comer?'], ['park', 'Park4Night'], ['do', 'Actividades complementarias']]) {
    const t = tidy(get(col));
    if (t) out[k] = t;
  }
  return Object.keys(out).length ? out : null;
}

const mapsQuery = (q, near) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(near ? `${q} ${near}` : q)}`;
/** Un sitio, o varios separados por «|». Cada uno: «Nombre — nota https://enlace»; la nota y el enlace son opcionales y se enlaza solo el nombre. */
function placeLink(text, near) {
  if (/ \| | — /.test(text)) return text.split(/\s+\|\s+/).filter(Boolean).map((t) => {
    const u = t.match(URL_RE)?.[0] || '', [name, ...note] = t.replace(URL_RE, '').split(/\s+—\s+/);
    return `${onePlace(`${name.trim()} ${u}`.trim(), near)}${note.length ? `<br><small>${esc(tidy(note.join(' — ')))}</small>` : ''}`;
  }).join('<br>');
  return onePlace(text, near);
}
function onePlace(text, near) {
  const u = text.match(URL_RE)?.[0];
  if (u) {
    const label = tidy(text.replace(URL_RE, '')) || (() => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } })();
    return `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`;
  }
  return `<a href="${esc(mapsQuery(text, near))}" target="_blank" rel="noopener" title="Buscar en Google Maps">${esc(text)} ↗</a>`;
}

/**
 * Bloque plegable «Información práctica»: contacto local, dormir, comer, furgo (Park4Night) y qué más hacer,
 * siempre con el enlace al artículo del blog si lo hay.
 * @param {object} s  ficha del tramo (s.extra, s.area, s.region, s.links.blog)
 * @param {{open?: boolean}} [o]
 */
export function extraHtml(s, o = {}) {
  const e = s.extra || {};
  if (!s.extra && !s.experts?.length) return '';
  const near = [s.area, s.region].filter(Boolean).join(' ');
  const c = e.contact;
  const rows = [
    ...(s.experts || []).map((x) => ['🏡', 'Juega en casa', expertHtml(x, s)]),
    c && ['🤝', 'Club, guías o contacto local', c.url ? `<a href="${esc(c.url)}"${/^mailto:/.test(c.url) ? '' : ' target="_blank" rel="noopener"'}>${esc(c.name)}${/^mailto:/.test(c.url) ? '' : ' ↗'}</a>` : `<a href="https://www.google.com/search?q=${encodeURIComponent(`${c.name} ${near}`)}" target="_blank" rel="noopener" title="Buscar en la web">${esc(c.name)} ↗</a>`],
    e.stay && ['🏕️', 'Dónde dormir', placeLink(e.stay, near)],
    e.eat && ['🍽️', 'Dónde comer', placeLink(e.eat, near)],
    e.park && ['🚐', 'Furgo / autocaravana', /park4night\.com/i.test(e.park) ? `<a href="${esc(e.park.match(URL_RE)[0])}" target="_blank" rel="noopener">Ver en Park4Night ↗</a>` : placeLink(e.park, near)],
    e.do && ['🗺️', 'Qué más hacer', esc(e.do)],
  ].filter(Boolean);
  if (!rows.length) return '';
  const blog = s.links?.blog;
  return `<details class="tr-extra"${o.open ? ' open' : ''}>
    <summary>📍 Información práctica <small>${[...new Set(rows.map((r) => r[0]))].join(' ')}</small></summary>
    <dl>${rows.map(([i, k, v]) => `<div><dt><span aria-hidden="true">${i}</span> ${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <p class="note">Recomendaciones de Packrafting.cat.${blog ? ` Más detalles en <a href="${esc(blog)}" target="_blank" rel="noopener">el artículo del blog</a>.` : ''}</p>
  </details>`;
}

// «Juega en casa»: packrafter o kayakista de la zona que ha dado permiso para que le pregunten por el río.
const avatarSrc = (u, px) => (/googleusercontent\.com/.test(u) ? `${u.replace(/=[^/=]*$/, '')}=w${px}-h${px}-p` : u);
function expertHtml(x, s) {
  const pic = x.avatar
    ? `<img class="ex-av" src="${esc(avatarSrc(x.avatar, 96))}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="ex-av ex-ini">${esc(x.name.charAt(0))}</span>`;
  const subject = `The River Guide · contacto con ${x.name} (juega en casa, ${s.river})`;
  const via = `mailto:info@packrafting.cat?subject=${encodeURIComponent(subject)}`;
  const contact = x.contact
    ? `<a href="${esc(x.contact.url)}" target="_blank" rel="noopener">${esc(x.contact.label)} ↗</a>`
    : `<a href="${esc(via)}" title="Te ponemos en contacto">Contactar a través de Packrafting.cat</a>`;
  return `<span class="expert">${pic}<span><a href="/companeros/${encodeURIComponent(x.id)}/"><b>${esc(x.name)}</b></a>${x.why ? `<small>${esc(x.why)}</small>` : ''}<small>${contact}</small></span></span>`;
}

// Packrafts usados en el tramo (35/70): enlazan a su ficha en /material/.
export function boatsHtml(list) {
  return (list || []).map((b) => (b.id ? `<a href="/material/#${encodeURIComponent(b.id)}">🛶 ${esc(b.name)}</a>` : `🛶 ${esc(b.name)}`)).join(', ');
}

// Bibliografía (33): libros donde aparece el tramo, con el recorrido o la página si la hoja los da.
export function booksHtml(list) {
  return (list || []).map((b) => `<a href="/libros/#${encodeURIComponent(b.id)}">📚 ${esc(b.title)}</a>${b.note ? ` <small>${esc(b.note)}</small>` : ''}`).join('<br>');
}
/** Apartado «Bibliografía» (al final de la ficha): cada libro con todos sus datos y dónde sale el tramo,
 *  más un enlace a toda la bibliografía (/libros/). full = ficha completa (portada grande y descripción). */
export function booksSectionHtml(list, { full = false } = {}) {
  if (!list?.length) return '';
  const items = list.map((b) => {
    const href = `/libros/#${encodeURIComponent(b.id)}`;
    const cover = b.cover ? `<a class="bib-cover" href="${href}"><img src="${esc(b.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>` : `<a class="bib-cover bib-nocover" href="${href}" aria-hidden="true" tabindex="-1">📚</a>`;
    const rows = [
      b.author && ['Autor', esc(b.author)],
      b.publisher && ['Editorial', esc(b.publisher)],
      b.year && ['Año', esc(String(b.year))],
      b.lang && ['Idioma', esc(b.lang)],
      b.isbn && ['ISBN', `<span class="mono">${esc(b.isbn)}</span>`],
      ['En el libro', b.river || !b.note ? 'Trata este río (no cita el tramo en concreto)' : esc(b.note)],
    ].filter(Boolean);
    const links = [
      `<a href="${href}">Ficha del libro en la guía →</a>`,
      b.url && `<a href="${esc(b.url)}" target="_blank" rel="noopener">Dónde conseguirlo ↗</a>`,
    ].filter(Boolean).join('');
    return `<li class="bib-item">${cover}<div class="bib-body"><h3 class="bib-title"><a href="${href}">${esc(b.title)}</a>${b.ours ? ' <small class="bib-ours" title="Lo tenemos en Packrafting.cat">📗 Lo tenemos</small>' : ''}</h3>
      <dl class="bib-meta">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${full && b.description ? `<p class="bib-desc">${esc(b.description)}</p>` : ''}<p class="bib-links">${links}</p></div></li>`;
  }).join('');
  return `<ul class="biblio${full ? ' biblio-full' : ''}">${items}</ul><p class="note bib-all"><a href="/libros/">📚 Toda la bibliografía de The River Guide →</a></p>`;
}

// ---------------------------------------------------------------- 52 · rápidos, peligros y puntos con PK
export const POINT_TYPE = {
  hazard: ['⚠️', 'Peligro'], rapid: ['🌊', 'Rápido'], weir: ['🧱', 'Presa / azud'], portage: ['🚶', 'Porteo'],
  putin: ['🟢', 'Embarque alt.'], takeout: ['🔴', 'Desembarque alt.'], escape: ['🚪', 'Escape'], bridge: ['🌉', 'Puente'],
  water: ['🚰', 'Agua potable'], camp: ['⛺', 'Acampada'], info: ['📍', 'Interés'],
};
const pkFmt = (k) => (k == null ? '—' : `${String(Math.round(k * 10) / 10).replace('.', ',')} km`);
/** Puntos clave (rápidos, peligros, presas y porteos) para el resumen. */
export const keyPoints = (pts) => (pts || []).filter((p) => /hazard|rapid|weir|portage/.test(p.type));
/** Lista compacta para el panel del mapa: «PK · icono nombre (grado)». */
export function pointsListHtml(pts, { max = 8, more = '' } = {}) {
  if (!pts?.length) return '';
  const list = pts.slice(0, max);
  return `<ol class="pts-list">${list.map((p) => {
    const [ico, lab] = POINT_TYPE[p.type] || POINT_TYPE.info;
    return `<li class="pt-${esc(p.type)}"><b>${pkFmt(p.pk)}</b> <span title="${esc(lab)}">${ico}</span> ${esc(p.name || lab)}${p.grade ? ` <i class="pt-grade">${esc(p.grade)}</i>` : ''}</li>`;
  }).join('')}</ol>${pts.length > max ? `<p class="pts-more">${more || `y ${pts.length - max} puntos más`}</p>` : ''}`;
}
/** Filas de la tabla de la ficha completa (se mezclan con embarque y desembarque por PK). */
export function pointRows(pts, gmaps) {
  return (pts || []).map((p) => {
    const [ico, lab] = POINT_TYPE[p.type] || POINT_TYPE.info;
    const ll = p.lat != null ? [p.lat, p.lon] : null;
    return { pk: p.pk, ll, cls: `pt-row pt-${p.type}`, html: `<td class="wp-pk">${pk2(p.pk)}</td>`
      + `<td class="wp-name"><b>${esc(p.name || lab)}</b>${p.grade ? ` <i class="pt-grade">${esc(p.grade)}</i>` : ''}${p.src === 'gpx' ? ' <small class="pt-src" title="Waypoint del track GPS">GPX</small>' : ''}${p.desc ? `<small class="pt-desc">${esc(p.desc)}</small>` : ''}</td>`
      + `<td class="wp-ico"><span class="wp-ic pt-${esc(p.type)}" title="${esc(lab)}" aria-label="${esc(lab)}">${ico}</span><small>${esc(lab)}</small></td>`
      + `<td class="wp-ll">${ll ? `<a class="mono" href="${gmaps(ll)}" target="_blank" rel="noopener" title="Abrir en Google Maps">${ll[0].toFixed(5)}, ${ll[1].toFixed(5)}</a>` : '—'}</td>` };
  });
}
/** PK con dos decimales («20,86»). */
export const pk2 = (k) => (k == null ? '—' : (Math.round(k * 100) / 100).toFixed(2).replace('.', ','));

// ---------------------------------------------------------------- 55 · autoría
export function authorHtml(a) {
  if (!a) return '';
  if (!a.name) return 'un colaborador de Packrafting.cat';
  const who = a.id ? `<a href="/companeros/${encodeURIComponent(a.id)}/">${esc(a.name)}</a>` : esc(a.name);
  return `${who}${a.org ? ` <small>· ${esc(a.org)}</small>` : ''}`;
}

/** 55 · «Revisado por»: personas (como en la autoría), colaboradores sin nombre público y fecha. */
const MES = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'];
export function reviewedHtml(r) {
  if (!r || (!r.people?.length && !r.anon)) return '';
  const who = (r.people || []).map(authorHtml);
  if (r.anon) who.push(r.anon > 1 || who.length ? (r.anon > 1 ? `${r.anon} colaboradores de Packrafting.cat` : 'otro colaborador de Packrafting.cat') : 'un colaborador de Packrafting.cat');
  const list = who.length > 1 ? `${who.slice(0, -1).join(', ')} y ${who[who.length - 1]}` : who[0];
  const [y, m, d] = String(r.date || '').split('-');
  const when = !y ? '' : d ? `${+d}/${+m}/${y}` : m ? `${MES[+m - 1]} ${y}` : y;
  return `${list}${when ? ` <small>· <time datetime="${esc(r.date)}">${esc(when)}</time></small>` : ''}`;
}

// ---------------------------------------------------------------- 39 · canción de Spotify
export function spotifyHtml(sp) {
  if (!sp?.id) return '';
  const id = encodeURIComponent(sp.id);
  return `<div class="tr-spotify">${embedHtml({ site: 'spotify', height: '80', title: sp.title ? `Canción del tramo: ${sp.title}` : 'Canción del tramo en Spotify', src: `https://open.spotify.com/embed/track/${id}?utm_source=generator&theme=0`, href: `https://open.spotify.com/track/${id}` })}</div>`;
}

// ---------------------------------------------------------------- 41 · Topos Dirk©
export const TOPOS_DIRK = { info: '/fuentes/#topos-dirk', order: 'https://blog.packrafting.cat/topos-dirk-mapas-rios-aguas-bravas-packraft-kayak' };
export function topoHtml(t, s) {
  if (!t) return '';
  // Tres tamaños: lo principal, los enlaces (.fact-sub) y la explicación (.fact-note).
  return `📘 <b>Disponible</b><span class="fact-sub">${t.url ? `<a href="${esc(t.url)}" target="_blank" rel="noopener">Ver topo ↗</a> · ` : ''}<a href="${TOPOS_DIRK.order}" target="_blank" rel="noopener">Pídelo ↗</a></span><span class="fact-note">${t.name ? `<span>«${esc(t.name)}»</span> ` : ''}<span>(donativo para Packrafting.cat ·</span> <a href="${TOPOS_DIRK.info}">qué son</a>)</span>`;
}


/** Distintivo de los tramos importados de RiverMap y, si lo señalan como prohibido, su aviso. */
export function riverMapNote(s) {
  const r = s.rivermap;
  if (!r) return '';
  const e = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const kind = { slalom: 'Canal de eslalon', playspot: 'Punto de juego', drop: 'Salto' }[r.type];
  // La X es, en las guías de aguas bravas, un paso infranqueable. RiverMap no la define en su web: se avisa con «suele».
  const marks = String(r.spots || '').replace(/^\(+|\)+$/g, '').split(',').map((x) => x.trim()).filter(Boolean);
  const nx = marks.filter((x) => x.toUpperCase() === 'X').length, rest = marks.filter((x) => x.toUpperCase() !== 'X');
  const spots = rest.length ? `<span>Pasos concretos:</span> ${e(rest.join(', '))}` : '';
  return `<p class="rm-note"><a class="rm-tag" href="${riverMapUrl(r.id)}" target="_blank" rel="noopener"><img class="rm-ico" src="/img/fuentes/rivermap.png" alt="" width="14" height="14"> <span>Tramo de RiverMap</span> ↗</a>${kind ? ` <span>${kind}</span>` : ''}${spots ? ` ${spots}` : ''}</p>${nx
    ? `<div class="rm-ban"><b>⚠️ ${nx === 1 ? 'Un paso marcado con una X' : `${nx} pasos marcados con una X`}.</b> <span>En las guías suele ser un paso infranqueable, que hay que portear. RiverMap no dice dónde está: localízalo antes de embarcar.</span></div>` : ''}${r.ban
    ? '<div class="rm-ban"><b>⛔ Posible prohibición.</b> <span>RiverMap señala este tramo como prohibido o ilegal. Comprueba la normativa vigente antes de ir: puede no estar permitido navegarlo.</span></div>' : ''}${r.indirect
    ? '<p class="note">El medidor de referencia de RiverMap es indirecto: está lejos del tramo o en otro río.</p>' : ''}`;
}
