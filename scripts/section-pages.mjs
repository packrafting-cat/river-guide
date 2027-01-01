/**
 * Vista de página completa (estáticas, buenas para SEO):
 *  - public/rios/<río>/<tramo>/index.html : ficha completa de un tramo, con mapa propio.
 *  - public/rios/<río>/index.html         : página del río con todos sus tramos.
 * La vista principal sigue siendo el mapa con la ficha lateral (/?t=<id>); desde una se pasa
 * a la otra con un botón. Los tramos sin verificar (Map ≠ 1) tienen página, pero «noindex».
 */
import { NAV as ABOUT_NAV, REGIONES, TITLE as ABOUT } from '../i18n/regiones.mjs';
import { compareSections } from './river-order.mjs';
import { mergeChronicles } from './cronicas.mjs';
import { descentInfoHtml } from './descent-info.mjs';
import { readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { characterFacts } from '../public/js/caracter.js';
import { durationHtml, transportHtml, splitHtml, trackFact, extraHtml, boatsHtml, booksSectionHtml, pointRows, pk2, keyPoints, authorHtml, reviewedHtml, spotifyHtml, topoHtml, loopBadge, riverMapNote } from '../public/js/tramo-info.js';
import { shuttleHtml, slowRoute } from '../public/js/lanzadera.js';
import { gradeClass } from '../public/js/config.js';
import { hazardBox, hazardInfo, hazardLine } from '../public/js/peligros.js';
import { embedHtml } from '../public/js/incrustado.js';
import { rangeInBlock } from '../public/js/rango-modelo.js';
import { riverMapUrl } from '../public/js/rivermap-enlace.js';
import { articleHtml, chroniclesHtml } from '../public/js/cronicas.js';
import { loopToggleHtml } from '../public/js/track-draw.js';
import { tramoPhotos } from '../public/js/gallery.js';
import { engagementHtml } from '../public/js/engagement.js';
import { basinHtml, basinName, basinPath, isSeaOrLake, spanishBasin } from '../public/js/basins.js';
import { gradeHtml } from '../public/js/grades.js';
import { importedByCountry, importedMapHref, placePath, placeMapHref, placesOf, countryList, regionIsCountry, isInnerCountry } from '../public/js/places.js';
import { byLevel, mainZones, noTr, zoneCountry, zoneHasPage, zoneInfo, zoneRedirects, zoneTrail } from '../public/js/zonas.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const fmtKm = (k) => String(Math.round(k * 10) / 10).replace('.', ',');
const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n)) : '');
const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const AT = '#4fb3d9';
function gradeColor(g) {
  if (!g) return '#8a97a0';
  if (g <= 2) return '#2f9e5b';
  if (g === 3) return '#2378c8';
  if (g === 4) return '#e0671f';
  return '#1b1b1b';
}
const PLACEHOLDER_IMG = /AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV|AP1GczMxw8kj-sddsYn8oA4YcJezl|^https?:\/\/(www\.)?packrafting\.cat\/content\//;
const LOGO = 'https://lh3.googleusercontent.com/pw/AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV_a0zKVnZNWZWVtnQ2V6OBhNVhBTzUtIFigpEf0QMAyd3rey52GXdgfukbllnYhdEiRv1J7rxD2DgmMBJsDO2ll-a6w1zeUEsGhp4dDyLjxvE8F2d-9LEuFh4-Ag85g';
const thumbSrc = (s) => (s.image && !PLACEHOLDER_IMG.test(s.image)
  ? (/^https:\/\/lh3\.googleusercontent\.com\//.test(s.image) ? s.image.replace(/=[^/=]*$/, '') + '=w160-h160-c' : s.image)
  : `${LOGO}=w160-h160-c`);
const thumbImg = (s, cls = 'th') => `<img class="${cls}${s.image && !PLACEHOLDER_IMG.test(s.image) ? '' : ' th-logo'}" src="${esc(thumbSrc(s))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${LOGO}=w160-h160-c';this.classList.add('th-logo')">`;
const colorFor = (s) => (s.flatwater ? AT : gradeColor(s.gmax));
/** Icono de RiverMap delante de los tramos importados, en las listas. */
const rmIcon = (s) => (s.wwguide === true ? '<img class="rm-ico" src="/img/fuentes/whitewater-guide.png" alt="whitewater.guide" title="Tramo en whitewater.guide" width="14" height="14"> ' : s.rivermap ? '<img class="rm-ico" src="/img/fuentes/rivermap.png" alt="RiverMap" title="Tramo de RiverMap" width="14" height="14"> ' : '');
const KIND = { river: 'Río', lake: 'Lago / embalse', sea: 'Mar' };
const SRC_ICON = {"blog": "packrafting-cat", "photos": "google-photos", "photos2": "google-photos", "whitewaterGuidebook": "whitewater-guidebook", "bhWhiteWater": "bh-white-water", "mayanWhitewater": "mayan-whitewater", "rivermap": "rivermap", "wwGuide": "whitewater-guide", "riverApp": "riverapp", "eauxVives": "eaux-vives", "eauxVivesSection": "eaux-vives", "kayakingSpain": "kayaking-spain", "kayakingSpainPdf": "kayaking-spain", "wikiloc": "wikiloc", "trailCode": "trailcode", "myMaps": "google-my-maps", "video": "youtube"};
const srcIcon = (k) => (SRC_ICON[k] ? `<img class="src-ico" src="/img/fuentes/${SRC_ICON[k]}.png?v=2" alt="" width="16" height="16" loading="lazy" onerror="this.remove()">` : '');
const LINKS = [
  ['blog', 'Artículo en el blog', 'primary'],
  ['wikiloc', 'Track en Wikiloc'],
  ['rivermap', 'Rivermap'],
  ['eauxVivesSection', 'Eaux-Vives · recorrido'],
  ['eauxVives', 'Eaux-Vives · río'],
  ['wwGuide', 'App whitewater.guide'],
  ['riverApp', 'RiverApp · río'],
  ['trailCode', 'The Trail Code'],
  ['whitewaterGuidebook', 'Whitewater Guidebook'],
  ['bhWhiteWater', 'BH White Water'],
  ['mayanWhitewater', 'Mayan Whitewater'],
  ['kayakingSpain', 'River Guru · Kayaking Spain'],
  ['kayakingSpainPdf', 'Guía Kayaking Spain (PDF)'],
  ['topoDirk', 'Topo Dirk©'],
  ['myMaps', 'Google My Maps'],
  ['video', 'Vídeo'],
  ['photos', 'Fotos'],
  ['photos2', 'Más fotos'],
];
const ytId = (u) => (String(u).match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || [])[1];
/** Lista de vídeos del tramo (columnas Vídeos, Vídeos 2, Vídeos 3, Vídeos más y videoUrl). */
const videosHtml = (list) => (list?.length ? `<ul class="videos">${list.map((v) => {
  const id = ytId(v.url);
  return `<li><a href="${esc(v.url)}" target="_blank" rel="noopener">${id ? `<img src="https://i.ytimg.com/vi/${id}/mqdefault.jpg" alt="" loading="lazy">` : '<span class="v-ico">🎬</span>'}<span>${esc(v.title || 'Vídeo')}</span></a></li>`;
}).join('')}</ul>` : '');
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228';
const gPoint = (p) => `https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}`;
const gRoute = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p[0]},${p[1]}`;

let FUENTES = new Map();
// Libros (/data/libros.json): completan las citas del tramo con autor, editorial, año, idioma, ISBN, portada y descripción.
let LIBROS = new Map();
// Libros cuyo autor sale en /libros/ pero no en las fichas (decisión de Sergi, 24/12/2026).
export const NO_AUTHOR = new Set(['sup-embalses-rios']);
const fullBooks = (list) => list.map((r) => { const b = LIBROS.get(r.id); if (!b) return r; const { tramos, ...meta } = b; return { ...meta, ...r, ...(NO_AUTHOR.has(r.id) ? { author: null } : {}) }; });
const LINK_SRC = { rivermap: 'rivermap', wwGuide: 'whitewater-guide', riverApp: 'riverapp', eauxVives: 'eaux-vives', eauxVivesSection: 'eaux-vives', kayakingSpain: 'kayaking-spain', kayakingSpainPdf: 'kayaking-spain', wikiloc: 'wikiloc', trailCode: 'trailcode', whitewaterGuidebook: 'whitewater-guidebook', bhWhiteWater: 'bh-white-water', mayanWhitewater: 'mayan-whitewater', myMaps: 'google-my-maps' };
const SLALOM_MAP = 'https://www.google.com/maps/d/viewer?mid=1vqV5BdnBzt8wJb90o0OFlQpimuM';
/** 53 · Fuentes y créditos de la ficha: de dónde sale cada dato, con su licencia cuando la conocemos. */
export function creditsHtml(s) {
  const li = [];
  const lic = (id) => { const f = FUENTES.get(id); return f?.license && f.license.length < 60 && f.license !== '©' ? ` <small>(${esc(f.license)})</small>` : ''; };
  const src = (id, fallback) => { const f = FUENTES.get(id); return f ? `<a href="/fuentes/#${esc(id)}">${esc(f.name)}</a>${lic(id)}` : esc(fallback || id); };
  if (s.rivermap) li.push(`<b>Datos del tramo:</b> <a href="${riverMapUrl(s.rivermap.id)}" target="_blank" rel="noopener">RiverMap</a>, con datos de Riverzone y Jonathan Riddell, con licencia <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL 1.0</a>${s.rivermap.date ? ` · extracto del ${esc(s.rivermap.date)}` : ''}. <a href="/data/rivermap.json">Nuestro fichero derivado</a>, con la misma licencia.`);
  else if (s.dataSource === 'mayan-whitewater') li.push(`<b>Datos del tramo:</b> <a href="${esc(s.links?.mayanWhitewater || 'https://www.mayanwhitewater.com/')}" target="_blank" rel="noopener">Mayan Whitewater</a>, con permiso de su autor. Packrafting.cat aún no los ha comprobado en el río.`);
  else if (s.dataSource === 'sup-embalses-rios') li.push('<b>Datos del tramo:</b> libro <a href="/libros/#sup-embalses-rios">Rutas SUP en embalses y ríos</a>. Pensados para tabla de SUP; Packrafting.cat aún no los ha comprobado en el río.');
  else if (s.dataSource === 'al-sur-del-pirineo') li.push('<b>Datos del tramo:</b> libro <a href="/libros/#al-sur-del-pirineo">Al sur del Pirineo</a> (2013). Packrafting.cat aún no los ha comprobado en el río.');
  else if (s.dataSource === 'whitewater-guide') li.push(`<b>Datos del tramo:</b> <a href="${esc(s.links?.wwGuide || 'https://whitewater.guide/')}" target="_blank" rel="noopener">whitewater.guide</a>, de Mike Krutyansky y colaboradores, con permiso. Packrafting.cat aún no los ha comprobado en el río.`);
  else if (s.dataSource === 'slalom-fernando-alonso') li.push(`<b>Datos del tramo:</b> <a href="${SLALOM_MAP}" target="_blank" rel="noopener">mapa de canales de slalom</a> de Fernando Alonso Gutiérrez (2021), con permiso de su autor. Packrafting.cat aún no los ha comprobado.`);
  else li.push(`<b>Datos del tramo:</b> hoja de rutas de Packrafting.cat${s.author ? ` · ruta aportada por ${authorHtml(s.author)}` : ''}${s.reviewed ? ` · revisada por ${reviewedHtml(s.reviewed)}` : ''}.`);
  if (s.track) li.push(`<b>Trazado:</b> ${s.track.source === 'gpx' || s.links?.gpx ? `track GPS grabado en el descenso${s.links?.wikiloc ? ` (publicado en ${src('wikiloc', 'Wikiloc')})` : ''}` : `cauce de ${src('openstreetmap', 'OpenStreetMap')} © colaboradores de OpenStreetMap`}.`);
  if (s.shuttle) li.push(`<b>Logística:</b> ${Object.entries(s.shuttle).every(([m, x]) => slowRoute(x, m)) ? 'distancia calculada' : 'distancia y tiempo calculados'} con OSRM (servidor de FOSSGIS) y datos de OpenStreetMap. <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Corregir el mapa</a>`);
  if (s.points?.some((p) => p.src === 'gpx')) li.push('<b>Rápidos y puntos:</b> waypoints del track grabado; el PK lo calcula la guía sobre el trazado.');
  const ext = [...new Set(Object.keys(s.links || {}).map((k) => LINK_SRC[k]).filter((id) => id && id !== 'wikiloc' && id !== s.dataSource))];
  if (ext.length) li.push(`<b>Información enlazada:</b> ${ext.map((id) => src(id)).join(', ')}. Solo enlazamos: el contenido es de cada fuente.`);
  if (s.books?.length) li.push(`<b>Bibliografía:</b> ${s.books.map((b) => `<a href="/libros/#${encodeURIComponent(b.id)}">${esc(b.title)}</a>`).join(', ')}.`);
  if (s.topo) li.push(`<b>Topo:</b> ${src('topos-dirk', 'Topos Dirk©')}, de Dirk Höwing.`);
  for (const st of [...(s.flow?.stations || []), ...(s.flow?.references || [])]) li.push(`<b>${st.note && !st.direct ? "Caudal · referencia orientativa" : "Caudal"}:</b> ${st.url ? `<a href="${esc(st.url)}" target="_blank" rel="noopener">${esc(st.name || st.src)}</a>` : esc(st.name || st.src)}${st.label ? ` · ${esc(st.label)}` : ''}${lic(st.src) || lic(String(st.src).split('-')[0])}. Valores en tiempo real sin validar.`);
  if (s.flow?.min || s.flow?.good || s.flow?.max) li.push(s.rivermap ? '<b>Rangos de caudal:</b> RiverMap.' : s.dataSource === 'whitewater-guide' ? '<b>Rangos de caudal:</b> whitewater.guide.' : '<b>Rangos de caudal:</b> Packrafting.cat y, si se indica, Rivermap.');
  if (s.start) li.push(`<b>Meteo:</b> ${src('open-meteo', 'Open-Meteo')} y ${src('windy', 'Windy')}. <b>Perfil:</b> altitudes del GPS o de Open-Meteo (Copernicus DEM).`);
  li.push('<b>Mapas:</b> © colaboradores de OpenStreetMap (ODbL), OpenTopoMap (CC BY-SA) e imágenes de Esri.');
  if (s.gallery?.length || s.image) li.push('<b>Fotos:</b> crédito del autor en la galería o Packrafting.cat (Google Fotos), según corresponda.');
  if (s.spotify) li.push('<b>Música:</b> reproductor de Spotify.');
  return `<section id="creditos" class="tr-block tr-credits"><h2>Fuentes y créditos</h2><ul>${li.map((x) => `<li>${x}</li>`).join('')}</ul><p class="note">Todas las fuentes que usa la guía, con sus licencias: <a href="/fuentes/">/fuentes/</a>.</p></section>`;
}

export const riverSlug = (s) => slug(s.river) || 'rio';
// Ríos con página: si la columna Zona es un río (p. ej. «Ara»), el lugar enlaza a su página y no a una búsqueda.
let RIVER_SLUGS = new Set();
// Países con página, también los que solo tienen tramos de RiverMap.
let PLACES = new Set();
const countryHref = (c) => (PLACES.has(placePath(c)) ? placePath(c) : placeMapHref(c));
/** Ruta de la página completa: /rios/<río>/<tramo>/ (el tramo es el id fijo sin el prefijo del río). */
export function pagePath(s) {
  const r = riverSlug(s);
  const sub = s.id.startsWith(`${r}-`) && s.id.length > r.length + 1 ? s.id.slice(r.length + 1) : s.id;
  return `/rios/${r}/${sub}/`;
}

async function template(publicDir) {
  const html = await readFile(path.join(publicDir, 'guia', 'index.html'), 'utf8');
  return {
    head: html.slice(0, html.indexOf('<section class="hero-guide">')).replace(' aria-current="page"', ''),
    foot: html.slice(html.indexOf('<footer')),
  };
}

function withMeta(head, { title, desc, url, image, noindex, extraHead = '' }) {
  return head
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:type" content=")[^"]*/, '$1article')
    .replace(/(<meta property="og:image" content=")[^"]*/, `$1${esc(image)}`)
    .replace(/(<meta name="twitter:image" content=")[^"]*/, `$1${esc(image)}`)
    // Sin fijar la versión de guia.css: si cambia en /guia/index.html, las fichas no deben quedarse sin estilos.
    .replace(/<link rel="stylesheet" href="\/css\/guia\.css(?:\?v=\d+)?">/, (m) => `${m}
  <link rel="stylesheet" href="/vendor/leaflet/leaflet.css">
  <link rel="stylesheet" href="/css/tramo.css?v=25">
  <link rel="stylesheet" href="/css/flow.css?v=8">
  <link rel="stylesheet" href="/css/engagement.css?v=2">${noindex ? '\n  <meta name="robots" content="noindex">' : ''}${extraHead}`)
    .replace('<body class="page-guide">', '<body class="page-guide page-tramo">');
}

// Imagen de compartir (WhatsApp, Telegram, redes): la foto destacada recortada a 1200×630 y comprimida
// (-l65: calidad JPEG 65) para que pese poco; WhatsApp descarta las imágenes de más de ~300 KB y entonces
// enseña el icono del sitio.
const ogImage = (s, site) => (s.image ? s.image.replace(/=[^/=]*$/, '') + '=w1200-h630-p-l65-no-gm' : `${site}/img/og-default.jpg`);
const summary = (s) => {
  const bits = [s.grade && (s.flatwater ? 'Aguas tranquilas' : `Grado ${s.grade}`), s.km && `${fmtKm(s.km)} km`, [s.region, s.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const t = [bits, s.description].filter(Boolean).join('. ');
  return t.length > 200 ? t.slice(0, 197).replace(/\s+\S*$/, '') + '…' : t;
};
const pointLinks = (p) => `<span class="pt-links"><a class="mini" href="${gPoint(p)}" target="_blank" rel="noopener">Ver en Google Maps</a><a class="mini" href="${gRoute(p)}" target="_blank" rel="noopener">Cómo llegar</a></span>`;
const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Clave para agrupar descensos del mismo tramo (mismo río y mismo nombre de tramo). */
export const descentKey = (river, section) => `${norm(river)}|${norm(section)}`;
const waze = (p) => `https://waze.com/ul?ll=${p[0]},${p[1]}&navigate=yes`;
const fmtCoord = (p) => `${p[0].toFixed(5)}, ${p[1].toFixed(5)}`;
const fmtDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Compañero con su avatar (o inicial) y enlace a su ficha. */
const avatarHtml = (c) => (c.avatar
  ? `<img class="cp-av" src="${esc(/googleusercontent/.test(c.avatar) ? c.avatar.replace(/=[^/=]*$/, '') + '=w64-h64-p' : c.avatar)}" alt="" width="32" height="32" loading="lazy" referrerpolicy="no-referrer">`
  : `<span class="cp-av cp-ini" aria-hidden="true">${esc(c.name.charAt(0))}</span>`);
/** Avatares de quien firma las crónicas (los rellena buildSectionPages). */
let PEOPLE = new Map();
/** Miniaturas y títulos de los blogs (/data/blogs.json, scripts/blog-feeds.mjs). */
let BLOGS = { items: {}, own: {} };
const ownPost = (u) => BLOGS.own?.[u.replace(/[?#].*$/, '').replace(/\/+$/, '')] || {};
const blogThumb = (b) => (b.secs.length === 1 || !ownPost(b.url).img) && b.secs.find((s) => s.image && !PLACEHOLDER_IMG.test(s.image) && /^https:\/\/lh3\.googleusercontent\.com\//.test(s.image))?.image.replace(/=[^/=]*$/, '').concat('=w320-h200-c') || ownPost(b.url).img;
const cronAvatar = (id) => (PEOPLE.has(id) ? avatarHtml(PEOPLE.get(id)) : '');
const crewChip = (c) => `<a class="cp-chip" href="/companeros/${encodeURIComponent(c.id)}/">${c.avatar
  ? `<img class="cp-av" src="${esc(/googleusercontent/.test(c.avatar) ? c.avatar.replace(/=[^/=]*$/, '') + '=w48-h48-p' : c.avatar)}" alt="" width="24" height="24" loading="lazy" referrerpolicy="no-referrer">`
  : `<span class="cp-av cp-ini">${esc(c.name.charAt(0))}</span>`}${esc(c.name)}</a>`;
const othersHtml = (n, crew) => (n ? ` <span class="muted">${crew.length ? 'y ' : ''}${n} ${n === 1 ? 'compañero' : 'compañeros'}${crew.length ? ' más' : ''}</span>` : '');
const crewHtml = (crew, others = 0) => (crew.length || others ? `<p class="tr-crew"><span class="muted">Con</span> ${crew.map(crewChip).join('')}${othersHtml(others, crew)}</p>` : '');
/** Un descenso de la lista: fecha, compañeros y álbumes. La misma estructura la pinta public/js/descensos.js. */
const descentHtml = (x) => `<li data-d="${x.d}"><a class="tr-d-date" href="/calendario/?dia=${x.d}">${esc(fmtDate(x.d))}</a>${(x.info || []).map(descentInfoHtml).join('')}${crewHtml(x.crew, x.others)}${x.albums.length
  ? `<p class="tr-albums">${x.albums.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">📷 Álbum de fotos${x.albums.length > 1 ? ` ${i + 1}` : ''}</a>`).join('')}</p>` : ''}</li>`;
/** Compañeros del tramo que no están en ningún descenso con fecha. */
function restCrew(s, rows, all) {
  if (!rows.length) return '';
  const seen = new Set(rows.flatMap((x) => x.crew.map((c) => c.id)));
  return crewHtml(all.filter((c) => !seen.has(c.id)), rows.some((x) => x.others) ? 0 : s.companionsOthers || 0);
}

/**
 * Descensos con un álbum que no es el de la ficha, del más nuevo al más antiguo: [{ d, albums, read, only }].
 * «read»: álbumes de los que se enseñan fotos (si ese día el mismo álbum es también de otro tramo, solo se enlaza).
 * «only»: el álbum es solo de ese día, así que valen también sus fotos sin fecha.
 */
export function photoDays(s, entries, uses) {
  const seen = new Set([...(s.albums || []), s.links?.photos, s.links?.photos2]), days = new Map();
  for (const e of [...entries].sort((a, b) => b.d.localeCompare(a.d))) for (const u of e.f || []) {
    if (seen.has(u) || !/^https:\/\/photos\.(app\.goo\.gl|google\.com)\//.test(u) || !/^\d{4}-\d{2}-\d{2}$/.test(e.d)) continue;
    seen.add(u);
    if (!days.has(e.d)) days.set(e.d, { d: e.d, albums: [], read: [], only: true });
    const o = days.get(e.d), all = uses.get(u) || [];
    o.albums.push(u);
    if (all.every((x) => x.d !== e.d || x.id === e.id)) o.read.push(u);
    if (all.some((x) => x.d !== e.d)) o.only = false;
  }
  return [...days.values()];
}
const photoDaysHtml = (days) => (days?.length ? `
          <div class="tr-dias">${days.map((x) => `<div class="tr-dia" data-d="${x.d}" data-albums="${esc(JSON.stringify(x.read))}"${x.only ? ' data-only="1"' : ''}><h3><a href="/calendario/?dia=${x.d}">${esc(fmtDate(x.d))}</a> <span class="tr-nuevo" hidden>Álbum nuevo</span></h3>
            <div class="tr-gal-dia" hidden></div>
            <p class="tr-albums">${x.albums.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">📷 Álbum de fotos${x.albums.length > 1 ? ` ${i + 1}` : ''}</a>`).join('')}</p></div>`).join('')}</div>` : '');

/** Todas las zonas de un tramo, cada una con su página o, si no tiene, con el mapa filtrado. */
function zoneLinks(s) {
  const cs = countryList(s.country, s.countries), at = new Map(placesOf(s).map(([c, z]) => [z, c]).reverse());
  return zoneTrail(s, cs).map((l) => l.filter((z) => !regionIsCountry(z, cs)).map((z) => {
    const c = at.get(z) || s.country, p = placePath(c, z);
    return c ? `<a href="${esc(PLACES.has(p) ? p : placeMapHref(c, z))}" title="Rutas de packraft y kayak en ${esc(z)}"${noTr(z)}>${esc(z)}</a>` : esc(z);
  }).join(', ')).filter(Boolean).join(' · ');
}

function sectionPage(s, siblings, t, site, rows = [], crewOf = () => []) {
  // Días en el río: los del calendario o, si no hay ninguno, la fecha de la hoja.
  const days = rows.map((x) => x.d);
  const all = [...new Set([...days, ...(rows.cm || [])])].sort().reverse(); // con los de la comunidad
  const url = `${site}${s.page}`;
  const title = `${s.river} · ${s.section}`;
  const place = [s.area, s.region, s.country].filter(Boolean).join(', ');
  const mapHref = `/?t=${encodeURIComponent(s.id)}`;
  const riverHref = `/rios/${riverSlug(s)}/`;
  const crumbs = [
    ['/guia/', 'Guía'],
    s.country && [countryHref(s.country), s.country],
    ...placesOf(s).filter(([c, z]) => z === s.region && PLACES.has(placePath(c, z))).slice(0, 1).map(([c, z]) => [placePath(c, z), z]),
    [riverHref, s.river],
  ].filter(Boolean);
  const rates = [['General', s.rating], ['Aguas bravas', s.ratingWW], ['Paisaje', s.ratingScenery]].filter(([, n]) => n);
  const facts = [
    s.grade && ['Dificultad', gradeHtml(s, s.engagement ? engagementHtml(s.engagement, s.links, '') : '')],
    s.split ? ['Distancia', splitHtml(s.split, (k) => `<span data-km="${k}">${fmtKm(k)} km</span>`)] : s.km && ['Distancia', `<span data-km="${s.km}">${fmtKm(s.km)} km</span>`],
    trackFact(s, (k) => `<span data-km="${k}">${fmtKm(k)} km</span>`),
    (s.duration || s.durationEst) && ['Duración', durationHtml(s)],
    ...characterFacts(s),
    s.transport && ['Transporte', transportHtml(s.transport)],
    shuttleHtml(s) && ['Logística', shuttleHtml(s, (k) => `<span data-km="${k}">${fmtKm(k)} km</span>`)],
    s.packrafts?.length && [s.packrafts.length > 1 ? 'Packrafts' : 'Packraft', boatsHtml(s.packrafts)],
    s.topo && ['Topo Dirk©', topoHtml(s.topo, s)],
    s.slalom && ['Track', '<span class="loop-badge" title="Campo de slalom: se rema en circuito, con embarque y desembarque en el mismo sitio. La distancia y la duración son orientativas.">🏁 Campo de slalom</span> <a class="fact-sub" href="/canales-slalom/">Todos los canales</a>'],
    !s.slalom && s.track?.loop && ['Track', loopBadge(s) + loopToggleHtml(s.split)],
    rates.length && ['Valoración', rates.map(([k, n]) => `<span class="fact-rate"><span>${k}</span> <span class="stars">${stars(n)}</span></span>`).join('')],
    (s.basin || s.basinChain) && ['Cuenca', basinHtml(s.basin, s.basinChain)],
  ].filter(Boolean);
  // Lo que decide si se va: arriba, junto al caudal. El resto, en la tabla de «Información».
  const key = facts.filter(([k]) => ['Dificultad', 'Distancia', 'Duración'].includes(k));
  const factsHtml = (list) => list.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  const f = s.flow || {};
  // El rango de RiverMap puede ser de otra estación que la de la hoja (range-gauge.mjs la pone la primera): se nombra la que da el caudal.
  const first = f.stations?.[0];
  const moved = !!f.gauge && !!f.station?.id && !!first?.id && `${first.src}:${first.id}` !== `${f.station.src}:${f.station.id}`;
  const gauge = moved ? { name: first.label || first.name, url: first.url } : { name: f.gauge, url: f.gaugeUrl };
  const live = (f.stations || []).length > 0 || (f.references || []).length > 0 || !!f.gaugeUrl || !!s.links?.rivermap;
  const hasFlow = f.min || f.good || f.max || f.gauge || live;
  const draft = s.blogState === 'draft';
  const links = LINKS.filter(([k]) => s.links?.[k] && !(k === 'video' && s.videos?.length)).map(([k, label, cls]) =>
    k === 'blog' && draft
      ? `<a class="btn draft" href="${esc(s.links[k])}" target="_blank" rel="noopener">${srcIcon(k)}${label} <small>· en construcción</small></a>`
      : `<a class="btn ${cls || ''}" href="${esc(s.links[k])}" target="_blank" rel="noopener">${srcIcon(k)}${label}</a>`).join('');
  const others = siblings.filter((x) => x.id !== s.id);
  const data = {
    id: s.id, start: s.start, end: s.end, track: !!s.track, loop: !!s.track?.loop, kind: s.kind || null, flatwater: !!s.flatwater, gmin: s.gmin ?? null, gmax: s.gmax ?? null, grade: s.grade || null, profileRef: s.profileRef || null, color: colorFor(s), flow: live || f.ranges?.length ? { min: f.min || null, good: f.good || null, max: f.max || null, units: f.units || null, gauge: f.gauge || null, gaugeUrl: f.gaugeUrl || null, stations: f.stations || null, ...(f.references?.length ? { references: f.references } : {}), station: f.station || null, ranges: f.ranges || null, ...(f.rangeStation ? { rangeStation: f.rangeStation } : {}) } : null, links: live && s.links?.rivermap ? { rivermap: s.links.rivermap } : null,
    image: s.image, imageFull: s.imageFull, imageAlt: s.imageAlt || title, imageCaption: s.imageCaption, gallery: s.gallery || null, albums: s.albums || null, highlights: s.highlights || null, blog: s.links?.blog || null, draft: s.blogState === 'draft', blogState: s.blogState || null, river: s.river, section: s.section,
    title, url, km: s.track?.km || s.km || null, split: s.split || null,
    points: (s.points || []).filter((p) => p.lat != null).map((p) => ({ t: p.type, n: p.name, g: p.grade, pk: p.pk, la: p.lat, lo: p.lon })),
    variants: (s.variants || []).map((v) => ({ id: v.id, n: v.name, km: v.km, start: v.start, end: v.end, track: v.track, loop: v.loop, kind: s.kind || null })),
  };
  const vars = s.variants || [];
  const myMapsMid = (s.links?.myMaps || '').match(/[?&]mid=([\w-]+)/)?.[1];
  const hz = hazardInfo(s);
  const hasProfile = s.start || vars.some((v) => v.track); // sin embarque no hay mapa, perfil ni previsión: la ficha lo dice y pide el sitio
  const editHref = `/editar/?t=${encodeURIComponent(s.id)}`;
  const nav = [['#informacion', 'Información'], hz && ['#peligros', hz.level === 'info' ? 'Rápidos' : '⚠️ Peligros'], ['#puntos', keyPoints(s.points).length ? `Rápidos y puntos (${keyPoints(s.points).length})` : 'Waypoints'], vars.length && ['#variantes', `↔ Variantes (${vars.length})`], hasProfile && ['#perfil', 'Perfil'], hasFlow && ['#caudal', 'Caudal'], s.start && ['#meteo', 'Meteo'],
    (s.wikilocId || myMapsMid) && ['#mapas', 'Wikiloc y My Maps'], (s.gallery?.length || rows.photoDays?.length) && ['#galeria', 'Galería'], ['#tracks', 'Tracks'], ['#descensos', 'Descensos'], s.chronicles?.length && ['#cronicas', 'Crónicas'], s.videos?.length && ['#videos', 'Vídeos'], links && ['#enlaces', 'Enlaces'], siblings.length > 1 && ['#otros', 'Otros tramos'], ['#comunidad', 'Valoraciones'], s.spotify && ['#musica', '🎵 Música'], s.books?.length && ['#bibliografia', '📚 Bibliografía'], ['#creditos', 'Créditos'], ['#compartir', 'Compartir']].filter(Boolean);
  const endKm = s.track?.km || s.km;
  const wps = [
    s.start && { pk: 0, type: 'Embarque', name: s.putIn, p: s.start },
    s.end && { pk: endKm, type: 'Desembarque', name: s.takeOut, p: s.end },
  ].filter(Boolean);
  const share = (() => {
    const text = `${title} — The River Guide by Packrafting.cat`;
    const u = encodeURIComponent(url), tt = encodeURIComponent(text);
    return [['WhatsApp', `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, 'wa'], ['Telegram', `https://t.me/share/url?url=${u}&text=${tt}`, 'tg'],
      ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`, 'fb'], ['X', `https://x.com/intent/post?url=${u}&text=${tt}`, 'x']]
      .map(([n, h, c]) => `<a class="sh sh-${c}" href="${h}" target="_blank" rel="noopener">${n}</a>`).join('')
      + `<a class="sh" href="mailto:?subject=${tt}&amp;body=${encodeURIComponent(`${text}\n${url}`)}">Email</a><button class="sh" type="button" data-copy="${esc(url)}">Copiar enlace</button><button class="sh sh-native" type="button" data-native hidden>Más (Instagram…)</button>`;
  })();

  return withMeta(t.head, { title: `${title} · The River Guide`, desc: summary(s) || `Tramo de río para packraft y kayak: ${title}.`, url, image: ogImage(s, site), noindex: !s.verified,
    extraHead: crumbsLd([...crumbs, [s.page, s.section]], site) }) + `
  <main class="tramo">
    ${s.image && !PLACEHOLDER_IMG.test(s.image) ? `<button type="button" class="tr-hero" data-gallery style="--hero-bg:url('${esc(s.image)}')" title="Ver la foto en grande"><img src="${esc(s.image)}" alt="${esc(data.imageAlt)}" referrerpolicy="no-referrer" onerror="var d=document.createElement('div');d.className='tr-hero tr-hero-empty tr-hero-logo';d.innerHTML='&lt;img src=&quot;${LOGO}=w240-h240&quot; alt=&quot;&quot; referrerpolicy=&quot;no-referrer&quot;&gt;';this.closest('.tr-hero').replaceWith(d)"><span class="hero-zoom" aria-hidden="true">⤢</span></button>` : `<div class="tr-hero tr-hero-empty tr-hero-logo" role="img" aria-label="Packrafting.cat: tramo sin foto todavía"><img src="${LOGO}=w240-h240" alt="" referrerpolicy="no-referrer"></div>`}
    <div class="wrap">
      <nav class="tr-crumbs" aria-label="Migas de pan">${crumbs.map(([h, l]) => `<a href="${esc(h)}">${esc(l)}</a>`).join('<span>›</span>')}<span>›</span><b>${esc(s.section)}</b></nav>
      <header class="tr-head">
        <div>
          <h1><a class="tr-river" href="${esc(riverHref)}">${esc(s.river)}</a> <span class="tr-name">${esc(s.section)}</span>${s.kind ? ` <small class="route-kind">${esc(KIND[s.kind] || 'Otro')}</small>` : ''}</h1>
          ${place ? `<p class="tr-place">${[
            countryList(s.country, s.countries).map((c) => `<a href="${countryHref(c)}" title="Rutas de packraft y kayak en ${esc(c)}">${esc(c)}</a>`).join(' · '),
            zoneLinks(s),
            s.area && (RIVER_SLUGS.has(slug(s.area))
              ? `<a href="/rios/${slug(s.area)}/" title="Río ${esc(s.area)}: todos sus tramos">${esc(s.area)}</a>`
              : `<a href="/?${new URLSearchParams({ q: s.area })}" title="Ver en el mapa los tramos de «${esc(s.area)}»">${esc(s.area)}</a>`),
          ].filter(Boolean).join('<span class="sep">›</span>')}</p>` : ''}
        </div>
        <div class="tr-actions">
          ${s.start ? `<a class="btn primary" href="${mapHref}" data-to-map>Ver en el mapa</a>` : s.source?.row ? `<a class="btn primary" href="${editHref}">Añadir la ubicación</a>` : ''}
          ${s.gallery?.length ? `<button type="button" class="btn gallery-btn" data-mosaic>▦ Galería (${s.gallery.length + (s.image && !s.gallery.includes(String(s.image).replace(/=[^/=]*$/, '')) ? 1 : 0)})</button>` : ''}
          ${s.links?.blog ? `<a class="btn ${draft ? 'draft' : ''}" href="${esc(s.links.blog)}" target="_blank" rel="noopener">📖 Artículo en el blog${draft ? ' <small>· en construcción</small>' : ''}</a>` : ''}
          <a class="btn" href="#compartir">Compartir</a>
        </div>
        ${s.kind === 'river' ? '<div data-flow-status></div>' : ''}
        ${key.length ? `<dl class="tr-key">${factsHtml(key)}</dl>` : ''}
        <div id="cm-bar-slot"></div>
      </header>
      ${hazardBox(s)}
      ${s.verified ? '' : '<p class="warn">Tramo pendiente de revisar por Packrafting.cat: datos orientativos.</p>'}
      ${riverMapNote(s)}
      ${s.done === false ? '<p class="warn nr-warn">🧭 <b>Tramo de guía, aún no lo hemos bajado.</b> Los datos vienen de otras fuentes y no los hemos comprobado en el río: tómalos como orientativos.</p>' : ''}
      <nav class="tr-jump" aria-label="En esta página">${nav.map(([h, l]) => `<a href="${h}">${l}</a>`).join('')}</nav>

      <div class="tr-grid">
        <div class="tr-main">
          <section id="informacion" class="tr-block">
            <dl class="facts tr-facts">${factsHtml(facts.filter((x) => !key.includes(x)))}</dl>
            ${extraHtml(s, { open: true })}
          </section>
          <section id="puntos" class="tr-block"><h2>Rápidos, peligros y waypoints${s.points?.length ? ` <small>${s.points.length + wps.length}</small>` : ''}</h2>
            <div class="tr-table-wrap"><table class="tr-wps">
              <thead><tr><th>PK</th><th>Punto</th><th>Tipo</th><th>Lat / Lon</th></tr></thead>
              <tbody>${(() => {
                // Embarque y desembarque: además del enlace de las coordenadas, «Cómo llegar» y Waze.
                const go = (p) => `<span class="wp-go"><a href="${gRoute(p)}" target="_blank" rel="noopener">Cómo llegar</a><a href="${waze(p)}" target="_blank" rel="noopener">Waze</a></span>`;
                const rows = [
                  ...wps.map((w) => {
                    const end = w.type === 'Desembarque';
                    return { pk: w.pk, end, ll: w.p, cls: `pt-row ${end ? 'wp-end' : 'wp-start'}`, html: `<td class="wp-pk">${pk2(w.pk)}</td><td class="wp-name"><b>${end ? 'Fin' : 'Inicio'}</b>${w.name ? `<small class="pt-desc">${esc(w.name)}</small>` : ''}</td><td class="wp-ico"><span class="wp-ic ${end ? 'wp-out' : 'wp-in'}" title="${w.type}" aria-label="${w.type}">${end ? '🏁' : '▶'}</span><small>${w.type}</small></td><td class="wp-ll"><a class="mono" href="${gPoint(w.p)}" target="_blank" rel="noopener" title="Abrir en Google Maps">${fmtCoord(w.p)}</a>${go(w.p)}</td>` };
                  }),
                  ...pointRows(s.points, gPoint),
                ];
                // Inicio primero y fin al final; el resto por PK (los que no tienen PK, detrás).
                rows.sort((a, b) => (a.end ? 1 : 0) - (b.end ? 1 : 0) || (a.pk ?? 1e9) - (b.pk ?? 1e9));
                return rows.map((r) => `<tr class="${r.cls}"${r.ll ? ` data-ll="${r.ll[0]},${r.ll[1]}" tabindex="0" title="Ver en el mapa"` : ''}>${r.html}</tr>`).join('');
              })()}</tbody>
            </table></div>
            ${s.end || !s.start ? '' : '<p class="note">Falta la coordenada del desembarque en la hoja.</p>'}
            <p class="note">${s.points?.length ? 'PK en km, calculado sobre el track del tramo; pulsa una fila para verla en el mapa. Los puntos marcados «GPX» son waypoints del track grabado; el resto, de la hoja de Packrafting.cat. ' : 'Aún no tenemos rápidos ni peligros situados en este tramo. '}Los ríos cambian (crecidas, árboles caídos): <a href="mailto:info@packrafting.cat?subject=${encodeURIComponent(`Rápidos y peligros · ${s.river} · ${s.section}`)}">avísanos de cualquier cambio →</a></p>
          </section>
          ${vars.length ? `<section id="variantes" class="tr-block"><h2>↔ Variantes y GPX <small>${vars.length}</small></h2>
            <p class="note">Otras formas de hacer este tramo: embarques y desembarques alternativos, y descensos más cortos o más largos. Sus embarques y desembarques también están en la tabla de puntos, con su PK.</p>
            <ul class="tr-variants">${vars.map((v) => `<li data-v="${esc(v.id)}">
              <div class="vt"><b>${esc(v.name)}</b>${v.putIn || v.takeOut ? `<small>${esc(v.putIn || '¿?')} → ${esc(v.takeOut || '¿?')}</small>` : ''}</div>
              <div class="vm">${[v.km && `${fmtKm(v.km)} km`, v.grade && `Grado ${esc(v.grade)}`, v.drop != null && v.grad != null && `${Math.round(v.drop)} m de desnivel · ${String(v.grad).replace('.', ',')} m/km`,
                v.days.length ? `${v.days.length} ${v.days.length === 1 ? 'descenso' : 'descensos'}: ${v.days.slice(-3).reverse().map((d) => `<a href="/calendario/?dia=${d}">${fmtDate(d)}</a>`).join(', ')}${v.days.length > 3 ? '…' : ''}` : (v.done ? '' : 'sin descenso registrado'),
                v.track ? (v.gps ? 'track GPS' : 'trazado por el cauce') : 'sin trazado'].filter(Boolean).join(' · ')}</div>
              <div class="vb">${v.track || v.start ? `<button type="button" class="btn mini" data-vmap="${esc(v.id)}">Ver en el mapa</button>` : ''}${v.track ? `<button type="button" class="btn mini" data-vprof="${esc(v.id)}">Perfil</button>` : ''}${v.links.gpx ? `<a class="btn mini" href="${esc(v.links.gpx)}" download>⬇ GPX</a>` : ''}${v.links.kml ? `<a class="btn mini" href="${esc(v.links.kml)}">KML</a>` : ''}${v.links.wikiloc ? `<a class="btn mini" href="${esc(v.links.wikiloc)}" target="_blank" rel="noopener">Wikiloc</a>` : ''}${v.links.blog ? `<a class="btn mini" href="${esc(v.links.blog)}" target="_blank" rel="noopener">📖 Blog</a>` : ''}</div>
            </li>`).join('')}</ul>
          </section>` : ''}
          ${s.description ? `<section class="tr-block"><h2>Descripción</h2><p>${esc(s.description)}</p></section>` : ''}
          ${hz?.level === 'info' ? `<section id="peligros" class="tr-block"><h2>Rápidos y puntos de interés</h2><p>${esc(s.highlights)}</p></section>` : ''}
          ${hasProfile ? `<section id="perfil" class="tr-block"><h2>Perfil altimétrico</h2>
            ${vars.some((v) => v.track) ? `<div class="tr-pvar" role="group" aria-label="Perfil de"><button type="button" class="chip" data-vprof="" aria-pressed="true">Este tramo</button>${vars.filter((v) => v.track).map((v) => `<button type="button" class="chip" data-vprof="${esc(v.id)}" aria-pressed="false">${esc(v.name)}</button>`).join('')}</div>` : ''}
            <div id="tr-profile" class="tr-profile"><p class="note">Calculando el perfil…</p></div>
          </section>` : ''}


        </div>
        <aside class="tr-side">
          <section id="mapa" class="tr-block">
            ${s.start ? `<div id="tr-map" class="tr-map" role="img" aria-label="Mapa del tramo"></div>
            <ul class="tr-legend" aria-label="Leyenda del mapa">
              <li><i class="lg-dot" style="background:${colorFor(s)}"></i>Embarque</li>
              ${s.end ? '<li><i class="lg-dot" style="background:#c0392b"></i>Desembarque</li>' : ''}
              ${s.track ? `<li><i class="lg-line"></i>${s.track.source === 'gpx' ? 'Track GPS del descenso' : 'Cauce (OpenStreetMap, orientativo)'}</li>` : ''}
              ${s.end && !s.track ? '<li><i class="lg-line lg-dash"></i>Línea recta de embarque a desembarque (no es el recorrido)</li>' : ''}
              ${s.end || s.track ? '<li><i class="lg-arrow" aria-hidden="true">➤</i>Sentido de la corriente</li>' : ''}
            </ul>
            <p class="note">${s.track?.source === 'gpx' ? (s.split && s.split.mode !== 'canal' ? 'El track es el grabado durante el descenso. El mapa muestra solo el tramo por el río; con el botón «Ver en el mapa toda la ruta» de la ficha se añade la aproximación o la vuelta fuera del río (en naranja punteado). ' : 'El track es el grabado durante el descenso; si incluye aproximación o vuelta fuera del río (a pie, en bici…), esa parte va en naranja punteado. ') : ''}<a href="${mapHref}" data-to-map>Abrir en el mapa completo →</a></p>` : `<h2>Mapa</h2><p>Aún no sabemos dónde empieza este tramo, así que no sale en el mapa.</p>${s.source?.row ? `<p><a href="${editHref}">¿Lo conoces? Añade la ubicación</a></p>` : ''}`}
          </section>
          <section id="otros" class="tr-block tr-others"><h2>Tramos del ${esc(s.river)} <small>${siblings.length}</small></h2>
            <ol>${siblings.map((x) => `<li${x.id === s.id ? ' class="cur" aria-current="page"' : ''}><a href="${esc(x.page)}">${thumbImg(x)}<i class="gb ${gradeClass(x)}">${esc(x.grade || '–')}</i><span>${rmIcon(x)}${esc(x.section)}${x.km ? ` <small>${fmtKm(x.km)} km</small>` : ''}</span></a></li>`).join('')}</ol>
            <p><a href="${riverHref}">Página del río ${esc(s.river)} →</a></p>
          </section>
        </aside>
      </div>

      <div class="tr-full">
      ${hasFlow ? `<section id="caudal" class="tr-block"><h2>Caudal</h2>
        ${f.min || f.good || f.max ? ((row) => (rangeInBlock(f) ? `<noscript>${row}</noscript>` : row))(`<div class="flow">${f.min ? `<span><small>Mín.</small>${esc(f.min)}</span>` : ''}${f.good ? `<span class="good"><small>Óptimo</small>${esc(f.good)}</span>` : ''}${f.max ? `<span><small>Máx.</small>${esc(f.max)}</span>` : ''}${f.units ? `<em>${esc(f.units)}</em>` : ''}</div><p class="note">${f.references?.length ? `Rangos del medidor ${s.rivermap ? "que usa RiverMap" : "propio"}${f.gauge ? " (" + esc(f.gauge) + ")" : ""}; no aplicables a ${s.rivermap ? "la estación oficial de esta ficha" : "las estaciones orientativas"}.` : (s.rivermap || moved ? "Rango orientativo de RiverMap.": s.dataSource === "sup-embalses-rios" ? "Rango orientativo del libro «Rutas SUP en embalses y ríos»." : s.dataSource === "al-sur-del-pirineo" ? "Rango orientativo del libro «Al sur del Pirineo»." : "Rango orientativo de Packrafting.cat.")}</p>`) : ''}
        ${gauge.name ? `<p>Medidor: ${gauge.url ? `<a href="${esc(gauge.url)}" target="_blank" rel="noopener">${esc(gauge.name)} ↗</a>` : esc(gauge.name)}</p>` : ''}
        ${live ? '<div data-flow-live></div>' : ''}
      </section>` : ''}
      ${s.start ? `<section id="meteo" class="tr-block"><h2>Previsión meteorológica <small>en el embarque</small></h2>
            ${s.start ? `<div class="wx-switch" role="tablist" aria-label="Fuente de la previsión"><button type="button" role="tab" data-wx="openmeteo" aria-selected="true">Open-Meteo</button><button type="button" role="tab" data-wx="windy" aria-selected="false">Windy</button></div>` : ''}
            <div id="tr-weather" class="tr-weather" data-wx-pane="openmeteo"><p class="note">Cargando la previsión…</p></div>
            <div id="tr-windy" class="tr-windy" data-wx-pane="windy" hidden></div>
            ${s.start ? `<p class="note wx-note">Datos: <span data-wx-src>Open-Meteo</span>. Puedes elegir la fuente por defecto en <a href="/ajustes/">Ajustes</a>. <a href="https://www.windy.com/${s.start[0].toFixed(3)}/${s.start[1].toFixed(3)}?${s.start[0].toFixed(3)},${s.start[1].toFixed(3)},10" target="_blank" rel="noopener">Abrir en Windy ↗</a></p>` : ''}
          </section>` : ''}
          ${s.wikilocId || myMapsMid ? `<section id="mapas" class="tr-block"><h2>Mapas de Wikiloc y Google My Maps</h2>
            <div class="tr-embeds">${s.wikilocId ? `<div><h3>Track en Wikiloc</h3>${embedHtml({ site: 'wikiloc', cls: 'tr-embed', title: 'Track en Wikiloc', src: `https://www.wikiloc.com/wikiloc/embedv2.do?id=${s.wikilocId}&elevation=on&images=on&maptype=H`, href: s.links?.wikiloc || `https://www.wikiloc.com/wikiloc/view.do?id=${s.wikilocId}` })}</div>` : ''}
            ${myMapsMid ? `<div><h3>Mapa en Google My Maps</h3>${embedHtml({ site: 'google', cls: 'tr-embed', title: 'Mapa en Google My Maps', src: `https://www.google.com/maps/d/embed?mid=${myMapsMid}`, href: `https://www.google.com/maps/d/viewer?mid=${myMapsMid}` })}</div>` : ''}</div>
          </section>` : ''}
          ${(() => {
        const days = photoDaysHtml(rows.photoDays);
        if (!s.gallery?.length) return days && `<section id="galeria" class="tr-block"><h2>Galería de imágenes</h2>${days}</section>`;
        const all = tramoPhotos(s);
        return `<section id="galeria" class="tr-block"><h2>Galería de imágenes <small>${all.length}</small></h2>${days}${days ? '<h3>Más fotos del tramo</h3>' : ''}
          <div class="tr-gal">${all.map((u, i) => `<button type="button" data-i="${i}" aria-label="Foto ${i + 1}"${i >= 3 ? ' class="gal-more" hidden' : ''}><img loading="lazy" src="${esc(u.mosaic || u.thumb || u.src)}" alt="${esc(u.alt || title)}" referrerpolicy="no-referrer"${u.url ? ` onerror="this.parentElement.textContent='Ver foto en Wikiloc'"` : ''}></button>`).join('')}</div>
          ${all.length > 3 ? `<p class="gal-actions"><button type="button" class="btn" data-gal-more aria-expanded="false">Ver más fotos (${all.length - 3})</button></p>` : ''}
          <p class="note">${s.gallery.some(u => typeof u === 'object' && u.url) ? 'Fotos aportadas por el autor de la ruta · originales en Wikiloc disponibles en el visor.' : 'Fotos de Packrafting.cat en Google Fotos.'}${(s.albums || []).map((u, i) => ` <a class="gphotos" href="${esc(u)}" target="_blank" rel="noopener">📷 Álbum en Google Fotos${s.albums.length > 1 ? ` ${i + 1}` : ''} ↗</a>`).join(' ·')}</p>
        </section>`;
      })()}
          <section id="tracks" class="tr-block"><h2>Tracks</h2>
            <div class="links">
              ${s.links?.bhWhiteWaterGpx ? `<a class="btn primary" href="${esc(s.links.bhWhiteWaterGpx)}" target="_blank" rel="noopener">Descargar GPX original · BH White Water ↗</a>` : ''}
              ${s.links?.gpx ? `<a class="btn primary" href="${esc(s.links.gpx)}" target="_blank" rel="noopener">Descargar GPX del descenso</a>` : ''}
              ${s.links?.kml ? `<a class="btn" href="${esc(s.links.kml)}" target="_blank" rel="noopener" title="Descarga el KML; se abre con Google Earth (en el ordenador, Google Earth Pro; en Google Earth web: Proyectos → Abrir → Importar archivo KML)">Descargar KML del descenso</a>` : ''}
              ${s.track && s.track.source !== 'gpx' && !s.links?.gpx ? '<button type="button" class="btn" data-gpx="track">Descargar GPX del cauce</button>' : ''}
              ${s.track && s.track.source !== 'gpx' && !s.links?.kml ? '<button type="button" class="btn" data-gpx="track-kml" title="Descarga el KML; se abre con Google Earth (en el ordenador, Google Earth Pro; en Google Earth web: Proyectos → Abrir → Importar archivo KML)">Descargar KML del cauce</button>' : ''}
              ${s.start ? '<button type="button" class="btn" data-gpx="points">Descargar GPX de embarque y desembarque</button>' : ''}
              ${s.links?.wikiloc ? `<a class="btn" href="${esc(s.links.wikiloc)}" target="_blank" rel="noopener">Track en Wikiloc ↗</a>` : ''}
            </div>
            <p class="note">${s.links?.bhWhiteWaterGpx ? 'GPX externo de BH White Water, descargado desde su web. No es un track propio de Packrafting.cat. ' : ''}${s.links?.gpx ? 'El GPX del descenso es el track registrado y aportado a Packrafting.cat. ' : s.track ? `El GPX ${s.links?.kml ? 'del cauce sale' : 'y el KML del cauce salen'} de OpenStreetMap y ${s.links?.kml ? 'es orientativo' : 'son orientativos'}. ` : ''}${s.links?.kml ? 'El KML se abre con Google Earth Pro o, en Google Earth web, desde Proyectos → Abrir → Importar archivo KML. ' : ''}${s.links?.wikiloc ? 'También está en Wikiloc.' : ''}</p>
          </section>
          <section id="descensos" class="tr-block"><h2>Descensos <small>${all.length}</small></h2>
            ${rows.length ? '' : s.rivermap ? '<p class="tr-none">Aún no lo hemos bajado: los datos son de RiverMap.</p>' : '<p class="tr-none">Aún no lo hemos bajado: la información viene de otras fuentes y de nuestro reconocimiento del tramo.</p>'}
            <ul class="tr-descents" data-descents${rows.length ? '' : ' hidden'}>${rows.map((x) => descentHtml(x)).join('')}</ul>${restCrew(s, rows, crewOf(s))}
            <p class="tr-add"><button type="button" class="btn" data-add-descent>+ Añadir un descenso</button></p>
            <p class="tr-share-info">¿Has bajado este tramo o tienes información? <a href="mailto:info@packrafting.cat?subject=${encodeURIComponent(`Información del tramo ${s.river} · ${s.section}`)}" data-share-info>Compártela con nosotros →</a></p>
          </section>
          ${s.chronicles?.length ? `<section id="cronicas" class="tr-block"><h2>Crónicas de compañeros</h2>${chroniclesHtml(s.chronicles, { thumbs: BLOGS.items, avatar: cronAvatar })}</section>` : ''}${s.videos?.length ? `<section id="videos" class="tr-block"><h2>Vídeos (${s.videos.length})</h2>${videosHtml(s.videos)}</section>` : ''}
          ${links ? `<section id="enlaces" class="tr-block"><h2>Enlaces y fuentes</h2><div class="links">${links}</div>${draft ? '<p class="draft-note">⚠️ El artículo de este tramo todavía es un borrador: puede estar incompleto o cambiar.</p>' : ''}</section>` : ''}
          <div class="tr-community"><div id="cm-slot"></div><div id="cm-support-slot"></div></div>
          ${s.spotify ? `<section id="musica" class="tr-block"><h2>🎵 Banda sonora del tramo</h2>${spotifyHtml(s.spotify)}<p class="note">La canción que elegimos para este descenso${s.spotify.title ? `: <b>${esc(s.spotify.title)}</b>` : ''}.</p></section>` : ''}
          ${s.books?.length ? `<section id="bibliografia" class="tr-block tr-biblio"><h2>📚 Bibliografía <small>${s.books.length}</small></h2>${booksSectionHtml(fullBooks(s.books), { full: true })}</section>` : ''}
          ${creditsHtml(s)}
      </div>



      <section id="compartir" class="tr-block share-block"><h2>Compartir este tramo</h2><div class="share-row">${share}</div></section>
      ${s.source?.row && !s.rivermap ? `<p class="source">Origen de los datos: hoja de rutas de Packrafting.cat, pestaña «${esc(s.source.sheet)}», fila ${s.source.row}. <a href="${SHEET}&amp;range=A${s.source.row}" target="_blank" rel="noopener">Abrir fila</a> (solo editores)</p>` : ''}
      ${s.rivermap ? '<p class="disclaimer">Datos de RiverMap, que Packrafting.cat no ha comprobado en el río. Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>' : '<p class="disclaimer">Información basada en la experiencia de los socios de Packrafting.cat. Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>'}
    </div>
  </main>
  <script type="application/json" id="tramo-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
  <script src="/vendor/leaflet/leaflet.js"></script>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/tramo.js?v=43"></script>');
}

/**
 * El <main> de la ficha de una propuesta sin publicar (public/js/vista-propuesta.js, en el navegador). siblings: los demás tramos del río, con
 * su página. sources: /data/fuentes.json. days: sus descensos (AAAA-MM-DD). Es la misma plantilla que las fichas publicadas: lo que cambie en ellas cambia también aquí.
 */
export function previewMain(s, siblings, { site, sources = [], places = [], days = [] } = {}) {
  FUENTES = new Map(sources.map((x) => [x.id, x]));
  PLACES = new Set(places);
  s.page ||= pagePath(s);
  return sectionPage(s, [...siblings, s], { head: '', foot: '' }, site, days.map((d) => ({ d, crew: [], others: 0, albums: [], info: [] })));
}

const mainBasin = (list) => {
  const c = new Map();
  for (const s of list) { const n = basinName(s.basin); if (n && !/^(mar|lago)\b/i.test(n)) c.set(n, (c.get(n) || 0) + 1); }
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
};

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const GRADE_LEGEND = [['I-II', gradeColor(2)], ['III', gradeColor(3)], ['IV', gradeColor(4)], ['V+', gradeColor(5)], ['Aguas tranquilas', AT], ['Sin grado', gradeColor(0)]];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/**
 * Página de un río (backlog 99): tramos, estadísticas, mapa con los tramos coloreados por clase,
 * estado del caudal ahora por tramo, temporada (descensos por mes), blog, Google My Maps, fuentes y vídeos.
 * `days` = descensos del río sacados del calendario ({ d, id }).
 */
function riverPage(name, list, t, site, days = []) {
  const r = riverSlug(list[0]);
  const label = list[0].kind === 'river' ? `Río ${name}` : name;
  const url = `${site}/rios/${r}/`;
  const countries = [...new Set(list.flatMap((s) => countryList(s.country, s.countries)))];
  const km = list.reduce((a, s) => a + (s.km || 0), 0);
  const named = [...list].sort((x, y) => coll.compare(x.section || '', y.section || '')); // la portada no depende del orden de los tramos
  const img = named.find((s) => s.image && s.verified) || named.find((s) => s.image);
  const verified = list.some((s) => s.verified);
  const bn = mainBasin(list);
  const h = heroPic(img);
  // Cadena de afluentes más repetida (cortada en el propio río).
  const chain = (() => {
    const nz = (v) => norm(v).replace(/c/g, 'z');
    const rn = nz(name), n = new Map();
    for (const s of list) {
      const parts = String(s.basinChain || '').split('›').map((x) => x.trim()).filter(Boolean);
      const i = parts.findIndex((x) => nz(x) === rn || nz(x).includes(rn) || (rn.includes(nz(x)) && nz(x).length > 3));
      const c = (i >= 0 ? parts.slice(0, i + 1) : parts).join(' › ');
      if (c.includes('›')) n.set(c, (n.get(c) || 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  })();

  // --- Estadísticas
  const rivers = list.filter((s) => !s.flatwater);
  const gmins = rivers.map((s) => s.gmin || s.gmax).filter(Boolean), gmaxs = rivers.map((s) => s.gmax).filter(Boolean);
  const gradeRange = gmins.length ? (Math.min(...gmins) === Math.max(...gmaxs) ? ROMAN[Math.min(...gmins)] : `${ROMAN[Math.min(...gmins)]} a ${ROMAN[Math.max(...gmaxs)]}`) : '';
  const prof = list.filter((s) => s.profile?.drop != null && s.profile?.km);
  const drop = prof.reduce((a, s) => a + s.profile.drop, 0);
  const pkm = prof.reduce((a, s) => a + s.profile.km, 0);
  const steep = prof.filter((s) => s.profile.grad != null).sort((a, b) => b.profile.grad - a.profile.grad)[0];
  const ratings = list.map((s) => s.rating).filter(Boolean);
  const dates = [...new Set(days.map((x) => x.d))].sort();
  const yrs = new Set(dates.map((d) => d.slice(0, 4)));
  const stats = [
    ['Tramos', `${list.length}`],
    km && ['Kilómetros', `<span data-km="${km}">${fmtKm(km)} km</span><small>suma de los tramos</small>`],
    gradeRange && ['Dificultad', `Clase ${esc(gradeRange)}`],
    pkm >= 1 && ['Desnivel', `${Math.round(drop)} m<small>en ${fmtKm(pkm)} km con perfil</small>`],
    pkm >= 1 && ['Pendiente media', `${String(Math.round((drop / pkm) * 10) / 10).replace('.', ',')} m/km`],
    steep && ['Tramo más empinado', `<a href="${esc(steep.page)}">${esc(steep.section)}</a><small>${String(steep.profile.grad).replace('.', ',')} m/km</small>`],
    dates.length && ['Días en el río', `${dates.length}<small>${yrs.size > 1 ? `en ${yrs.size} años` : `en ${[...yrs][0]}`}</small>`],
    dates.length && ['Último descenso', `<a href="/calendario/?dia=${dates.at(-1)}">${esc(fmtDate(dates.at(-1)))}</a>`],
    ratings.length && ['Valoración media', `<span class="stars">${stars(Math.round(avg(ratings)))}</span>`],
  ].filter(Boolean);

  // --- Tramos (con descensos de cada uno)
  const nDays = new Map();
  for (const x of days) nDays.set(x.id, (nDays.get(x.id) || 0) + 1);
  const same = commonPlace(list);
  const items = tramoItems(list, { hide: same, days: nDays });

  // --- Caudal ahora: tramos de río con estación, enlace de medidor, Rivermap o rango
  const flowList = list.filter((s) => s.kind === 'river' && (s.flow?.stations?.length || s.flow?.references?.length || s.flow?.gaugeUrl || s.links?.rivermap || s.flow?.ranges?.length));
  const withApi = flowList.filter((s) => s.flow?.stations?.some((x) => x.api));
  const flowOrder = [...withApi, ...flowList.filter((s) => !withApi.includes(s))];
  const stations = new Map();
  for (const s of list) for (const x of [...(s.flow?.stations || []), ...(s.flow?.references || [])]) {
    const k = x.api ? `${x.src}:${x.id}` : x.url;
    if (!stations.has(k)) stations.set(k, { ...x, n: 0, refN: 0 });
    if (x.note) stations.get(k).refN++; else stations.get(k).n++;
  }
  const stList = [...stations.values()].sort((a, b) => Number(b.api) - Number(a.api) || b.n - a.n);

  // --- Temporada (descensos por mes)
  const perMonth = Array(12).fill(0);
  for (const d of dates) perMonth[Number(d.slice(5, 7)) - 1]++;
  const maxM = Math.max(...perMonth);

  // --- Blog: artículos sin repetir; si varios tramos comparten artículo, es el del río.
  const blogs = new Map();
  for (const s of list) if (s.links?.blog) {
    const u = s.links.blog;
    if (!blogs.has(u)) blogs.set(u, { url: u, draft: s.blogState === 'draft', secs: [] });
    blogs.get(u).secs.push(s);
  }
  const blogList = [...blogs.values()].sort((a, b) => Number(a.draft) - Number(b.draft) || b.secs.length - a.secs.length);
  const riverBlog = blogList.find((b) => !b.draft && b.secs.length > 1) || (blogList.length === 1 && !blogList[0].draft ? blogList[0] : null);
  // Crónicas de compañeros: una por artículo, con los tramos de los que habla.
  const chron = new Map();
  for (const s of list) for (const c of s.chronicles || []) {
    if (!chron.has(c.url)) chron.set(c.url, { ...c, secs: [] });
    chron.get(c.url).secs.push(s.section);
  }
  const chronList = mergeChronicles([...chron.values()]);
  const secsNote = (c) => (c.q ? '' : c.secs.length > 2 ? `${c.secs.length} tramos` : c.secs.join(' · '));
  const blogTitle = (u) => decodeURIComponent(u.replace(/\/+$/, '').split('/').pop() || u).replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

  // --- Google My Maps: el más repetido incrustado; los demás, enlace.
  const mm = new Map();
  for (const s of list) {
    const mid = (s.links?.myMaps || '').match(/[?&]mid=([\w-]+)/)?.[1];
    if (mid) { if (!mm.has(mid)) mm.set(mid, { mid, url: s.links.myMaps, secs: [] }); mm.get(mid).secs.push(s); }
  }
  const mmList = [...mm.values()].sort((a, b) => b.secs.length - a.secs.length);

  // --- Fuentes del río (una por río) y por tramo
  const riverLinks = [];
  const seenU = new Set();
  for (const [k, lbl] of [['eauxVives', 'Eaux-Vives · río'], ['riverApp', 'RiverApp · río']]) {
    for (const s of list) { const u = s.links?.[k]; if (u && !seenU.has(u)) { seenU.add(u); riverLinks.push(`<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">${srcIcon(k)}${lbl}</a>`); } }
  }
  const SRC_COLS = [['rivermap', 'Rivermap'], ['eauxVivesSection', 'Eaux-Vives'], ['wwGuide', 'whitewater.guide'], ['trailCode', 'The Trail Code'], ['whitewaterGuidebook', 'Whitewater Guidebook'], ['bhWhiteWater', 'BH White Water'], ['mayanWhitewater', 'Mayan Whitewater'], ['kayakingSpain', 'Kayaking Spain'], ['wikiloc', 'Wikiloc']];
  const usedCols = SRC_COLS.filter(([k]) => list.some((s) => s.links?.[k]));

  // --- Vídeos sin repetir
  const vids = [];
  const seenV = new Set();
  for (const s of list) for (const v of s.videos || []) { const k = ytId(v.url) || v.url; if (!seenV.has(k)) { seenV.add(k); vids.push(v); } }

  const mapData = list.map((s) => ({ id: s.id, n: s.section, p: s.page, g: s.grade || null, c: colorFor(s), s: s.start || null, e: s.end || null, t: !!s.track, k: s.km || null }));
  const flowData = flowOrder.map((s) => ({ id: s.id, kind: s.kind, grade: s.grade || null, flow: s.flow || null, links: s.links?.rivermap ? { rivermap: s.links.rivermap } : null }));
  const nav = [['#tramos', 'Tramos'], ['#mapa', 'Mapa'], flowList.length && ['#caudal', 'Caudal ahora'], dates.length && ['#temporada', 'Temporada'], (blogList.length || chronList.length) && ['#blog', 'Blog'], mmList.length && ['#mymaps', 'My Maps'], (riverLinks.length || usedCols.length || stList.length) && ['#fuentes', 'Fuentes y medidores'], vids.length && ['#videos', 'Vídeos']].filter(Boolean);

  const nRm = list.filter((s) => s.rivermap).length;
  return withMeta(t.head, {
    title: `${label} en packraft y kayak · The River Guide`,
    desc: `${list.length} tramo${list.length > 1 ? 's' : ''} del río ${name} (${countries.join(', ')}) ${nRm === list.length ? 'en The River Guide, con datos de RiverMap: dificultad, distancia y embarques.' : nRm ? 'en The River Guide, propios e importados de RiverMap: dificultad, distancia y embarques.' : 'documentados por Packrafting.cat: dificultad, distancia, embarques y crónicas.'}`,
    url, image: img ? ogImage(img, site) : `${site}/img/og-default.jpg`, noindex: !verified,
    extraHead: '\n  <link rel="stylesheet" href="/css/rio.css?v=4">',
  }) + `
  <main class="tramo rio">
    <section class="hero-guide hero-index${h.cls}"${h.style}><div class="wrap">
      <p class="eyebrow"><a href="/rios/">Índice de ríos</a></p>
      <h1>${esc(label)}</h1>
      <p class="lead">${countries.map((c) => `<a href="${countryHref(c)}">${esc(c)}</a>`).join(' · ')} · ${list.length} tramo${list.length > 1 ? 's' : ''}${km ? ` · ${fmtKm(km)} km` : ''}${basinPath(bn) ? ` · cuenca: <a href="${basinPath(bn)}">${esc(bn)}</a>` : ''}</p>
      ${chain ? `<p class="basin-chain">${esc(chain)}</p>` : ''}
      ${nRm ? `<p class="place-rm">${RM_ICO} <span>${nRm === list.length ? 'Tramos importados de RiverMap, aún sin comprobar por nosotros.' : nRm === 1 ? 'Incluye 1 tramo importado de RiverMap' : `Incluye ${nRm} tramos importados de RiverMap`}</span></p>` : ''}
      <div class="cta"><a class="btn primary big" href="/?${new URLSearchParams({ q: name })}">Ver en el mapa</a>${riverBlog ? `<a class="btn big ghost" href="${esc(riverBlog.url)}" target="_blank" rel="noopener">📖 Artículo en el blog</a>` : ''}</div>
    </div></section>
    <div class="wrap idx">
      ${verified ? '' : '<p class="warn">Río con tramos pendientes de revisar por Packrafting.cat: datos orientativos.</p>'}
      <nav class="tr-jump" aria-label="En esta página">${nav.map(([hh, l]) => `<a href="${hh}">${l}</a>`).join('')}</nav>
      <dl class="facts tr-facts rio-stats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${(() => { const ex = [...new Map(list.flatMap((x) => x.experts || []).map((e) => [e.id, e])).values()]; return ex.length ? extraHtml({ experts: ex, river: name }, { open: true }) : ''; })()}

      <section id="tramos" class="tr-block"><h2>Tramos <small>${list.length}</small>${same.some((v) => !countries.includes(v)) ? ` <small>${esc(same.filter((v) => !countries.includes(v)).join(', '))}</small>` : ''}</h2>
        <ol class="sections tr-river-list">${items}</ol>
      </section>

      <section id="mapa" class="tr-block"><h2>Mapa del río</h2>
        <div id="rio-map" class="tr-map rio-map" role="img" aria-label="Mapa con los tramos del río"></div>
        <p class="rio-legend">${GRADE_LEGEND.filter(([, c]) => list.some((s) => colorFor(s) === c)).map(([l, c]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join('')}<span><i class="dot"></i>Embarque</span></p>
        <p class="note">Cada tramo con el color de su clase: línea continua, track GPS o cauce; discontinua, solo embarque y desembarque. Toca un tramo para abrir su ficha.</p>
      </section>

      ${flowList.length ? `<section id="caudal" class="tr-block"><h2>Caudal ahora</h2>
        <p class="note">Estado de navegación según el medidor propio y su rango. Las referencias orientativas solo muestran lecturas, sin valorar la navegación.</p>
        <ul class="rio-flow">${flowOrder.map((s, i) => `<li><a class="rio-flow-name" href="${esc(s.page)}"><i class="gb ${gradeClass(s)}">${esc(s.grade || '–')}</i>${esc(s.section)}</a><div data-rio-flow="${i}"></div></li>`).join('')}</ul>
      </section>` : ''}

      ${dates.length ? `<section id="temporada" class="tr-block"><h2>Temporada <small>cuándo lo hemos bajado</small></h2>
        <div class="rio-months" role="img" aria-label="Días en el río por mes">${perMonth.map((n, i) => `<div title="${n} día${n === 1 ? '' : 's'}"><span style="height:${maxM ? Math.round((n / maxM) * 100) : 0}%"></span><b>${n || ''}</b><small>${MONTHS[i]}</small></div>`).join('')}</div>
        <p class="note">${dates.length} día${dates.length > 1 ? 's' : ''} en el río entre ${esc(fmtDate(dates[0]))} y ${esc(fmtDate(dates.at(-1)))}. <a href="/calendario/?${new URLSearchParams({ q: name, ambito: 'todos' })}">Ver en el calendario →</a></p>
      </section>` : ''}

      ${blogList.length || chronList.length ? `<section id="blog" class="tr-block">${blogList.length ? `<h2>En el blog</h2>
        <ul class="cronicas">${blogList.map((b) => articleHtml({ url: b.url, title: ownPost(b.url).title || blogTitle(b.url), img: blogThumb(b), badge: b.draft ? '<span class="bm draft">en construcción</span>' : '', meta: b.secs.length > 1 && b.secs.length === list.length ? 'Todo el río' : esc(b.secs.length > 2 ? `${b.secs.length} tramos` : b.secs.map((s) => s.section).join(' · ')) })).join('')}</ul>` : ''}${chronList.length ? `<h${blogList.length ? 3 : 2} id="cronicas">Crónicas de compañeros</h${blogList.length ? 3 : 2}>${chroniclesHtml(chronList, { thumbs: BLOGS.items, avatar: cronAvatar, note: secsNote })}` : ''}
      </section>` : ''}

      ${mmList.length ? `<section id="mymaps" class="tr-block"><h2>Google My Maps</h2>
        ${embedHtml({ site: 'google', cls: 'tr-embed rio-embed', title: 'Mapa en Google My Maps', src: `https://www.google.com/maps/d/embed?mid=${mmList[0].mid}`, href: mmList[0].url })}
        <p class="note">${mmList[0].secs.length === list.length ? 'Mapa de todo el río.' : `Mapa de ${esc(mmList[0].secs.map((s) => s.section).join(' · '))}.`} <a href="${esc(mmList[0].url)}" target="_blank" rel="noopener">Abrir en Google My Maps ↗</a></p>
        ${mmList.length > 1 ? `<p class="links">${mmList.slice(1).map((m) => `<a class="btn" href="${esc(m.url)}" target="_blank" rel="noopener">${srcIcon('myMaps')}${esc(m.secs.map((s) => s.section).join(' · '))}</a>`).join('')}</p>` : ''}
      </section>` : ''}

      ${riverLinks.length || usedCols.length || stList.length ? `<section id="fuentes" class="tr-block"><h2>Fuentes y medidores</h2>
        ${riverLinks.length ? `<div class="links">${riverLinks.join('')}</div>` : ''}
        ${usedCols.length ? `<div class="tr-table-wrap"><table class="rio-src"><thead><tr><th>Tramo</th>${usedCols.map(([k, l]) => `<th>${srcIcon(k)}${l}</th>`).join('')}</tr></thead>
          <tbody>${list.map((s) => `<tr><td><a href="${esc(s.page)}">${esc(s.section)}</a></td>${usedCols.map(([k, l]) => `<td>${s.links?.[k] ? `<a href="${esc(s.links[k])}" target="_blank" rel="noopener" title="${esc(l)} · ${esc(s.section)}">↗</a>` : '<span class="na">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
        ${stList.length ? `<h3>Estaciones de aforo</h3><ul class="rio-stations">${stList.map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label || x.id || x.name)} ↗</a><small>${esc(x.name || x.src || '')}${x.api ? ' · con gráfica en la ficha' : ' · solo enlace'} · ${x.n} tramo${x.n > 1 ? 's' : ''} con medidor propio${x.refN ? ` · ${x.refN} orientativo${x.refN > 1 ? "s" : ""}` : ""}</small></li>`).join('')}</ul>` : ''}
        <p class="note">Créditos y licencias de cada fuente en <a href="/fuentes/">Fuentes de datos</a>.</p>
      </section>` : ''}

      ${vids.length ? `<section id="videos" class="tr-block"><h2>Vídeos <small>${vids.length}</small></h2>${videosHtml(vids)}</section>` : ''}

      <p class="disclaimer">Información basada en la experiencia de los socios de Packrafting.cat. Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>
    </div>
  </main>
  <script type="application/json" id="rio-data">${JSON.stringify({ river: name, map: mapData, flow: flowData }).replace(/</g, '\\u003c')}</script>
  <script src="/vendor/leaflet/leaflet.js"></script>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/rio.js?v=7"></script>\n  <script type="module" src="/js/filtro-listas.js"></script>');
}

/** Lo que comparten todos los tramos de una lista (región, país): se dice una vez en el título y no en cada fila. */
export const commonPlace = (list) => ['region', 'country'].map((k) => list[0]?.[k]).filter((v, i) => v && list.every((s) => s[['region', 'country'][i]] === v));
/**
 * Lista de tramos de las páginas de río, cuenca, país y región: el nombre arriba y, debajo, los datos en una línea
 * (dificultad, km, lugar si no es el de la página, descensos, valoración y blog).
 * `hide`: lugares que ya dice la página o el título · `days`: descensos por id de tramo ·
 * `source`: icono de la fuente en los tramos importados (en país y región no: la fuente ya se dice arriba y en la ficha).
 */
export const tramoItems = (list, { hide = [], days, source = true } = {}) => list.map((x) => {
  const n = days?.get(x.id), where = [x.region, x.country].filter((v) => v && !hide.includes(v)).join(', ');
  const facts = [x.km && `<span class="tl-km">${fmtKm(x.km)} km</span>`, where && `<span>${esc(where)}</span>`, n && `<span>${n} descenso${n > 1 ? 's' : ''}</span>`, x.rating && `<span>★ ${x.rating}</span>`].filter(Boolean).join(' '); // el «·» lo pone rio.css
  const blog = x.blogState === 'published' ? ' <span class="bm pub">blog</span>' : x.blogState === 'draft' ? ' <span class="bm draft">en construcción</span>' : '';
  return `<li><a href="${esc(x.page)}">${thumbImg(x)}<span class="tl"><b>${source ? rmIcon(x) : ''}${esc(x.section)}</b><small><i class="gb ${gradeClass(x)}">${esc(x.grade || '–')}</i> ${facts}${blog}</small>${hazardLine(x)}</span></a></li>`;
}).join('');
/** Título de un río en las páginas de cuenca, país y región, con el lugar común de sus tramos. */
const riverHead = (tag, rl, hide) => {
  const p = commonPlace(rl).filter((v) => !hide.includes(v)).join(', ');
  const href = RIVER_SLUGS.has(riverSlug(rl[0])) || !rl[0].wwguide ? `/rios/${riverSlug(rl[0])}/` : `/?${new URLSearchParams({ q: rl[0].river })}`;
  return `<${tag}><a href="${esc(href)}">${esc(rl[0].river)}</a>${p ? ` <small>${esc(p)}</small>` : ''}</${tag}>`;
};
const heroPic = (img) => (img && /^https:\/\/lh3\./.test(img.image) ? { cls: ' hero-pic', style: ` style="--hero-img:url('${String(img.image).replace(/=[^=/]*$/, '')}=w1400-h900-c')"` } : { cls: '', style: '' });
const mainCountry = (list) => {
  const c = new Map();
  for (const s of list) if (s.country) c.set(s.country, (c.get(s.country) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
};

const byRiverName = (a, b) => coll.compare(a[0].river || '', b[0].river || ''); // las listas de ríos, por orden alfabético (Sergi, 1/1/2027)
const findRiver = (rivers) => (rivers.length > 8 ? `<label class="idx-search place-find"><span class="sr">Buscar río</span><input type="search" id="rio-q" placeholder="Buscar río…" autocomplete="off" enterkeyhint="search"></label><p class="note" id="rio-no" role="status" hidden>Aquí no hay ningún río con ese nombre.</p>` : '');
/** Página de una cuenca: /cuencas/<cuenca>/ con sus ríos y tramos y, en España, el enlace al SAIH. */
function basinPage(name, list, t, site) {
  const es = spanishBasin(name);
  const url = `${site}${basinPath(name)}`;
  const label = es ? `Demarcación hidrográfica ${/^Cuencas/.test(name) ? 'de las' : 'del'} ${name}` : `Cuenca del ${name}`;
  const countries = [...new Set(list.flatMap((s) => countryList(s.country, s.countries)))];
  const km = list.reduce((a, s) => a + (s.km || 0), 0);
  const img = list.find((s) => s.image && s.verified) || list.find((s) => s.image);
  const verified = list.some((s) => s.verified);
  const byRiver = new Map();
  for (const s of list) {
    const r = riverSlug(s);
    if (!byRiver.has(r)) byRiver.set(r, []);
    byRiver.get(r).push(s);
  }
  const rivers = [...byRiver.values()].sort(byRiverName);
  const h = heroPic(img);
  const known = countries.length === 1 ? countries : []; // lo que ya dice la cabecera
  const chainOf = (rl) => {
    // La cadena más repetida entre los tramos del río (de la cuenca principal al afluente).
    // Se corta en el propio río: los arroyos que siguen son del embarque, no del río.
    const nz = (v) => norm(v).replace(/c/g, 'z'); // Ribagorça / Ribagorza
    const rn = nz(rl[0].river);
    const n = new Map();
    for (const s of rl) {
      const parts = String(s.basinChain || '').split('›').map((x) => x.trim()).filter(Boolean);
      const i = parts.findIndex((x) => nz(x) === rn || nz(x).includes(rn) || (rn.includes(nz(x)) && nz(x).length > 3));
      const c = (i >= 0 ? parts.slice(0, i + 1) : parts).join(' › ');
      if (c.includes('›')) n.set(c, (n.get(c) || 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] || '';
  };
  return withMeta(t.head, {
    title: `${label}: rutas de packraft y kayak · The River Guide`,
    desc: `${list.length} tramo${list.length > 1 ? 's' : ''} en ${rivers.length} río${rivers.length > 1 ? 's' : ''} de la cuenca del ${name} (${countries.join(', ')}) documentados por Packrafting.cat${es ? `, con enlace a los datos en tiempo real del ${es.src}` : ''}.`,
    url, image: img ? ogImage(img, site) : `${site}/img/og-default.jpg`, noindex: !verified,
    extraHead: '\n  <link rel="stylesheet" href="/css/rio.css?v=4">',
  }) + `
  <main class="tramo rio basin">
    <section class="hero-guide hero-index${h.cls}"${h.style}><div class="wrap">
      <p class="eyebrow"><a href="/cuencas/">Cuencas hidrográficas</a></p>
      <h1>${esc(label)}</h1>
      <p class="lead">${esc(countries.join(' · '))} · ${rivers.length} río${rivers.length > 1 ? 's' : ''} · ${list.length} tramo${list.length > 1 ? 's' : ''}${km ? ` · ${fmtKm(km)} km` : ''}</p>
      <div class="cta"><a class="btn primary big" href="/?${new URLSearchParams({ cuenca: name })}">Ver en el mapa</a>${es ? `<a class="btn big ghost" href="${esc(es.url)}" target="_blank" rel="noopener">Caudales en tiempo real · ${esc(es.src)} ↗</a>` : ''}</div>
      ${es ? `<p class="basin-org">${esc(es.org)} · código ${esc(es.code)}</p>` : ''}
    </div></section>
    <div class="wrap idx">
      ${mapBlock(list, { title: 'Mapa de la cuenca', note: `Cada tramo con el color de su clase. Toca un tramo para abrir su ficha, o <a href="/?${new URLSearchParams({ cuenca: name })}">abre el mapa completo</a> filtrado por esta cuenca.` })}
      <nav class="basin-rivers" aria-label="Ríos de la cuenca"><h2>Ríos</h2>${findRiver(rivers)}<ul>${rivers.map((rl) => `<li><a href="#r-${riverSlug(rl[0])}">${esc(rl[0].river)}</a> <small>${rl.length}</small></li>`).join('')}</ul></nav>
      ${rivers.map((rl) => {
        rl.sort(compareSections);
        const c = chainOf(rl);
        return `<section class="basin-river" id="r-${riverSlug(rl[0])}">${riverHead('h2', rl, known)}${c ? `<p class="basin-chain">${esc(c)}</p>` : ''}<ol class="sections tr-river-list">${tramoItems(rl, { hide: [...known, ...commonPlace(rl)] })}</ol></section>`;
      }).join('\n      ')}
    </div>
  </main>
  ${mapScript(list)}
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/rio.js?v=7"></script>\n  <script type="module" src="/js/filtro-listas.js"></script>');
}

/** Índice de cuencas: /cuencas/. Primero las demarcaciones españolas; después, el resto por país. */
function basinIndexPage(groups, t, site) {
  const card = ([name, list]) => {
    const es = spanishBasin(name);
    const rivers = new Set(list.map((s) => riverSlug(s))).size;
    return `<li data-q="${esc([...new Set(list.map((s) => s.river))].join(' '))}"><a href="${basinPath(name)}"><b>${esc(name)}</b><small>${rivers} río${rivers > 1 ? 's' : ''} · ${list.length} tramo${list.length > 1 ? 's' : ''}${es ? ` · ${esc(es.src)}` : ''}</small></a></li>`;
  };
  const spain = groups.filter(([n]) => spanishBasin(n)).sort((a, b) => coll.compare(a[0], b[0]));
  const rest = new Map();
  for (const g of groups.filter(([n]) => !spanishBasin(n))) {
    const c = mainCountry(g[1]) || 'Otros';
    if (!rest.has(c)) rest.set(c, []);
    rest.get(c).push(g);
  }
  const restSorted = [...rest].sort((a, b) => coll.compare(a[0], b[0]));
  const total = groups.reduce((a, g) => a + g[1].length, 0);
  return withMeta(t.head, {
    title: 'Cuencas hidrográficas: rutas de packraft y kayak · The River Guide',
    desc: `${groups.length} cuencas hidrográficas con ${total} tramos de packraft y kayak. En España, por demarcación hidrográfica y con enlace al SAIH de cada una para ver los caudales en tiempo real.`,
    url: `${site}/cuencas/`, image: `${site}/img/og-default.jpg`, noindex: false,
  }) + `
  <main class="tramo">
    <section class="hero-guide hero-index"><div class="wrap">
      <p class="eyebrow"><a href="/rios/">Índice de ríos</a> · <a href="/paises/">Países y regiones</a></p>
      <h1>Cuencas hidrográficas</h1>
      <p class="lead">${groups.length} cuencas · ${total} tramos. En España, cada demarcación hidrográfica con su sistema de datos en tiempo real (SAIH); fuera, la cuenca del río que llega al mar.</p>
    </div></section>
    <div class="wrap idx basin-index">
      <label class="idx-search place-find"><span class="sr">Buscar cuenca o río</span><input type="search" id="lugar-q" placeholder="Buscar cuenca o río…" autocomplete="off" enterkeyhint="search"></label>
      <p class="note" id="lugar-no" role="status" hidden>No hay ninguna cuenca ni ningún río con ese nombre.</p>
      <div data-lugares>${[['España', spain], ...restSorted].filter(([, l]) => l.length).map(([c, l]) => `<section><h2>${esc(c)}</h2><ul class="basin-cards">${l.sort((a, b) => coll.compare(a[0], b[0])).map(card).join('')}</ul></section>`).join('\n      ')}</div>
    </div>
  </main>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/filtro-listas.js"></script>');
}

/** Migas de pan para Google (schema.org BreadcrumbList). */
function crumbsLd(items, site) {
  const ld = { '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.filter(([h]) => h).map(([h, name], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${site}${h}` })) };
  return `\n  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
}

// ------------------------------------------------------------------ 56 · países y regiones
/** Datos ligeros del mapa incrustado (los lee public/js/rio.js). */
export const mapDataOf = (list) => list.map((s) => ({ id: s.id, n: `${s.river} · ${s.section}`, p: s.page, g: s.grade || null, c: colorFor(s), s: s.start || null, e: s.end || null, t: !!s.track, k: s.km || null }));
export const mapBlock = (list, { title, note }) => `<section id="mapa" class="tr-block"><h2>${title}</h2>
        <div id="rio-map" class="tr-map rio-map" role="img" aria-label="${esc(title)}"></div>
        <p class="rio-legend">${GRADE_LEGEND.filter(([, c]) => list.some((s) => colorFor(s) === c)).map(([l, c]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join('')}<span><i class="dot"></i>Embarque</span></p>
        <p class="note">${note}</p>
      </section>`;
export const mapScript = (list) => `<script type="application/json" id="rio-data">${JSON.stringify({ map: mapDataOf(list), flow: [] }).replace(/</g, '\\u003c')}</script>
  <script src="/vendor/leaflet/leaflet.js"></script>`;
const byRiverOf = (list) => {
  const m = new Map();
  for (const s of list) { const r = riverSlug(s); if (!m.has(r)) m.set(r, []); m.get(r).push(s); }
  return [...m.values()].sort((a, b) => b.length - a.length || coll.compare(a[0].river || '', b[0].river || ''));
};
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const inCountry = (s, c) => s.country === c || (s.countries || []).includes(c);

/** Tramos por país (también los que cruzan varios países) y por región dentro de cada país. */
export function placeGroups(sections) {
  const countries = new Map();
  for (const s of sections) for (const c of new Set([s.country, ...(s.countries || [])].filter(Boolean))) {
    if (!countries.has(c)) countries.set(c, { name: c, path: placePath(c), list: [], regions: new Map() });
    countries.get(c).list.push(s);
  }
  for (const s of sections) {
    for (const [c, zone] of placesOf(s)) {
      const g = countries.get(c);
      if (!g) continue;
      const p = placePath(c, zone);
      if (!g.regions.has(p)) g.regions.set(p, { name: zone, country: c, path: p, list: [] });
      g.regions.get(p).list.push(s);
    }
  }
  for (const g of countries.values()) for (const [p, r] of g.regions) if (!zoneHasPage(r.name, r.list)) g.regions.delete(p);
  return [...countries.values()].sort((a, b) => coll.compare(a.name, b.name));
}
/** Páginas de región que cambian de nombre («Occitanie» → «Occitania»). Las de Catalunya cuelgan también de su propia dirección. */
export function zoneLines(sections) {
  const live = new Set(placeGroups(sections).flatMap((g) => [g.path, ...g.regions.keys()])), out = [];
  for (const [from, to] of zoneRedirects(placePath)) {
    if (live.has(from) || out.some((x) => x.startsWith(`${from} `))) continue;
    const dest = live.has(to) ? to : to.split('/').slice(0, 3).join('/') + '/';
    for (const l of ['', '/ca', '/en', '/fr', '/it', '/pl']) out.push(`${l}${from} ${l}${dest} 301`);
  }
  return `# Regiones que cambian de nombre (public/js/zonas.js).\n${out.join('\n')}\n`;
}

/** Qué páginas de lugar van a Google: país con algún tramo verificado; región con dos o más. */
// Las regiones de Catalunya y Escocia repiten las de España y Reino Unido: se pueden visitar, pero no van a Google.
export const placeIndexable = (g) => !(g.country && isInnerCountry(g.country)) && g.list.filter((s) => s.verified).length >= (g.country ? 2 : 1);

/**
 * Tramos de whitewater.guide (/data/wwguide.json) con los nombres de campo de las fichas. No tienen página propia, ni ellos ni
 * sus ríos: son miles y se pasaría del máximo de archivos de Cloudflare Pages. Su ficha se abre en el mapa.
 */
export const wwSections = (list) => list.map((s) => ({ id: s.id, river: s.r, section: s.s || s.r, country: s.c, countries: s.cs || null, zones: s.z || null, grade: s.g, gmin: s.g0, gmax: s.g1, start: s.p, end: s.e, km: s.k, kind: 'river', wwguide: true, page: `/?t=${s.id}` }));
/** Países que solo tienen tramos importados: su página los lista, con la fuente, sin mezclarlos con los nuestros. */
export const importedPlaces = (sections, imported) => {
  const own = new Set(placeGroups(sections).map((g) => g.path));
  return placeGroups(imported).filter((g) => !own.has(g.path));
};
const RM_CREDIT = 'Datos: <a href="https://rivermap.org/" target="_blank" rel="noopener">RiverMap</a> (<a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL 1.0</a>), Riverzone y Jonathan Riddell.';
const thousands = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' });
/** Los totales de un índice, en tarjetas como las de /guia/ y detrás de la entradilla: [rótulo, número]. Sin recuento por fuentes. */
export const totalBox = (...totals) => `<dl class="stats stats1">${totals.map(([label, n]) => `<div><dt>${label}</dt><dd>${thousands(n)}</dd></div>`).join('')}</dl>`;
const RM_ICO = '<img class="rm-ico" src="/img/fuentes/rivermap.png" alt="" width="14" height="14">';

function placeStats(list) {
  const km = list.reduce((a, s) => a + (s.km || 0), 0);
  const ww = list.filter((s) => !s.flatwater);
  const gmins = ww.map((s) => s.gmin || s.gmax).filter(Boolean), gmaxs = ww.map((s) => s.gmax).filter(Boolean);
  const gradeRange = gmins.length ? (Math.min(...gmins) === Math.max(...gmaxs) ? ROMAN[Math.min(...gmins)] : `${ROMAN[Math.min(...gmins)]} a ${ROMAN[Math.max(...gmaxs)]}`) : '';
  const at = list.filter((s) => s.flatwater).length;
  const blog = list.filter((s) => s.blogState === 'published').length;
  const ratings = list.map((s) => s.rating).filter(Boolean);
  return [
    ['Tramos', thousands(list.length)],
    ['Ríos', thousands(byRiverOf(list).length)],
    km && ['Kilómetros', `<span data-km="${km}">${fmtKm(km)} km</span><small>suma de los tramos</small>`],
    gradeRange && ['Aguas bravas', `Clase ${esc(gradeRange)}<small>${plural(gmaxs.length, 'tramo', 'tramos')}</small>`],
    at && ['Aguas tranquilas', `${plural(at, 'tramo', 'tramos')}`],
    blog && ['Con crónica en el blog', `${blog}`],
    ratings.length && ['Valoración media', `<span class="stars">${stars(Math.round(avg(ratings)))}</span>`],
  ].filter(Boolean);
}

/** «Cómo es remar aquí»: el texto de un país o una región (i18n/regiones.mjs), si lo tiene. */
const bookCards = (ids, all) => {
  const l = ids.map((id) => all.find((b) => b.id === id)).filter(Boolean); if (!l.length) return '';
  return `<ul class="biblio biblio-full">${l.map((b) => { const href = `/libros/#${encodeURIComponent(b.id)}`; return `<li class="bib-item"><a class="bib-cover${b.cover ? '' : ' bib-nocover'}" href="${href}" aria-hidden="true" tabindex="-1">${b.cover ? `<img src="${esc(b.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '📚'}</a><div class="bib-body"><h4 class="bib-title" translate="no"><a href="${href}">${esc(b.title)}</a></h4><p class="muted" translate="no">${[b.author, b.year].filter(Boolean).map(esc).join(' · ')}</p><p class="bib-links"><a href="${href}">Ficha del libro en la guía →</a></p></div></li>`; }).join('')}</ul><p class="note bib-all"><a href="/libros/">📚 Toda la bibliografía de The River Guide →</a></p>`;
};
export function aboutPlace(p, books = []) {
  const r = REGIONES[p]; if (!r) return '';
  return `<section id="como-es" class="tr-block"><h2>${esc(ABOUT[0])}</h2>
        ${r.blocks.map(([h, ...ps]) => `<h3>${esc(h[0])}</h3>${ps.map((x) => `<p>${esc(x[0])}</p>`).join('')}`).join('\n        ')}${bookCards(r.books || [], books)}
      </section>`;
}

const byName = (a, b) => coll.compare(a.name, b.name); // las regiones, siempre por orden alfabético (Sergi, 1/1/2027)
/** more: tramos importados del país que no se listan aquí. Suman en las cifras, sin separar por fuente (Sergi, 30/12/2026). */
export function placePage(g, parent, t, site, more = []) {
  const isRegion = !!g.country, ww = g.list.every((s) => s.wwguide === true), rm = ww || g.list.every((s) => s.rivermap); // rm: país que solo tiene tramos importados; ww: y son de whitewater.guide
  const allOf = (r) => r.list.concat(r.more || []); // con lo importado de esa zona, como en las cifras de arriba
  const zonesOn = (p) => [...p.regions.values(), ...(p.mapZones || [])]; // las que solo tienen tramos importados no tienen página: abren el mapa filtrado
  const levels = (l) => byLevel(l, (r) => r.name, isRegion ? g.country : g.name), cards = (l, h) => `<ul class="basin-cards">${l.map((r) => `<li><a href="${esc(r.path)}"><b${noTr(r.name)}>${esc(r.name)}</b><small>${h ? `${plural(byRiverOf(allOf(r)).length, 'río', 'ríos')} · ` : ''}${plural(allOf(r).length, 'tramo', 'tramos')}</small></a></li>`).join('')}</ul>`;
  const zone = isRegion ? zoneInfo(g.name) : null, up = zone?.parent && [...parent.regions.values()].find((r) => r.name === zone.parent), inside = isRegion ? zonesOn(parent).filter((r) => zoneInfo(r.name)?.parent === g.name).sort(byName) : [];
  const mapHref = rm && !more.length ? importedMapHref(g.name, ww ? 'wwguide' : 'rivermap') : placeMapHref(isRegion ? g.country : g.name, isRegion ? g.name : ''), from = ww ? 'whitewater.guide' : 'RiverMap';
  const list = [...g.list], total = list.concat(more), nTotal = `${thousands(total.length)} ${total.length === 1 ? 'tramo' : 'tramos'}`, nRivers = byRiverOf(total).length;
  const rivers = byRiverOf(list).sort(byRiverName);
  const where = isRegion ? `${g.name} (${g.country})` : g.name;
  const img = list.find((s) => s.image && s.verified) || list.find((s) => s.image);
  const h = heroPic(img);
  const known = isRegion ? [g.name, g.country, up?.name].filter(Boolean) : [g.name]; // lo que ya dice la página
  const crumbs = [['/guia/', 'Guía'], ['/paises/', 'Países'], isRegion && [parent.path, parent.name], up && [up.path, up.name], [g.path, g.name]].filter(Boolean);
  const regions = isRegion ? [] : zonesOn(g).sort(byName);
  const basins = basinGroups(list).sort((a, b) => b[1].length - a[1].length);
  const siblings = isRegion ? [...parent.regions.values()].filter((r) => r.path !== g.path && zoneInfo(r.name)?.kind === zone?.kind && zoneInfo(r.name)?.parent === zone?.parent).sort(byName) : [];
  const about = aboutPlace(g.path, t.books);
  const nav = [['#mapa', 'Mapa'], about && ['#como-es', ABOUT_NAV[0]], regions.length > 1 && ['#regiones', 'Regiones'], inside.length && ['#regiones', levels(inside)[0][0]], ['#rios', 'Ríos y tramos'], basins.length && ['#cuencas', 'Cuencas'], siblings.length && ['#otras', `Más en ${esc((up || parent).name)}`]].filter(Boolean);
  const gradeTxt = (() => { const st = placeStats(total).find(([k]) => k === 'Aguas bravas'); return st ? ` de ${st[1].replace(/<small>.*$/, '').toLowerCase()}` : ''; })();
  return withMeta(t.head, {
    title: `Packraft y kayak en ${where}: ${nTotal} · The River Guide`,
    desc: `${nTotal} de ${thousands(nRivers)} ${nRivers === 1 ? 'río' : 'ríos'} en ${where}${gradeTxt}${more.length ? ': mapa, dificultad, distancia y embarques' : rm ? ` con datos de ${from}: mapa, dificultad, distancia y embarques` : ' documentados por Packrafting.cat: mapa, dificultad, distancia, embarques, caudal y crónicas'}.`,
    url: `${site}${g.path}`, image: img ? ogImage(img, site) : `${site}/img/og-default.jpg`, noindex: !rm && !placeIndexable(g),
    extraHead: '\n  <link rel="stylesheet" href="/css/rio.css?v=5">' + crumbsLd(crumbs, site),
  }) + `
  <main class="tramo rio place">
    <section class="hero-guide hero-index${h.cls}"${h.style}><div class="wrap">
      <p class="eyebrow"><a href="/paises/">Países</a>${isRegion ? ` › <a href="${parent.path}">${esc(parent.name)}</a>${up ? ` › <a href="${up.path}">${esc(up.name)}</a>` : ''}` : ''}</p>
      <h1>Packraft y kayak en ${esc(g.name)}</h1>
      <p class="lead">${isRegion ? `${esc(g.country)} · ` : ''}${thousands(nRivers)} ${nRivers === 1 ? 'río' : 'ríos'} · ${nTotal}${regions.length > 1 ? ` · ${zoneCountry(g.name) ? plural(regions.length, 'zona', 'zonas') : plural(regions.length, 'región', 'regiones')}` : ''}</p>
      ${rm && !ww ? `<p class="place-rm">${RM_ICO} <span>Tramos importados de RiverMap, aún sin comprobar por nosotros.</span></p>` : ''}
      <div class="cta"><a class="btn primary big" href="${esc(mapHref)}">Abrir en el mapa completo</a><a class="btn big ghost" href="#rios">Ver los tramos</a></div>
    </div></section>
    <div class="wrap idx">
      <nav class="tr-crumbs" aria-label="Migas de pan">${crumbs.slice(0, -1).map(([hh, l]) => `<a href="${esc(hh)}">${esc(l)}</a>`).join('<span>›</span>')}<span>›</span><b>${esc(g.name)}</b></nav>
      <nav class="tr-jump" aria-label="En esta página">${nav.map(([hh, l]) => `<a href="${hh}">${l}</a>`).join('')}</nav>
      <dl class="facts tr-facts rio-stats">${placeStats(total).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>

      ${mapBlock(list, { title: `Mapa de ${esc(g.name)}`, note: `Cada tramo con el color de su clase. Toca un tramo para abrir su ficha, o <a href="${esc(mapHref)}">abre el mapa completo</a> con el filtro de ${esc(g.name)} para usar capas, filtros y buscador.` })}

      ${about}${regions.length > 1 ? `<section id="regiones" class="tr-block">${levels(regions).map(([t2, l], i) => (i && zoneInfo(l[0].name)?.kind === 'provincia' && l.length > 6 // muchas: plegadas, para llegar a los ríos sin bajar tanto
    ? `<details class="zone-more"><summary><h2>${t2} <small>${l.length}</small></h2></summary>${cards(l, true)}</details>`
    : `<h2>${t2} <small>${l.length}</small></h2>
        ${cards(l, true)}`)).join('\n        ')}${zoneCountry(g.name) ? '\n        <p class="note">Un tramo puede estar en varias zonas, pero en el total del país cuenta una sola vez.</p>' : ''}
      </section>` : ''}${inside.length ? `<section id="regiones" class="tr-block">${levels(inside).map(([t2, l]) => `<h2>${t2} <small>${l.length}</small></h2>
        ${cards(l, true)}`).join('')}
      </section>` : ''}

      <section id="rios" class="tr-block"><h2>Ríos y tramos${more.length ? '' : ` <small>${list.length}</small>`}</h2>${more.length ? `
        <p class="note"><span>Aquí salen ${thousands(list.length)} de los ${nTotal}.</span> <a href="${esc(mapHref)}">Ver todos en el mapa</a></p>` : ''}
        ${findRiver(rivers)}<nav class="basin-rivers" aria-label="Ríos"><ul>${rivers.map((rl) => `<li><a href="#r-${riverSlug(rl[0])}">${esc(rl[0].river)}</a> <small>${rl.length}</small></li>`).join('')}</ul></nav>
        ${rivers.map((rl) => { rl.sort(compareSections); return `<section class="basin-river" id="r-${riverSlug(rl[0])}">${riverHead('h3', rl, known)}<ol class="sections tr-river-list">${tramoItems(rl, { source: false, hide: [...known, ...commonPlace(rl)] })}</ol></section>`; }).join('\n        ')}
      </section>

      ${basins.length ? `<section id="cuencas" class="tr-block"><h2>Cuencas hidrográficas</h2>
        <ul class="basin-cards">${basins.map(([n, bl]) => `<li><a href="${basinPath(n)}"><b>${esc(n)}</b><small>${plural(bl.length, 'tramo', 'tramos')} aquí</small></a></li>`).join('')}</ul>
      </section>` : ''}

      ${siblings.length ? `<section id="otras" class="tr-block"><h2>Más en ${esc((up || parent).name)}</h2>
        ${cards(siblings)}
      </section>` : ''}

      ${ww ? '' : `<p class="disclaimer">${rm ? 'Tramos importados de RiverMap, que Packrafting.cat no ha comprobado en el río.' : 'Información basada en la experiencia de los socios de Packrafting.cat.'} Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>`}${total.some((s) => s.rivermap) ? `
      <p class="note">${RM_CREDIT}</p>` : ''}
    </div>
  </main>
  ${mapScript(list)}
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/rio.js?v=7"></script>\n  <script type="module" src="/js/filtro-listas.js"></script>');
}

/** Índice /paises/: cada país con sus regiones. */
function placesIndexPage(groups, t, site, imported = [], extras = [], wwguide = []) {
  const rm = importedByCountry(imported), wg = importedByCountry(wwguide), sum = (own) => own + imported.length + wwguide.length;
  // Un solo total por país y por región, con lo importado y sin decir cuánto es de cada fuente (Sergi, 1/1/2027). Países, de más a menos tramos; regiones, por orden alfabético.
  const n = (x) => x.list.length + (x.more || []).length, tramos = (x) => `<small>${n(x) === 1 ? '1 tramo' : `${thousands(n(x))} tramos`}</small>`;
  // Solo salen al buscarlas (data-mas): provincias y zonas que ya están dentro de otra, y las que abren el mapa.
  const item = (r, extra) => `<li${extra ? ' data-mas hidden' : ''}><a href="${esc(r.path)}"><b${noTr(r.name)}>${esc(r.name)}</b>${tramos(r)}</a></li>`;
  const card = (g) => {
    const all = [...g.regions.values()], main = new Set(mainZones(all, (r) => r.name)), extra = [...all.filter((r) => !main.has(r)), ...(g.mapZones || [])];
    return `<section class="place-country"><h2><a href="${g.path}">${esc(g.name)}</a> ${tramos(g)}</h2>${all.length + extra.length ? `<ul class="basin-cards">${[...main].sort(byName).map((r) => item(r)).join('')}${extra.sort(byName).map((r) => item(r, true)).join('')}</ul>` : ''}</section>`;
  };
  // Las mismas cifras que /guia/: tramos revisados, y los ríos frontera cuentan en sus dos países.
  const own = [...new Map(groups.flatMap((g) => g.list.filter((s) => s.verified).map((s) => [s.id, s]))).values()], total = own.length;
  const nCountries = new Set([...own.flatMap((s) => countryList(s.country, s.countries)), ...rm.keys(), ...wg.keys()]).size;
  return withMeta(t.head, {
    title: 'Rutas de packraft y kayak por país y región · The River Guide',
    desc: rm.size ? `${nCountries} países con ${thousands(sum(total))} tramos de packraft y kayak: ${total} documentados por Packrafting.cat, ${thousands(imported.length)} de RiverMap y ${thousands(wwguide.length)} de whitewater.guide.` : `${nCountries} países con ${total} tramos de packraft y kayak documentados por Packrafting.cat, agrupados por región: mapa, dificultad, distancia y crónicas.`,
    url: `${site}/paises/`, image: `${site}/img/og-default.jpg`, noindex: false,
    extraHead: crumbsLd([['/guia/', 'Guía'], ['/paises/', 'Países']], site),
  }) + `
  <main class="tramo">
    <section class="hero-guide hero-index"><div class="wrap">
      <p class="eyebrow"><a href="/guia/">Guía</a></p>
      <h1>Países y regiones</h1>
      <p class="lead"><span>También por</span> <a href="/cuencas/">cuencas hidrográficas</a> y en el <a href="/rios/">índice de ríos</a>.</p>
      ${totalBox(['Países', nCountries], ['Tramos', sum(total)])}
    </div></section>
    <div class="wrap idx basin-index">
      <label class="idx-search place-find"><span class="sr">Buscar país o región</span><input type="search" id="lugar-q" placeholder="Buscar país o región…" autocomplete="off" enterkeyhint="search"></label>
      <p class="note" id="lugar-no" role="status" hidden>No hay ningún país ni región con ese nombre.</p>
      <div data-lugares>${[...groups, ...extras].sort((a, b) => n(b) - n(a) || byName(a, b)).map(card).join('\n      ')}</div>
      ${rm.size ? `<p class="note">${RM_CREDIT}</p>` : ''}
    </div>
  </main>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/filtro-listas.js"></script>');
}

/** Tramos agrupados por cuenca (nombre oficial en España). Sin cuenca o «Mar»/«Lago»: fuera. */
export function basinGroups(sections) {
  const m = new Map();
  for (const s of sections) {
    const n = basinName(s.basin);
    if (!n || isSeaOrLake(n)) continue;
    if (!m.has(n)) m.set(n, []);
    m.get(n).push(s);
  }
  return [...m];
}

export async function buildSectionPages(sections, { publicDir, site, writeIfChanged, imported = [], wwguide = [] }) {
  const t = await template(publicDir);
  try {
    const f = JSON.parse(await readFile(path.join(publicDir, 'data', 'fuentes.json'), 'utf8'));
    FUENTES = new Map((f.sources || f).map((x) => [x.id, x]));
  } catch { FUENTES = new Map(); }
  try {
    LIBROS = new Map(JSON.parse(await readFile(path.join(publicDir, 'data', 'libros.json'), 'utf8')).map((b) => [b.id, b]));
  } catch { LIBROS = new Map(); }
  // Fechas de descenso de cada tramo (mismo río y nombre de tramo), de la más reciente a la más antigua.
  const calFile = path.join(publicDir, 'data', 'calendar.json');
  const byKey = new Map();
  const cal = existsSync(calFile) ? JSON.parse(await readFile(calFile, 'utf8')) : [];
  {
    for (const e of cal) {
      if (e.v) continue; // visitas sin descenso (45)
      const k = descentKey(e.r, e.s);
      if (!byKey.has(k)) byKey.set(k, new Set());
      byKey.get(k).add(e);
    }
  }
  // Días en el río (todas las entradas del calendario de sus tramos, por id o por nombre de río).
  const calAll = cal.filter((e) => !e.v);
  const daysOf = (list) => {
    const ids = new Set(list.map((x) => x.id)), rn = norm(list[0].river);
    return calAll.filter((e) => ids.has(e.id) || norm(e.r) === rn).map((e) => ({ d: e.d, id: ids.has(e.id) ? e.id : null }));
  };
  // Por nombre de río y tramo y, además, por id (el calendario lo trae desde el 18/12).
  const byId = new Map();
  for (const e of calAll) if (e.id) { if (!byId.has(e.id)) byId.set(e.id, new Set()); byId.get(e.id).add(e); }
  const uses = new Map(); // álbum → descensos que lo llevan
  for (const e of calAll) for (const u of e.f || []) { if (!uses.has(u)) uses.set(u, []); uses.get(u).push(e); }
  const people = new Map((existsSync(path.join(publicDir, 'data', 'companeros.json')) ? JSON.parse(await readFile(path.join(publicDir, 'data', 'companeros.json'), 'utf8')) : []).map((c) => [c.id, c]));
  PEOPLE = people;
  BLOGS = JSON.parse(await readFile(path.join(publicDir, 'data', 'blogs.json'), 'utf8').catch(() => '{}'));
  const crewOf = (x) => (x.companions || []).map((id) => people.get(id)).filter(Boolean);
  // Un elemento por día: compañeros («p»), los que no salen con nombre («po») y álbumes («f») de sus filas.
  const descentsOf = (x) => {
    const byDay = new Map(), cm = [], mine = new Set([...(byKey.get(descentKey(x.river, x.section)) || []), ...(byId.get(x.id) || [])]);
    for (const e of mine) {
      if (e.cm) cm.push(e.d);
      if (e.cm) continue; // los de la comunidad los pinta js/descensos.js con todos sus datos
      const o = byDay.get(e.d) || { d: e.d, ids: new Set(), others: 0, albums: new Set(), info: [] };
      for (const id of e.p || []) o.ids.add(id);
      for (const u of e.f || []) o.albums.add(u);
      o.others = Math.max(o.others, e.po || 0);
      if (e.x) o.info.push(e.x); // lo propio de ese descenso (123)
      byDay.set(e.d, o);
    }
    const rows = [...byDay.values()].sort((a, b) => b.d.localeCompare(a.d))
      .map((o) => ({ d: o.d, crew: [...o.ids].map((id) => people.get(id)).filter(Boolean), others: o.others, albums: [...o.albums], info: o.info }));
    // Sin nada en el calendario, la fecha de la propia ficha.
    if (!rows.length && /^\d{4}-\d{2}-\d{2}$/.test(x.date || '')) rows.push({ d: x.date, crew: (x.companions || []).map((id) => people.get(id)).filter(Boolean), others: 0, albums: [] });
    // Con un solo descenso, los álbumes y los compañeros sin nombre de la ficha son los de ese día.
    if (rows.length === 1) {
      if (!rows[0].albums.length) rows[0].albums = [...new Set([x.links?.photos, x.links?.photos2].filter(Boolean))];
      if (!rows[0].others) rows[0].others = x.companionsOthers || 0;
    }
    rows.cm = cm;
    rows.photoDays = photoDays(x, mine, uses);
    return rows;
  };
  PLACES = new Set([...placeGroups(sections), ...importedPlaces(sections, imported), ...importedPlaces([...sections, ...imported], wwguide)].flatMap((g) => [g.path, ...g.regions.keys()]));
  RIVER_SLUGS = new Set([...sections, ...imported].map((x) => riverSlug(x)));
  const byRiver = new Map();
  for (const s of [...sections, ...imported]) {
    s.page = s.page || pagePath(s);
    const r = riverSlug(s);
    if (!byRiver.has(r)) byRiver.set(r, []);
    byRiver.get(r).push(s);
  }
  let n = 0;
  const keep = new Set(['index.html']);
  for (const [r, list] of byRiver) {
    list.sort(compareSections);
    keep.add(r);
    if (await writeIfChanged(path.join(publicDir, 'rios', r, 'index.html'), riverPage(list[0].river, list, t, site, daysOf(list)))) n++;
    for (const s of list) if (await writeIfChanged(path.join(publicDir, s.page, 'index.html'), sectionPage(s, list, t, site, descentsOf(s), crewOf))) n++;
  }
  // Borra páginas de ríos y tramos que ya no existen.
  const rios = path.join(publicDir, 'rios');
  if (existsSync(rios)) {
    for (const d of await readdir(rios)) if (!keep.has(d)) await rm(path.join(rios, d), { recursive: true, force: true });
    for (const [r, list] of byRiver) {
      const subs = new Set(list.map((s) => s.page.split('/')[3]));
      for (const d of await readdir(path.join(rios, r))) if (d !== 'index.html' && !subs.has(d)) await rm(path.join(rios, r, d), { recursive: true, force: true });
    }
  }
  // Páginas de cuenca.
  const groups = basinGroups(sections);
  const keepB = new Set(['index.html']);
  if (await writeIfChanged(path.join(publicDir, 'cuencas', 'index.html'), basinIndexPage(groups, t, site))) n++;
  for (const [name, list] of groups) {
    const dir = basinPath(name).split('/')[2];
    keepB.add(dir);
    if (await writeIfChanged(path.join(publicDir, 'cuencas', dir, 'index.html'), basinPage(name, list, t, site))) n++;
  }
  const cu = path.join(publicDir, 'cuencas');
  if (existsSync(cu)) for (const d of await readdir(cu)) if (!keepB.has(d)) await rm(path.join(cu, d), { recursive: true, force: true });
  // 56 · Páginas de país y de región (con el mapa filtrado incrustado).
  t.books = await readFile(path.join(publicDir, 'data', 'libros.json'), 'utf8').then(JSON.parse).catch(() => []);
  const places = placeGroups(sections), rmPlaces = importedPlaces(sections, imported), wwPlaces = importedPlaces([...sections, ...imported], wwguide), extras = [...rmPlaces, ...wwPlaces];
  // Lo importado de cada país que no está ya en su lista (los que solo tienen importados listan los de una fuente).
  const moreIn = (g) => { const own = new Set(g.list.map((s) => s.id)); return [...imported, ...wwguide].filter((s) => !own.has(s.id) && countryList(s.country, s.countries).includes(g.name)); };
  const byZone = new Map(); // lo importado de cada zona, por la dirección de su página
  for (const s of [...imported, ...wwguide]) for (const [c, z] of placesOf(s)) { const p = placePath(c, z); byZone.set(p, [...(byZone.get(p) || []), s]); }
  for (const g of [...places, ...extras]) for (const r of g.regions.values()) { const own = new Set(r.list.map((s) => s.id)); r.more = (byZone.get(r.path) || []).filter((s) => !own.has(s.id)); }
  for (const g of [...places, ...extras]) {
    const m = new Map();
    for (const s of [...imported, ...wwguide]) for (const [c, z] of placesOf(s)) if (c === g.name && zoneInfo(z) && !g.regions.has(placePath(c, z)) && !regionIsCountry(z, [c])) m.set(z, [...(m.get(z) || []), s]);
    const own = new Map(); // un tramo nuestro suelto en una zona sin página también cuenta en ella
    for (const s of g.list) if (!s.rivermap && !s.wwguide) for (const [c, z] of placesOf(s)) if (c === g.name && m.has(z)) own.set(z, [...(own.get(z) || []), s]);
    g.mapZones = [...m].map(([name, more]) => ({ name, country: g.name, path: placeMapHref(g.name, name), list: own.get(name) || [], more }));
  }
  for (const g of [...places, ...extras]) g.more = moreIn(g);
  const pDir = path.join(publicDir, 'paises');
  const keepP = new Set([path.join(pDir, 'index.html')]);
  if (await writeIfChanged(path.join(pDir, 'index.html'), placesIndexPage(places, t, site, imported, extras, wwguide))) n++;
  for (const g of [...places, ...extras]) {
    const f = path.join(publicDir, g.path, 'index.html');
    keepP.add(f);
    if (await writeIfChanged(f, placePage(g, null, t, site, g.more))) n++;
    for (const r of g.regions.values()) {
      const fr = path.join(publicDir, r.path, 'index.html');
      keepP.add(fr);
      if (await writeIfChanged(fr, placePage(r, g, t, site, r.more))) n++;
    }
  }
  if (existsSync(pDir)) for (const d of await readdir(pDir)) {
    const cd = path.join(pDir, d);
    if (d === 'index.html') continue;
    if (!keepP.has(path.join(cd, 'index.html'))) { await rm(cd, { recursive: true, force: true }); continue; }
    for (const r of await readdir(cd)) if (r !== 'index.html' && !keepP.has(path.join(cd, r, 'index.html'))) await rm(path.join(cd, r), { recursive: true, force: true });
  }
  return n;
}
