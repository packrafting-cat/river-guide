/**
 * Vista de página completa (estáticas, buenas para SEO):
 *  - public/rios/<río>/<tramo>/index.html : ficha completa de un tramo, con mapa propio.
 *  - public/rios/<río>/index.html         : página del río con todos sus tramos.
 * La vista principal sigue siendo el mapa con la ficha lateral (/?t=<id>); desde una se pasa
 * a la otra con un botón. Los tramos sin verificar (Map ≠ 1) tienen página, pero «noindex».
 */
import { readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { durationHtml, transportHtml, splitHtml, trackFact } from '../public/js/tramo-info.js';
import { engagementHtml } from '../public/js/engagement.js';
import { basinHtml, basinName, basinPath, spanishBasin } from '../public/js/basins.js';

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
const PLACEHOLDER_IMG = /AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV|AP1GczMxw8kj-sddsYn8oA4YcJezl/;
const LOGO = 'https://lh3.googleusercontent.com/pw/AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV_a0zKVnZNWZWVtnQ2V6OBhNVhBTzUtIFigpEf0QMAyd3rey52GXdgfukbllnYhdEiRv1J7rxD2DgmMBJsDO2ll-a6w1zeUEsGhp4dDyLjxvE8F2d-9LEuFh4-Ag85g';
const thumbSrc = (s) => (s.image && !PLACEHOLDER_IMG.test(s.image)
  ? (/^https:\/\/lh3\.googleusercontent\.com\//.test(s.image) ? s.image.replace(/=[^/=]*$/, '') + '=w160-h160-c' : s.image)
  : `${LOGO}=w160-h160-c`);
const thumbImg = (s, cls = 'th') => `<img class="${cls}${s.image && !PLACEHOLDER_IMG.test(s.image) ? '' : ' th-logo'}" src="${esc(thumbSrc(s))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">`;
const colorFor = (s) => (s.flatwater ? AT : gradeColor(s.gmax));
const KIND = { river: 'Río', lake: 'Lago / embalse', sea: 'Mar' };
const SRC_ICON = {"rivermap": "rivermap", "wwGuide": "whitewater-guide", "riverApp": "riverapp", "eauxVives": "eaux-vives", "eauxVivesSection": "eaux-vives", "kayakingSpain": "kayaking-spain", "kayakingSpainPdf": "kayaking-spain", "wikiloc": "wikiloc", "trailCode": "trailcode", "myMaps": "google-my-maps", "video": "youtube"};
const srcIcon = (k) => (SRC_ICON[k] ? `<img class="src-ico" src="/img/fuentes/${SRC_ICON[k]}.png" alt="" width="16" height="16" loading="lazy" onerror="this.remove()">` : '');
const LINKS = [
  ['blog', 'Artículo en el blog', 'primary'],
  ['wikiloc', 'Track en Wikiloc'],
  ['rivermap', 'Rivermap'],
  ['eauxVivesSection', 'Eaux-Vives · recorrido'],
  ['eauxVives', 'Eaux-Vives · río'],
  ['wwGuide', 'whitewater.guide'],
  ['riverApp', 'RiverApp · río'],
  ['trailCode', 'The Trail Code'],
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

export const riverSlug = (s) => slug(s.river) || 'rio';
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
    .replace('<link rel="stylesheet" href="/css/guia.css?v=4">', `<link rel="stylesheet" href="/css/guia.css?v=4">
  <link rel="stylesheet" href="/vendor/leaflet/leaflet.css">
  <link rel="stylesheet" href="/css/tramo.css?v=9">
  <link rel="stylesheet" href="/css/flow.css?v=3">
  <link rel="stylesheet" href="/css/engagement.css?v=1">${noindex ? '\n  <meta name="robots" content="noindex">' : ''}${extraHead}`)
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

function sectionPage(s, siblings, t, site, descents = []) {
  const url = `${site}${s.page}`;
  const title = `${s.river} · ${s.section}`;
  const place = [s.area, s.region, s.country].filter(Boolean).join(', ');
  const mapHref = `/?t=${encodeURIComponent(s.id)}`;
  const riverHref = `/rios/${riverSlug(s)}/`;
  const crumbs = [
    ['/guia/', 'Guía'],
    s.country && [`/?${new URLSearchParams({ pais: s.country })}`, s.country],
    s.country && s.region && [`/?${new URLSearchParams({ pais: s.country, region: s.region })}`, s.region],
    [riverHref, s.river],
  ].filter(Boolean);
  const facts = [
    s.grade && ['Dificultad', `<span class="grade" style="background:${colorFor(s)}">${esc(s.flatwater ? 'AT · aguas tranquilas' : s.grade)}</span>${s.engagement ? engagementHtml(s.engagement, s.links, '') : ''}`],
    s.split ? ['Distancia', splitHtml(s.split, (k) => `<span data-km="${k}">${fmtKm(k)} km</span>`)] : s.km && ['Distancia', `<span data-km="${s.km}">${fmtKm(s.km)} km</span>`],
    trackFact(s, (k) => `<span data-km="${k}">${fmtKm(k)} km</span>`),
    (s.duration || s.durationEst) && ['Duración', durationHtml(s)],
    s.transport && ['Transporte', transportHtml(s.transport)],
    s.slalom && ['Track', '<span class="loop-badge" title="Campo de slalom: se rema en circuito, con embarque y desembarque en el mismo sitio. La distancia y la duración son orientativas.">🏁 Campo de slalom</span>'],
    !s.slalom && s.track?.loop && ['Track', s.split?.mode === 'canal' ? '<span class="loop-badge" title="Se baja el río y se vuelve remando por el canal: todo el recorrido es en el agua.">↻ Ruta circular por el agua</span>' : '<span class="loop-badge" title="El GPX empieza y acaba en el mismo sitio: incluye la vuelta (a pie, en bici…), no solo el descenso. El trazado solo por el cauce está pendiente.">↻ Ruta circular</span>'],
    ['Tipo', KIND[s.kind] + (s.craft === 'kayak' ? ' · kayak' : '')],
    s.rating && ['Valoración', `<span class="stars">${stars(s.rating)}</span>`],
    s.ratingWW && ['Aguas bravas', `<span class="stars">${stars(s.ratingWW)}</span>`],
    s.ratingScenery && ['Paisaje', `<span class="stars">${stars(s.ratingScenery)}</span>`],
    (s.basin || s.basinChain) && ['Cuenca', basinHtml(s.basin, s.basinChain)],
    descents.length ? ['Descensos', `${descents.length}`] : null,
    descents.length ? ['Último descenso', esc(fmtDate(descents[0]))] : s.date && ['Descendido', esc(fmtDate(s.date))],
  ].filter(Boolean);
  const f = s.flow || {};
  const live = (f.stations || []).length > 0 || !!f.gaugeUrl || !!s.links?.rivermap;
  const hasFlow = f.min || f.good || f.max || f.gauge || live;
  const draft = s.blogState === 'draft';
  const links = LINKS.filter(([k]) => s.links?.[k] && !(k === 'video' && s.videos?.length)).map(([k, label, cls]) =>
    k === 'blog' && draft
      ? `<a class="btn draft" href="${esc(s.links[k])}" target="_blank" rel="noopener">${label} <small>· en construcción</small></a>`
      : `<a class="btn ${cls || ''}" href="${esc(s.links[k])}" target="_blank" rel="noopener">${srcIcon(k)}${label}</a>`).join('');
  const others = siblings.filter((x) => x.id !== s.id);
  const data = {
    id: s.id, start: s.start, end: s.end, track: !!s.track, loop: !!s.track?.loop, kind: s.kind || null, flatwater: !!s.flatwater, gmin: s.gmin ?? null, gmax: s.gmax ?? null, grade: s.grade || null, profileRef: s.profileRef || null, color: colorFor(s), flow: live ? { min: f.min || null, good: f.good || null, max: f.max || null, units: f.units || null, gauge: f.gauge || null, gaugeUrl: f.gaugeUrl || null, stations: f.stations || null, station: f.station || null } : null, links: live && s.links?.rivermap ? { rivermap: s.links.rivermap } : null,
    image: s.image, imageFull: s.imageFull, imageAlt: s.imageAlt || title, imageCaption: s.imageCaption, gallery: s.gallery || null, albums: s.albums || null, highlights: s.highlights || null, blog: s.links?.blog || null, draft: s.blogState === 'draft', blogState: s.blogState || null, river: s.river, section: s.section,
    title, url, km: s.track?.km || s.km || null,
  };
  const myMapsMid = (s.links?.myMaps || '').match(/[?&]mid=([\w-]+)/)?.[1];
  const nav = [['#informacion', 'Información'], s.highlights && ['#peligros', '⚠️ Peligros'], s.gallery?.length && ['#galeria', 'Galería'], ['#puntos', 'Waypoints'], ['#perfil', 'Perfil'], hasFlow && ['#caudal', 'Caudal'], ['#meteo', 'Meteo'],
    (s.wikilocId || myMapsMid) && ['#mapas', 'Wikiloc y My Maps'], ['#tracks', 'Tracks'], descents.length && ['#descensos', 'Descensos'], s.videos?.length && ['#videos', 'Vídeos'], links && ['#enlaces', 'Enlaces'],
    siblings.length > 1 && ['#otros', 'Otros tramos'], ['#comunidad', 'Valoraciones'], ['#compartir', 'Compartir']].filter(Boolean);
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

  return withMeta(t.head, { title: `${title} · The River Guide`, desc: summary(s) || `Tramo de río para packraft y kayak: ${title}.`, url, image: ogImage(s, site), noindex: !s.verified }) + `
  <main class="tramo">
    ${s.image ? `<button type="button" class="tr-hero" data-gallery style="--hero-bg:url('${esc(s.image)}')" title="Ver la foto en grande"><img src="${esc(s.image)}" alt="${esc(data.imageAlt)}" referrerpolicy="no-referrer"><span class="hero-zoom" aria-hidden="true">⤢</span></button>` : '<div class="tr-hero tr-hero-empty"></div>'}
    <div class="wrap">
      <nav class="tr-crumbs" aria-label="Migas de pan">${crumbs.map(([h, l]) => `<a href="${esc(h)}">${esc(l)}</a>`).join('<span>›</span>')}<span>›</span><b>${esc(s.section)}</b></nav>
      <header class="tr-head">
        <div>
          <h1>${esc(s.river)} <span>· ${esc(s.section)}</span></h1>
          ${place ? `<p class="tr-place">${[
            s.area && `<a href="/?${new URLSearchParams({ q: s.area })}" title="Ver en el mapa los tramos de «${esc(s.area)}»">${esc(s.area)}</a>`,
            s.region && `<a href="/?${new URLSearchParams(s.country ? { pais: s.country, region: s.region } : { region: s.region })}" title="Ver en el mapa los tramos de ${esc(s.region)}">${esc(s.region)}</a>`,
            s.country && `<a href="/?${new URLSearchParams({ pais: s.country })}" title="Ver en el mapa los tramos de ${esc(s.country)}">${esc(s.country)}</a>`,
          ].filter(Boolean).join(', ')}</p>` : ''}
        </div>
        <div class="tr-actions">
          <a class="btn primary" href="${mapHref}" data-to-map>Ver en el mapa</a>
          ${s.gallery?.length ? `<button type="button" class="btn gallery-btn" data-mosaic>▦ Galería (${s.gallery.length + (s.image && !s.gallery.includes(String(s.image).replace(/=[^/=]*$/, '')) ? 1 : 0)})</button>` : ''}
          ${s.links?.blog ? `<a class="btn ${draft ? 'draft' : ''}" href="${esc(s.links.blog)}" target="_blank" rel="noopener">📖 Artículo en el blog${draft ? ' <small>· en construcción</small>' : ''}</a>` : ''}
          <a class="btn" href="#compartir">Compartir</a>
          ${s.highlights ? `<button type="button" class="btn hz-btn" data-hazard aria-expanded="false">⚠️ Rápidos y peligros</button>` : ''}
        </div>
        ${s.kind === 'river' ? '<div data-flow-status></div>' : ''}
      </header>
      <div id="cm-bar-slot"></div>
      ${s.verified ? '' : '<p class="warn">Tramo pendiente de revisar por Packrafting.cat: datos orientativos.</p>'}
      <nav class="tr-jump" aria-label="En esta página">${nav.map(([h, l]) => `<a href="${h}">${l}</a>`).join('')}</nav>

      <div class="tr-grid">
        <div class="tr-main">
          <section id="informacion" class="tr-block">
            <dl class="facts tr-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
          </section>
          <section id="puntos" class="tr-block"><h2>Waypoints del río</h2>
            <div class="tr-table-wrap"><table class="tr-wps">
              <thead><tr><th>PK</th><th>Tipo</th><th>Punto</th><th>Coordenadas</th><th>Ir</th></tr></thead>
              <tbody>${wps.map((w) => `<tr><td>${w.pk != null ? `${fmtKm(w.pk)} km` : '—'}</td><td><span class="wp-type wp-${w.type === 'Embarque' ? 'in' : 'out'}">${w.type}</span></td><td>${esc(w.name || '—')}</td><td class="mono">${fmtCoord(w.p)}</td><td class="wp-go"><a href="${gPoint(w.p)}" target="_blank" rel="noopener">Google Maps</a><a href="${gRoute(w.p)}" target="_blank" rel="noopener">Cómo llegar</a><a href="${waze(w.p)}" target="_blank" rel="noopener">Waze</a></td></tr>`).join('')}</tbody>
            </table></div>
            ${s.end ? '' : '<p class="note">Falta la coordenada del desembarque en la hoja.</p>'}
            <p class="note">Pronto: rápidos, peligros y otros puntos de interés con su punto kilométrico.</p>
          </section>
          ${s.description ? `<section class="tr-block"><h2>Descripción</h2><p>${esc(s.description)}</p></section>` : ''}
          ${s.highlights ? `<section id="peligros" class="tr-block tr-hazard"><h2>⚠️ Rápidos, peligros y puntos de interés</h2><p>${esc(s.highlights)}</p></section>` : ''}
          <section id="perfil" class="tr-block"><h2>Perfil altimétrico</h2>
            <div id="tr-profile" class="tr-profile"><p class="note">Calculando el perfil…</p></div>
          </section>


        </div>
        <aside class="tr-side">
          <section id="mapa" class="tr-block">
            <div id="tr-map" class="tr-map" role="img" aria-label="Mapa del tramo"></div>
            <p class="note">${s.track ? (s.track.source === 'gpx' ? 'La línea azul es el track GPS grabado durante el descenso. ' : 'La línea azul sigue el cauce según OpenStreetMap; es orientativa. ') : ''}<a href="${mapHref}" data-to-map>Abrir en el mapa completo →</a></p>
          </section>
          <section id="otros" class="tr-block tr-others"><h2>Tramos del ${esc(s.river)} <small>${siblings.length}</small></h2>
            <ol>${siblings.map((x) => `<li${x.id === s.id ? ' class="cur" aria-current="page"' : ''}><a href="${esc(x.page)}">${thumbImg(x)}<i class="gb" style="background:${colorFor(x)}">${esc(x.grade || '–')}</i><span>${esc(x.section)}${x.km ? ` <small>${fmtKm(x.km)} km</small>` : ''}</span></a></li>`).join('')}</ol>
            <p><a href="${riverHref}">Página del río ${esc(s.river)} →</a></p>
          </section>
        </aside>
      </div>

      <div class="tr-full">
      ${hasFlow ? `<section id="caudal" class="tr-block"><h2>Caudal</h2>
        ${f.min || f.good || f.max ? `<div class="flow">${f.min ? `<span><small>Mín.</small>${esc(f.min)}</span>` : ''}${f.good ? `<span class="good"><small>Óptimo</small>${esc(f.good)}</span>` : ''}${f.max ? `<span><small>Máx.</small>${esc(f.max)}</span>` : ''}${f.units ? `<em>${esc(f.units)}</em>` : ''}</div><p class="note">Rango orientativo de Packrafting.cat.</p>` : ''}
        ${f.gauge ? `<p>Medidor: ${f.gaugeUrl ? `<a href="${esc(f.gaugeUrl)}" target="_blank" rel="noopener">${esc(f.gauge)} ↗</a>` : esc(f.gauge)}</p>` : ''}
        ${live ? '<div data-flow-live></div>' : ''}
      </section>` : ''}
      <section id="meteo" class="tr-block"><h2>Previsión meteorológica <small>en el embarque</small></h2>
            ${s.start ? `<div class="wx-switch" role="tablist" aria-label="Fuente de la previsión"><button type="button" role="tab" data-wx="openmeteo" aria-selected="true">Open-Meteo</button><button type="button" role="tab" data-wx="windy" aria-selected="false">Windy</button></div>` : ''}
            <div id="tr-weather" class="tr-weather" data-wx-pane="openmeteo"><p class="note">Cargando la previsión…</p></div>
            <div id="tr-windy" class="tr-windy" data-wx-pane="windy" hidden></div>
            ${s.start ? `<p class="note wx-note">Datos: <span data-wx-src>Open-Meteo</span>. Puedes elegir la fuente por defecto en <a href="/ajustes/">Ajustes</a>. <a href="https://www.windy.com/${s.start[0].toFixed(3)}/${s.start[1].toFixed(3)}?${s.start[0].toFixed(3)},${s.start[1].toFixed(3)},10" target="_blank" rel="noopener">Abrir en Windy ↗</a></p>` : ''}
          </section>
      ${(() => {
        if (!s.gallery?.length) return '';
        const base = (u) => String(u || '').replace(/=[^/=]*$/, '');
        const all = [...(s.image ? [base(s.image)] : []), ...s.gallery.filter((u) => u !== base(s.image))];
        return `<section id="galeria" class="tr-block"><h2>Galería de imágenes <small>${all.length}</small></h2>
          <div class="tr-gal">${all.map((u, i) => `<button type="button" data-i="${i}" aria-label="Foto ${i + 1}"><img loading="lazy" src="${esc(u)}=w400-h300-c" alt="${esc(title)}" referrerpolicy="no-referrer"></button>`).join('')}</div>
          <p class="note">Fotos de Packrafting.cat en Google Fotos.${(s.albums || []).map((u, i) => ` <a href="${esc(u)}" target="_blank" rel="noopener">Ver el álbum completo${s.albums.length > 1 ? ` ${i + 1}` : ''} ↗</a>`).join(' ·')}</p>
        </section>`;
      })()}
          ${s.wikilocId || myMapsMid ? `<section id="mapas" class="tr-block"><h2>Mapas de Wikiloc y Google My Maps</h2>
            <div class="tr-embeds">${s.wikilocId ? `<div><h3>Track en Wikiloc</h3><iframe class="tr-embed" loading="lazy" title="Track en Wikiloc" src="https://www.wikiloc.com/wikiloc/embedv2.do?id=${esc(s.wikilocId)}&amp;elevation=on&amp;images=on&amp;maptype=H" allowfullscreen></iframe></div>` : ''}
            ${myMapsMid ? `<div><h3>Mapa en Google My Maps</h3><iframe class="tr-embed" loading="lazy" title="Mapa en Google My Maps" src="https://www.google.com/maps/d/embed?mid=${esc(myMapsMid)}" allowfullscreen></iframe></div>` : ''}</div>
          </section>` : ''}
          <section id="tracks" class="tr-block"><h2>Tracks</h2>
            <div class="links">
              ${s.links?.gpx ? `<a class="btn primary" href="${esc(s.links.gpx)}" target="_blank" rel="noopener">Descargar GPX del descenso</a>` : ''}
              ${s.links?.kml ? `<a class="btn" href="${esc(s.links.kml)}" target="_blank" rel="noopener" title="Descarga el KML; se abre con Google Earth (en el ordenador, Google Earth Pro; en Google Earth web: Proyectos → Abrir → Importar archivo KML)">🌍 Abrir KML en Google Earth</a>` : ''}
              ${s.track && s.track.source !== 'gpx' ? '<button type="button" class="btn" data-gpx="track">Descargar GPX del cauce</button>' : ''}
              ${s.start ? '<button type="button" class="btn" data-gpx="points">Descargar GPX de embarque y desembarque</button>' : ''}
              ${s.links?.wikiloc ? `<a class="btn" href="${esc(s.links.wikiloc)}" target="_blank" rel="noopener">Track en Wikiloc ↗</a>` : ''}
            </div>
            <p class="note">${s.links?.gpx ? 'El GPX del descenso es el track grabado por Packrafting.cat. ' : s.track ? 'El GPX del cauce sale de OpenStreetMap y es orientativo. ' : ''}${s.links?.kml ? 'El KML se abre con Google Earth Pro o, en Google Earth web, desde Proyectos → Abrir → Importar archivo KML. ' : ''}${s.links?.wikiloc ? 'También está en Wikiloc.' : ''}</p>
          </section>
          ${descents.length ? `<section id="descensos" class="tr-block"><h2>Nuestros descensos <small>${descents.length}</small></h2>
            <ul class="tr-dates">${descents.map((d) => `<li><a href="/calendario/?dia=${d}">${esc(fmtDate(d))}</a></li>`).join('')}</ul>
          </section>` : ''}
          ${s.videos?.length ? `<section id="videos" class="tr-block"><h2>Vídeos (${s.videos.length})</h2>${videosHtml(s.videos)}</section>` : ''}
          ${links ? `<section id="enlaces" class="tr-block"><h2>Enlaces y fuentes</h2><div class="links">${links}</div>${draft ? '<p class="draft-note">⚠️ El artículo de este tramo todavía es un borrador: puede estar incompleto o cambiar.</p>' : ''}</section>` : ''}
      </div>



      <div class="tr-community"><div id="cm-slot"></div><div id="cm-support-slot"></div></div>
      <section id="compartir" class="tr-block share-block"><h2>Compartir este tramo</h2><div class="share-row">${share}</div></section>
      ${s.source?.row ? `<p class="source">Origen de los datos: hoja de rutas de Packrafting.cat, pestaña «${esc(s.source.sheet)}», fila ${s.source.row}. <a href="${SHEET}&amp;range=A${s.source.row}" target="_blank" rel="noopener">Abrir fila</a> (solo editores)</p>` : ''}
      <p class="disclaimer">Información basada en la experiencia de los socios de Packrafting.cat. Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>
    </div>
  </main>
  <script type="application/json" id="tramo-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
  <script src="/vendor/leaflet/leaflet.js"></script>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/tramo.js?v=14"></script>');
}

const mainBasin = (list) => {
  const c = new Map();
  for (const s of list) { const n = basinName(s.basin); if (n && !/^(mar|lago)\b/i.test(n)) c.set(n, (c.get(n) || 0) + 1); }
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
};

function riverPage(name, list, t, site) {
  const r = riverSlug(list[0]);
  const label = list[0].kind === 'river' ? `Río ${name}` : name;
  const url = `${site}/rios/${r}/`;
  const countries = [...new Set(list.map((s) => s.country).filter(Boolean))];
  const km = list.reduce((a, s) => a + (s.km || 0), 0);
  const img = list.find((s) => s.image);
  const verified = list.some((s) => s.verified);
  const bn = mainBasin(list);
  return withMeta(t.head, {
    title: `${label} en packraft y kayak · The River Guide`,
    desc: `${list.length} tramo${list.length > 1 ? 's' : ''} del río ${name} (${countries.join(', ')}) documentados por Packrafting.cat: dificultad, distancia, embarques y crónicas.`,
    url, image: img ? ogImage(img, site) : `${site}/img/og-default.jpg`, noindex: !verified,
  }) + `
  <main class="tramo">
    <section class="hero-guide hero-index${img && /^https:\/\/lh3\./.test(img.image) ? ' hero-pic' : ''}"${img && /^https:\/\/lh3\./.test(img.image) ? ` style="--hero-img:url('${String(img.image).replace(/=[^=/]*$/, '')}=w1400-h900-c')"` : ''}><div class="wrap">
      <p class="eyebrow"><a href="/rios/">Índice de ríos</a></p>
      <h1>${esc(label)}</h1>
      <p class="lead">${esc(countries.join(' · '))} · ${list.length} tramo${list.length > 1 ? 's' : ''}${km ? ` · ${fmtKm(km)} km` : ''}${bn ? ` · cuenca: <a href="${basinPath(bn)}">${esc(bn)}</a>` : ''}</p>
      <div class="cta"><a class="btn primary big" href="/?${new URLSearchParams({ q: name })}">Ver en el mapa</a></div>
    </div></section>
    <div class="wrap idx">
      <ol class="sections tr-river-list">${list.map((x) => `<li><a href="${esc(x.page)}">${thumbImg(x)}<i class="gb" style="background:${colorFor(x)}">${esc(x.grade || '–')}</i><span><b>${esc(x.section)}</b><small>${esc([[x.region, x.country].filter(Boolean).join(', '), x.km && `${fmtKm(x.km)} km`].filter(Boolean).join(' · '))}</small></span>${x.blogState === 'published' ? '<span class="bm pub">blog</span>' : x.blogState === 'draft' ? '<span class="bm draft">en construcción</span>' : ''}</a></li>`).join('')}</ol>
    </div>
  </main>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '');
}

// Lista de tramos (misma tarjeta que la página del río).
const tramoItems = (list) => list.map((x) => `<li><a href="${esc(x.page)}">${thumbImg(x)}<i class="gb" style="background:${colorFor(x)}">${esc(x.grade || '–')}</i><span><b>${esc(x.section)}</b><small>${esc([[x.region, x.country].filter(Boolean).join(', '), x.km && `${fmtKm(x.km)} km`].filter(Boolean).join(' · '))}</small></span>${x.blogState === 'published' ? '<span class="bm pub">blog</span>' : x.blogState === 'draft' ? '<span class="bm draft">en construcción</span>' : ''}</a></li>`).join('');
const heroPic = (img) => (img && /^https:\/\/lh3\./.test(img.image) ? { cls: ' hero-pic', style: ` style="--hero-img:url('${String(img.image).replace(/=[^=/]*$/, '')}=w1400-h900-c')"` } : { cls: '', style: '' });
const mainCountry = (list) => {
  const c = new Map();
  for (const s of list) if (s.country) c.set(s.country, (c.get(s.country) || 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
};

/** Página de una cuenca: /cuencas/<cuenca>/ con sus ríos y tramos y, en España, el enlace al SAIH. */
function basinPage(name, list, t, site) {
  const es = spanishBasin(name);
  const url = `${site}${basinPath(name)}`;
  const label = es ? `Demarcación hidrográfica ${/^Cuencas/.test(name) ? 'de las' : 'del'} ${name}` : `Cuenca del ${name}`;
  const countries = [...new Set(list.map((s) => s.country).filter(Boolean))];
  const km = list.reduce((a, s) => a + (s.km || 0), 0);
  const img = list.find((s) => s.image && s.verified) || list.find((s) => s.image);
  const verified = list.some((s) => s.verified);
  const byRiver = new Map();
  for (const s of list) {
    const r = riverSlug(s);
    if (!byRiver.has(r)) byRiver.set(r, []);
    byRiver.get(r).push(s);
  }
  const rivers = [...byRiver.values()].sort((a, b) => b.length - a.length || coll.compare(a[0].river || '', b[0].river || ''));
  const h = heroPic(img);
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
  }) + `
  <main class="tramo">
    <section class="hero-guide hero-index${h.cls}"${h.style}><div class="wrap">
      <p class="eyebrow"><a href="/cuencas/">Cuencas hidrográficas</a></p>
      <h1>${esc(label)}</h1>
      <p class="lead">${esc(countries.join(' · '))} · ${rivers.length} río${rivers.length > 1 ? 's' : ''} · ${list.length} tramo${list.length > 1 ? 's' : ''}${km ? ` · ${fmtKm(km)} km` : ''}</p>
      <div class="cta"><a class="btn primary big" href="/?${new URLSearchParams({ cuenca: name })}">Ver en el mapa</a>${es ? `<a class="btn big ghost" href="${esc(es.url)}" target="_blank" rel="noopener">Caudales en tiempo real · ${esc(es.src)} ↗</a>` : ''}</div>
      ${es ? `<p class="basin-org">${esc(es.org)} · código ${esc(es.code)}</p>` : ''}
    </div></section>
    <div class="wrap idx">
      <nav class="basin-rivers" aria-label="Ríos de la cuenca"><h2>Ríos</h2><ul>${rivers.map((rl) => `<li><a href="#r-${riverSlug(rl[0])}">${esc(rl[0].river)}</a> <small>${rl.length}</small></li>`).join('')}</ul></nav>
      ${rivers.map((rl) => {
        rl.sort((a, b) => coll.compare(a.section || '', b.section || ''));
        const c = chainOf(rl);
        return `<section class="basin-river" id="r-${riverSlug(rl[0])}"><h2><a href="/rios/${riverSlug(rl[0])}/">${esc(rl[0].river)}</a></h2>${c ? `<p class="basin-chain">${esc(c)}</p>` : ''}<ol class="sections tr-river-list">${tramoItems(rl)}</ol></section>`;
      }).join('\n      ')}
    </div>
  </main>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '');
}

/** Índice de cuencas: /cuencas/. Primero las demarcaciones españolas; después, el resto por país. */
function basinIndexPage(groups, t, site) {
  const card = ([name, list]) => {
    const es = spanishBasin(name);
    const rivers = new Set(list.map((s) => riverSlug(s))).size;
    return `<li><a href="${basinPath(name)}"><b>${esc(name)}</b><small>${rivers} río${rivers > 1 ? 's' : ''} · ${list.length} tramo${list.length > 1 ? 's' : ''}${es ? ` · ${esc(es.src)}` : ''}</small></a></li>`;
  };
  const spain = groups.filter(([n]) => spanishBasin(n)).sort((a, b) => b[1].length - a[1].length);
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
      <p class="eyebrow"><a href="/rios/">Índice de ríos</a></p>
      <h1>Cuencas hidrográficas</h1>
      <p class="lead">${groups.length} cuencas · ${total} tramos. En España, cada demarcación hidrográfica con su sistema de datos en tiempo real (SAIH); fuera, la cuenca del río que llega al mar.</p>
    </div></section>
    <div class="wrap idx basin-index">
      <h2>España</h2>
      <ul class="basin-cards">${spain.map(card).join('')}</ul>
      ${restSorted.map(([c, gs]) => `<h2>${esc(c)}</h2><ul class="basin-cards">${gs.sort((a, b) => b[1].length - a[1].length || coll.compare(a[0], b[0])).map(card).join('')}</ul>`).join('\n      ')}
    </div>
  </main>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '');
}

/** Tramos agrupados por cuenca (nombre oficial en España). Sin cuenca o «Mar»/«Lago»: fuera. */
export function basinGroups(sections) {
  const m = new Map();
  for (const s of sections) {
    const n = basinName(s.basin);
    if (!n || /^(mar|lago)\b/i.test(n)) continue;
    if (!m.has(n)) m.set(n, []);
    m.get(n).push(s);
  }
  return [...m];
}

export async function buildSectionPages(sections, { publicDir, site, writeIfChanged }) {
  const t = await template(publicDir);
  // Fechas de descenso de cada tramo (mismo río y nombre de tramo), de la más reciente a la más antigua.
  const calFile = path.join(publicDir, 'data', 'calendar.json');
  const byKey = new Map();
  if (existsSync(calFile)) {
    for (const e of JSON.parse(await readFile(calFile, 'utf8'))) {
      const k = descentKey(e.r, e.s);
      if (!byKey.has(k)) byKey.set(k, new Set());
      byKey.get(k).add(e.d);
    }
  }
  const descentsOf = (x) => [...(byKey.get(descentKey(x.river, x.section)) || [])].sort().reverse();
  const byRiver = new Map();
  for (const s of sections) {
    s.page = s.page || pagePath(s);
    const r = riverSlug(s);
    if (!byRiver.has(r)) byRiver.set(r, []);
    byRiver.get(r).push(s);
  }
  let n = 0;
  const keep = new Set(['index.html']);
  for (const [r, list] of byRiver) {
    list.sort((a, b) => coll.compare(a.section || '', b.section || ''));
    keep.add(r);
    if (await writeIfChanged(path.join(publicDir, 'rios', r, 'index.html'), riverPage(list[0].river, list, t, site))) n++;
    for (const s of list) if (await writeIfChanged(path.join(publicDir, s.page, 'index.html'), sectionPage(s, list, t, site, descentsOf(s)))) n++;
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
  return n;
}
