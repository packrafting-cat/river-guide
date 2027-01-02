/**
 * Índices estáticos (buenos para SEO y para navegar sin mapa):
 *  - public/rios/index.html   : índice alfabético de ríos, con sus tramos.
 *  - public/tramos/index.html : índice de todos los tramos.
 * Solo incluye tramos verificados (Map = 1), los mismos que muestra el mapa por defecto.
 * La cabecera y el pie se copian de public/guia/index.html para no duplicar plantilla.
 */
import { writePastMeets } from './quedadas-hechas.mjs';
import { readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { mapBlock, mapScript, riverSlug, totalBox } from './section-pages.mjs';
import { initials } from '../public/js/cabecera-modelo.js';
import { gradeClass } from '../public/js/config.js';
import { compareSections } from './river-order.mjs';
import { SL_DESC, SL_LEAD, SL_TITLE, isCourse, slalomBody } from './canales-slalom.mjs';
import { TITLE as DR_TITLE, LEAD as DR_LEAD, DESC as DR_DESC, dropsBody } from './drops-page.mjs';
import { TITLE as PRV_TITLE, LEAD as PRV_LEAD, DESC as PRV_DESC, privacyMain } from './privacy-page.mjs';
import { DELETE_DESC, DELETE_LEAD, DELETE_TITLE, deleteMain, LEGAL_DESC, LEGAL_LEAD, LEGAL_TITLE, legalMain, REPORT_DESC, REPORT_LEAD, REPORT_TITLE, reportMain } from './legal-page.mjs';
import { FLOW_DESC, FLOW_LEAD, FLOW_TITLE, flowData, flowMain } from './caudales-page.mjs';
import { countRivers, countryList } from '../public/js/places.js';
import { buildCompanionPages } from './companion-pages.mjs';
import { toIcs, expeditionEvents, FEED } from '../public/js/calendar-export.js';
import { stockPhoto } from '../public/js/event-photos.js';
import { ajustesWait, wrappedWait, aventurasWait, companerosWait, descensosWait, editarWait, estadisticasWait, eventosWait, mesWait, mesesWait, miWait, participaWait, podiosWait, proponerWait, retoWait } from '../public/js/silueta.js';
import { flatExpeditions } from './expeditions.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmtKm = (k) => (Math.round(k * 10) / 10).toString().replace('.', ',');
const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const letterOf = (s) => { const l = norm(s).charAt(0).toUpperCase(); return /[A-Z]/.test(l) ? l : '#'; };

// Logo de Packrafting.cat: miniatura de los tramos sin foto propia.
export const LOGO = 'https://lh3.googleusercontent.com/pw/AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV_a0zKVnZNWZWVtnQ2V6OBhNVhBTzUtIFigpEf0QMAyd3rey52GXdgfukbllnYhdEiRv1J7rxD2DgmMBJsDO2ll-a6w1zeUEsGhp4dDyLjxvE8F2d-9LEuFh4-Ag85g';
// Imagen destacada propia (no el logo ni la miniatura de relleno).
const PLACEHOLDER_IMG = /AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV|AP1GczMxw8kj-sddsYn8oA4YcJezl/;
const hasImg = (s) => !!s.image && !PLACEHOLDER_IMG.test(s.image);
// Miniatura de la imagen destacada (o un hueco con icono si no tiene).
const thumbUrl = (u) => (/^https:\/\/lh3\.googleusercontent\.com\//.test(u) ? u.replace(/=[^/=]*$/, '') + '=w160-h120-c' : u);
const thumb = (s) => (hasImg(s)
  ? `<img class="th" src="${esc(thumbUrl(s.image))}" alt="" loading="lazy" referrerpolicy="no-referrer" width="64" height="48" onerror="this.onerror=null;this.src='${LOGO}=w160-h160-c';this.classList.add('th-logo')">`
  : `<img class="th th-logo" src="${LOGO}=w160-h160-c" alt="" loading="lazy" referrerpolicy="no-referrer" width="64" height="48">`);
const badge = (s) => `<i class="gb ${gradeClass(s)}"${s.flatwater ? ' title="Aguas tranquilas"' : ''}>${esc(s.grade || '–')}</i>`;
const blogMark = (s) => s.blogState === 'published' ? '<span class="bm pub" title="Con artículo en el blog">blog</span>'
  : s.blogState === 'draft' ? '<span class="bm draft" title="Artículo en construcción">en construcción</span>' : '';
const tLink = (s) => `/?t=${encodeURIComponent(s.id)}`;
const place = (s) => [s.region, s.country].filter(Boolean).join(', ');

async function template(publicDir, which) {
  const html = await readFile(path.join(publicDir, 'guia', 'index.html'), 'utf8');
  const head = html.slice(0, html.indexOf('<section class="hero-guide">'))
    .replace(' aria-current="page"', '')
    .replace(`href="/${which}/"`, `href="/${which}/" aria-current="page"`);
  const foot = html.slice(html.indexOf('<footer'));
  return { head, foot: foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/indice.js?v=9"></script>') };
}

function meta(head, { title, desc, url }) {
  return head
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
    .replace('<body class="page-guide">', '<body class="page-guide page-index">');
}

function hero(h1, lead, n, placeholder, companions = false, box = '') {
  return `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>${esc(h1)}</h1>
      <p class="lead">${lead}</p>${box}
      <label class="idx-search"><span class="sr">Buscar</span>
        <input type="search" id="idx-q" placeholder="${esc(placeholder)}" autocomplete="off">
        <output id="idx-n">${n}</output>
      </label>
      <label class="idx-cp"${companions ? '' : ' hidden'}>Con <select id="idx-cp"${companions ? ' disabled' : ''}><option value="">cualquier compañero</option></select></label>
    </div>
  </section>`;
}

// Las tres valoraciones de la hoja (1–5): global, paisaje y aguas bravas.
const RATINGS = [['val', 'Valoración'], ['paisaje', 'Paisaje'], ['ww', 'Aguas bravas']];
const RATING_FILTERS = RATINGS.map(([k, label]) => `<label>${label}
        <select id="idx-${k}" data-rating="${k}">
          <option value="">Todas</option>
          <option value="5">★★★★★</option>
          <option value="4">★★★★ o más</option>
          <option value="3">★★★ o más</option>
          <option value="0">Sin valorar</option>
        </select>
      </label>`).join('\n      ');
const RATING_GROUPS = `<option value="val">Valoración</option>
          <option value="paisaje">Paisaje</option>
          <option value="ww">Aguas bravas</option>`;
const RATING_SORTS = `<option value="val">Mejor valorados</option>
          <option value="paisaje">Mejor paisaje</option>
          <option value="ww">Mejores aguas bravas</option>`;
/** Media de una valoración entre los tramos de un río que la tienen (vacía si no hay ninguna). */
const avgRating = (list, k) => {
  const v = list.map((s) => s[k]).filter(Boolean);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 100) / 100 : '';
};

const SOURCE_FILTERS = `<label>Fuente
        <select id="idx-src">
          <option value="">Todas</option>
          <option value="guia">Guía de Packrafting.cat</option>
          <option value="rivermap">Solo RiverMap</option>
          <option value="wwguide">Solo whitewater.guide</option>
        </select>
      </label>
      <label>País
        <select id="idx-pais"><option value="">Todos</option></select>
      </label>
      <button type="button" class="btn idx-more" id="idx-more" aria-expanded="false" aria-controls="idx-tools">Más filtros y orden</button>`;
const RM_NOTE = `<p class="note rm-credit"><span>Los tramos con la etiqueta de RiverMap no los hemos comprobado en el río. Datos:</span> <a href="https://rivermap.org/" target="_blank" rel="noopener">RiverMap</a> (<a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL 1.0</a>)</p>
    <p class="note rm-credit"><span>Los de whitewater.guide tampoco. Su licencia y su autor están en cada ficha. Datos:</span> <a href="https://whitewater.guide/" target="_blank" rel="noopener">whitewater.guide</a></p>`;
const thousands = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' });

const RIVER_BAR = `<div class="idx-tools" id="idx-tools">
      ${SOURCE_FILTERS}
      <label>Ordenar por
        <select id="idx-sort">
          <option value="rio">Río (A–Z)</option>
          ${RATING_SORTS}
        </select>
      </label>
      <label>Agrupar por
        <select id="idx-group">
          <option value="letra">Inicial del río</option>
          ${RATING_GROUPS}
          <option value="no">Sin agrupar</option>
        </select>
      </label>
      ${RATING_FILTERS}
    </div>`;

const SORT_BAR = `<div class="idx-tools" id="idx-tools">
      ${SOURCE_FILTERS}
      <label>Ordenar por
        <select id="idx-sort">
          <option value="rio">Río (A–Z)</option>
          <option value="dif-asc">Dificultad: de fácil a difícil</option>
          <option value="dif-desc">Dificultad: de difícil a fácil</option>
          <option value="km-desc">Distancia: más largos primero</option>
          <option value="km-asc">Distancia: más cortos primero</option>
          ${RATING_SORTS}
          <option value="com">Mejor valorados por la comunidad</option>
          <option value="votes">Más votados para artículo</option>
        </select>
      </label>
      <label>Imagen destacada
        <select id="idx-img">
          <option value="">Todas</option>
          <option value="1">Con imagen</option>
          <option value="0">Sin imagen (logo o nada)</option>
        </select>
      </label>
      <label>Favoritos
        <select id="idx-fav">
          <option value="">Todos</option>
          <option value="1">★ Solo mis favoritos</option>
        </select>
      </label>
      <label>Agrupar por
        <select id="idx-group">
          <option value="letra">Inicial del río</option>
          <option value="dif">Dificultad</option>
          <option value="pais">País</option>
          <option value="region">País y región</option>
          ${RATING_GROUPS}
          <option value="blog">Artículo en el blog</option>
          <option value="no">Sin agrupar</option>
        </select>
      </label>
      ${RATING_FILTERS}
    </div>`;

const letterNav = (letters) => `<nav class="az" aria-label="Índice alfabético">${letters.map((l) => `<a href="#l-${l}">${l}</a>`).join('')}</nav>`;

/** Hueco de «Últimas novedades»: lo llena indice.js, y así la lista no baja al llegar. */
const recentSlot = (cls = '') => `<section class="idx-recent${cls}" id="idx-recent"></section>\n    `;
const hasCompanions = (list) => list.some((s) => s.companions?.length);

function riversPage(rivers, total, t, site, imported, wwguide) {
  const all = countRivers([...rivers.map((r) => r.name), ...imported.map((s) => s.river), ...wwguide.map((s) => s.river)]), more = all - rivers.length;
  const letters = [...new Set(rivers.map((r) => r.letter))];
  const body = letters.map((L) => `<section class="az-group" id="l-${L}" data-group>
      <h2>${L}</h2>
      <div class="rivers">${rivers.filter((r) => r.letter === L).map((r) => `
        <details class="river" data-cs="${esc(r.places.join('|'))}" data-r="${esc(norm(r.name))}" data-v="${avgRating(r.list, 'rating')}" data-ps="${avgRating(r.list, 'ratingScenery')}" data-ww="${avgRating(r.list, 'ratingWW')}" data-q="${esc(norm([r.name, ...r.places, ...r.list.map((s) => s.section)].join(' ')))}"${(() => { const cp = [...new Set(r.list.flatMap((s) => s.companions || []))]; return cp.length ? ` data-cp="${esc(cp.join(' '))}"` : ''; })()}>
          <summary><b>${esc(r.name)}</b><small>${esc(r.places.join(' · '))}</small><span>${r.list.length} ${r.list.length === 1 ? 'tramo' : 'tramos'}${r.km ? ` · ${fmtKm(r.km)} km` : ''}</span></summary>
          <ul>${r.list.map((s) => `<li data-id="${esc(s.id)}"><a href="${tLink(s)}">${thumb(s)}${badge(s)}<span>${esc(s.section)}${s.km ? ` <small>${fmtKm(s.km)} km</small>` : ''}</span>${blogMark(s)}</a></li>`).join('')}</ul>
          <p class="river-links"><a class="river-map" href="/rios/${r.slug}/">Página del río ${esc(r.name)} →</a><a class="river-map" href="/?${new URLSearchParams({ q: r.name })}">Verlo en el mapa →</a></p>
        </details>`).join('')}
      </div>
    </section>`).join('\n');
  return meta(t.head, {
    title: 'Índice de ríos A–Z · The River Guide by Packrafting.cat',
    desc: more ? `Índice alfabético de ${thousands(all)} ríos de packraft y kayak: ${rivers.length} de la guía de Packrafting.cat y ${thousands(more)} importados de RiverMap y whitewater.guide.` : `Índice alfabético de los ${rivers.length} ríos de la guía de packraft y kayak de Packrafting.cat, con sus ${total} tramos documentados.`,
    url: `${site}/rios/`,
  }) + hero('Índice de ríos', `<span>Despliega un río para ver sus tramos o ábrelo en el mapa.</span> <span>También por</span> <a href="/cuencas/">cuencas hidrográficas</a>.`, `${thousands(all)} ríos`, 'Filtra por río, país o tramo…', hasCompanions(rivers.flatMap((r) => r.list)), `\n      ${totalBox(['Ríos', all])}`)
    + `\n  <main class="wrap idx">\n    ${recentSlot()}${RIVER_BAR}\n    <p class="muted">La valoración de cada río es la media de sus tramos valorados.</p>\n    ${RM_NOTE}\n    <div id="idx-list">\n    ${letterNav(letters)}\n    ${body}\n    </div>\n    <p class="idx-empty" hidden>No hay ríos que coincidan con la búsqueda.</p>\n  </main>\n\n  ` + t.foot;
}

function sectionsPage(list, rivers, t, site, imported, wwguide) {
  const all = list.length + imported.length + wwguide.length;
  const letters = [...new Set(list.map((s) => letterOf(s.river)))];
  const body = letters.map((L) => `<section class="az-group" id="l-${L}" data-group>
      <h2>${L}</h2>
      <ol class="sections">${list.filter((s) => letterOf(s.river) === L).map((s) => `
        <li data-id="${esc(s.id)}" data-rn="${esc(norm(s.river))}" data-q="${esc(norm([s.river, s.section, ...new Set([s.region, ...(s.zones || []), s.country, ...(s.countries || [])]), s.putIn, s.takeOut, s.grade].join(' ')))}" data-r="${esc(norm(`${s.river} ${s.section || ''}`))}" data-gx="${s.flatwater ? 0.5 : s.gmax || ''}" data-gn="${s.gmin || ''}" data-km="${s.km || ''}" data-v="${s.rating || ''}" data-ps="${s.ratingScenery || ''}" data-ww="${s.ratingWW || ''}" data-c="${esc(s.country || '')}"${s.countries ? ` data-cs="${esc(countryList(s.country, s.countries).join('|'))}"` : ''} data-rg="${esc(s.region || '')}"${s.zones?.length ? ` data-z="${esc(s.zones.join('|'))}"` : ''} data-b="${s.blogState === 'published' ? 1 : s.blogState === 'draft' ? 2 : 0}" data-img="${hasImg(s) ? 1 : 0}"${s.companions?.length ? ` data-cp="${esc(s.companions.join(' '))}"` : ''}><a class="card" href="${tLink(s)}" title="${esc(`${s.river} · ${s.section}`)}">${thumb(s)}<span class="cb"><span class="nm"><b>${esc(s.river)}</b> · ${esc(s.section)}</span><small>${esc([place(s), s.km && `${fmtKm(s.km)} km`].filter(Boolean).join(' · '))}</small><span class="tags">${badge(s)}${s.highlights ? `<span class="hz" title="${esc(`Rápidos y peligros: ${s.highlights.length > 280 ? s.highlights.slice(0, 277) + '…' : s.highlights}`)}">⚠️</span>` : ''}${blogMark(s)}</span></span></a></li>`).join('')}
      </ol>
    </section>`).join('\n');
  return meta(t.head, {
    title: 'Índice de tramos · The River Guide by Packrafting.cat',
    desc: imported.length ? `${thousands(all)} tramos de río para packraft y kayak: ${list.length} de la guía de Packrafting.cat, ${thousands(imported.length)} de RiverMap y ${thousands(wwguide.length)} de whitewater.guide. Grado, kilómetros y país.` : `Los ${list.length} tramos de río para packraft y kayak documentados por Packrafting.cat: grado, kilómetros, país y crónica en el blog.`,
    url: `${site}/tramos/`,
  }) + hero('Índice de tramos', `<span>Ordénalos y agrúpalos como quieras; pulsa un tramo para abrir su ficha en el mapa.</span> <a href="/canales-slalom/">Canales de slalom</a>`, `${thousands(all)} tramos`, 'Filtra por río, tramo, región, grado…', hasCompanions(list), `\n      ${totalBox(['Tramos', all])}`)
    + `\n  <main class="wrap idx">\n    ${recentSlot(' with-modes')}${SORT_BAR}\n    ${RM_NOTE}\n    <div id="idx-list">\n    ${letterNav(letters)}\n    ${body}\n    </div>\n    <p class="idx-empty" hidden>No hay tramos que coincidan con la búsqueda.</p>\n  </main>\n\n  ` + t.foot;
}

// 45/42/43 · Pestañas Calendario / Estadísticas y su hoja de estilos propia.
const STATS_CSS = '<link rel="stylesheet" href="/css/estadisticas.css?v=1">';
/** Botón de /companeros/ a los podios. companion-pages.mjs lo quita de la ficha de cada persona. */
const PODIUM_LINK = '<p class="hero-links"><a class="btn big ghost" href="/podios/">🏅 Podios del año</a></p>';
/** Va tras las cifras; usa solo comillas simples y ningún acento grave. */
const WAIT = `<script>(() => { // Con filtros en la dirección, las cifras escritas no valen: silueta hasta que lleguen las buenas.
        const p = new URLSearchParams(location.search); p.delete('vista'); if (![...p].length) return;
        document.querySelectorAll('.stats5 dd span, #cal-title span').forEach((e) => { e.className = 'sk'; e.setAttribute('aria-hidden', 'true'); }); document.querySelector('.stats5').setAttribute('aria-busy', 'true');
      })();</script>`;
const STATS_TABS = (cur) => `<nav class="me-tabs" aria-label="Calendario y estadísticas"><a href="/calendario/?vista=descensos"${cur === 'calendario' ? ' aria-current="page"' : ''}>📅 Calendario</a><a href="/estadisticas/"${cur === 'estadisticas' ? ' aria-current="page"' : ''}>📊 Estadísticas</a><a href="/estadisticas/globales/">🌍 Estadísticas globales</a><a href="/podios/"${cur === 'podios' ? ' aria-current="page"' : ''}>🏅 Podios</a><a href="/wrapped/">🎁 Wrapped</a></nav>`;
/** En Podios, los descensos y el uso de la guía van en pestañas distintas. */
const PODIUM_TABS = (cur) => STATS_TABS(cur).replace('🏅 Podios</a>', `🏅 Descensos</a><a href="/podios/actividad/"${cur === 'actividad' ? ' aria-current="page"' : ''}>📊 Actividad en la guía</a>`);

/** /estadisticas/ (42 + 43): km personales y estadísticas de los descensos (de /data/calendar.json, columnas «#» y «Km1»). */
function statsPage(t, site) {
  return meta(t.head, {
    title: 'Estadísticas de descensos y km remados · The River Guide by Packrafting.cat',
    desc: 'Km remados, descensos, días en el río, ríos y países de Packrafting.cat, año a año: por mes, por río, por país y por dificultad.',
    url: `${site}/estadisticas/`,
  }).replace('</head>', `  ${STATS_CSS}\n</head>`) + `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>Estadísticas</h1>
      <p class="lead">Los km que hemos remado de verdad y los descensos que hemos hecho, año a año. Solo cuentan los descensos: los ríos que visitamos sin bajarlos no suman.</p>
      ${STATS_TABS('estadisticas')}
      <dl class="stats stats5" id="st-head" aria-busy="true">
        <div><dt>Km remados</dt><dd data-k="km"><span class="sk" aria-hidden="true">0.000</span></dd></div>
        <div><dt>Descensos</dt><dd data-k="n"><span class="sk" aria-hidden="true">000</span></dd></div>
        <div><dt>Días remados</dt><dd data-k="days"><span class="sk" aria-hidden="true">000</span></dd></div>
        <div><dt>Ríos</dt><dd data-k="rivers"><span class="sk" aria-hidden="true">000</span></dd></div>
        <div><dt>Países</dt><dd data-k="countries"><span class="sk" aria-hidden="true">00</span></dd></div>
      </dl>
      ${WAIT}
    </div>
  </section>
  <main class="wrap idx st">
    <div class="idx-tools st-tools">
      <label>Periodo <select id="st-year"><option value="">Todos los años</option></select></label>
      <label>Tipo <select id="st-at"><option value="">Todo</option><option value="ww">Aguas bravas</option><option value="at">Aguas tranquilas</option></select></label>
      <label>De quién <select id="st-who"><option value="">Todos</option><option value="pc">Packrafting.cat</option><option value="cm">Comunidad</option></select></label>
    </div>
    <div id="st-out">${estadisticasWait()}</div>
  </main>

  ` + t.foot.replace(/\/js\/indice\.js(\?v=\d+)?/, '/js/estadisticas.js?v=2');
}

function calendarPage(t, site) {
  return meta(t.head.replace('</head>', '<link rel="stylesheet" href="/css/eventos.css?v=17">\n</head>'), {
    title: 'Calendario y eventos · The River Guide by Packrafting.cat',
    desc: 'Encuentros, festivales, cursos y expediciones de packraft y kayak. Consulta los próximos eventos y nuestros descensos realizados.',
    url: `${site}/calendario/`,
  }).replace('</head>', `  ${STATS_CSS}\n</head>`) + `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>Calendario y eventos</h1>
      <p class="lead">Encuentros, festivales, cursos y expediciones de packraft y kayak. Consulta los próximos eventos y nuestros descensos realizados.</p>

    </div>
  </section>
  <script>(() => { // La vista elegida, antes de pintar: lo que no es suyo no llega a verse (css/eventos.css). Lo definitivo lo pone js/eventos.js.
    const p = new URLSearchParams(location.search), v = p.get('vista');
    document.documentElement.dataset.vista = ['proximos', 'calendario', 'descensos', 'historico'].includes(v) ? v : ['año', 'dia', 'mes', 'q', 'ambito', 'pais', 'g', 'blog', 'orden', 'imagen', 'tipo'].some((k) => p.has(k)) ? 'descensos' : 'proximos';
  })();</script>
  <main class="wrap idx cal events-hub">
    <nav class="event-nav" aria-label="Vistas del calendario">
      <a href="/calendario/?vista=proximos" data-view="proximos">Próximos eventos</a>
      <a href="/calendario/?vista=calendario" data-view="calendario">Calendario mensual</a>
      <a href="/calendario/?vista=descensos" data-view="descensos">Descensos realizados</a>
      <a href="/calendario/?vista=historico" data-view="historico">Histórico</a>
    </nav>
    <div id="events-panel">
      <details class="cal-sub" id="cal-sub" open>
        <summary><span>Añade este calendario al tuyo</span><span class="cal-sub-toggle" id="cal-sub-toggle" aria-hidden="true"></span></summary>
        <p>Suscríbete una vez y los eventos nuevos y los cambios de fecha aparecerán solos en tu calendario.</p>
        <div class="event-actions">
          <a class="btn primary" href="${CAL_ADD}" target="_blank" rel="noopener">Suscribirse a Google Calendar</a>
          <a class="btn" href="${site.replace(/^https?:/, 'webcal:')}${FEED}">iPhone, Mac u Outlook</a>
          <button type="button" class="btn" id="cal-copy" data-url="${site}${FEED}">Copiar enlace del calendario</button>
          <span id="cal-copied" role="status"></span>
        </div>
        <p class="muted">La app de Google Calendar del móvil no permite suscribirse: hazlo desde un ordenador y después lo verás también en el móvil. Si solo te interesa un evento, usa los enlaces que tiene debajo.</p>
      </details>
      <script>
        (() => {
          const box = document.getElementById("cal-sub");
          const action = document.getElementById("cal-sub-toggle");
          const key = "rg-calendar-sub-collapsed";
          const labels = { es: ["Mostrar", "Ocultar"], ca: ["Mostra", "Amaga"], en: ["Show", "Hide"], fr: ["Afficher", "Masquer"], it: ["Mostra", "Nascondi"], pl: ["Pokaż", "Ukryj"] };
          const words = labels[document.documentElement.lang] || labels.es;
          try { box.open = localStorage.getItem(key) !== "1"; } catch { /* storage unavailable */ }
          const update = () => { action.textContent = words[box.open ? 1 : 0]; };
          update();
          box.addEventListener("toggle", () => {
            update();
            try { localStorage.setItem(key, box.open ? "0" : "1"); } catch { /* storage unavailable */ }
          });
        })();
      </script>
      <section id="events-featured" class="sect">${aventurasWait()}</section>
      <section class="sect" id="events-agenda">
        <h2 id="events-heading">Agenda de próximos eventos</h2>
        <div class="idx-tools" id="events-filters">
          <label class="idx-search grow"><span class="sr">Buscar eventos</span><input id="ev-search" type="search" placeholder="Evento, país, organizador…"></label>
          <label>País <select id="ev-country"><option value="">Todos</option></select></label>
          <label>Tipo <select id="ev-type"><option value="">Todos</option></select></label>
          <label>Disciplina <select id="ev-discipline"><option value="">Todas</option><option value="packraft">Packraft</option><option value="kayak">Kayak</option><option value="canoa">Canoa</option><option value="varias">Varias / sin especificar</option></select></label>
          <label>Estado <select id="ev-status"><option value="">Todos</option><option value="confirmed">Confirmados</option><option value="estimated">Fecha estimada</option><option value="pending">Pendientes</option><option value="window">Periodo orientativo</option></select></label>
          <label>Año <select id="ev-year"><option value="">Todos</option></select></label>
        </div>
        <div id="events-month-view" hidden>${mesWait()}</div>
        <div id="events-list" aria-live="polite">${eventosWait()}</div>
        <p class="muted">Comprueba las fechas y las condiciones con el organizador antes de reservar. Las fechas estimadas no son definitivas.</p>
      </section>
      <section id="events-archive" class="sect" hidden><h2>Calendarios editoriales</h2><p><a href="https://blog.packrafting.cat/2025-calendario-packrafting">2025</a> · <a href="https://blog.packrafting.cat/calendario-packraft-y-kayak-2026">2026</a> · <a href="https://blog.packrafting.cat/calendario-packraft-y-kayak-2027">2027</a></p><p class="muted">Archivo de eventos anunciados; una fecha pasada no implica que el evento se haya celebrado.</p></section>
      <section class="sect event-actions"><a class="btn" href="https://blog.packrafting.cat/calendario-packraft-y-kayak-2027">Calendario en el blog</a> <a class="btn" href="/expediciones/">Expediciones y crónicas</a> <a class="btn" href="mailto:info@packrafting.cat?subject=Propuesta%20de%20evento">Proponer un evento</a></section>
    </div>
    <div id="descents-panel" hidden>
      ${STATS_TABS('calendario')}
      <dl class="stats stats5" id="cal-stats" aria-busy="true">
        <div><dt>Días remados</dt><dd data-k="days"><span class="sk" aria-hidden="true">00</span></dd></div>
        <div><dt>Descensos</dt><dd data-k="n"><span class="sk" aria-hidden="true">000</span></dd></div>
        <div><dt>Km remados</dt><dd data-k="km"><span class="sk" aria-hidden="true">0.000</span></dd></div>
        <div><dt>Ríos</dt><dd data-k="rivers"><span class="sk" aria-hidden="true">000</span></dd></div>
        <div title="Ríos que visitamos sin bajarlos: no cuentan como descenso ni suman km"><dt>Visitas</dt><dd data-k="vis"><span class="sk" aria-hidden="true">0</span></dd></div>
      </dl>
    <section class="sect cal-year" aria-label="Calendario anual">
      <div class="cal-head">
        <button type="button" class="btn" id="cal-prev" aria-label="Año anterior">‹</button>
        <h2 id="cal-title"><span class="sk" aria-hidden="true">0000</span></h2>
        <button type="button" class="btn" id="cal-next" aria-label="Año siguiente">›</button>
        <select id="cal-years" aria-label="Elegir año"></select>
        <span class="cal-legend"><i class="l1"></i>1 <i class="l2"></i>2 <i class="l3"></i>3 o más descensos <i class="vis"></i>visita</span>
      </div>
      ${WAIT}
      <div class="cal-months" id="cal-months">${mesesWait()}</div>
    </section>
    <section class="sect cal-list" aria-label="Lista de descensos">
      <div class="cal-filterbar">
        <h2 id="list-title">Descensos</h2>
        <button type="button" class="btn-link" id="cal-clear" hidden>Quitar filtros</button>
      </div>
      <div class="idx-tools">
        <label class="idx-search grow"><span class="sr">Buscar</span><input type="search" id="cal-q" placeholder="Río, tramo, región…" autocomplete="off"></label>
        <label>Ámbito <select id="cal-scope"><option value="year">Año elegido</option><option value="all">Todos los años</option></select></label>
        <label>País <select id="cal-country"><option value="">Todos</option></select></label>
        <label>Dificultad <select id="cal-grade"><option value="">Todas</option><option value="6">Aguas tranquilas</option><option value="1">I–II</option><option value="3">III</option><option value="4">IV</option><option value="5">V o más</option><option value="0">Sin grado</option></select></label>
        <label>Artículo <select id="cal-blog"><option value="">Todos</option><option value="1">Publicado</option><option value="2">En construcción</option><option value="0">Sin artículo</option></select></label>
        <label>Imagen <select id="cal-img"><option value="">Todas</option><option value="1">Con imagen</option><option value="0">Sin imagen</option></select></label>
        <label>Tipo <select id="cal-kind"><option value="">Descensos y visitas</option><option value="desc">Solo descensos</option><option value="vis">Solo visitas</option></select></label>
        <label>De quién <select id="cal-who"><option value="">Todos</option><option value="pc">Packrafting.cat</option><option value="cm">Comunidad</option></select></label>
        <label>Orden <select id="cal-order"><option value="desc">Más recientes primero</option><option value="asc">Más antiguos primero</option></select></label>
      </div>
      <div id="cal-out">${descensosWait()}</div>
    </section>
    </div>
  </main>

  ` + t.foot.replace(/\/js\/indice\.js(\?v=\d+)?/, '/js/eventos.js?v=8');
}

function draftsPage(list, t, site) {
  const card = (s) => `<li class="vote-li" data-id="${esc(s.id)}" data-q="${esc(norm([s.river, s.section, s.region, s.country].join(' ')))}" data-r="${esc(norm(`${s.river} ${s.section || ''}`))}"><a class="card" href="${esc(s.page || tLink(s))}" title="${esc(`${s.river} · ${s.section}`)}">${thumb(s)}<span class="cb"><span class="nm"><b>${esc(s.river)}</b> · ${esc(s.section)}</span><small>${esc([place(s), s.km && `${fmtKm(s.km)} km`].filter(Boolean).join(' · '))}</small><span class="tags">${badge(s)}</span></span></a><span class="vote-side"><button type="button" class="cm-btn vote-btn" data-vote aria-pressed="false" title="Quiero este artículo">♥ <b class="cm-n">0</b></button>${s.blogState === 'draft' && s.links?.blog ? `<a class="draft-link" href="${esc(s.links.blog)}" target="_blank" rel="noopener" title="Ver el borrador en el blog">borrador ↗</a>` : ''}</span></li>`;
  const drafts = list.filter((s) => s.blogState === 'draft');
  const none = list.filter((s) => !s.blogState);
  const group = (id, title, lead, items) => `<section class="az-group vote-group" id="${id}" data-group>
      <h2>${title} <small>${items.length}</small></h2><p class="muted">${lead}</p>
      <ol class="sections" data-vote-list>${items.map(card).join('')}</ol>
    </section>`;
  return meta(t.head, {
    title: 'Vota los próximos artículos · The River Guide by Packrafting.cat',
    desc: '¿Qué tramo quieres que documentemos antes? Vota los artículos en construcción y los tramos sin artículo de The River Guide by Packrafting.cat.',
    url: `${site}/borradores/`,
  }) + hero('Vota los próximos artículos', `Tenemos ${drafts.length} artículos en construcción y ${none.length} tramos sin artículo. Pulsa ♥ en los que más te interesen: los más votados pasan delante.`, `${drafts.length + none.length} tramos`, 'Filtra por río, región, país…')
    + `
  <main class="wrap idx">
    <p class="vote-note">Un voto por tramo y navegador; puedes quitarlo pulsando otra vez. No pedimos ningún dato personal.</p>
    <div id="idx-list">
    ${group('construccion', 'Artículos en construcción', 'Ya hay un borrador en el blog: tu voto nos ayuda a decidir cuál terminamos primero.', drafts)}
    ${group('sin-articulo', 'Tramos sin artículo', 'Tramos documentados en la guía que todavía no tienen crónica en el blog.', none)}
    </div>
    <p class="idx-empty" hidden>No hay tramos que coincidan con la búsqueda.</p>
  </main>

  ` + t.foot.replace('/js/indice.js', '/js/borradores.js');
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function dateRange(a, b) {
  const f = (d, withYear = true) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} de ${MONTHS[m - 1]}${withYear ? ` de ${y}` : ''}`; };
  if (!a) return '';
  if (!b || a === b) return f(a);
  return a.slice(0, 4) === b.slice(0, 4) ? `del ${f(a, false)} al ${f(b)}` : `del ${f(a)} al ${f(b)}`;
}
const bigImg = (u) => (/^https:\/\/lh3\.googleusercontent\.com\//.test(u) ? u.replace(/=[^/=]*$/, '') + '=w800-h450-c' : u);

const stockExpedition = e => { const p=stockPhoto({...e,expeditionId:e.id,type:'expedicion',discipline:'packraft'});return `<figure class="event-media expedition-media"><img class="exp-img" src="${esc(p.src)}" alt="${esc(p.alt)}" loading="lazy"><figcaption class="event-photo-credit">Imagen ilustrativa · <a href="${esc(p.source)}" target="_blank" rel="noopener">${esc(p.author)}</a> · <a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener">${esc(p.license)}</a></figcaption></figure>`; };
const expPath = (e) => `/expediciones/${encodeURIComponent(e.id)}/`;
const EXP_COVERS = '<script type="module" src="/js/expedition-covers.js?v=4"></script>';
const expHead = (head) => head.replace('</head>', '<link rel="stylesheet" href="/css/eventos.css?v=17">\n</head>');
const expFoot = (foot, extra = '') => foot.replace(/<script type="module" src="\/js\/indice.js[^"]*"><\/script>/, EXP_COVERS + extra);
/** Logo de quien coorganiza: el de la pestaña «Colaboradores» o, si falta, el icono de su web. */
const expLogo = (c, px) => { const src = c.logo || (c.web ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(c.web).hostname)}&sz=128` : ''); return src ? `<img class="exp-logo" src="${esc(src)}" alt="" width="${px}" height="${px}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''; };
const expCover = (e) => (e.image ? `<img class="exp-img" src="${esc(bigImg(e.image))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : stockExpedition(e));
const expInside = (e) => (e.inside ? `<p class="exp-inside"><span>Dentro de</span> <a href="${expPath(e.inside)}"><b>${esc(e.inside.name)}</b></a></p>` : '');
const expWhen = (e) => [dateRange(e.start, e.end), e.countries.join(', ')].filter(Boolean).map(esc).join(' · ');
const expThumb = (im) => (im ? `<img class="th" src="${esc(thumbUrl(im))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${LOGO}=w160-h160-c';this.classList.add('th-logo')">` : `<img class="th th-logo" src="${LOGO}=w160-h160-c" alt="" loading="lazy" referrerpolicy="no-referrer">`);

/** Vecinas de una expedición: las hechas entre sí y las próximas entre sí, por fecha. */
function expNear(e, list) {
  const same = list.filter((x) => x.status === e.status && x.start).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  const i = same.findIndex((x) => x.id === e.id);
  return i < 0 ? {} : { prev: same[i - 1], next: same[i + 1] };
}

/** /expediciones/<id>/: la expedición día a día. Se vuelve a su tarjeta de la lista y se pasa a la anterior o la siguiente. */
export function expeditionPage(e, list, t, site, people = new Map(), { sections = new Map(), partners = [] } = {}) {
  const secs = new Map(e.sections.map((x) => [x.id, x]));
  const row = (x, km) => {
    const inner = `${expThumb(x.im)}<span class="cb"><span class="nm"><b>${esc(x.r)}</b> · ${esc(x.s)}</span><small>${esc([x.g, km && `${fmtKm(km)} km`].filter(Boolean).join(' · '))}${x.b === 1 ? ' · 📝 artículo' : x.b === 2 ? ' · 🛠️ artículo en construcción' : ''}</small></span>`;
    return x.g !== undefined ? `<a class="exp-sec" href="${esc(x.page || `/?t=${encodeURIComponent(x.id)}`)}">${inner}</a>` : `<div class="exp-sec">${inner}</div>`;
  };
  const day = (d, tag) => { const [y, m, dd] = d.split('-').map(Number); return `<p class="exp-date"><b>${dd}</b> <span>${MONTHS[m - 1]}</span> <small>${y}</small>${tag ? ` <em class="exp-tag">${esc(tag)}</em>` : ''}</p>`; };
  // El álbum es una galería (expedicion.js). Sin JavaScript, o si Google Fotos no contesta, queda el enlace.
  const albums = (f = [], alt = '') => (f.length ? `<div class="exp-gal" data-alt="${esc(alt)}" data-albums="${esc(JSON.stringify(f))}"></div><p class="exp-alb">${f.map((u, i) => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">📷 <span>Abrir en Google Fotos</span>${f.length > 1 ? ` <b>${i + 1}</b>` : ''}</a>`).join('')}</p>` : '');
  // Colaborar en un tramo: lo abre expedicion.js con los mismos formularios que su ficha. Sin JavaScript, los enlaces funcionan.
  const wasBtn = (cls) => `<button type="button" class="${cls}" data-was>🙋 <span>Yo estuve</span></button>`;
  const collab = (x, d) => (x ? `<div class="exp-do">${d ? wasBtn('btn') : ''}<details class="exp-cm" data-sid="${esc(x.id)}"><summary class="btn">⭐ <span>Valorar el tramo</span> <b class="exp-avg"></b></summary><div class="exp-cm-box"></div></details><a class="btn" href="/proponer/?descenso=${encodeURIComponent(x.id)}${d ? `&dia=${d}` : ''}">➕ <span>Aportar tu descenso</span></a><a class="btn" href="/editar/?t=${encodeURIComponent(x.id)}">✏️ <span>Editar la ficha</span></a></div>` : '');
  const gauged = (id) => { const f = sections.get(id)?.flow; return [...(f?.stations || []), ...(f?.references || [])].some((x) => x.api && x.id); };
  const log = e.log || [], logged = new Set(log.map((x) => x.id));
  const rest = e.sections.filter((x) => !logged.has(x.id));
  // Gente: los socios, delante; luego quien más días ha remado. Las fotos las pone expedition-covers.js (se cambian desde el panel).
  const isClub = (c) => !!c.socio || c.role === 'socio';
  const times = new Map();
  for (const x of log) for (const id of x.p || []) times.set(id, (times.get(id) || 0) + 1);
  const crew = (ids) => [...new Set(ids)].map((id) => people.get(id)).filter(Boolean)
    .sort((a, b) => isClub(b) - isClub(a) || (times.get(b.id) || 0) - (times.get(a.id) || 0) || coll.compare(a.name, b.name));
  const faces = (cs, big = false) => {
    const first = (c) => c.name.split(' ')[0];
    return `<div class="exp-faces${big ? ' exp-faces-big' : ''}">${cs.map((c) => `<a href="/companeros/${encodeURIComponent(c.id)}/" title="${esc(c.name)}"${isClub(c) ? ' class="exp-club"' : ''}><span class="exp-av" data-av="${esc(c.id)}" aria-hidden="true">${esc(initials(c.name))}</span><span>${esc(big || cs.some((o) => o !== c && first(o) === first(c)) ? c.name : first(c))}</span></a>`).join('')}</div>`;
  };
  const all = crew([...log.flatMap((x) => x.p || []), ...(e.companions || [])]), club = all.filter(isClub), others = all.filter((c) => !isClub(c));
  const onMap = [...new Set([...log.map((x) => x.id), ...e.sections.map((x) => x.id)])].map((id) => sections.get(id)).filter((s) => s?.start);
  const withs = (e.with || []).map((id) => partners.find((c) => c.id === id)).filter(Boolean);
  // Subexpediciones («Dentro de» en la hoja): bloque destacado con quien la organizó, y su nombre en cada uno de sus días.
  const parts = e.parts || [], partOf = (d) => parts.find((x) => x.start && d >= x.start && d <= (x.end || x.start));
  const partBlock = (x) => {
    const hosts = (x.with || []).map((id) => partners.find((c) => c.id === id)).filter(Boolean), first = log.find((l) => partOf(l.d) === x);
    return `<section class="sect exp-part" id="${esc(x.id)}">${x.image ? `<img class="exp-part-img" src="${esc(bigImg(x.image))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<div class="exp-part-body">
      <p class="exp-part-in">Dentro de este viaje</p><h2>${esc(x.name)}</h2>
      <p class="exp-part-when">${esc(dateRange(x.start, x.end))}</p>
      ${x.descents ? `<p class="exp-stats"><span><b>${x.days}</b> días</span><span><b>${x.descents}</b> descensos</span><span><b>${x.km}</b> km</span></p>` : ''}
      ${x.description ? `<p class="exp-text">${esc(x.description)}</p>` : ''}
      ${hosts.map((c) => `<div class="exp-part-host">${expLogo(c, 40)}<p><span class="exp-part-k">Organiza</span> <b>${esc(c.name)}</b>${c.description ? `<br><span>${esc(c.description)}</span>` : ''}</p></div>`).join('')}
      <p class="exp-links"><a class="btn primary" href="${expPath(x)}">Ver expedición</a>${first ? `<a class="btn" href="#dia-${first.d}">Ver sus días</a>` : ''}${x.blog ? `<a class="btn" href="${esc(x.blog)}" target="_blank" rel="noopener">Artículo en el blog</a>` : ''}</p>
    </div></section>`;
  };
  const { prev, next } = expNear(e, list);
  const back = `<a class="exp-back" href="/expediciones/#${encodeURIComponent(e.id)}">← <span>Todas las expediciones</span></a>`;
  let head = meta(expHead(t.head), { title: `${e.name} · The River Guide by Packrafting.cat`, desc: e.description || `${e.name}: ${e.rivers.join(', ')}.`, url: `${site}${expPath(e)}` });
  if (onMap.length) head = head.replace('</head>', '  <link rel="stylesheet" href="/vendor/leaflet/leaflet.css">\n  <link rel="stylesheet" href="/css/rio.css">\n</head>');
  if (/^https:\/\//.test(e.image || '')) {
    const im = esc(bigImg(e.image));
    head = head.replace(/(<meta property="og:image" content=")[^"]*/, (_, p) => p + im).replace(/(<meta name="twitter:image" content=")[^"]*/, (_, p) => p + im).replace(/\s*<meta property="og:image:(?:width|height)" content="[^"]*">/g, '');
  }
  return head + `${EXP_MARK}<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="exp-top">${back}</p>
      <h1>${esc(e.name)}</h1>
      <p class="lead">${expWhen(e)}</p>
      ${expInside(e)}
      ${e.status === 'hecha' && e.descents ? `<dl class="stats"><div><dt>Días</dt><dd>${e.days}</dd></div><div><dt>Descensos</dt><dd>${e.descents}</dd></div><div><dt>Km remados</dt><dd>${e.km.toLocaleString('es-ES')}</dd></div><div><dt>Tramos</dt><dd>${new Set([...e.sections.map((x) => x.id), ...logged]).size}</dd></div></dl>` : ''}
    </div>
  </section>
  <main class="wrap idx exp exp-page">
    <article class="exp-card" id="${esc(e.id)}" data-name="${esc(e.name)}" data-photos="${esc(JSON.stringify(e.photos || []))}">
      ${expCover(e)}
      ${e.photos?.length > 1 ? `<div class="exp-gal exp-picked">${e.photos.map((u, i) => (i ? `<button type="button" data-i="${i}" aria-label="Foto ${i + 1}"><img src="${esc(u)}=w400-h300-c" alt="" loading="lazy" referrerpolicy="no-referrer"></button>` : '')).join('')}</div>` : ''}
      <div class="exp-body">
        ${e.description ? `<p class="exp-text">${esc(e.description)}</p>` : ''}
        ${e.rivers.length ? `<p class="exp-rivers">${esc(e.rivers.join(', '))}</p>` : ''}
        <p class="exp-links">${e.blog ? `<a class="btn primary" href="${esc(e.blog)}" target="_blank" rel="noopener">${e.status === 'futura' ? 'Información e inscripción' : 'Crónica en el blog'}</a>` : ''}${log.length ? wasBtn('btn primary') : ''}</p>
      </div>
    </article>
    ${parts.map(partBlock).join('')}
    ${withs.map((c) => `<section class="sect exp-with"><h2>Organizada con</h2><div class="exp-partner${c.logo ? ' exp-partner-logo' : ''}">${expLogo(c, c.logo ? 144 : 72)}<div><h3>${c.web || c.instagram ? `<a href="${esc(c.web || c.instagram)}" target="_blank" rel="noopener">${esc(c.name)}</a>` : esc(c.name)}</h3>${c.type ? `<p class="muted">${esc(c.type)}</p>` : ''}${c.description ? `<p>${esc(c.description)}</p>` : ''}<p class="exp-links">${c.web ? `<a class="btn" href="${esc(c.web)}" target="_blank" rel="noopener">${esc(new URL(c.web).hostname.replace(/^www\./, ''))} ↗</a>` : ''}${c.instagram ? `<a class="btn" href="${esc(c.instagram)}" target="_blank" rel="noopener">Instagram ↗</a>` : ''}</p></div></div></section>`).join('')}
    ${onMap.length ? `${mapBlock(onMap, { title: 'Mapa', note: 'Cada tramo con el color de su clase: línea continua, track GPS o cauce; discontinua, solo embarque y desembarque. Toca un tramo para abrir su ficha.' })}
    <p class="exp-links"><a class="btn primary" href="/?exp=${encodeURIComponent(e.id)}">Ver en el mapa</a></p>` : ''}
    ${log.length ? `<section class="sect"><h2>Día a día</h2><ol class="exp-days">${log.map((x, i) => `<li class="exp-day${partOf(x.d) ? ' exp-in' : ''}"${parts.length && log[i - 1]?.d !== x.d ? ` id="dia-${x.d}"` : ''} data-d="${x.d}" data-id="${esc(x.id)}">${day(x.d, partOf(x.d)?.name)}${row(secs.get(x.id) || x, x.k)}${x.cp || (x.v && !x.p?.length) ? `<p class="exp-off">${x.cp ? 'Lo remaron los compañeros' : 'Visita, sin remar'}</p>` : ''}${gauged(x.id) ? `<div class="exp-flow" data-sid="${esc(x.id)}" data-d="${x.d}" hidden></div>` : ''}${x.p?.length ? faces(crew(x.p)) : ''}${albums(x.f, `${(secs.get(x.id) || x).r} · ${(secs.get(x.id) || x).s}`)}${collab(secs.get(x.id), x.d)}</li>`).join('')}</ol></section>` : ''}
    ${rest.length ? `<section class="sect"><h2>${log.length ? 'Otros tramos del viaje' : 'Tramos'}</h2><ol class="exp-days">${rest.map((x) => `<li class="exp-day">${row(x, x.k)}${collab(x)}</li>`).join('')}</ol></section>` : ''}
    ${club.length ? `<section class="sect"><h2>Socios de Packrafting.cat <small>${club.length}</small></h2>${faces(club, true)}</section>` : ''}
    ${others.length ? `<section class="sect"><h2>Compañeros de ruta <small>${others.length}</small></h2>${faces(others, true)}</section>` : ''}
    ${log.length ? `<p class="exp-links exp-was-p"><span>¿Faltas tú?</span> ${wasBtn('btn primary')}</p>` : ''}
    <section class="sect exp-help" id="colabora"><h2>Colabora con esta expedición</h2>
      <p>${e.status === 'hecha' ? '¿Estuviste allí o conoces estos ríos? Ayúdanos a completarla.' : '¿Conoces estos ríos? Ayúdanos a prepararla.'}</p>
      <p class="exp-links"><button type="button" class="btn" data-cover-key="expedition:${esc(e.id)}" data-cover-label="${esc(e.name)}">📷 <span>Proponer una foto</span></button><a class="btn" href="/proponer/">➕ <span>Aportar un tramo nuevo</span></a><a class="btn" href="mailto:info@packrafting.cat?subject=${encodeURIComponent(`Expedición: ${e.name}`)}&amp;body=${encodeURIComponent(`${site}${expPath(e)}\n\n`)}">✎ <span>Corregir o añadir información</span></a><a class="btn" href="/participa/">🙌 <span>Más formas de participar</span></a></p>
      <div id="exp-support"></div></section>
    <nav class="exp-nav" aria-label="Expediciones">${prev ? `<a rel="prev" href="${expPath(prev)}"><small>← <span>Anterior</span></small><b>${esc(prev.name)}</b></a>` : ''}${next ? `<a rel="next" href="${expPath(next)}"><small><span>Siguiente</span> →</small><b>${esc(next.name)}</b></a>` : ''}</nav>
    <p>${back}</p>
  </main>
  <button type="button" class="exp-share" data-share aria-haspopup="dialog"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg><span>Compartir</span></button>
  ${onMap.length ? mapScript(onMap) : ''}
  ` + expFoot(t.foot, `${onMap.length ? '<script type="module" src="/js/rio.js?v=7"></script>' : ''}<script type="module" src="/js/expedicion.js?v=5"></script>`);
}
const EXP_MARK = '<!-- expedición generada -->';

export function expeditionsPage(list, t, site, partners = []) {
  const all = flatExpeditions(list), done = all.filter((e) => e.status === 'hecha');
  const countries = new Set(done.flatMap((e) => e.countries.flatMap((c) => c.split('-'))));
  const km = done.reduce((t2, e) => t2 + (e.inside ? 0 : e.km || 0), 0); // los de una subexpedición ya están en la suya
  // Fotos de la tarjeta: las escogidas en su página o, mientras no las haya, la destacada de cada tramo.
  const mini = (e) => {
    const l = e.photos?.length > 1 ? e.photos.slice(1).map((u) => `${u}=w240-h180-c`) : [...new Set(e.sections.map((x) => x.im).filter((im) => /^https:\/\/lh3\.googleusercontent\.com\//.test(im || '')))].map((im) => im.replace(/=[^/=]*$/, '') + '=w240-h180-c');
    return l.length > 1 ? `<a class="exp-mini" href="${expPath(e)}" tabindex="-1" aria-hidden="true">${l.slice(0, 4).map((u) => `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`).join('')}</a>` : '';
  };
  const card = (e) => `<article class="exp-card" id="${esc(e.id)}">
      ${expCover(e)}
      ${mini(e)}
      <div class="exp-body">
        <p class="exp-when">${expWhen(e)}</p>
        <h3><a href="${expPath(e)}">${esc(e.name)}</a></h3>
        ${expInside(e)}
        ${e.description ? `<p>${esc(e.description)}</p>` : ''}
        ${e.status === 'hecha' && e.descents ? `<p class="exp-stats"><span><b>${e.days}</b> días</span><span><b>${e.descents}</b> descensos</span><span><b>${e.km}</b> km</span><span><b>${e.sections.length}</b> tramos</span>${e.posts ? `<span><b>${e.posts}</b> artículos</span>` : ''}</p>` : ''}
        ${e.rivers.length ? `<p class="exp-rivers">${esc(e.rivers.join(', '))}</p>` : ''}
        ${(e.parts || []).map((x) => `<p class="exp-by"><span>Incluye</span> <a href="${expPath(x)}"><b>${esc(x.name)}</b></a></p>`).join('')}
        ${(e.with || []).map((id) => partners.find((c) => c.id === id)).filter(Boolean).map((c) => `<p class="exp-by">${expLogo(c, 24)}<span>Organizada con</span> <b>${esc(c.name)}</b></p>`).join('')}
        <p class="exp-links"><a class="btn primary" href="${expPath(e)}">Ver expedición</a>${e.sections.length ? `<a class="btn" href="/?exp=${encodeURIComponent(e.id)}">Ver en el mapa</a>` : ''}</p>
      </div>
    </article>`;
  const years = [...new Set(done.map((e) => (e.start || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const section = (id, title, items, lead = '') => items.length ? `<section class="sect exp-group" id="${id}"><h2>${title} <small>${items.length}</small></h2>${lead ? `<p class="muted">${lead}</p>` : ''}<div class="exp-grid">${items.map(card).join('')}</div></section>` : '';
  return meta(expHead(t.head), {
    title: 'Expediciones · The River Guide by Packrafting.cat',
    desc: `Las expediciones y viajes de packraft de Packrafting.cat: ${done.length} realizadas por ${countries.size} países, las próximas y nuestra lista de deseos.`,
    url: `${site}/expediciones/`,
  }) + `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>Expediciones</h1>
      <p class="lead">Los viajes de packraft y kayak de Packrafting.cat: los que ya hemos hecho, los próximos y los ríos que tenemos en la lista de deseos.</p>
      <dl class="stats"><div><dt>Expediciones</dt><dd>${done.length}</dd></div><div><dt>Países</dt><dd>${countries.size}</dd></div><div><dt>Km remados</dt><dd>${km.toLocaleString('es-ES')}</dd></div></dl>
    </div>
  </section>
  <main class="wrap idx exp">
    <nav class="az az-wide" aria-label="Apartados">${list.some((e) => e.status === 'futura') ? '<a href="#proximas">Próximas</a>' : ''}${years.map((y) => `<a href="#y-${y}">${y}</a>`).join('')}${list.some((e) => e.status === 'explorada') ? '<a href="#exploradas">Exploradas</a>' : ''}${list.some((e) => e.status === 'deseo') ? '<a href="#deseos">Lista de deseos</a>' : ''}</nav>
    ${section('proximas', 'Próximas expediciones', all.filter((e) => e.status === 'futura').sort((a, b) => (a.start || '9').localeCompare(b.start || '9')))}
    ${years.map((y) => section(`y-${y}`, `Realizadas en ${y}`, done.filter((e) => (e.start || '').startsWith(y)))).join('\n')}
    ${section('exploradas', 'Exploradas, pendientes de remar', all.filter((e) => e.status === 'explorada'), 'Ríos que hemos visitado o explorado sin llegar a bajarlos.')}
    ${section('deseos', 'Lista de deseos', all.filter((e) => e.status === 'deseo'), '¿Conoces alguno de estos ríos? Escríbenos.')}
  </main>

  ` + expFoot(t.foot);
}

/** /fuentes/: inventario de apps, guías, libros y datos oficiales (pestaña «Fuentes» de la hoja). */
const SOURCE_GROUPS = [
  ['guias', 'Guías y apps de ríos', /app|web$|gu[ií]a|hoja/i],
  ['oficiales', 'Datos oficiales de caudal', /oficial/i],
  ['libros', 'Libros y topos', /libro|topo/i],
  ['mapas', 'Mapas, tracks y meteorología', /mapa|track|meteo/i],
];
/** Apartado fijo de /fuentes/: de dónde sale la comparación de pendientes de las fichas. */
const GRADIENT_REFS = [
  ['American Whitewater · escala internacional de dificultad', 'https://www.americanwhitewater.org/content/Wiki/safety:class1benchmarkrapids', 'La escala de clases I a VI que usamos, con rápidos de referencia para cada clase. La clase depende de la pendiente, pero también del caudal, los estrechamientos, los obstáculos y lo aislado que esté el río.'],
  ['American Whitewater · ejemplo de ficha con pendiente media', 'https://www.americanwhitewater.org/content/River/view/river-detail/4068/', 'Sus fichas dan la clase, la longitud y la pendiente media en pies por milla (1 ft/mi ≈ 0,19 m/km). Es la base de la regla orientativa de las guías norteamericanas: clase I por debajo de ~2 m/km, II hasta ~4 y III hasta ~8.'],
  ['American Whitewater · cómo se calcula la pendiente máxima', 'https://www.americanwhitewater.org/content/River/view/river-detail/5564/reports/100630999', 'Recuerda que no hay una forma estándar de calcular la pendiente máxima: depende del tramo de distancia que se mire. Nosotros usamos 1 km (o un cuarto del tramo si es corto).'],
  ['Wikipedia · pendiente de un río (stream gradient)', 'https://en.wikipedia.org/wiki/Stream_gradient', 'Qué es la pendiente de un río y cómo se mide: desnivel entre dos puntos dividido por la distancia, en m/km, pies por milla o %.'],
  ['Oregon State University · pendiente del cauce y clase (río Klamath)', 'https://web.engr.oregonstate.edu/~arrast/Report/W21/Shelby_CE513_final.pdf', 'Estudio que compara la pendiente de los tramos de un río con su clase de aguas bravas: los tramos más empinados tienden a tener más clase, aunque no siempre.'],
];
function gradientSection() {
  return `<section class="sect" id="pendiente-y-dificultad"><h2>Pendiente y dificultad</h2>
    <p>En cada ficha comparamos la pendiente del tramo con la del resto de la guía y con la de los tramos de su misma clase. Así es como lo calculamos:</p>
    <ul>
      <li>Partimos del GPX grabado durante el descenso y limpiamos el perfil: quitamos los picos del GPS (frecuentes en los cañones), recortamos las subidas imposibles y ajustamos una curva que siempre baja, porque un río no sube.</li>
      <li>Si el GPX incluye una aproximación a pie o la vuelta de una ruta circular, esa parte no cuenta.</li>
      <li>Con eso calculamos el desnivel, la pendiente media (desnivel ÷ km) y la pendiente máxima en 1 km.</li>
      <li>Para comparar usamos todos los tramos de río verificados de la guía: «lo habitual» de una clase es la mitad central de sus tramos (del percentil 25 al 75). Los datos están en <a href="/data/pendientes.json">pendientes.json</a>.</li>
    </ul>
    <p>La pendiente orienta pero no decide la dificultad: con mucho caudal hay rápidos fuertes con poca pendiente (en el Grand Canyon del Colorado, clase III-IV con menos de 2 m/km), y un río suave de media puede concentrar el desnivel en un solo paso difícil. La clase de la ficha manda.</p>
    <h3>Fuentes externas</h3>
    <div class="src-grid">${GRADIENT_REFS.map(([name, url, desc]) => `<article class="src-card"><h3>${esc(name)}</h3><p>${esc(desc)}</p><p class="src-foot"><a href="${esc(url)}" target="_blank" rel="noopener">${esc(new URL(url).hostname.replace(/^www\./, ''))} ↗</a></p></article>`).join('')}</div>
  </section>`;
}

/** /material/: packrafts (pestaña «Packrafts») y resto del equipo (pestaña «Material»), con filtros en /js/material.js. */
export function materialPage(data, t, site) {
  const { boats = [], gear = [] } = data;
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const kg = (g) => (g >= 1000 ? `${String(Math.round(g / 100) / 10).replace('.', ',')} kg` : `${g} g`);
  const eur = (n) => `${Math.round(n).toLocaleString('es-ES')} €`;
  const chip = (t, cls = '') => `<span class="src-chip ${cls}">${t}</span>`;
  const boatCard = (b) => `<article class="src-card mat-card" id="${esc(b.id)}" data-kind="boat" data-type="${esc(b.type || '')}" data-ours="${b.ours ? 1 : 0}">
      ${b.image ? `<img class="mat-img" src="${esc(b.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <h3>${b.icon ? `<img src="${esc(b.icon)}" alt="" width="24" height="24" style="object-fit:contain;border-radius:4px;vertical-align:-5px;margin-right:6px" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${esc(b.name)}${b.version ? ` <small>${esc(b.version)}</small>` : ''}</h3>
      ${b.description ? `<p>${esc(b.description)}</p>` : ''}
      <p class="src-chips">${[b.ours && chip('⭐ Lo usamos', 'flow'), b.type && chip(esc(b.type)), b.use && b.use !== b.type && chip(esc(b.use)), b.seats && chip(`${b.seats} ${b.seats > 1 ? 'plazas' : 'plaza'}`), b.weight && chip(`⚖️ ${kg(b.weight)}`), b.load && chip(`carga ${b.load} kg`), b.length && chip(`${b.length} cm`), b.material && chip(esc(b.material)), b.deck && chip(esc(b.deck)), b.price && chip(`≈ ${eur(b.price)}`)].filter(Boolean).join('')}</p>
      ${b.owners?.length ? `<p class="muted">Lo tienen: ${b.owners.map((o) => `<a href="/companeros/${encodeURIComponent(o.id)}/">${esc(o.name)}</a>`).join(', ')}</p>` : ''}
      <p class="src-foot">${b.tramos ? `<span>🛶 Usado en <b>${b.tramos}</b> ${b.tramos === 1 ? 'tramo' : 'tramos'}</span>` : '<span></span>'}<span>${b.blog ? `<a href="${esc(b.blog)}" target="_blank" rel="noopener">📖 En el blog</a> ` : ''}${b.web ? `<a href="${esc(b.web)}" target="_blank" rel="noopener">${esc(host(b.web))} ↗</a>` : ''}</span></p>
    </article>`;
  // Equipo: una línea por pieza. Peso y precio son los de todas las unidades, para que las columnas sumen.
  const sum = (list, k) => list.reduce((t, g) => t + (g[k] || 0) * (g.qty || 1), 0);
  const totals = (list) => [sum(list, 'weight') && kg(sum(list, 'weight')), sum(list, 'price') && eur(sum(list, 'price'))].filter(Boolean).join(' · ');
  const gearRow = (g) => {
    const href = g.buy || g.maker, what = [g.brand, g.model].filter(Boolean).join(' '), q = g.qty || 1;
    const link = (html) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener${g.affiliate ? ' sponsored' : ''}" title="${esc(g.shop || host(href))}">${html}</a>` : html);
    const extra = [g.size, g.volume].filter(Boolean).join(' · ');
    return `<li class="mat-row" id="${esc(g.id)}" data-list="${esc(g.list || '')}" data-price="${g.price ? g.price * q : ''}" data-weight="${g.weight ? g.weight * q : ''}" data-order="${g.order}">
          <div><b>${what ? esc(g.name) : link(esc(g.name))}</b>${q > 1 ? ` <span class="mat-q">× ${q}</span>` : ''}${what ? ` <span translate="no">${link(esc(what))}</span>` : ''}${extra ? ` <small>${esc(extra)}</small>` : ''}${g.affiliate ? ' <small>afiliado</small>' : ''}${[g.key, g.pros && `👍 ${g.pros}`, g.cons && `👎 ${g.cons}`].filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('')}</div>
          <span class="mat-n">${g.weight ? kg(g.weight * q) : '–'}</span><span class="mat-n">${g.price ? eur(g.price * q) : '–'}</span></li>`;
  };
  const types = [...new Set(boats.map((b) => b.type).filter(Boolean))];
  const cats = [...new Set(gear.map((g) => g.cat))];
  const lists = [...new Set(gear.map((g) => g.list).filter(Boolean))];
  const listBox = (name) => {
    const of = gear.filter((g) => g.list === name), blog = of.find((g) => g.blog)?.blog, trip = of.find((g) => g.trips?.length)?.trips[0], noKg = of.filter((g) => !g.weight).length;
    return `<div class="mat-list"><h3>${esc(name)}</h3>
        <p class="mat-sum"><b>${kg(sum(of, 'weight'))}</b> <b>${eur(sum(of, 'price'))}</b> ${noKg ? `<small>${noKg} piezas sin pesar</small>` : ''}</p>
        <p>Lo que llevó una persona. Para un día de río no hace falta todo. Precios orientativos.</p>
        <p class="mat-links">${blog ? `<a href="${esc(blog)}" target="_blank" rel="noopener">Leer el artículo</a>` : ''}${trip ? `<a href="/expediciones/${encodeURIComponent(trip)}/">Ver la expedición</a>` : ''}</p></div>`;
  };
  const opt = (v, l = v) => `<option value="${esc(v)}">${esc(l)}</option>`;
  return meta(t.head, {
    title: 'Material de packraft · The River Guide by Packrafting.cat',
    desc: `Packrafts y material que usamos en Packrafting.cat: ${boats.length} modelos de packraft${gear.length ? ` y ${gear.length} piezas de equipo` : ''}, con peso, precio y nuestra experiencia.`,
    url: `${site}/material/`,
  }) + `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>Material</h1>
      <p class="lead">Los packrafts y el equipo que usamos en nuestros descensos, con lo que pesan, lo que cuestan y lo que nos parecen.</p>
      <nav class="src-jump"><a href="#packrafts">🛶 Packrafts <small>${boats.length}</small></a><a href="#equipo">🎒 Equipo <small>${gear.length}</small></a></nav>
    </div>
  </section>
  <main class="wrap idx" id="material">
    <section class="sect" id="packrafts"><h2>Packrafts <small>${boats.length}</small></h2>
      <p class="mat-bar" data-boat-filter><button type="button" data-v="" aria-pressed="true">Todos</button><button type="button" data-v="ours">⭐ Los nuestros</button>${types.map((x) => `<button type="button" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</p>
      <div class="src-grid">${boats.map(boatCard).join('')}</div>
      <p class="muted">¿Qué packraft tienes tú? Indícalo en <a href="/ajustes/#mis-packrafts">Ajustes</a>.</p>
    </section>
    <section class="sect" id="equipo"><h2>Equipo <small>${gear.length}</small></h2>
      ${gear.length ? `${lists.map(listBox).join('')}
      <div class="mat-tools"><p class="mat-bar" data-gear-filter><button type="button" data-v="" aria-pressed="true">Todo</button>${cats.map((c) => `<button type="button" data-v="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</p>
        <label>Ordenar <select data-gear-sort>${opt('order', 'Recomendado')}${opt('weight', 'Más pesado')}${opt('price', 'Más caro')}</select></label></div>
      ${cats.map((c) => { const of = gear.filter((g) => g.cat === c); return `<section class="mat-sec" data-cat="${esc(c)}"><h3><span>${esc(c)}</span> <small>${totals(of)}</small></h3><ul>${of.map(gearRow).join('')}</ul></section>`; }).join('')}` : '<p class="muted">Estamos preparando la lista del equipo que usamos (palas, seguridad, ropa, campamento…). Muy pronto aquí.</p>'}
    </section>
  </main>
  <script type="module" src="/js/material.js?v=2"></script>
  ` + t.foot;
}

// Enlaces fijos de la asociación (64 · WhatsApp, 65 · app antigua, 63 · calendario del blog).
// Comunidad de WhatsApp: página del blog que la explica + enlace directo de invitación al grupo.
export const WHATSAPP = 'https://chat.whatsapp.com/FMzUjIZKoBX3cNWxTMSUNy';
export const WHATSAPP_INFO = 'https://blog.packrafting.cat/comunidad-whatsapp-sobre-packraft';
const APPSHEET = 'https://www.appsheet.com/start/b62ea1fd-40ce-4af6-9dfe-9ca7d7a1498a?platform=desktop';
const CAL_BLOG = 'https://blog.packrafting.cat/calendario-packraft-y-kayak-2027';
const CAL_ADD = 'https://calendar.google.com/calendar/u/0/r?cid=c_6aaa4228f11bdfab943a44aca6758438a93069cad2819033375101e10d8511d1@group.calendar.google.com';
const waBox = (txt = 'Quedadas, salidas, pedidos conjuntos, avisos de eventos y dudas: la comunidad de Packrafting.cat está en WhatsApp.') =>
  `<aside class="wa-box"><p><b>💬 Comunidad de WhatsApp</b><br>${esc(txt)}</p><span class="wa-actions"><a class="btn wa-btn" href="${esc(WHATSAPP)}" target="_blank" rel="noopener">Quiero unirme</a><a class="btn" href="${esc(WHATSAPP_INFO)}" target="_blank" rel="noopener">Más información</a></span></aside>`;
const heroX = (h1, lead, extra = '') => `<section class="hero-guide hero-index"><div class="wrap"><p class="eyebrow">The River Guide by Packrafting.cat</p><h1>${h1}</h1><p class="lead">${lead}</p>${extra}</div></section>`;

/** /eventos/ (63): calendario de eventos de packraft y kayak (pestaña «Eventos», importada de la hoja del calendario). */
function eventsPage(list, t, site) {
  const cn = (() => { try { return new Intl.DisplayNames(['es'], { type: 'region' }); } catch { return null; } })();
  const country = (c) => (c && cn ? cn.of(c) || c : c || '');
  const flag = (c) => (/^[A-Z]{2}$/.test(c || '') ? String.fromCodePoint(...[...c].map((x) => 0x1f1a5 + x.charCodeAt(0))) : '');
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const d = (iso) => { const [y, m, dd] = iso.split('-').map(Number); return { y, m, d: dd }; };
  const range = (e) => { const a = d(e.start), b = d(e.end); return a.m === b.m ? (a.d === b.d ? `${a.d} ${MONTHS[a.m - 1]}` : `${a.d}–${b.d} ${MONTHS[a.m - 1]}`) : `${a.d} ${MONTHS[a.m - 1].slice(0, 3)}. – ${b.d} ${MONTHS[b.m - 1].slice(0, 3)}.`; };
  const st = (e) => (/confirm/i.test(e.status || '') ? ['ok', 'Confirmado'] : /estim|orientat|aprox/i.test(e.status || '') ? ['est', 'Fecha estimada'] : ['ann', 'Por confirmar']);
  const months = new Map();
  for (const e of list) { const k = e.start.slice(0, 7); if (!months.has(k)) months.set(k, []); months.get(k).push(e); }
  const countries = [...new Set(list.map((e) => e.country).filter(Boolean))].sort((a, b) => country(a).localeCompare(country(b), 'es'));
  const row = (e) => { const [cls, lab] = st(e); return `<li class="ev" data-c="${esc(e.country || '')}" data-f="${e.featured ? 1 : 0}" data-s="${cls}" data-end="${esc(e.end)}">
      <span class="ev-date">${range(e)}</span>
      <span class="ev-main"><span>${e.featured ? '⭐ ' : ''}${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener"><b>${esc(e.name)}</b> ↗</a>` : `<b>${esc(e.name)}</b>`}</span><small>${[e.country && `${flag(e.country)} ${esc(country(e.country))}`, e.org && esc(e.org)].filter(Boolean).join(' · ')}</small></span>
      <span class="ev-st ev-${cls}">${lab}</span></li>`; };
  return meta(t.head, {
    title: 'Eventos de packraft y kayak · The River Guide by Packrafting.cat',
    desc: `Calendario de ${list.length} eventos de packraft y kayak: encuentros, festivales, cursos y expediciones en España y en el mundo.`,
    url: `${site}/eventos/`,
  }) + heroX('Eventos', `Encuentros, festivales, cursos y expediciones de packraft y kayak: ${list.length} eventos, con su fecha y su estado.`,
    `<div class="cta"><a class="btn primary big" href="${CAL_ADD}" target="_blank" rel="noopener">📅 Añadir a mi calendario</a><a class="btn big ghost" href="${CAL_BLOG}" target="_blank" rel="noopener">📖 Calendario en el blog</a></div>`) + `
  <main class="wrap idx" id="eventos">
    <form class="mat-bar mat-form" data-ev-form>
      <label>País <select name="c"><option value="">Todos</option>${countries.map((c) => `<option value="${esc(c)}">${flag(c)} ${esc(country(c))}</option>`).join('')}</select></label>
      <label><input type="checkbox" name="f"> Solo destacados</label>
      <label><input type="checkbox" name="ok"> Solo confirmados</label>
      <label><input type="checkbox" name="past"> Mostrar los ya pasados</label>
    </form>
    ${[...months].map(([k, l]) => { const [y, m] = k.split('-').map(Number); return `<section class="sect ev-month" data-month="${k}"><h2>${MONTHS[m - 1][0].toUpperCase() + MONTHS[m - 1].slice(1)} ${y} <small>${l.length}</small></h2><ul class="ev-list">${l.map(row).join('')}</ul></section>`; }).join('')}
    <p class="muted">Fechas orientativas en los eventos «por confirmar» o «estimados»: comprueba siempre la web del organizador. ¿Falta un evento? <a href="mailto:info@packrafting.cat?subject=${encodeURIComponent('The River Guide · evento')}">Escríbenos</a>.</p>
    ${waBox('Avisamos de los eventos y organizamos el viaje juntos en la comunidad de WhatsApp de Packrafting.cat.')}
  </main>
  <script>
    (() => { const f = document.querySelector('[data-ev-form]'); const today = new Date().toISOString().slice(0, 10);
      const run = () => { const v = Object.fromEntries(new FormData(f));
        document.querySelectorAll('.ev').forEach((e) => { e.hidden = (v.c && e.dataset.c !== v.c) || (v.f && e.dataset.f !== '1') || (v.ok && e.dataset.s !== 'ok') || (!v.past && e.dataset.end < today); });
        document.querySelectorAll('.ev-month').forEach((m) => { m.hidden = ![...m.querySelectorAll('.ev')].some((e) => !e.hidden); }); };
      f.addEventListener('input', run); run(); })();
  </script>
  ` + t.foot;
}

/** /colaboradores/ (69): empresas, marcas y proyectos amigos (pestaña «Colaboradores»). */
function colabsPage(list, t, site) {
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const card = (c) => {
    const icon = c.logo || (c.web ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host(c.web))}&sz=64` : '');
    return `<article class="src-card col-card${c.featured ? ' col-top' : ''}" id="${esc(c.id)}">
      <h3>${icon ? `<img src="${esc(icon)}" alt="" width="${c.logo ? 72 : 28}" height="${c.logo ? 72 : 28}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${esc(c.name)}</h3>
      ${c.description ? `<p>${esc(c.description)}</p>` : ''}
      ${c.together ? `<p class="muted">🤝 ${esc(c.together)}</p>` : ''}
      <p class="src-chips">${[c.type && `<span class="src-chip">${esc(c.type)}</span>`, c.zone && `<span class="src-chip">📍 ${esc(c.zone)}</span>`].filter(Boolean).join('')}</p>
      <p class="src-foot"><span>${c.instagram ? `<a href="${esc(c.instagram)}" target="_blank" rel="noopener">Instagram ↗</a>` : ''}</span>${c.web ? `<a href="${esc(c.web)}" target="_blank" rel="noopener">${esc(host(c.web))} ↗</a>` : ''}</p>
    </article>`;
  };
  const top = list.filter((c) => c.featured), rest = list.filter((c) => !c.featured);
  return meta(t.head, {
    title: 'Colaboradores · The River Guide by Packrafting.cat',
    desc: 'Empresas, marcas, escuelas y proyectos que colaboran con la Asociación Packrafting.cat y The River Guide.',
    url: `${site}/colaboradores/`,
  }) + heroX('Colaboradores', 'Las empresas, marcas, escuelas y proyectos que nos ayudan a hacer posible The River Guide y las actividades de la Asociación Packrafting.cat. Gracias.') + `
  <main class="wrap idx">
    ${top.length ? `<section class="sect"><h2>Destacados</h2><div class="src-grid">${top.map(card).join('')}</div></section>` : ''}
    ${rest.length ? `<section class="sect"><h2>También colaboran</h2><div class="src-grid">${rest.map(card).join('')}</div></section>` : ''}
    <p class="muted">¿Quieres colaborar con Packrafting.cat? <a href="mailto:info@packrafting.cat?subject=${encodeURIComponent('Colaborar con Packrafting.cat')}">Escríbenos</a> o <a href="https://www.packrafting.cat/hazte-socio/" target="_blank" rel="noopener">hazte socio</a>.</p>
    ${waBox()}
  </main>
  ` + t.foot;
}

/** /libros/ (33): bibliografía con los tramos donde se cita cada libro (pestaña «Libros»). Primero las fichas con portada; al final, el índice. */
function booksPage(all, t, site) {
  const total = all.reduce((a, b) => a + b.tramos.length, 0);
  // Primero los libros con tramos de la guía (más citas antes); después el resto por título.
  const list = [...all].sort((a, b) => (b.tramos.length > 0) - (a.tramos.length > 0) || b.tramos.length - a.tramos.length || a.title.localeCompare(b.title, 'es'));
  const cited = list.filter((b) => b.tramos.length);
  const idxLinks = (arr) => arr.map((b) => `<a class="src-chip" href="#${esc(b.id)}">${esc(b.title)}${b.zone ? ` · ${esc(b.zone)}` : ''}</a>`).join('');
  return meta(t.head, {
    title: 'Libros y bibliografía · The River Guide by Packrafting.cat',
    desc: `Guías y libros de ríos que usamos en The River Guide, con los ${total} tramos donde se citan.`,
    url: `${site}/libros/`,
  }) + heroX('Libros y bibliografía', 'Las guías en papel que usamos para preparar los descensos y en qué tramos de la guía aparece cada una.') + `
  <main class="wrap idx">
    <style>.book-index .src-chip{text-decoration:none}.book-index .src-chip:hover{color:#1d6fa5}.book-index-h{font-weight:700;margin:10px 0 6px}</style>
    ${list.map((b) => `<section class="sect book" id="${esc(b.id)}">
      <div class="book-head">${b.cover ? `<img class="book-cover" src="${esc(b.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="book-cover book-ph">📚</span>'}
        <div><h2>${esc(b.title)}</h2>
          <p class="muted">${[b.author, b.publisher, b.year, b.lang, b.isbn && `ISBN ${b.isbn}`].filter(Boolean).map(esc).join(' · ')}</p>
          ${b.description ? `<p>${esc(b.description)}</p>` : ''}
          <p class="src-chips">${[b.zone && `<span class="src-chip">📍 ${esc(b.zone)}</span>`, b.ours && '<span class="src-chip flow">📗 Lo tenemos</span>', b.tramos.length && `<span class="src-chip">${b.tramos.length} ${b.tramos.length === 1 ? 'tramo' : 'tramos'}</span>`].filter(Boolean).join('')}${b.url ? ` <a href="${esc(b.url)}" target="_blank" rel="noopener">Más información ↗</a>` : ''}</p>
        </div></div>
      ${[[b.tramos.filter((x) => !x.byRiver), 'Tramos de la guía que aparecen en el libro'], [b.tramos.filter((x) => x.byRiver), 'Tramos de la guía en ríos que trata el libro']].filter(([l]) => l.length).map(([l, h]) => `<details${l.length <= 12 ? ' open' : ''}><summary>${h} (${l.length})</summary><ul class="book-list">${l.map((x) => `<li>${x.page ? `<a href="${esc(x.page)}">${esc(x.r)} · ${esc(x.s)}</a>` : `${esc(x.r)} · ${esc(x.s)}`}${x.note ? ` <small>${esc(x.note)}</small>` : ''}</li>`).join('')}</ul></details>`).join('')}
    </section>`).join('')}
    <nav class="sect book-index" aria-label="Índice de libros">
      <p class="muted">${list.length} libros y guías${cited.length ? `, ${cited.length} con tramos de la guía` : ''}.</p>
      ${cited.length ? `<p class="book-index-h">📍 Con tramos en la guía</p><p class="src-chips">${idxLinks(cited)}</p><p class="book-index-h">📚 Otras guías de referencia</p>` : ''}
      <p class="src-chips">${idxLinks(list.filter((b) => !b.tramos.length))}</p>
    </nav>
    <p class="muted">¿Conoces otra guía o libro de ríos? <a href="mailto:info@packrafting.cat?subject=${encodeURIComponent('The River Guide · libro')}">Recomiéndanoslo</a>.</p>
  </main>
  ` + t.foot;
}

/** /app-antigua/ (65): explicación de la primera app de rutas (AppSheet) antes de enlazarla. */
function oldAppPage(t, site) {
  return meta(t.head, {
    title: 'La app antigua de rutas · The River Guide by Packrafting.cat',
    desc: 'La primera app de rutas de Packrafting.cat, hecha con AppSheet: qué es, en qué se diferencia de The River Guide y cómo abrirla.',
    url: `${site}/app-antigua/`,
  }) + heroX('La app antigua de rutas', 'Antes de The River Guide, las rutas de Packrafting.cat se consultaban en una app hecha con AppSheet. Sigue disponible.') + `
  <main class="wrap idx narrow">
    <section class="sect">
      <h2>Qué es</h2>
      <p>Es la primera app de rutas de la Asociación Packrafting.cat, construida con AppSheet (Google) sobre la misma hoja de cálculo de rutas que usa hoy The River Guide.</p>
      <h2>¿Cuál uso?</h2>
      <p><b>The River Guide</b> (esta web) es la versión nueva: no hay que instalar nada, funciona en el móvil y en el ordenador, y añade mapa con trazados, fichas completas, caudal en tiempo real, meteo, calendario, expediciones y avisos. La app antigua se mantiene para quien ya la usaba.</p>
      <p>AppSheet puede pedirte iniciar sesión con una cuenta de Google para abrirla.</p>
      <p class="cta"><a class="btn primary big" href="/">Ir a The River Guide</a> <a class="btn big" href="${esc(APPSHEET)}" target="_blank" rel="noopener">Abrir la app antigua (AppSheet) ↗</a></p>
    </section>
    ${waBox()}
  </main>
  ` + t.foot;
}

function sourcesPage(list, t, site) {
  const groupOf = (x) => (SOURCE_GROUPS.find(([, , re]) => re.test(x.type)) || SOURCE_GROUPS[0])[0];
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const card = (x) => {
    const icon = x.logo || (existsSync(path.join(publicDirG, 'img', 'fuentes', `${x.id}.png`)) ? `/img/fuentes/${x.id}.png?v=2` : x.web ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host(x.web))}&sz=64` : '');
    const chips = [
      x.type && `<span class="src-chip">${esc(x.type)}</span>`,
      x.coverage && `<span class="src-chip">🌍 ${esc(x.coverage)}</span>`,
      x.flow && '<span class="src-chip flow" title="Publica nivel o caudal de los ríos">💧 Caudal</span>',
      x.api && !/^no/i.test(x.api) && `<span class="src-chip" title="Tiene API para consultar los datos">API ${esc(x.api.replace(/^s\b\s*/i, '').replace(/[()]/g, '').trim())}</span>`,
      x.price && `<span class="src-chip">${esc(x.price)}</span>`,
      x.license && `<span class="src-chip" title="Licencia o condiciones de uso">⚖️ ${esc(x.license)}</span>`,
    ].filter(Boolean).join('');
    return `<article class="src-card" id="${esc(x.id)}">
      <h3>${icon ? `<img src="${esc(icon)}" alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${esc(x.name)}</h3>
      ${x.description ? `<p>${esc(x.description)}</p>` : ''}
      ${chips ? `<p class="src-chips">${chips}</p>` : ''}
      <p class="src-foot">${x.tramos ? `<span>Enlazada en <b>${x.tramos}</b> ${x.tramos === 1 ? 'tramo' : 'tramos'}</span>` : ''}${x.web ? `<a href="${esc(x.web)}" target="_blank" rel="noopener">${esc(host(x.web))} ↗</a>` : ''}</p>
    </article>`;
  };
  const groups = SOURCE_GROUPS.map(([id, title]) => [id, title, list.filter((x) => groupOf(x) === id)]).filter(([, , l]) => l.length);
  return meta(t.head, {
    title: 'Fuentes · The River Guide by Packrafting.cat',
    desc: `Las ${list.length} fuentes que usa The River Guide: guías y apps de ríos, datos oficiales de caudal, libros, topos, mapas y meteorología.`,
    url: `${site}/fuentes/`,
  }) + `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>Fuentes</h1>
      <p class="lead">De dónde salen los datos de la guía: además de nuestra experiencia, enlazamos y consultamos estas ${list.length} apps, guías, libros y fuentes oficiales. Gracias a todas.</p>
      <nav class="src-jump">${groups.map(([id, title, l]) => `<a href="#${id}">${esc(title)} <small>${l.length}</small></a>`).join('')}<a href="#pendiente-y-dificultad">Pendiente y dificultad</a></nav>
    </div>
  </section>
  <main class="wrap idx">
    ${groups.map(([id, title, l]) => `<section class="sect" id="${id}"><h2>${esc(title)} <small>${l.length}</small></h2><div class="src-grid">${l.map(card).join('')}</div></section>`).join('')}
    ${gradientSection()}
    <p class="muted">¿Falta alguna fuente o hay algún dato mal? <a href="mailto:info@packrafting.cat?subject=${encodeURIComponent('The River Guide · fuentes')}">Escríbenos</a>.</p>
  </main>

  ` + t.foot;
}

/** Va también, escrito a mano, en public/quedadas/index.html. */
const TRADUCE_EN_NAVEGADOR = String.raw`  <!-- En /en/, /ca/… esta página sale sin pasar por functions/ (public/_routes.json): se traduce aquí, en el navegador. -->
  <script>(function(){var m=location.pathname.match(/^\/(en|ca|fr|it|pl)(?=\/)/);if(!m||window.RG_LANG)return;window.RG_LANG=m[1];document.documentElement.lang=m[1];var s=document.createElement("script");s.src="/js/i18n-runtime.js?v=2";s.async=false;document.addEventListener("DOMContentLoaded",function(){document.head.append(s)})})()</script>
`;

function shellPage(t, site, { path: p, title, desc, h1, lead, body, script, tabs, extra = '' }) {
  return meta(t.head, { title: `${title} · The River Guide by Packrafting.cat`, desc, url: `${site}/${p}/` })
    .replace('</title>', '</title>\n  <meta name="robots" content="noindex">') + `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>${esc(h1)}</h1>
      <p class="lead">${lead}</p>
      ${tabs ? `<nav class="me-tabs" aria-label="Mi River Guide y Ajustes"><a href="/mi/"${tabs === 'mi' ? ' aria-current="page"' : ''}>👤 Mi River Guide</a><a href="/ajustes/"${tabs === 'ajustes' ? ' aria-current="page"' : ''}>⚙️ Ajustes</a></nav>` : extra}
    </div>
  </section>
  <main class="wrap idx">${body}</main>

  ` + t.foot.replace(/<script type="module" src="\/js\/indice.js[^"]*"><\/script>/, `<script type="module" src="${script}"></script>`);
}

/** /reto/: el reto en marcha. La lista la pinta js/reto.js con data/reto-niveles.json. */
export async function challengePage(publicDir, site) {
  const t = await template(publicDir, 'reto');
  return shellPage(t, site, {
    path: 'reto', title: 'Pon nivel a tu río', desc: 'Reto de The River Guide: poner el rango de caudal a los tramos que ya tienen medidor en directo.',
    h1: 'Pon nivel a tu río', lead: 'Estos tramos ya tienen el caudal en directo, pero no sabemos con cuánta agua se bajan. Si los conoces, ayúdanos a poner su rango.',
    body: `<div id="reto">${retoWait()}</div>`, script: '/js/reto.js?v=2',
  }).replace('\n  <meta name="robots" content="noindex">', '').replace('</head>', '  <link rel="stylesheet" href="/css/mi.css?v=3">\n</head>');
}

/** /gotas/: las reglas. Se llega desde Mi guía. */
export async function dropsPage(publicDir, site) {
  return shellPage(await template(publicDir, 'gotas'), site, { path: 'gotas', title: DR_TITLE, desc: DR_DESC, h1: DR_TITLE, lead: DR_LEAD, body: dropsBody(), script: '/js/indice.js?v=9' })
    .replace('\n  <meta name="robots" content="noindex">', '').replace('<main class="wrap idx">', '<main class="wrap idx prv">').replace('</head>', '  <link rel="stylesheet" href="/css/mi.css?v=3">\n</head>');
}

/** /canales-slalom/: todos los canales, con filtros de acceso y agua (js/canales.js). */
export async function slalomPage(publicDir, site, sections) {
  return shellPage(await template(publicDir, 'canales-slalom'), site, { path: 'canales-slalom', title: SL_TITLE, desc: SL_DESC, h1: SL_TITLE, lead: SL_LEAD, body: slalomBody(sections.filter(isCourse)), script: '/js/canales.js?v=1' })
    .replace('\n  <meta name="robots" content="noindex">', '').replace('</head>', '  <link rel="stylesheet" href="/css/canales.css?v=1">\n</head>');
}

/** /podios/: medallas del año (js/podios.js). La vista previa al compartir es una imagen fija del podio de 2026: hay que rehacerla si cambia o al cerrar otro año. */
export async function podiumPage(publicDir, site) {
  return shellPage(await template(publicDir, 'podios'), site, {
    path: 'podios', title: 'Podios del año', desc: 'Medallas del año entre los compañeros de Packrafting.cat: descensos, km, ríos, países, regiones y expediciones.',
    h1: 'Podios del año', lead: 'Quién ha salido más al río cada año. No hay medallas por dificultad, por caudal ni por velocidad.',
    body: `<div id="podios">${podiosWait()}</div><p class="muted">Cuentan los descensos con fecha de quienes tienen ficha pública. Quien administra la guía no compite. Si sales y no quieres, escríbenos a info@packrafting.cat.</p><section class="sect" id="actividad"><h2>Actividad en la guía</h2><p>Los ríos y tramos consultados y los días de uso se cuentan por separado, no como descensos.</p><p><a class="btn" href="/podios/actividad/">Ver el top de actividad en la guía →</a></p></section>`, script: '/js/podios.js?v=3', extra: PODIUM_TABS('podios'),
  }).replace('\n  <meta name="robots" content="noindex">', '').replaceAll('/img/og-default.jpg', '/img/og-podios-2026.jpg').replace('</head>', '  <link rel="stylesheet" href="/css/mi.css?v=3">\n</head>');
}
/** /podios/actividad/: el top de uso de la guía, aparte de los descensos (js/actividad.js). */
export async function activityPage(publicDir, site) {
  return shellPage(await template(publicDir, 'podios'), site, {
    path: 'podios/actividad', title: 'Actividad en la guía', desc: 'Clasificación del uso de River Guide: ríos y tramos consultados y días de actividad este año.',
    h1: 'Actividad en la guía', lead: 'Quién más usa la aplicación este año. Las consultas y los días de uso no son descensos ni dan gotas.',
    body: `<section class="sect" id="actividad"><h2>Los más activos</h2><p>Ríos y tramos distintos consultados y días de uso este año. Salen las cuentas de la guía, salvo quien se oculta o desactiva el conteo en «Mi guía»; nunca se muestra qué han consultado. Quien administra no compite.</p><div id="actividad-top" role="status"><p>Cargando…</p></div></section>`, script: '', extra: PODIUM_TABS('actividad'),
  }).replace('\n  <meta name="robots" content="noindex">', '').replace('</head>', '  <link rel="stylesheet" href="/css/mi.css?v=3">\n</head>')
    .replace('<script type="module" src=""></script>', '<script type="module">import { mountActivityTop } from "/js/actividad.js?v=4"; await mountActivityTop(document.querySelector("#actividad-top"));</script>');
}

/** /wrapped/: el resumen del año de cada compañero, en láminas para compartir (js/wrapped.js). */
export async function wrappedPage(publicDir, site) {
  return shellPage(await template(publicDir, 'wrapped'), site, {
    path: 'wrapped', title: 'Tu Wrapped del año', desc: 'Tu año en el río en unas láminas: km, descensos, países, aventuras y compañeros. Ponles tus fotos y compártelas.',
    h1: 'Tu Wrapped del año', lead: 'Tu año en el río, listo para compartir. Cambia las fotos, los colores y los titulares.',
    body: `<div id="wrapped">${wrappedWait()}</div>`, script: '/js/wrapped.js?v=11',
  }).replace('\n  <meta name="robots" content="noindex">', '').replace('</head>', '  <link rel="stylesheet" href="/css/wrapped.css?v=9">\n</head>');
}

/** /remanso/: las salidas de todos, con otras tarjetas de la guía intercaladas (js/el-rio.js). En pruebas: no se indexa. */
export async function elRioPage(publicDir, site) {
  return shellPage(await template(publicDir, 'remanso'), site, {
    path: 'remanso', title: 'Remanso', desc: 'Las últimas salidas al río de Packrafting.cat, con fotos, caudales de hoy, recuerdos y retos.',
    h1: 'Remanso', lead: 'Las salidas de todos, una detrás de otra.', body: `<div id="el-rio">${wrappedWait()}</div>`, script: '/js/el-rio.js?v=7',
  }).replace('</head>', '  <link rel="stylesheet" href="/css/el-rio.css?v=7">\n</head>');
}

/** /compartir/: de una salida, una historia, un reel, un post o un mensaje de WhatsApp (js/compartir.js). En pruebas: no se indexa. */
export async function compartirPage(publicDir, site) {
  return shellPage(await template(publicDir, 'compartir'), site, {
    path: 'compartir', title: 'Compartir una salida', desc: 'Prepara una historia, un reel, un post o un mensaje de WhatsApp con las fotos y los datos de tu salida al río.',
    h1: 'Compartir una salida', lead: 'Tus fotos y tus datos, listos para enviar.', body: `<div id="compartir">${wrappedWait()}</div>`, script: '/js/compartir.js?v=3',
  }).replace('</head>', '  <link rel="stylesheet" href="/css/compartir.css?v=1">\n</head>');
}

/** /juega-en-casa/: responder a la invitación recibida por email (js/juega-en-casa.js). No se indexa. */
export async function homeInvitePage(publicDir, site) {
  return shellPage(await template(publicDir, 'juega-en-casa'), site, {
    path: 'juega-en-casa', title: 'Juega en casa', desc: 'Di si quieres salir en «Juega en casa», para que otras personas puedan preguntarte por un río que conoces bien.',
    h1: 'Juega en casa', lead: 'Para que quien vaya a un río pueda preguntar a alguien que lo conoce.', body: '<section class="mi-me" id="jc"><p>Cargando…</p></section>', script: '/js/juega-en-casa.js?v=2',
  }).replace('</head>', '  <link rel="stylesheet" href="/css/mi.css?v=5">\n</head>');
}

/** /quedadas/: «Hoy vamos a remar» (js/quedadas.js). La vista previa de cada quedada al compartirla la pone functions/quedadas/. */
export async function meetsPage(publicDir, site) {
  return shellPage(await template(publicDir, 'quedadas'), site, {
    path: 'quedadas', title: 'Quedadas para remar', desc: 'Quedadas de packraft y kayak en The River Guide: qué ríos vamos a remar, qué día y con qué nivel. Entra, apúntate y compártelas.',
    h1: 'Quedadas', lead: 'Qué ríos vamos a remar y cuándo. Apúntate o convoca la tuya.',
    body: '<p class="qd-say" id="qd-say" role="status" hidden></p><div id="quedadas"><p class="qd-none">Cargando…</p></div><div id="quedadas-hechas"></div>', script: '/js/quedadas.js?v=6',
  }).replace('\n  <meta name="robots" content="noindex">', '').replace('</head>', '  <link rel="stylesheet" href="/css/quedadas.css?v=4">\n  <link rel="stylesheet" href="/css/quedadas-hechas.css?v=3">\n</head>').replace('</body>', '  <script type="module" src="/js/quedadas-hechas.js?v=2"></script>\n</body>');
}

/** /participa/: el sitio de la participación (js/participa.js). Los bloques vacíos se rellenan en el navegador. */
export async function participatePage(publicDir, site) {
  return shellPage(await template(publicDir, 'participa'), site, {
    path: 'participa', title: 'Participa', desc: 'Valora los tramos que has bajado, elige tus ríos preferidos, gana gotas e insignias y vota el próximo artículo del blog.',
    h1: 'Participa', lead: 'La guía la hacemos entre todos. Un minuto tuyo ayuda a quien baja el río después.',
    body: `<div class="pa-cols"><div><section class="pa-today" aria-labelledby="pa-h-hoy"><h2 id="pa-h-hoy">Qué puedes hacer hoy</h2><div id="pa-hoy" tabindex="-1">${participaWait.hoy()}</div></section>
    <section class="sect"><h2>Tus logros</h2><div id="pa-tu">${participaWait.tu()}</div></section></div>
    <section class="sect" id="pa-elige"><h2>Elige tus ríos</h2><div id="pa-elige-in">${participaWait.elige()}</div></section></div>
    <section class="sect"><h2>Entre todos</h2><div class="pa-kpis" id="pa-cifras">${participaWait.cifras()}</div><section class="mi-me" id="pa-rio">${participaWait.rio()}</section></section>
    <section class="sect"><h2>Galardones</h2><ul class="pa-links"><li><a href="/podios/">🏅 Podios del año</a></li><li><a href="/gotas/">💧 Gotas, insignias y regalos</a></li><li><a href="/estadisticas/">📊 Estadísticas</a></li></ul></section>
    <section class="sect" id="pa-aporta"><h2>Más formas de aportar</h2><ul class="pa-links"><li><a href="/proponer/">➕ Aporta una ruta</a></li><li><a href="/proponer/?descenso">🛶 Añade un descenso</a></li><li><a href="/reto/">🌊 Pon nivel a tu río</a></li></ul><p class="muted">Para avisar de un peligro o corregir un dato, abre la ficha del tramo.</p></section>
    <section class="sect" id="pa-articulos"><h2>Vota el próximo artículo del blog</h2><p>Estos tramos ya tienen un borrador. Los más votados se publican antes.</p><div id="pa-art-in">${participaWait.articulos()}</div></section>`,
    script: '/js/participa.js?v=10',
  }).replace('\n  <meta name="robots" content="noindex">', '').replace('</head>', '  <link rel="stylesheet" href="/css/mi.css?v=5">\n</head>');
}

const textPage = async (publicDir, site, { slug, title, lead, desc, main }) => {
  const t = await template(publicDir, slug);
  return meta(t.head, { title: `${title} · The River Guide by Packrafting.cat`, desc, url: `${site}/${slug}/` }) + `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>${title}</h1>
      <p class="lead">${lead}</p>
    </div>
  </section>
  ${main}${t.foot}`;
};
export const privacyPage = (publicDir, site) => textPage(publicDir, site, { slug: 'privacidad', title: PRV_TITLE, lead: PRV_LEAD, desc: PRV_DESC, main: privacyMain() });
export const legalPage = (publicDir, site) => textPage(publicDir, site, { slug: 'aviso-legal', title: LEGAL_TITLE, lead: LEGAL_LEAD, desc: LEGAL_DESC, main: legalMain() });
export const reportPage = async (publicDir, site) => (await textPage(publicDir, site, { slug: 'denunciar', title: REPORT_TITLE, lead: REPORT_LEAD, desc: REPORT_DESC, main: reportMain() })).replace('</body>', '<script type="module" src="/js/denunciar.js"></script>\n</body>');
export const deletePage = (publicDir, site) => textPage(publicDir, site, { slug: 'borrar-cuenta', title: DELETE_TITLE, lead: DELETE_LEAD, desc: DELETE_DESC, main: deleteMain() });
export const flowPage = async (publicDir, site, sections, imported) => (await textPage(publicDir, site, { slug: 'caudales', title: FLOW_TITLE, lead: FLOW_LEAD, desc: FLOW_DESC, main: flowMain(await flowData(publicDir, sections, imported)) })).replace('</head>', '  <link rel="stylesheet" href="/css/caudales.css?v=1">\n</head>');

let publicDirG = 'public';
export async function buildIndexPages(sections, { publicDir, site, writeIfChanged, imported = [], wwguide = [] }) {
  publicDirG = publicDir;
  const list = sections.filter((s) => s.verified && s.river)
    .sort((a, b) => coll.compare(a.river, b.river) || compareSections(a, b));
  const byRiver = new Map();
  for (const s of list) {
    const key = norm(s.river).trim();
    if (!byRiver.has(key)) byRiver.set(key, { name: s.river, slug: riverSlug(s), letter: letterOf(s.river), list: [], places: [], km: 0 });
    const r = byRiver.get(key);
    r.list.push(s);
    r.km += s.km || 0;
    for (const c of countryList(s.country, s.countries)) if (!r.places.includes(c)) r.places.push(c);
  }
  const rivers = [...byRiver.values()];
  // Fotos para la cabecera de cada índice: las de los tramos mejor valorados (una distinta por página).
  const pics = list.filter((x) => /^https:\/\/lh3\./.test(x.image || '') && !/=s0|placeholder/.test(x.image))
    .sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.ratingScenery || 0) - (a.ratingScenery || 0) || coll.compare(a.id, b.id))
    .map((x) => x.image.replace(/=[^=/]*$/, '') + '=w1400-h900-c');
  const pic = (i) => pics.length ? pics[i % pics.length] : '';
  const withPic = (html, img) => (img ? html.replace('<section class="hero-guide hero-index">', `<section class="hero-guide hero-index hero-pic" style="--hero-img:url('${img}')">`) : html);
  const [tr, ts] = [await template(publicDir, 'rios'), await template(publicDir, 'tramos')];
  let n = 0;
  if (await writeIfChanged(path.join(publicDir, 'rios', 'index.html'), withPic(riversPage(rivers, list.length, tr, site, imported, wwguide), pic(1)))) n++;
  if (await writeIfChanged(path.join(publicDir, 'tramos', 'index.html'), withPic(sectionsPage(list, rivers, ts, site, imported, wwguide), pic(2)))) n++;
  if (await writeIfChanged(path.join(publicDir, 'calendario', 'index.html'), withPic(calendarPage(await template(publicDir, 'calendario'), site), pic(3)))) n++;
  if (await writeIfChanged(path.join(publicDir, 'estadisticas', 'index.html'), withPic(statsPage(await template(publicDir, 'estadisticas'), site), pic(6)))) n++;
  if (await writeIfChanged(path.join(publicDir, 'gotas', 'index.html'), await dropsPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'canales-slalom', 'index.html'), await slalomPage(publicDir, site, list))) n++;
  if (await writeIfChanged(path.join(publicDir, 'podios', 'index.html'), await podiumPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'podios', 'actividad', 'index.html'), await activityPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'wrapped', 'index.html'), await wrappedPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'remanso', 'index.html'), await elRioPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'compartir', 'index.html'), await compartirPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'juega-en-casa', 'index.html'), await homeInvitePage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'quedadas', 'index.html'), await meetsPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'participa', 'index.html'), await participatePage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'reto', 'index.html'), await challengePage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'privacidad', 'index.html'), await privacyPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'caudales', 'index.html'), await flowPage(publicDir, site, sections, imported))) n++;
  if (await writeIfChanged(path.join(publicDir, 'aviso-legal', 'index.html'), await legalPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'denunciar', 'index.html'), await reportPage(publicDir, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'borrar-cuenta', 'index.html'), await deletePage(publicDir, site))) n++;
  const tAj = await template(publicDir, 'ajustes');
  if (await writeIfChanged(path.join(publicDir, 'ajustes', 'index.html'), withPic(shellPage(tAj, site, {
    path: 'ajustes', title: 'Ajustes', desc: 'Tus preferencias en The River Guide: mapa, fichas, unidades, tema, avisos y datos.',
    h1: 'Ajustes', lead: 'Elige cómo quieres ver The River Guide.', tabs: 'ajustes',
    body: `<p class="aj-saved" id="aj-saved" hidden>✓ Guardado</p><div id="ajustes">${ajustesWait()}</div>`, script: '/js/ajustes.js?v=6',
  }), pic(4)))) n++;
  const tMi = await template(publicDir, 'mi');
  if (await writeIfChanged(path.join(publicDir, 'mi', 'index.html'), withPic(shellPage(tMi, site, {
    path: 'mi', title: 'Mi River Guide', desc: 'Tus favoritos, los tramos que sigues y tus aportaciones a la comunidad de The River Guide.',
    h1: 'Mi River Guide', lead: 'Tus favoritos, los tramos que sigues y todo lo que has aportado a la comunidad desde este navegador.', tabs: 'mi',
    body: `<div id="mi">${miWait()}</div>`, script: '/js/mi.js?v=19',
  }), pic(5)).replace('</head>', '  <link rel="stylesheet" href="/css/companeros.css?v=2">\n  <link rel="stylesheet" href="/css/mi.css?v=11">\n  <link rel="stylesheet" href="/css/escena.css?v=1">\n  <link rel="stylesheet" href="/css/fotos.css?v=6">\n</head>'))) n++;
  const expFile = path.join(publicDir, 'data', 'expediciones.json');
  const exps = await readFile(expFile, 'utf8').then(JSON.parse).catch(() => null);
  // Calendario al que suscribirse desde iPhone, Mac, Outlook… (los mismos eventos que /calendario/).
  const evData = await readFile(path.join(publicDir, 'data', 'eventos.json'), 'utf8').then(JSON.parse).catch(() => null);
  if (evData?.length && exps) {
    const cn = new Intl.DisplayNames(['es'], { type: 'region' });
    const all = [...evData, ...expeditionEvents(exps, evData)].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    if (await writeIfChanged(path.join(publicDir, FEED), toIcs(all, (e) => (e.country ? cn.of(e.country) : e.expedition?.countries?.join(', ') || '')))) n++;
  }
  await writePastMeets(publicDir, writeIfChanged).catch((e) => console.log(`Quedadas hechas: ${e.message}`)); // se quedan las de antes
  const people = new Map((await readFile(path.join(publicDir, 'data', 'companeros.json'), 'utf8').then(JSON.parse).catch(() => [])).map((c) => [c.id, c]));
  const partners = await readFile(path.join(publicDir, 'data', 'colaboradores.json'), 'utf8').then(JSON.parse).catch(() => []);
  if (exps && await writeIfChanged(path.join(publicDir, 'expediciones', 'index.html'), withPic(expeditionsPage(exps, await template(publicDir, 'expediciones'), site, partners), exps.find((e) => e.status === 'futura' && e.image)?.image || pic(6)))) n++;
  if (exps) {
    const byId = new Map(list.map((s) => [s.id, s]));
    const tEx = await template(publicDir, 'expediciones'), dir = path.join(publicDir, 'expediciones'), every = flatExpeditions(exps), ids = new Set(every.map((e) => e.id));
    for (const e of every) if (await writeIfChanged(path.join(dir, e.id, 'index.html'), expeditionPage(e, exps, tEx, site, people, { sections: byId, partners }))) n++;
    // La página de una expedición que ya no está en la hoja se borra (solo las que ha escrito esta función).
    for (const d of await readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, d.name, 'index.html');
      if (d.isDirectory() && !ids.has(d.name) && (await readFile(file, 'utf8').catch(() => '')).includes(EXP_MARK)) await rm(path.join(dir, d.name), { recursive: true });
    }
  }
  const tCp = await template(publicDir, 'companeros');
  if (await writeIfChanged(path.join(publicDir, 'companeros', 'index.html'), withPic(shellPage(tCp, site, {
    path: 'companeros', title: 'Compañeros de ruta', desc: 'Los compañeros con los que hemos remado: sus ríos, sus descensos y el mapa de sus tramos.',
    h1: 'Compañeros de ruta', lead: 'Las personas con las que hemos bajado ríos: socios, colaboradores y compañeros de viaje. Entra en cada ficha para ver su mapa de tramos, su calendario y su cronología. Solo salen quienes han aceptado aparecer.',
    body: `<div id="cp">${companerosWait()}</div>`, script: '/js/companeros.js?v=10', extra: PODIUM_LINK,
  }).replace('<link rel="stylesheet" href="/css/app.css', '<link rel="stylesheet" href="/vendor/leaflet/leaflet.css">\n  <link rel="stylesheet" href="/css/app.css'), pic(9)).replace('</head>', '  <link rel="stylesheet" href="/css/companeros.css?v=2">\n</head>'))) n++;
  n += await buildCompanionPages({ publicDir, site, writeIfChanged });
  // Aportar una ruta (con o sin GPX, ficha editable). Se publica solo tras la validación en /admin/propuestas/.
  const tPr = await template(publicDir, 'proponer');
  if (await writeIfChanged(path.join(publicDir, 'proponer', 'index.html'), withPic(shellPage(tPr, site, {
    path: 'proponer', title: 'Aporta un descenso o un tramo', desc: 'Añade un descenso a un tramo de la guía o da de alta un tramo nuevo, con o sin GPX. Lo revisamos y lo publicamos en The River Guide.',
    h1: 'Aporta un descenso o un tramo', lead: 'Apunta un día de río en un tramo que ya está en la guía, o da de alta uno nuevo. Lo revisamos antes de publicarlo.',
    body: `<div id="proponer">${proponerWait()}</div>`, script: '/js/proponer.js?v=20',
  }).replace('<link rel="stylesheet" href="/css/app.css', '<link rel="stylesheet" href="/vendor/leaflet/leaflet.css">\n  <link rel="stylesheet" href="/css/propuesta.css?v=14">\n  <link rel="stylesheet" href="/css/app.css')
    .replace('<script type="module" src="/js/proponer.js', '<script src="/vendor/leaflet/leaflet.js"></script>\n  <script type="module" src="/js/proponer.js'), pic(10)))) n++;
  // Mejorar una ficha publicada (editor en sitio; se valida en /admin/propuestas/).
  const tEd = await template(publicDir, 'editar');
  if (await writeIfChanged(path.join(publicDir, 'editar', 'index.html'), shellPage(tEd, site, {
    path: 'editar', title: 'Mejora una ficha', desc: 'Corrige o completa la ficha de un tramo de The River Guide directamente sobre la ficha; revisamos los cambios antes de publicarlos.',
    h1: 'Mejora esta ficha', lead: 'Corrige o completa lo que sepas directamente sobre la ficha. Revisamos cada cambio antes de publicarlo.',
    body: `<div id="editar">${editarWait()}</div>`, script: '/js/editar.js?v=14',
  }).replace('<link rel="stylesheet" href="/css/app.css', '<link rel="stylesheet" href="/vendor/leaflet/leaflet.css">\n  <link rel="stylesheet" href="/css/propuesta.css?v=14">\n  <link rel="stylesheet" href="/css/app.css')
    .replace('<script type="module" src="/js/editar.js', '<script src="/vendor/leaflet/leaflet.js"></script>\n  <script type="module" src="/js/editar.js').replace('</head>', () => `${TRADUCE_EN_NAVEGADOR}</head>`))) n++;
  const srcList = await readFile(path.join(publicDir, 'data', 'fuentes.json'), 'utf8').then(JSON.parse).catch(() => null);
  const matData = await readFile(path.join(publicDir, 'data', 'material.json'), 'utf8').then(JSON.parse).catch(() => null);
  // /eventos/ es un alias permanente a /calendario/; no regenerar una agenda paralela.
  const colData = await readFile(path.join(publicDir, 'data', 'colaboradores.json'), 'utf8').then(JSON.parse).catch(() => null);
  if (colData?.length && await writeIfChanged(path.join(publicDir, 'colaboradores', 'index.html'), withPic(colabsPage(colData, await template(publicDir, 'colaboradores'), site), pic(11)))) n++;
  const bookData = await readFile(path.join(publicDir, 'data', 'libros.json'), 'utf8').then(JSON.parse).catch(() => null);
  if (bookData?.length && await writeIfChanged(path.join(publicDir, 'libros', 'index.html'), withPic(booksPage(bookData, await template(publicDir, 'libros'), site), pic(12)))) n++;
  if (await writeIfChanged(path.join(publicDir, 'app-antigua', 'index.html'), oldAppPage(await template(publicDir, 'app-antigua'), site))) n++;
  if (matData && await writeIfChanged(path.join(publicDir, 'material', 'index.html'), withPic(materialPage(matData, await template(publicDir, 'material'), site), pic(9)))) n++;
  if (srcList?.length && await writeIfChanged(path.join(publicDir, 'fuentes', 'index.html'), withPic(sourcesPage(srcList, await template(publicDir, 'fuentes'), site), pic(8)))) n++;
  if (await writeIfChanged(path.join(publicDir, 'borradores', 'index.html'), withPic(draftsPage(list.filter((s) => s.blogState !== 'published'), await template(publicDir, 'borradores'), site), pic(7)))) n++;
  return n;
}


