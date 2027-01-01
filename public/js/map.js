import { flowArrows } from './flow-arrows.js?v=2';
import { drawTrack as drawTrackParts, LAND_COLOR, loopToggleHtml, setLoopToggle } from './track-draw.js?v=4';
import { CONFIG, GRADES, KINDS, gradeColor, colorFor, gradeClass, realImage, heroPlaceholder } from './config.js?v=2';
import { loadIndex, loadSection, loadTrack, matches, stars, esc } from './data.js';
import { fichaWait, filasWait } from './silueta.js?v=1';
import { openGallery, tramoPhotos } from './gallery.js?v=2';
import { chroniclesHtml } from './cronicas.js';
import { hazardBox, hazardInfo } from './peligros.js?v=2';
import { CHARACTER, CHARACTER_KEYS, characterFacts, matchTags } from './caracter.js?v=1';
import { durationHtml, transportHtml, splitHtml, trackFact, extraHtml, boatsHtml, booksSectionHtml, pointsListHtml, keyPoints, authorHtml, reviewedHtml, spotifyHtml, topoHtml, POINT_TYPE, loopBadge, riverMapNote } from './tramo-info.js?v=25';
import { shuttleHtml } from './lanzadera.js?v=3';
import { mountFlow, hasLiveFlow, mountFlowStatus } from './flow-live.js?v=23';
import { dashItem, dashText, noteText, starButton } from './nota-caudal.js?v=1';
import { DEFAULT_MAP, MORE, baseLayer, mainLayers, mapName } from './fondos.js';
import { DEFAULTS, layersReset, getSettings, setSettings, fmtDist } from './settings.js?v=3';
import { communityBar, communityBlock, supportBlock, bindCommunity } from './comunidad.js?v=7';
import { hit } from './hit.js?v=3';
import { abreCapa, cierraCapa } from './atras.js';
import { initRain } from './lluvia.js?v=5';
import { initNear } from './remar-cerca.js?v=1';
import { engagementHtml } from './engagement.js?v=1';
import { gradeHtml } from './grades.js?v=1';
import { basinHtml } from './basins.js?v=4';
import { riverMapMarker, searchKey } from './rivermap-layer.js?v=6';
import { wwMarker, wwNote, searchKey as wwSearchKey } from './wwguide-layer.js?v=3';
import { loadCanada } from './canada-layer.js?v=1';
import { riverMapUrl, riverMapLink } from './rivermap-enlace.js';
import { placePath, placeMapHref, countryList, mainCountry, filterPlace, placesOf, regionIsCountry } from './places.js';
import { byCountry, byLevel, currentZone, inZone, noTr, zonesOf, zoneTrail } from './zonas.js';
import { ignoreUrlLayers } from './bienvenida-modelo.js?v=4';
import { WATER, paintOf, FLOW_LEVELS, ensureLevels, flowReady, flowOf, flowInfo, flowTipHtml } from './flow-levels.js?v=11';
import { SOURCES, rangeInBlock } from './rango-modelo.js?v=2';
import { mainPick, setMain } from './rango-segun.js?v=2';
import { courseColor, courseIcon, courseMark, showCourse } from './marca-canal.js?v=2';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const SET = getSettings();
// Filtros fijos de los ajustes: solo si el enlace no trae ya filtros.
const urlHasFilters = ['q', 'pais', 'region', 'cuenca', 'g', 'tipo', 'val', 'blog', 'todos', 'pendientes', 'realizados', 'exp', 'caudal', 'fuente', 'como'].some((k) => params.has(k));
const gradeDefaults = SET.onlyAT ? '6' : SET.maxGrade ? [6, 1, 3, 4].filter((g) => g === 6 || g <= SET.maxGrade).concat([0]).join(',') : '';

// ---------------------------------------------------------------- estado
const state = {
  q: params.get('q') || '',
  country: params.get('pais') || '',
  region: currentZone(params.get('region') || '', params.get('pais') || ''), // los enlaces antiguos siguen valiendo
  basin: params.get('cuenca') || '',
  grades: new Set((params.get('g') || (urlHasFilters ? '' : gradeDefaults)).split(',').filter(Boolean).map(Number)),
  kinds: new Set((params.get('tipo') || '').split(',').filter(Boolean)),
  tags: new Set((params.get('como') || '').split(',').filter((x) => CHARACTER_KEYS.some((k) => x in CHARACTER[k].tags))), // tipo de río, tipo de kayak y suministro
  flow: new Set((params.get('caudal') || '').split(',').filter((x) => FLOW_LEVELS.some((l) => l.id === x))),
  rating: Number(params.get('val') || 0),
  blog: params.get('blog') === '1',
  all: params.get('todos') === '1' || (!urlHasFilters && SET.showUnverified),
  pending: params.get('pendientes') === '1', // solo tramos pendientes de revisar (Map = 0)
  done: params.get('realizados') === '1', // solo tramos que hemos bajado (sin los de guía)
  onlyRm: params.get('fuente') === 'rivermap', // filtro «Fuente»: solo los tramos importados de RiverMap
  onlyWw: params.get('fuente') === 'wwguide', // filtro «Fuente»: solo los de whitewater.guide
  ownOnly: params.get('fuente') === 'guia', // filtro «Fuente»: solo los nuestros
  selected: params.get('t') || '',
  exp: params.get('exp') || '',
};
let expIds = null; // tramos de la expedición elegida (?exp=…)

function syncUrl() {
  const p = new URLSearchParams();
  if (state.q) p.set('q', state.q);
  if (state.country) p.set('pais', state.country);
  if (state.region) p.set('region', state.region);
  if (state.basin) p.set('cuenca', state.basin);
  if (state.grades.size) p.set('g', [...state.grades].join(','));
  if (state.kinds.size) p.set('tipo', [...state.kinds].join(','));
  if (state.tags.size) p.set('como', [...state.tags].join(','));
  if (state.flow.size) p.set('caudal', [...state.flow].join(','));
  if (state.rating) p.set('val', state.rating);
  if (state.blog) p.set('blog', '1');
  if (state.all) p.set('todos', '1');
  if (state.pending) p.set('pendientes', '1');
  if (state.done) p.set('realizados', '1');
  if (state.onlyRm) p.set('fuente', 'rivermap'); else if (state.onlyWw) p.set('fuente', 'wwguide'); else if (state.ownOnly) p.set('fuente', 'guia');
  if (state.selected) p.set('t', state.selected);
  if (state.exp) p.set('exp', state.exp);
  const other = [...layersOn];
  if ([...other].sort().join() !== [...DEFAULTS.layers].sort().join()) p.set('capa', other.join(',') || 'ninguna');
  const qs = p.toString();
  history.replaceState(history.state, '', qs ? `?${qs}` : location.pathname);
}

// ------------------------------------------------------------------ mapa
const mains = mainLayers(L);
/** Fondo del desplegable (mapas de cada país), si se ha elegido uno. */
let extraBase = MORE.includes(SET.base) ? baseLayer(L, SET.base) : null;
const map = L.map('map', { zoomControl: false, layers: [extraBase || mains.byId[SET.base] || mains.byId[DEFAULT_MAP]], worldCopyJump: true })
  .setView(CONFIG.initialView.center, CONFIG.initialView.zoom);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);

// Botón «mi ubicación»
const Locate = L.Control.extend({
  options: { position: 'bottomright' },
  onAdd() {
    const b = L.DomUtil.create('button', 'leaflet-bar locate-btn');
    b.title = 'Mi ubicación'; b.setAttribute('aria-label', 'Mi ubicación');
    b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 8a4 4 0 110 8 4 4 0 010-8zm-1-6h2v3.06A7 7 0 0118.94 11H22v2h-3.06A7 7 0 0113 18.94V22h-2v-3.06A7 7 0 015.06 13H2v-2h3.06A7 7 0 0111 5.06z"/></svg>';
    L.DomEvent.on(b, 'click', (e) => { L.DomEvent.stop(e); map.locate({ setView: true, maxZoom: 10 }); });
    return b;
  },
});
new Locate().addTo(map);
map.on('locationfound', (e) => L.circleMarker(e.latlng, { radius: 7, color: '#fff', weight: 2, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(map));

// Lienzo (canvas) único para los puntos y los trazados: con miles de elementos SVG o HTML, cada zoom y cada
// desplazamiento se nota. Tiene que ser uno solo: dos lienzos superpuestos se taparían los clics.
map.createPane('lienzo').style.zIndex = 390;
initRain(L, map);
let allLoaded; const allReady = new Promise((ok) => { allLoaded = ok; });
const near = initNear(L, map, {
  sections: async () => { await Promise.all([allReady, ensureRiverMap()]); return all.concat(rmAll || []); },
  open: (s) => { if (s.rm && !s.f) { openPoint(s); } else select(s.id, { fly: true }); },
  closeFilters: () => toggleDrawer('filters', false),
});
const CANVAS = { pane: 'lienzo', renderer: L.canvas({ pane: 'lienzo', padding: 0.1, tolerance: matchMedia('(pointer: coarse)').matches ? 10 : 3 }) };
/** Línea que solo se proyecta cuando está a la vista: Leaflet recalcula todas en cada zoom, y son más de 2.000. */
let view = null;
const viewBounds = () => { if (!view) { view = map.getBounds().pad(0.3); queueMicrotask(() => { view = null; }); } return view; }; // una vez por repintado
/** Grosor según el zoom, como en RiverMap (unos 6 px): entero desde el 8 y más fino de lejos, para que los cauces no se tapen. */
const thin = () => ({ 7: 0.9, 6: 0.75, 5: 0.6 })[Math.round(map.getZoom())] || (map.getZoom() > 7 ? 1 : 0.45);
const Line = L.Polyline.extend({
  _reset() {
    const k = thin(), o = this.options;
    this._w ??= o.weight; this._dash ??= o.dashArray || '';
    o.weight = this._w * k;
    if (this._dash) o._dashArray = this._dash.split(' ').map((n) => Math.max(1.5, n * k)); // Leaflet la calcula una sola vez, al añadir la línea
    this._stale = true; this._update();
  },
  _update() {
    if (!this._map) return;
    if (this._stale) {
      if (!viewBounds().intersects(this.getBounds())) { this._parts = []; this._pxBounds = null; return; }
      // De lejos (hasta el zoom 7, unos 850 m por píxel) basta un trazo con error de menos de 400 m: no se distingue y cuesta mucho menos.
      const full = this._latlngs;
      if (this._map.getZoom() <= 7) this._latlngs = this._far ||= L.LineUtil.simplify(full.map((ll) => Object.assign(L.point(ll.lng * 0.7, ll.lat), { ll })), 0.0035).map((p) => p.ll);
      this._project(); this._stale = false;
      this._latlngs = full;
    }
    L.Polyline.prototype._update.call(this);
  },
});
/** Punto de un tramo sin cauce dibujado: también encoge de lejos. */
const Dot = L.CircleMarker.extend({
  _project() { const k = thin(); this._r ??= this._radius; this._radius = Math.max(2.5, this._r * k); this.options.weight = 1.5 * k; L.CircleMarker.prototype._project.call(this); },
});
/** Deja en el mapa justo las líneas de `want` (id → línea), sin tocar las que ya están. Devuelve si ha añadido alguna. */
function syncLines(lines, want) {
  let added = false;
  for (const [id, line] of lines) if (!want.has(id) && map.hasLayer(line)) map.removeLayer(line);
  for (const id of want) if (!map.hasLayer(lines.get(id))) { map.addLayer(lines.get(id)); added = true; }
  return added;
}
/** Orden en el lienzo, de abajo arriba: cauces de RiverMap, trazados propios, caudal y puntos. */
function arrangeLines() {
  // Cada una pasa al fondo: abajo quedan las últimas. Encima, los ríos con agua; debajo, los que van bajo mínimos y los que no tienen dato.
  const rank = (x) => (x.grey ? 3 : x.l === 'vlow' ? 2 : x.l === 'norange' ? 1 : 0);
  for (const x of [...flowLines.values()].sort((a, b) => rank(a) - rank(b))) if (flowLayer.hasLayer(x.line)) x.line.bringToBack();
  for (const lines of [trackLines, rmLines]) for (const l of lines.values()) if (map.hasLayer(l)) l.bringToBack();
}

// Puntos de inicio. Con «Agrupar» activado (ajuste guardado en el navegador), cuando el mapa está alejado
// los tramos muy cercanos se juntan en un círculo con el número de tramos; si no, se ve todo suelto.
let clusterOn = !!SET.cluster;
const cluster = L.markerClusterGroup({
  showCoverageOnHover: false,
  animate: false, // con más de 2.000 tramos, la animación de los círculos frenaba cada zoom
  maxClusterRadius: 60,
  disableClusteringAtZoom: 11,
  iconCreateFunction: (c) => {
    const n = c.getChildCount();
    const size = n < 10 ? 32 : n < 50 ? 38 : 46;
    return L.divIcon({ html: `<span>${n}</span>`, className: 'rg-cluster', iconSize: [size, size] });
  },
});
const plainPoints = L.layerGroup();
// Los tramos propios y los de RiverMap comparten grupo, para que cada círculo cuente todos los que hay debajo.
// «pointsLayer» dice si se ven los puntos (de las dos fuentes) y los de RiverMap entran siempre, salvo con el filtro «Fuente» (state.ownOnly).
const pointsLayer = L.layerGroup();
const sharedPoints = L.layerGroup([clusterOn ? cluster : plainPoints]).addTo(map);
// Hay una sola agrupación para «Puntos de inicio», «Trazados» y «Caudal actual»: basta con que una esté activa. Los
// tramos que están dentro de un círculo no se dibujan aparte; al acercarse salen del círculo con su punto y su línea.
const anyLayerOn = () => [pointsLayer, tracksLayer, flowLayer].some((l) => map.hasLayer(l));
let shown = [];
let clustered = new Map(); // id del tramo → su marcador en la agrupación
const ghosts = new Map();
/** Sin «Puntos de inicio», el tramo cuenta en su círculo con un marcador que no se ve ni se puede pulsar. */
function ghost(s) {
  if (!ghosts.has(s.id)) ghosts.set(s.id, L.circleMarker(s.p, { ...CANVAS, radius: 1, stroke: false, fill: false, interactive: false }));
  return ghosts.get(s.id);
}
/** ¿Está el tramo dentro de un círculo con el zoom actual? «__parent» es el círculo más pequeño que lo contiene. */
const grouped = (s) => clusterOn && clustered.get(s.id)?.__parent?._zoom >= map.getZoom();
/** Cauce de un tramo para la capa de caudal, propio o de RiverMap. */
const flowCoords = (s) => (s.rm ? rmTracksData?.[s.id] : tracksData?.[s.id]?.c);
// Las capas cambian cómo se ve cada tramo, no cuáles se ven (Sergi, 25/12/2026): lo que no tiene línea en una capa sale en ella
// como un punto en el embarque. Con «Puntos de inicio» puesta ya tiene el suyo, y solo se repite si dice algo más: una lectura.
const spot = (s) => !!s.p && !s.sl && !map.hasLayer(pointsLayer); // los canales de slalom llevan su rombo
/** Sale en la capa de caudal. Mar y lagos también, con su propio color. Los de whitewater.guide no tienen lectura (Sergi, 29/12/2026). */
const hasFlowLine = (s) => !s.ww && flowReady() && (!!flowCoords(s) || spot(s) || (!!s.p && !s.sl && flowOf(s)?.v != null));
/** Sale en «Trazados». Sin trazado, un punto con el color de la dificultad, salvo que ya lo ponga otra capa. */
const hasTrack = (s, tracks) => !!tracks?.[s.id] || (!!tracks && spot(s) && !(map.hasLayer(flowLayer) && flowReady()));
/** Trazado de un tramo importado. Los de whitewater.guide sin trazado no salen en «Trazados»: su punto va en «Puntos de inicio». */
const rmTrack = (s) => (s.ww ? wwTracksData?.[s.id.slice(3)] : rmTracksData?.[s.id]);
const hasRmTrack = (s) => (s.ww ? !!rmTrack(s) : hasTrack(s, rmTracksData));
const flowRm = () => (!state.ownOnly && map.hasLayer(flowLayer) && flowReady() && rmAll ? rmFiltered().filter((s) => s.f) : []);
function fillPoints(every, rm = []) {
  const list = every.filter((s) => !s.sl); // los canales, aparte: tampoco entran en los círculos
  // Sin «Puntos de inicio» no sale ninguno, sea de la fuente que sea: quedan los trazados, que también abren la ficha.
  const points = map.hasLayer(pointsLayer), tracks = map.hasLayer(tracksLayer), flow = map.hasLayer(flowLayer);
  let pairs = [];
  if (points) {
    pairs = list.map((s) => [s.id, markers.get(s.id)]).concat(rm.map((s) => [s.id, s.m])).filter(([, m]) => m);
    if (clusterOn && !rm.length) pairs.push(...flowRm().filter((s) => s.p && hasFlowLine(s)).map((s) => [s.id, ghost(s)]));
  }
  else if (clusterOn) {
    pairs = list.filter((s) => s.p && ((tracks && hasTrack(s, tracksData)) || (flow && hasFlowLine(s))))
      .concat((rm.length ? rm : flowRm()).filter((s) => s.p && s.f && ((tracks && rm.length && hasRmTrack(s)) || (flow && hasFlowLine(s))))).map((s) => [s.id, ghost(s)]);
  }
  const ms = pairs.map(([, m]) => m);
  // Si son los mismos que ya se ven (p. ej. al cambiar otra capa), no se rehace nada.
  const target = clusterOn ? cluster : plainPoints;
  if (shown.target === target && shown.length === ms.length && ms.every((m, i) => m === shown[i])) return;
  shown = ms; shown.target = target;
  clustered = new Map(pairs);
  cluster.clearLayers();
  plainPoints.clearLayers();
  if (clusterOn) cluster.addLayers(ms); else ms.forEach((m) => plainPoints.addLayer(m));
}
/** Pinta puntos, círculos, trazados y caudal. Los círculos van primero: deciden qué líneas se ven. */
let painted = [];
function paint(list = filtered(), rm = visibleRiverMap()) {
  painted = list;
  fillPoints(list, rm);
  renderTracks(list);
  renderFlow(list);
  renderCourses(list);
}
// Al cambiar el zoom, unos tramos entran en los círculos y otros salen. Desde el 11 ya no se agrupa y no cambia nada.
let lineZoom = null;
map.on('zoomend', () => {
  const z = Math.min(map.getZoom(), cluster.options.disableClusteringAtZoom);
  if (z === lineZoom) return;
  lineZoom = z;
  if (clusterOn && painted.length + (rmAll?.length || 0)) { renderTracks(painted); renderFlow(painted); }
});
/** Activa o desactiva la agrupación al momento y guarda la preferencia para las próximas visitas. */
function setClustering(on) {
  if (on === clusterOn) return;
  clusterOn = on;
  sharedPoints.clearLayers();
  sharedPoints.addLayer(on ? cluster : plainPoints);
  render();
  setSettings({ cluster: on });
}

// Capa «Trazados»: todos los recorridos (track GPS o cauce de OpenStreetMap), coloreados por dificultad.
// Se carga la primera vez que se activa. Se recuerda en el enlace (?capa=…) y en el navegador.
// En las rutas circulares solo se dibuja el tramo por el río; la aproximación y la vuelta fuera del agua
// (a pie, en bici…) van en la capa aparte «Vueltas de las rutas circulares» (clave «vueltas»).
const tracksLayer = L.layerGroup();
const returnsLayer = L.layerGroup();
let tracksData = null;
const trackLines = new Map();
const returnLines = new Map();
/** Tramo sin trazado: un punto en el embarque. */
function trackDot(s) {
  return new Dot(s.p, { ...CANVAS, radius: 6, color: '#fff', weight: 1.5, fillColor: colorFor(s), fillOpacity: s.ok || s.rm || s.ww ? 1 : 0.55 })
    .bindTooltip(`<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}${s.ban ? '<br>⛔ Posible prohibición: ver ficha' : ''}<br><small>Sin trazado todavía</small>`, { direction: 'top', offset: [0, -6] })
    .on('click', () => openTramo(s.id));
}
function trackLine(s, t) {
  if (!t) return trackDot(s);
  const line = new Line(t.c, { ...CANVAS, color: colorFor(s), weight: 4, opacity: s.ok ? 0.9 : 0.55, dashArray: t.g ? null : '7 6' });
  const kind = t.g ? 'Track GPS' : 'Por el cauce (OpenStreetMap)';
  line.bindTooltip(`<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}<br><small>${t.v ? `${kind} · ↻ ruta circular: solo el tramo por el río` : kind}</small>`, { sticky: true });
  line.on('click', () => openTramo(s.id));
  return line;
}
function returnLine(s, t) {
  const g = L.featureGroup();
  for (const part of t.v) {
    if (part.length < 2) continue;
    L.polyline(part, { color: LAND_COLOR, weight: 3.5, opacity: s.ok ? 0.9 : 0.55, dashArray: '1 7', lineCap: 'round' }).addTo(g);
  }
  g.bindTooltip(`<b>${esc(s.r)}</b><br>${esc(s.s)}<br><small>Aproximación o vuelta fuera del agua (a pie, en bici…)</small>`, { sticky: true });
  g.on('click', () => openTramo(s.id));
  return g;
}
let tracksLoading = null;
function ensureTracksData() {
  tracksLoading ||= fetch('/data/tracks-all.json').then((r) => r.json()).catch(() => ({})).then((d) => (tracksData = d));
  return tracksLoading;
}
// Cauces de RiverMap (unos 1.700): fichero aparte (ODbL), que solo se pide con «Trazados» o «Caudal actual».
const rmLines = new Map();
let rmTracksData = null, rmTracksLoading = null, wwTracksData = null, wwTracksLoading = null;
function rmTrackLine(s, c) {
  if (!c) return trackDot(s);
  return new Line(c, { ...CANVAS, color: colorFor(s), weight: 3.5, opacity: 0.8 })
    .bindTooltip(`<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}${s.ban ? '<br>⛔ Posible prohibición: ver ficha' : ''}<br><small>${s.ww ? 'whitewater.guide' : 'Por el cauce (RiverMap y OpenStreetMap)'}</small>`, { sticky: true })
    .on('click', () => openTramo(s.id));
}
/** ¿Están ya los cauces de RiverMap? Si no, los pide una vez y repinta al llegar. */
function rmTracksReady() {
  if (!rmTracksData) rmTracksLoading ||= fetch('/data/rivermap/trazados-mapa.json').then((r) => r.json()).then((j) => j.tracks || {}).catch(() => ({})).then((d) => { rmTracksData = d; paint(); });
  return !!rmTracksData;
}
function renderRmTracks() {
  const on = map.hasLayer(tracksLayer) && !state.ownOnly && rmAll;
  if (on && !rmTracksReady()) return;
  // Un fichero aparte (otra licencia), que solo se pide con «Trazados» elegida, no cuando suple al caudal mientras llega.
  if (on && !standIn && rmAll.some((s) => s.ww)) wwTracksLoading ||= fetch('/data/wwguide-trazados.json').then((r) => r.json()).then((j) => j.paths || {}).catch(() => ({})).then((d) => { wwTracksData = d; paint(); });
  const list = on ? rmFiltered().filter((s) => s.f && hasRmTrack(s) && !grouped(s)) : [];
  for (const s of list) if (!rmLines.has(s.id)) rmLines.set(s.id, rmTrackLine(s, rmTrack(s)));
  if (syncLines(rmLines, new Set(list.map((s) => s.id)))) arrangeLines();
}
function renderTracks(list) {
  renderRmTracks();
  if (!tracksData) return;
  const showTracks = map.hasLayer(tracksLayer), showReturns = map.hasLayer(returnsLayer);
  const own = showTracks ? list.filter((s) => hasTrack(s, tracksData) && !grouped(s)) : [];
  for (const s of own) if (!trackLines.has(s.id)) trackLines.set(s.id, trackLine(s, tracksData[s.id]));
  if (syncLines(trackLines, new Set(own.map((s) => s.id)))) arrangeLines();
  returnsLayer.clearLayers();
  if (!showReturns) return;
  for (const s of list) {
    const t = tracksData[s.id];
    if (t?.v && !grouped(s)) {
      if (!returnLines.has(s.id)) returnLines.set(s.id, returnLine(s, t));
      returnsLayer.addLayer(returnLines.get(s.id));
    }
  }
}
// Capa «Caudal actual»: los mismos cauces, con el color del nivel de agua que llevan ahora (como en la ficha).
// Todos los tramos de río y todas las lecturas, sean de la fuente que sean (Sergi, 24/12): también los de RiverMap con su capa apagada.
const flowLayer = L.layerGroup();
const flowLines = new Map(); // id → { line, l, grey }: se reutilizan mientras no cambie el nivel (son más de 2.000)
function flowLine(s, l) {
  const grey = l === 'none' || l === 'stale' || l === 'reference'; // sin valorar: más finos, con trazo discontinuo y debajo
  const c = flowCoords(s);
  const line = (c ? new Line(c, { ...CANVAS, color: flowInfo(l).color, weight: grey ? 4 : 6, opacity: grey ? 0.85 : 1, dashArray: grey ? '5 6' : null })
    : new Dot(s.p, { ...CANVAS, radius: grey ? 5 : 6, color: '#fff', weight: 1.5, fillColor: flowInfo(l).color, fillOpacity: 1 }))
    .bindTooltip(() => `<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}${s.ban ? '<br>⛔ Posible prohibición: ver ficha' : ''}${flowTipHtml(s)}${l === 'water' ? `<br><small>${WATER.title}</small>` : ''}${s.rm ? '<br><small>RiverMap</small>' : ''}`, { sticky: true })
    .on('click', () => openTramo(s.id));
  return { line, l, grey };
}
function renderFlow(list) {
  const on = tracksData && flowReady() && map.hasLayer(flowLayer);
  const rm = on && rmAll && rmTracksReady() ? flowRm() : [];
  const want = new Map((on ? list.concat(rm) : []).filter((s) => hasFlowLine(s) && !grouped(s)).map((s) => [s.id, s]));
  for (const [id, x] of flowLines) {
    if (want.has(id) && paintOf(want.get(id)) === x.l) continue;
    flowLayer.removeLayer(x.line);
    if (want.has(id)) flowLines.delete(id); // ha cambiado de nivel: se hace de nuevo
  }
  let added = false;
  for (const [id, s] of want) {
    if (!flowLines.has(id)) flowLines.set(id, flowLine(s, paintOf(s)));
    const { line } = flowLines.get(id);
    if (!flowLayer.hasLayer(line)) { flowLayer.addLayer(line); added = true; }
  }
  if (added) arrangeLines();
}
// Canales de slalom: un rombo con una puerta, encima de todo. La capa «Canales de slalom» es la única que sí esconde lo suyo
// (excepción decidida por Sergi, 30/12/2026: un canal es un sitio, no un descenso). Va marcada de entrada (`slalom` en settings.js).
const coursesLayer = L.layerGroup(); // solo dice si la capa está puesta; los rombos van en courseMarks
const courseMarks = L.layerGroup().addTo(map);
const courses = new Map();
const CourseMark = courseMark(Dot);
const courseLevel = (s) => (map.hasLayer(flowLayer) && flowReady() ? paintOf(s) : null);
function renderCourses(list) {
  const want = new Map(list.filter((s) => s.sl && s.p).map((s) => [s.id, s]));
  for (const [id, m] of courses) if (!want.has(id)) courseMarks.removeLayer(m);
  for (const [id, s] of want) {
    const color = courseColor(s, courseLevel(s), flowInfo);
    let m = courses.get(id);
    if (!m) {
      courses.set(id, m = new CourseMark(s.p, { ...CANVAS, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: s.ok ? 1 : 0.6 })
        .bindTooltip(() => `<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}<br><small>Canal de slalom</small>${courseLevel(s) ? flowTipHtml(s) : ''}${s.nr ? '<br>🧭 Tramo de guía: aún no lo hemos bajado' : ''}${s.hz ? '<br>⚠️ Rápidos y peligros: ver ficha' : ''}`, { direction: 'top', offset: [0, -8] })
        .on('click', () => openTramo(s.id)));
    } else if (m.options.fillColor !== color) m.setStyle({ fillColor: color });
    if (!courseMarks.hasLayer(m)) courseMarks.addLayer(m); else m.bringToFront();
  }
}
/** Niveles nuevos: se repinta la capa y, si hay filtro de caudal, también los puntos. */
const onLevels = () => (state.flow.size ? render() : paint());
let standIn = false; // los trazados están puestos solo porque no han llegado los caudales
async function showFlowLayer() {
  await Promise.all([ensureTracksData(), ensureRiverMap(), ensureLevels(onLevels)]);
  // Si no llegan los caudales y es la única capa, el mapa saldría vacío: se enseñan los trazados, sin guardarlo como elección.
  if (!flowReady() && !map.hasLayer(pointsLayer) && !map.hasLayer(tracksLayer)) { standIn = true; map.addLayer(tracksLayer); }
  render(); // también el número de tramos
}
// La pestaña que quedó abierta en el móvil lleva las mismas capas antiguas en la dirección (?capa=puntos).
if (layersReset && params.get('capa') === 'puntos') params.delete('capa');
try { if (ignoreUrlLayers(new URL(location.href), localStorage.getItem('rg-capa'), localStorage.getItem('rg-bienvenida'))) params.delete('capa'); } catch { /* sin almacenamiento */ }
const pref = (() => { try { return params.get('capa') || localStorage.getItem('rg-capa') || SET.layers.join(','); } catch { return params.get('capa') || SET.layers.join(','); } })();
const layersOn = new Set(pref ? pref.split(',') : DEFAULTS.layers);
layersOn.delete('rivermap'); // fue una capa hasta el 25/12/2026: ahora es solo el filtro «Fuente»
// Las capas solo se guardan cuando las cambia la persona, no al ponerlas el propio mapa al abrirse: si no, un cambio
// de las que vienen de entrada no llegaría a quien ya lo había visitado.
let layersReady = false;
function saveLayers() {
  if (layersReady) try { localStorage.setItem('rg-capa', [...layersOn].join(',')); document.dispatchEvent(new Event('rg:capas')); } catch { /* sin almacenamiento */ }
  syncUrl();
}
// Capas externas: tramos de guías de terceros (Sierra Ríos, Barrancas del Cobre) y estaciones de nivel/lluvia
// de Mayan Whitewater. Datos de las pestañas «Sierra Ríos» y «Estaciones MWW»; se cargan al activarlas.
const guidesLayer = L.layerGroup();
const stationsLayer = L.layerGroup();
const canadaLayer = L.layerGroup();
const extLoaded = { guias: false, estaciones: false, canada: false };
// Tramos importados de RiverMap (pestaña «RiverMap»): marcador propio con su icono y los mismos filtros que la guía.
const riverMapLayer = L.layerGroup();
const rmTracks = L.layerGroup().addTo(riverMapLayer);
let rmAll = null, rmLinks = {}, rmLoading = null;
/** Al arrancar se pide desde dos sitios a la vez: se descarga y se monta una sola vez. */
const ensureRiverMap = () => (rmLoading ||= loadRiverMap());
async function loadRiverMap() {
  // La hoja es la única fuente (/data/rivermap.json). Solo mientras su pestaña no exista, se enseña lo validado en el panel.
  const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [file, ww] = await Promise.all([get('/data/rivermap.json'), get('/data/wwguide.json')]), fresh = file?.sections?.length ? null : await get('/api/rivermap/capa');
  const d = { source: file?.source || fresh?.source };
  rmLinks = fresh?.links || {}; // tramos nuestros enlazados con RiverMap en el panel: su ficha lo cita como fuente
  rmAll = [...(file?.sections || []), ...(fresh?.sections || [])].map((s) => ({ ...s, _q: searchKey(s), m: riverMapMarker(L, s, { source: d.source, layer: rmTracks, open: openTramo, canvas: CANVAS }) }))
    .concat((ww?.sections || []).map((s) => ({ ...s, _q: wwSearchKey(s), m: wwMarker(L, s, { open: openTramo, canvas: CANVAS }) }))); // elegidos en /admin/wwguide/
}
/** Abre la ficha emergente de un tramo sin página propia; sin «Puntos de inicio», su punto se pone solo para eso. */
function openPoint(s) {
  map.setView(s.p, 12);
  if (!map.hasLayer(s.m)) rmTracks.addLayer(s.m);
  s.m.openPopup();
}
/** Los de whitewater.guide solo tienen punto: al filtrar por ellos hace falta su capa. */
const showWwPoints = () => { if (state.onlyWw && !map.hasLayer(pointsLayer)) map.addLayer(pointsLayer); };
/** Filtros que tienen sentido para RiverMap. Los de datos propios (artículo, valoración, cuenca…) los dejan fuera. */
function rmFiltered() {
  if (!rmAll || state.basin || state.rating || state.blog || state.done || state.pending || expIds) return [];
  return rmAll.filter((s) => (!state.onlyRm || s.rm) && (!state.onlyWw || s.ww) && (!state.country || inCountry(s, state.country)) && (!state.region || inZone(s, state.region)) && (!state.grades.size || GRADES.some((g) => state.grades.has(g.id) && g.test(s)))
    && (!state.kinds.size || state.kinds.has('river')) && !state.tags.size && (!state.flow.size || !flowReady() || state.flow.has(flowOf(s)?.l)) && matches(s, state.q));
}
function visibleRiverMap() {
  rmTracks.clearLayers();
  return !state.ownOnly && rmAll ? rmFiltered() : [];
}
/** Filtro «Fuente»: guía propia, guía + RiverMap o solo RiverMap. */
async function setSource(v) {
  state.onlyRm = v === 'rivermap'; state.onlyWw = v === 'wwguide'; state.ownOnly = v === 'guia';
  await ensureRiverMap();
  showWwPoints(); refreshSelects(); render();
}
/** De quién son los tramos que se ven, al pie del mapa. La de RiverMap es obligatoria por su licencia (ODbL). */
let credit = '';
function syncCredit() {
  const own = !state.onlyRm && !state.onlyWw && '<a href="https://www.packrafting.cat/">Packrafting.cat</a>';
  const rm = !state.ownOnly && !state.onlyWw && '<a href="https://rivermap.org/">RiverMap</a> (<a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>)';
  const ww = !state.ownOnly && !state.onlyRm && rmAll?.some((s) => s.ww) && '<a href="https://whitewater.guide/">whitewater.guide</a>';
  const next = `Tramos: ${[own, rm, ww].filter(Boolean).join(' · ')}`;
  if (next === credit) return;
  if (credit) map.attributionControl.removeAttribution(credit);
  map.attributionControl.addAttribution(credit = next);
}
const syncSource = () => { const el = $('#f-source'); if (el) el.value = state.onlyRm ? 'rivermap' : state.onlyWw ? 'wwguide' : state.ownOnly ? 'guia' : 'todas'; };
const extLink = (u, t) => (u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t));
async function loadExternal(key) {
  if (extLoaded[key]) return;
  extLoaded[key] = true;
  if (key === 'canada') { await loadCanada(L, canadaLayer); return; }
  if (key === 'guias') {
    const d = await fetch('/data/guias-externas.json').then((r) => r.json()).catch(() => null);
    if (!d) return;
    for (const s of d.sections) {
      if (!s.start) continue;
      const m = L.circleMarker(s.start, { radius: 6, color: '#b45309', weight: 2, fillColor: '#fbbf24', fillOpacity: 0.85, dashArray: '3 2' });
      const facts = [s.km && `${s.km} km`, s.grade && `clase ${s.grade}`, s.gradient && `${s.gradient} m/km`, s.days && `${s.days} días`, s.portages && `porteos: ${s.portages}`].filter(Boolean).join(' · ');
      m.bindPopup(`<b>${esc(s.section)}</b>${s.basin ? ` <small>(cuenca ${esc(s.basin)})</small>` : ''}<br>${esc(s.from || '?')} → ${esc(s.to || '?')}<br>${esc(facts)}`
        + `${s.shuttle ? `<br><small>Shuttle: ${esc(s.shuttle)}</small>` : ''}`
        + `<br><small>Ubicación aproximada (sin verificar). Fuente: ${extLink(d.source.url, d.source.name)}</small>`);
      if (s.end) m.on('popupopen', () => { if (!m._line) m._line = L.polyline([s.start, s.end], { color: '#b45309', weight: 2, dashArray: '4 6' }); guidesLayer.addLayer(m._line); })
        .on('popupclose', () => m._line && guidesLayer.removeLayer(m._line));
      guidesLayer.addLayer(m);
    }
  } else {
    const d = await fetch('/data/estaciones-externas.json').then((r) => r.json()).catch(() => null);
    if (!d) return;
    for (const s of d.stations) {
      const flow = /caudal|nivel/i.test(s.kind || '');
      const m = L.circleMarker([s.lat, s.lon], { radius: 5, color: '#fff', weight: 1.5, fillColor: flow ? '#0e7490' : '#7c3aed', fillOpacity: 0.9 });
      m.bindPopup(`<b>${esc(s.name)}</b>${s.river ? `<br>${esc(s.river)}` : ''}<br><small>${esc(s.kind || '')}${s.country ? ` · ${esc(s.country)}` : ''}</small>`
        + `<br>${extLink(s.url, `Ver en ${s.agency || 'la fuente'}`)}<br><small>Recopilada por ${extLink(d.source.url, d.source.name)}</small>`);
      stationsLayer.addLayer(m);
    }
  }
}
map.on('overlayadd overlayremove', async (e) => {
  const ext = e.layer === guidesLayer ? 'guias' : e.layer === stationsLayer ? 'estaciones' : e.layer === canadaLayer ? 'canada' : null;
  if (ext) {
    if (e.type === 'overlayadd') { layersOn.add(ext); saveLayers(); await loadExternal(ext); } else { layersOn.delete(ext); saveLayers(); }
    return;
  }
  if (e.layer === coursesLayer) {
    if (layersReady) setSettings({ slalom: e.type === 'overlayadd' });
    buildLegend(); render();
    return;
  }
  const key = e.layer === pointsLayer ? 'puntos' : e.layer === tracksLayer ? 'trazados' : e.layer === returnsLayer ? 'vueltas' : e.layer === flowLayer ? 'caudales' : null;
  if (!key) return;
  if (key === 'trazados') buildLegend();
  if (key === 'trazados' && e.type === 'overlayadd' && standIn) { await ensureTracksData(); paint(); return; }
  if (key === 'trazados') standIn = false;
  if (e.type === 'overlayadd') layersOn.add(key); else layersOn.delete(key);
  saveLayers();
  if (e.layer === pointsLayer) { render(); return; }
  if (e.layer === flowLayer) {
    buildLegend();
    if (e.type === 'overlayadd') await showFlowLayer(); else render();
    return;
  }
  if (e.layer === tracksLayer || e.layer === returnsLayer) {
    if (e.type === 'overlayadd') await ensureTracksData();
    paint();
  }
});
const layersControl = L.control.layers(mains.named,
  { 'Puntos de inicio': pointsLayer, 'Trazados (GPS o cauce)': tracksLayer, 'Caudal actual en el cauce': flowLayer, [`${courseIcon} <span>Canales de slalom</span> <a class="sl-link" href="/canales-slalom/">Ver lista</a>`]: coursesLayer, '<span title="En las rutas circulares, el trazado muestra solo el tramo por el río. Activa esta capa para ver también la aproximación y la vuelta fuera del agua (a pie, en bici…).">↻ Vueltas de las rutas circulares</span>': returnsLayer, 'Guías externas: Sierra Ríos (México)': guidesLayer, 'Estaciones: Mayan Whitewater': stationsLayer, 'Guías externas: Canada Rivers Guidebook (Canadá)': canadaLayer }, { position: 'topright' });
// La lista del desplegable de fondos se abre fuera del panel: mientras tiene el foco, el panel no se cierra solo.
const collapseLayers = layersControl.collapse;
layersControl.collapse = function collapse() { return document.activeElement?.id === 'rg-base' ? this : collapseLayers.call(this); };
layersControl.addTo(map);
// Más fondos (desplegable) e intensidad del fondo, bajo los cuatro principales. Las dos cosas se recuerdan en este navegador.
{
  const box = L.DomUtil.create('div', 'rg-base-opt');
  layersControl.getContainer().querySelector('.leaflet-control-layers-base').after(box);
  box.innerHTML = `<select id="rg-base" aria-label="Más mapas de fondo"><option value="">Más mapas…</option>${MORE.map((id) => `<option value="${id}"${extraBase && id === SET.base ? ' selected' : ''}>${esc(mapName(id))}</option>`).join('')}</select>
    <label title="Aclara el mapa de fondo para que destaquen los ríos"><span>Intensidad del fondo</span><input type="range" min="20" max="100" step="5" value="${SET.fade}"></label>`;
  L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box);
  const sel = box.querySelector('select'), range = box.querySelector('input');
  const fade = () => {
    const v = Math.min(100, Math.max(20, Number(range.value) || 100));
    map.getPane('tilePane').style.opacity = v / 100;
    map.getContainer().style.background = v < 100 ? '#fff' : '';
  };
  fade();
  range.addEventListener('input', fade);
  range.addEventListener('change', () => setSettings({ fade: Number(range.value) }));
  const dropExtra = () => { if (extraBase) map.removeLayer(extraBase); extraBase = null; };
  sel.addEventListener('change', () => {
    const id = sel.value;
    dropExtra();
    for (const l of Object.values(mains.byId)) map.removeLayer(l);
    if (id) map.addLayer(extraBase = baseLayer(L, id)); else map.addLayer(mains.byId[DEFAULT_MAP]);
    setSettings({ base: id || DEFAULT_MAP });
    sel.blur();
  });
  map.on('baselayerchange', (e) => {
    dropExtra(); sel.value = '';
    setSettings({ base: Object.keys(mains.byId).find((id) => mains.byId[id] === e.layer) || DEFAULT_MAP });
  });
}
// Lo que se elige en la bienvenida (bienvenida-mapa.js) se ve al momento. Poner o quitar la capa basta: los avisos de Leaflet hacen el resto.
const wished = []; // elegido antes de que el mapa acabe de abrirse
function applyWish({ base, layer, on, cluster: group, slalom }) {
  if (group !== undefined && group !== clusterOn) { setClustering(group); const b = $('.rg-cluster-opt input'); if (b) b.checked = group; }
  if (base && mains.byId[base] && !map.hasLayer(mains.byId[base])) {
    for (const l of Object.values(mains.byId)) map.removeLayer(l);
    map.addLayer(mains.byId[base]); // «baselayerchange» quita el fondo del desplegable, si lo había
  }
  const set = (l, yes) => { if (l && map.hasLayer(l) !== yes) map[yes ? 'addLayer' : 'removeLayer'](l); };
  if (layer === 'trazados' && on && standIn) { standIn = false; layersOn.add(layer); saveLayers(); } // ya se veían: ahora son una elección
  if (slalom !== undefined) set(coursesLayer, slalom);
  if (layer) set({ puntos: pointsLayer, trazados: tracksLayer, caudales: flowLayer }[layer], on);
}
document.addEventListener('rg:mapa', (e) => { if (layersReady) applyWish(e.detail); else wished.push(e.detail); });
// Casilla «Agrupar…» al pie del selector de capas (fuera de las listas que Leaflet regenera).
{
  const sec = layersControl.getContainer().querySelector('.leaflet-control-layers-list');
  const row = L.DomUtil.create('div', 'rg-cluster-opt', sec);
  row.innerHTML = '<div class="leaflet-control-layers-separator"></div>'
    + `<label title="Cuando el mapa está alejado, los tramos muy cercanos se muestran como un círculo con el número de tramos. Se recuerda en este navegador (también en Ajustes)."><input type="checkbox" class="leaflet-control-layers-selector"${clusterOn ? ' checked' : ''}> <span>Agrupar tramos cercanos en un número</span></label>`;
  const box = row.querySelector('input');
  L.DomEvent.disableClickPropagation(row);
  // Sin puntos, trazados ni caudal no hay nada que agrupar: la casilla sale sin marcar y, al marcarla, vuelven los puntos.
  const syncBox = () => { box.checked = clusterOn && anyLayerOn(); };
  syncBox();
  map.on('overlayadd overlayremove', (e) => { if ([pointsLayer, tracksLayer, flowLayer].includes(e.layer)) syncBox(); });
  box.addEventListener('change', () => {
    setClustering(box.checked);
    if (box.checked && !anyLayerOn()) map.addLayer(pointsLayer);
  });
}

const selectionLayer = L.layerGroup().addTo(map);
const markers = new Map();
let all = [];
// Si la zona de un tramo es un río con página (p. ej. «Ara»), la miga lleva a la página del río.
const slugify = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const areaRiver = (a) => { const k = slugify(a); return k && all.some((x) => slugify(x.r) === k) ? k : ''; };

/** Pulsar un tramo: panel lateral o ficha completa, según los ajustes. */
const findTramo = (id) => all.find((x) => x.id === id) || (rmAll || []).find((x) => x.id === id && x.f);
async function openTramo(id) {
  near.touched();
  if (near.takes(findTramo(id))) return;
  if (SET.click === 'page') {
    const d = await loadSection(id).catch(() => null);
    if (d?.page) { location.href = window.rgPath ? window.rgPath(d.page) : d.page; return; }
  }
  select(id, { fly: false });
}

function markerFor(s) {
  // Tramo de guía aún no realizado: anillo del color de la dificultad con el centro blanco.
  const m = L.circleMarker(s.p, s.nr
    ? { ...CANVAS, radius: 7, weight: 3.5, color: colorFor(s), fillColor: '#fff', fillOpacity: s.ok ? 0.95 : 0.6, dashArray: s.ok ? null : '3 3' }
    : { ...CANVAS, radius: 8, weight: 2, color: '#fff', fillColor: colorFor(s), fillOpacity: s.ok ? 0.95 : 0.55, dashArray: s.ok ? null : '2 3' });
  m.bindTooltip(`<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}${s.nr ? '<br>🧭 Tramo de guía: aún no lo hemos bajado' : ''}${s.va ? `<br>↔ ${s.va} ${s.va === 1 ? 'variante' : 'variantes'}` : ''}${s.hz ? '<br>⚠️ Rápidos y peligros: ver ficha' : ''}`, { direction: 'top', offset: [0, -6] });
  m.on('click', () => openTramo(s.id));
  return m;
}

// --------------------------------------------------------------- filtros
/** Verificación: «Solo pendientes» muestra solo Map = 0; si no, los verificados y, con «Incluir…», también los pendientes. */
const byStatus = (s) => (state.pending ? !s.ok : state.all || s.ok);
function filtered() {
  if (state.onlyRm || state.onlyWw) return [];
  return all.filter((s) =>
    (!expIds || expIds.has(s.id)) &&
    byStatus(s) &&
    (!s.sl || showCourse({ on: map.hasLayer(coursesLayer), q: state.q, tags: state.tags, exp: expIds })) &&
    (!state.done || !s.nr) &&
    (!state.country || inCountry(s, state.country)) &&
    (!state.region || inZone(s, state.region)) &&
    (!state.basin || s.cu === state.basin) &&
    (!state.grades.size || GRADES.some((g) => state.grades.has(g.id) && g.test(s))) &&
    (!state.kinds.size || state.kinds.has(s.t)) &&
    (!state.tags.size || matchTags(state.tags, s.tg)) &&
    (!state.flow.size || !flowReady() || state.flow.has(flowOf(s)?.l)) &&
    (!state.rating || (s.v || 0) >= state.rating) &&
    (!state.blog || s.b) &&
    matches(s, state.q));
}

function activeFilterCount() {
  return [state.country, state.region, state.basin, state.grades.size, state.kinds.size, state.tags.size, state.flow.size, state.rating, state.blog, state.all || state.pending, state.done, state.onlyRm || state.onlyWw || state.ownOnly].filter(Boolean).length;
}

/** Tramos que salen en las páginas de países: los nuestros y los importados. */
const paged = () => (rmAll ? all.concat(rmAll) : all);
/** Con el mapa filtrado por un lugar, el enlace a su página, que cuenta más que el mapa. */
function syncPlaceLink() {
  const a = $('#place-link'), place = filterPlace(paged(), state.country, state.region);
  a.hidden = !place;
  if (!place) return;
  a.setAttribute('href', place.href);
  a.firstElementChild.textContent = `Ver la ficha de ${place.name}`;
}

/** Tramos que cumplen los filtros pero no tienen embarque: no hay punto que tocar, así que salen en una lista (Sergi, 30/12/2026). */
function syncUnplaced(list) {
  const box = $('#unplaced'), l = activeFilterCount() || state.q || expIds ? list.filter((s) => !s.p) : [];
  box.hidden = !l.length;
  if (!l.length) { box.open = false; return; }
  box.querySelector('summary').textContent = l.length === 1 ? '1 tramo sin ubicación en el mapa' : `${l.length} tramos sin ubicación en el mapa`;
  box.querySelector('ul').innerHTML = l.map((s) => `<li><button type="button" data-id="${esc(s.id)}"><i style="background:${colorFor(s)}"></i><span><b>${esc(s.r)}</b> · ${esc(s.s)}<small>${esc([s.rg, s.c].filter(Boolean).join(', '))}${s.g ? ` · ${esc(s.g)}` : ''}</small></span></button></li>`).join('');
}
$('#unplaced').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) { $('#unplaced').open = false; select(b.dataset.id, { fly: false }); } });

let firstRender = true;
function render({ fit = false } = {}) {
  syncCredit();
  syncPlaceLink();
  const list = filtered();
  const rm = visibleRiverMap();
  paint(list, rm);
  $('#count').textContent = `${list.length + (rm.length || flowRm().length)} tramos`;
  const n = activeFilterCount();
  const badge = $('#filter-badge');
  badge.hidden = !n; badge.textContent = n;
  const fitOnLoad = firstRender && !state.selected && (state.country || state.region || state.basin || state.q || expIds);
  const seen = list.concat(rm).filter((s) => s.p);
  syncUnplaced(list);
  if (seen.length && (fit || fitOnLoad)) {
    map.fitBounds(L.latLngBounds(seen.map((s) => s.p)).pad(0.15), { maxZoom: 11 });
  }
  firstRender = false;
  syncUrl();
  return list;
}

function fillSelect(sel, values, current, emptyLabel) {
  sel.innerHTML = `<option value="">${emptyLabel}</option>` +
    values.map(([v, n]) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(v)} (${n})</option>`).join('');
}

/** Un tramo cuenta en su país y en los que deduce la sincronización (cs): Catalunya → España, ríos frontera… */
const inCountry = (s, c) => s.c === c || (s.cs || []).includes(c);
function countCountries(list) {
  const m = new Map();
  for (const s of list) for (const c of s.cs || (s.c ? [s.c] : [])) m.set(c, (m.get(c) || 0) + 1);
  return [...m].sort((a, b) => a[0].localeCompare(b[0], 'es'));
}

function countBy(list, key) {
  const m = new Map();
  for (const s of list) if (s[key]) m.set(s[key], (m.get(s[key]) || 0) + 1);
  return [...m].sort((a, b) => a[0].localeCompare(b[0], 'es'));
}

/** Regiones por niveles. Un tramo cuenta en su comunidad, en su provincia y en sus zonas; el total del mapa lo cuenta una vez. */
function fillZones(list) {
  const m = new Map();
  for (const s of list) for (const z of zonesOf(s)) m.set(z, (m.get(z) || 0) + 1);
  const all = [...m].sort((a, b) => a[0].localeCompare(b[0], 'es')), groups = state.country ? byLevel(all, ([z]) => z, state.country) : byCountry(all, ([z]) => z, state.region);
  const options = (l) => l.map(([v, n]) => `<option value="${esc(v)}"${v === state.region ? ' selected' : ''}${noTr(v)}>${esc(v)} (${n})</option>`).join('');
  $('#f-region').innerHTML = '<option value="">Todas</option>' + (groups.length > 1 ? groups.map(([t, l]) => `<optgroup label="${t}">${options(l)}</optgroup>`).join('') : options(all));
}

function refreshSelects() {
  const base = all.filter(byStatus);
  const rm = !state.ownOnly && rmAll ? rmAll.filter((s) => (!state.onlyRm || s.rm) && (!state.onlyWw || s.ww)) : [];
  fillSelect($('#f-country'), countCountries(state.onlyRm || state.onlyWw ? rm : base.concat(rm)), state.country, 'Todos');
  fillZones((state.onlyRm || state.onlyWw ? rm : base.concat(rm)).filter((s) => !state.country || inCountry(s, state.country)));
  fillSelect($('#f-basin'), countBy(base.filter((s) => !state.country || inCountry(s, state.country)), 'cu'), state.basin, 'Todas');
}

function buildChips() {
  $('#f-grades').innerHTML = GRADES.map((g) =>
    `<button type="button" class="chip" data-grade="${g.id}" title="${g.title || ''}" aria-pressed="${state.grades.has(g.id)}"><i style="background:${g.color}"></i>${g.label}</button>`).join('');
  $('#f-kinds').innerHTML = Object.entries(KINDS).map(([k, l]) =>
    `<button type="button" class="chip" data-kind="${k}" aria-pressed="${state.kinds.has(k)}">${l}</button>`).join('');
  // Solo los valores que ya tiene algún tramo: un botón que no da nada no ayuda.
  const used = new Set(all.flatMap((s) => s.tg || [])), groups = CHARACTER_KEYS.map((k) => [CHARACTER[k].label, Object.entries(CHARACTER[k].tags).filter(([id]) => used.has(id) || state.tags.has(id))]).filter(([, l]) => l.length);
  $('#f-tags').hidden = !groups.length;
  $('#f-tags').innerHTML = groups.map(([label, l]) => `<fieldset class="field"><legend>${label}</legend><div class="chips">${l.map(([id, [name, help]]) => `<button type="button" class="chip" data-tag="${id}" title="${esc(help)}" aria-pressed="${state.tags.has(id)}">${name}</button>`).join('')}</div></fieldset>`).join('');
  $('#f-flow').innerHTML = FLOW_LEVELS.map((l) =>
    `<button type="button" class="chip" data-flow="${l.id}" title="${l.title}" aria-pressed="${state.flow.has(l.id)}"><i style="background:${l.color}"></i>${l.label}</button>`).join('');
  // Qué significan los que no dicen si hay poca o mucha agua (en el móvil no se ve el «title» de los botones).
  $('#f-flow-help').innerHTML = FLOW_LEVELS.slice(5).map((l) =>
    `<li><i class="flow-dot" style="background:${l.color}"></i><span><b>${l.label}</b>: <span>${l.title}</span></span></li>`).join('');
  buildLegend();
}
/** Alto que ocupa la leyenda: los mensajes flotantes y su botón van justo encima (css/mensajes.css), tenga las filas que tenga. */
function overLegend() {
  const r = $('#legend').getBoundingClientRect(), root = document.documentElement.style;
  if (r.height) root.setProperty('--over-legend', `${Math.ceil(innerHeight - r.top) + 8}px`); else root.removeProperty('--over-legend');
}
new ResizeObserver(overLegend).observe($('#legend'));
addEventListener('resize', overLegend);
/** «Rango según»: con qué fuente se colorea la capa. El desplegable va encima, transparente y a 16 px, para que iOS no haga zoom. */
function pickHtml() {
  const now = mainPick();
  return `<label class="lg-pick"><span>según</span> <b>${SOURCES.find(([k]) => k === now)[1]}</b><i aria-hidden="true">▾</i><select id="lg-rango" aria-label="Rango según">${SOURCES.map(([k, t]) => `<option value="${k}"${k === now ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
}
document.addEventListener('rg:rango', () => {
  if (!flowReady()) return;
  const open = $('#nota-caudal-mapa')?.hidden === false, focus = document.activeElement?.id === 'lg-rango';
  buildLegend(); onLevels();
  if (open) $('#legend .fn-star')?.click();
  if (focus) $('#lg-rango')?.focus({ preventScroll: true });
});
/** Leyenda: dificultad y, con la capa de caudal activada, también los niveles de agua. */
function buildLegend() {
  const flow = map.hasLayer(flowLayer) ? `<span class="legend-flow"><span class="legend-t"><b>Caudal</b>${starButton}${pickHtml()}</span>${[...FLOW_LEVELS.filter((l) => l.id !== 'stale'), WATER].map((l) => `<span title="${l.title}"><i style="background:${l.color}"></i>${l.label}</span>`).join('')}${dashItem}</span>` : '';
  const tracks = map.hasLayer(tracksLayer);
  $('#legend').innerHTML = flow + '<span class="legend-grades">' + GRADES.map((g) => `<span><i style="background:${g.color}"></i>${g.label}</span>`).join('')
    + '<span title="Tramo de guía: aún no lo hemos bajado"><i class="nr-ring"></i>No realizado</span>' + (tracks && !flow ? dashItem : '')
    + (map.hasLayer(coursesLayer) ? `<a class="legend-sl" href="/canales-slalom/" title="Ver la lista de canales de slalom">${courseIcon}<span>Canales de slalom</span><b aria-hidden="true">›</b></a>` : '')
    + '<span class="legend-rm" title="Tramo importado de RiverMap"><i class="rm-dot"></i><img class="rm-ico" src="/img/fuentes/rivermap.png" alt=""> RiverMap</span></span>' + (flow ? `<p class="fn-note" id="nota-caudal-mapa" hidden>${noteText}</p>` : '')
    + (flow || tracks ? `<p class="fn-note" id="nota-discontinua" hidden>${dashText({ flow, tracks })}</p>` : '');
  $('#lg-rango')?.addEventListener('change', (e) => setMain(e.target.value));
  // Dos notas, una abierta como mucho: la leyenda tapa el mapa.
  const notes = [['#legend .fn-star', '#nota-caudal-mapa'], ['#legend .legend-dash', '#nota-discontinua']];
  for (const [b, n] of notes) $(b)?.addEventListener('click', () => {
    const open = $(n).hidden;
    for (const [b2, n2] of notes) if ($(b2)) { $(n2).hidden = !(open && n2 === n); $(b2).setAttribute('aria-expanded', String(!$(n2).hidden)); }
  });
}

/** Filtro por caudal: carga los niveles la primera vez; si no llegan, lo dice en el panel. */
async function applyFlowFilter() {
  if (!state.flow.size || flowReady()) return;
  const msg = $('#f-flow-msg');
  msg.hidden = false; msg.textContent = 'Consultando los caudales…';
  const ok = await ensureLevels(onLevels);
  msg.hidden = ok; if (!ok) msg.textContent = 'No se han podido cargar los caudales. Inténtalo más tarde.';
  render();
}

function bindFilters() {
  $('#btn-filters').addEventListener('click', () => toggleDrawer('filters'));
  document.querySelectorAll('[data-close]').forEach((b) =>
    b.addEventListener('click', () => (b.dataset.close === 'detail' ? closeDetail() : toggleDrawer(b.dataset.close, false))));

  $('#f-country').addEventListener('change', (e) => { state.country = e.target.value; state.region = ''; refreshSelects(); render({ fit: true }); });
  $('#f-region').addEventListener('change', (e) => { state.region = e.target.value; render({ fit: true }); });
  $('#f-basin').addEventListener('change', (e) => { state.basin = e.target.value; render({ fit: true }); });
  $('#f-rating').value = String(state.rating);
  $('#f-rating').addEventListener('change', (e) => { state.rating = Number(e.target.value); render(); });
  $('#f-blog').checked = state.blog;
  $('#f-blog').addEventListener('change', (e) => { state.blog = e.target.checked; render(); });
  $('#f-all').checked = state.all;
  $('#f-all').addEventListener('change', (e) => {
    state.all = e.target.checked;
    if (state.all && state.pending) { state.pending = false; $('#f-pending').checked = false; }
    refreshSelects(); render();
  });
  $('#f-source').addEventListener('change', (e) => setSource(e.target.value));
  syncSource();
  $('#f-done').checked = state.done;
  $('#f-done').addEventListener('change', (e) => { state.done = e.target.checked; render(); });
  $('#f-pending').checked = state.pending;
  $('#f-pending').addEventListener('change', (e) => {
    state.pending = e.target.checked;
    if (state.pending && state.all) { state.all = false; $('#f-all').checked = false; }
    refreshSelects(); render({ fit: state.pending });
  });

  $('#f-grades').addEventListener('click', (e) => {
    const b = e.target.closest('[data-grade]'); if (!b) return;
    const id = Number(b.dataset.grade);
    state.grades.has(id) ? state.grades.delete(id) : state.grades.add(id);
    b.setAttribute('aria-pressed', state.grades.has(id)); render();
  });
  $('#f-kinds').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    const k = b.dataset.kind;
    state.kinds.has(k) ? state.kinds.delete(k) : state.kinds.add(k);
    b.setAttribute('aria-pressed', state.kinds.has(k)); render();
  });
  $('#f-tags').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]'); if (!b) return;
    const k = b.dataset.tag;
    state.tags.has(k) ? state.tags.delete(k) : state.tags.add(k);
    b.setAttribute('aria-pressed', state.tags.has(k)); render();
  });
  $('#f-flow').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-flow]'); if (!b) return;
    const k = b.dataset.flow;
    state.flow.has(k) ? state.flow.delete(k) : state.flow.add(k);
    b.setAttribute('aria-pressed', state.flow.has(k)); render();
    await applyFlowFilter();
  });
  $('#btn-reset').addEventListener('click', () => {
    Object.assign(state, { q: '', country: '', region: '', basin: '', rating: 0, blog: false, all: false, pending: false, done: false, onlyRm: false, onlyWw: false, ownOnly: false });
    syncSource();
    state.grades.clear(); state.kinds.clear(); state.tags.clear(); state.flow.clear();
    $('#q').value = ''; $('#f-rating').value = '0'; $('#f-blog').checked = false; $('#f-all').checked = false; $('#f-pending').checked = false; $('#f-done').checked = false;
    buildChips(); refreshSelects(); render();
    map.setView(CONFIG.initialView.center, CONFIG.initialView.zoom);
  });
}

function toggleDrawer(id, force) {
  const el = document.getElementById(id);
  const open = force ?? el.hidden;
  el.hidden = !open;
  if (id === 'filters') $('#btn-filters').setAttribute('aria-expanded', open);
  if (id !== 'filters') return;
  if (!open) cierraCapa('filtros');
  else if (window.innerWidth < 720) {
    closeDetail();
    abreCapa('filtros', () => { el.hidden = true; $('#btn-filters').setAttribute('aria-expanded', 'false'); });
    syncUrl();
  }
}

// -------------------------------------------------------------- buscador
function bindSearch() {
  const input = $('#q'); const results = $('#results');
  input.value = state.q;
  let active = -1; let current = [];

  const show = () => {
    const q = input.value.trim();
    if (q.length < 2) { results.hidden = true; return; }
    current = (state.onlyRm || state.onlyWw ? [] : all.filter((s) => byStatus(s) && matches(s, q))).slice(0, 8);
    if (!state.ownOnly && rmAll) current = current.concat(rmAll.filter((s) => (!state.onlyRm || s.rm) && (!state.onlyWw || s.ww) && matches(s, q))).slice(0, 8);
    active = -1;
    results.innerHTML = current.length
      ? current.map((s, i) => `<li role="option" data-i="${i}"><i style="background:${colorFor(s)}"></i><span>${s.rm ? '<img class="rm-ico" src="/img/fuentes/rivermap.png" alt="RiverMap"> ' : s.ww ? '<img class="rm-ico" src="/img/fuentes/whitewater-guide.png" alt="whitewater.guide"> ' : ''}<b>${esc(s.r)}</b> · ${esc(s.s)}${s.hz ? ' <span title="Rápidos y peligros">⚠️</span>' : ''}<small>${esc([s.rg, s.c].filter(Boolean).join(', '))}${s.g ? ` · ${esc(s.g)}` : ''}</small></span></li>`).join('')
      : '<li class="empty">Sin resultados</li>';
    results.hidden = false;
  };
  const pick = (i) => { const s = current[i]; if (!s) return; results.hidden = true;
    if (s.rm && !s.f) { openPoint(s); return; }
    select(s.id, { fly: true }); };

  let t;
  input.addEventListener('input', () => {
    show();
    clearTimeout(t);
    t = setTimeout(() => { state.q = input.value.trim(); render(); }, 250);
  });
  input.addEventListener('focus', show);
  input.addEventListener('keydown', (e) => {
    const items = results.querySelectorAll('[data-i]');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((li, i) => li.classList.toggle('active', i === active));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0) pick(active);
      else { results.hidden = true; state.q = input.value.trim(); render({ fit: true }); }
    } else if (e.key === 'Escape') results.hidden = true;
  });
  results.addEventListener('mousedown', (e) => { const li = e.target.closest('[data-i]'); if (li) { e.preventDefault(); pick(Number(li.dataset.i)); } });
  document.addEventListener('click', (e) => { if (!e.target.closest('.searchbox')) results.hidden = true; });
}

// ----------------------------------------------------------------- ficha
/** Fotos del tramo para el visor. Hoy solo la destacada; preparado para d.gallery = [{src, alt, caption}]. */
const galleryItems = tramoPhotos;

const ytId = (u) => (String(u).match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || [])[1];
/** Lista de vídeos del tramo (columnas Vídeos, Vídeos 2, Vídeos 3, Vídeos más y videoUrl). */
const videosHtml = (list) => (list?.length ? `<ul class="videos">${list.map((v) => {
  const id = ytId(v.url);
  return `<li><a href="${esc(v.url)}" target="_blank" rel="noopener">${id ? `<img src="https://i.ytimg.com/vi/${id}/mqdefault.jpg" alt="" loading="lazy">` : '<span class="v-ico">🎬</span>'}<span>${esc(v.title || 'Vídeo')}</span></a></li>`;
}).join('')}</ul>` : '');
const SRC_ICON = {"blog": "packrafting-cat", "photos": "google-photos", "photos2": "google-photos", "whitewaterGuidebook": "whitewater-guidebook", "bhWhiteWater": "bh-white-water", "mayanWhitewater": "mayan-whitewater", "bhWhiteWaterGpx": "bh-white-water", "rivermap": "rivermap", "wwGuide": "whitewater-guide", "riverApp": "riverapp", "eauxVives": "eaux-vives", "eauxVivesSection": "eaux-vives", "kayakingSpain": "kayaking-spain", "kayakingSpainPdf": "kayaking-spain", "wikiloc": "wikiloc", "trailCode": "trailcode", "myMaps": "google-my-maps", "video": "youtube"};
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
  ['bhWhiteWaterGpx', 'GPX original · BH White Water'],
  ['kayakingSpain', 'River Guru · Kayaking Spain'],
  ['kayakingSpainPdf', 'Guía Kayaking Spain (PDF)'],
  ['topoDirk', 'Topo Dirk©'],
  ['myMaps', 'Google My Maps'],
  ['video', 'Vídeo'],
  ['photos', 'Fotos'],
  ['photos2', 'Más fotos'],
];
const KIND_LABEL = { river: 'Río', lake: 'Lago / embalse', sea: 'Mar' };

const gmapsPoint = (p) => `https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}`;
const gmapsRoute = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p[0]},${p[1]}`;
const ICON = {
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v2H7.4l4.3 4.3-1.4 1.4L6 7.4V10H4zm16 0v6h-2V7.4l-4.3 4.3-1.4-1.4L16.6 6H14V4zM4 20v-6h2v2.6l4.3-4.3 1.4 1.4L7.4 18H10v2zm16 0h-6v-2h2.6l-4.3-4.3 1.4-1.4 4.3 4.3V14h2z"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16a3 3 0 00-2.4 1.2l-6.8-3.4a3 3 0 000-1.6l6.8-3.4A3 3 0 1015 7c0 .3 0 .5.1.8L8.3 11.2a3 3 0 100 3.6l6.8 3.4A3 3 0 1018 16z"/></svg>',
  link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.6 13.4a1 1 0 010-1.4l3.5-3.5a1 1 0 111.4 1.4L12 13.4a1 1 0 01-1.4 0zM7 17a3 3 0 010-4.2l2-2 1.4 1.4-2 2a1 1 0 001.4 1.4l2-2 1.4 1.4-2 2A3 3 0 017 17zm10-10a3 3 0 010 4.2l-2 2-1.4-1.4 2-2a1 1 0 00-1.4-1.4l-2 2-1.4-1.4 2-2A3 3 0 0117 7z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3zm2 2v.5l7 4.5 7-4.5V7zm14 2.9l-7 4.5-7-4.5V17h14z"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 017 7c0 5-7 13-7 13S5 14 5 9a7 7 0 017-7zm0 4a3 3 0 100 6 3 3 0 000-6z"/></svg>',
  route: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l9 9-9 9-9-9zm1 6v3H9v4h2v-2h2v3l4-4z"/></svg>',
};

function pointLinks(p) {
  return `<span class="pt-links"><a href="${gmapsPoint(p)}" target="_blank" rel="noopener" class="mini">${ICON.pin}Ver en Google Maps</a><a href="${gmapsRoute(p)}" target="_blank" rel="noopener" class="mini">${ICON.route}Cómo llegar</a></span>`;
}

/** Los tramos de RiverMap no tienen página corta /t/: se comparte su ficha completa. */
const shareUrl = (d) => (d.rivermap && d.page ? location.origin + d.page : CONFIG.shareUrl(d.id));
function shareHtml(d) {
  const url = shareUrl(d);
  const text = `${d.river} · ${d.section} — The River Guide by Packrafting.cat`;
  const u = encodeURIComponent(url), t = encodeURIComponent(text);
  const nets = [
    ['WhatsApp', `https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`, 'wa'],
    ['Telegram', `https://t.me/share/url?url=${u}&text=${t}`, 'tg'],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`, 'fb'],
    ['X', `https://x.com/intent/post?url=${u}&text=${t}`, 'x'],
  ];
  return `<section class="block share-block"><h3>Compartir este tramo</h3>
    <div class="share-row">
      ${nets.map(([n, href, c]) => `<a class="sh sh-${c}" href="${href}" target="_blank" rel="noopener">${n}</a>`).join('')}
      <a class="sh" href="mailto:?subject=${t}&body=${encodeURIComponent(text + '\n' + url)}">${ICON.mail}Email</a>
      <button class="sh" type="button" data-copy="${esc(url)}">${ICON.link}<span>Copiar enlace</span></button>
      ${navigator.share ? `<button class="sh sh-native" type="button" data-native>${ICON.share}Más (Instagram…)</button>` : ''}
    </div></section>`;
}

/** La ficha mide 400 px de ancho: no hace falta la foto de 1.600 (el visor sí la abre entera). */
const heroSrc = (u) => u.replace(/=w1600-h1600(?=[^/]*$)/, '=w1000-h1000');
/** Las zonas de un tramo, con su página o, si no tiene, con el mapa filtrado por ella. */
function zoneLinks(d) {
  const cs = countryList(d.country, d.countries), at = new Map(placesOf(d).map(([c, z]) => [z, c]).reverse());
  return zoneTrail(d, cs).map((l) => l.filter((z) => !regionIsCountry(z, cs)).map((z) => {
    const c = at.get(z) || d.country || '', page = filterPlace(all, c, z);
    return page?.name === z ? `<a href="${page.href}" title="Página con todos los tramos de ${esc(z)}"${noTr(z)}>${esc(z)}</a>` : `<a href="${esc(placeMapHref(c, z))}"${noTr(z)}>${esc(z)}</a>`;
  }).join(', ')).filter(Boolean).join(' · ');
}

function detailHtml(d) {
  // Lo que decide si interesa el tramo, en una línea bajo el título: dificultad, distancia y duración.
  const key = [
    d.grade && ['Dificultad', gradeHtml(d, d.engagement ? engagementHtml(d.engagement, d.links, (location.pathname.match(/^\/(en|ca|fr|it|pl)\//) || [])[1] || '') : '')],
    d.split ? ['Distancia', splitHtml(d.split, fmtDist)] : d.km && ['Distancia', fmtDist(d.km)],
    (d.duration || d.durationEst) && ['Duración', durationHtml(d)],
  ].filter(Boolean);
  const star = (n) => `<span class="stars">${stars(n)}</span>`;
  const rates = [d.rating && ['General', star(d.rating)], d.ratingWW && ['Aguas bravas', star(d.ratingWW)], d.ratingScenery && ['Paisaje', star(d.ratingScenery)]].filter(Boolean);
  const facts = [
    ...characterFacts(d),
    d.transport && ['Transporte', transportHtml(d.transport)],
    shuttleHtml(d) && ['Logística', shuttleHtml(d, fmtDist)],
    d.packrafts?.length && [d.packrafts.length > 1 ? 'Packrafts' : 'Packraft', boatsHtml(d.packrafts)],
    d.topo && ['Topo Dirk©', topoHtml(d.topo, d)],
    d.slalom && ['Track', '<span class="loop-badge" title="Campo de slalom: se rema en circuito, con embarque y desembarque en el mismo sitio. La distancia y la duración son orientativas.">🏁 Campo de slalom</span>'],
    !d.slalom && d.track?.loop && ['Track', loopBadge(d) + loopToggleHtml(d.split)],
    rates.length && ['Valoración', rates.map(([k, v]) => `<span class="fact-rate"><span>${k}</span> ${v}</span>`).join('')],
    trackFact(d, fmtDist),
    (d.basin || d.basinChain) && ['Cuenca', basinHtml(d.basin, d.basinChain)],
  ].filter(Boolean);
  const f = d.flow;
  const live = hasLiveFlow(d);
  // Plegado: el valor de ahora y el rango ya salen arriba (data-flow-status). Se carga al abrirlo.
  const flow = f && (f.min || f.good || f.max || f.gauge || live) ? `
    <details class="block flow-more"${d.kind === 'river' ? '' : ' open'}><summary><h3>Caudal</h3> <span class="cd-link">${f.stations?.length ? 'Ver gráfico y medidor' : 'Ver rango y medidor'}</span></summary>
      ${(f.min || f.good || f.max) && !rangeInBlock(f) ? `<div class="flow flow-line">${f.min ? `<span><small>Mín.</small> ${esc(f.min)}</span>` : ''}${f.good ? `<span class="good"><small>Óptimo</small> ${esc(f.good)}</span>` : ''}${f.max ? `<span><small>Máx.</small> ${esc(f.max)}</span>` : ''}${f.units ? `<em>${esc(f.units)}</em>` : ''}</div><p class="note">${f.references?.length ? `Rangos del medidor ${d.rivermap ? "que usa RiverMap" : "propio"}${f.gauge ? " (" + esc(f.gauge) + ")" : ""}; no aplicables a ${d.rivermap ? "la estación oficial de esta ficha" : "las estaciones orientativas"}.` : (d.rivermap ? "Rango orientativo de RiverMap." : d.dataSource === "whitewater-guide" ? "Rango orientativo de whitewater.guide." : d.dataSource === "sup-embalses-rios" ? "Rango orientativo del libro «Rutas SUP en embalses y ríos»." : d.dataSource === "al-sur-del-pirineo" ? "Rango orientativo del libro «Al sur del Pirineo»." : "Rango orientativo de Packrafting.cat.")}</p>` : ''}
      ${live ? '<div data-flow-live></div>' : f.gauge ? `<p>Medidor: ${f.gaugeUrl ? `<a href="${esc(f.gaugeUrl)}" target="_blank" rel="noopener">${esc(f.gauge)} ↗</a>` : esc(f.gauge)}</p>` : ''}
    </details>` : '';
  const draft = d.blogState === 'draft';
  // El artículo ya está arriba («Blog»): aquí no se repite.
  const links = LINKS.filter(([k]) => k !== 'blog' && d.links?.[k] && !(k === 'video' && d.videos?.length)).map(([k, label, cls]) =>
    `<a class="btn ${cls || ''}" href="${esc(d.links[k])}" target="_blank" rel="noopener">${srcIcon(k)}${label}</a>`).join('');
  const draftNote = draft && d.links?.blog ? '<p class="draft-note">⚠️ El artículo de este tramo todavía es un borrador: puede estar incompleto o cambiar.</p>' : '';

  return `
    ${realImage(d.image) ? `<button type="button" class="hero-wrap" data-gallery title="Ver la foto en grande" style="--hero-bg:url('${esc(heroSrc(d.image))}')"><img class="hero" src="${esc(heroSrc(d.image))}" alt="${esc(d.imageAlt || `${d.river} – ${d.section}`)}" fetchpriority="high" referrerpolicy="no-referrer" data-hero-img><span class="hero-zoom" aria-hidden="true">⤢</span></button>` : heroPlaceholder()}
    <div class="detail-pad">
      <p class="crumbs">${[
        countryList(d.country, d.countries).map((c) => (filterPlace(paged(), c) ? `<a href="${placePath(c)}" title="Página con todos los tramos de ${esc(c)}">${esc(c)}</a>` : `<a href="${esc(placeMapHref(c))}">${esc(c)}</a>`)).join(' · '),
        zoneLinks(d),
        d.area && (areaRiver(d.area)
          ? `<a href="/rios/${areaRiver(d.area)}/" title="Río ${esc(d.area)}: todos sus tramos">${esc(d.area)}</a>`
          : `<a href="/?${new URLSearchParams({ q: d.area })}" data-crumb="area" title="Buscar «${esc(d.area)}»">${esc(d.area)}</a>`),
      ].filter(Boolean).join(' › ')}</p>
      <h2>${esc(d.river)}${d.kind ? ` <small class="route-kind">${esc((KIND_LABEL[d.kind] || 'Otro') + (d.craft === 'packraft-at' ? ' · aguas tranquilas' : ''))}</small>` : ''}</h2>
      <p class="subtitle">${esc(d.section)}</p>
      ${key.length ? `<dl class="keyline">${key.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
      ${d.kind === 'river' ? '<div data-flow-status></div>' : ''}
      ${hazardBox(d, { compact: true })}
      ${d.page || d.gallery?.length || d.links?.blog ? `<p class="to-page-row">${d.page ? `<a class="btn primary to-page" href="${esc(d.page)}">${ICON.expand}Ficha completa</a>` : ''}${d.links?.blog ? ` <a class="btn blog-top${draft ? ' draft' : ''}" href="${esc(d.links.blog)}" target="_blank" rel="noopener" title="${draft ? 'Artículo en construcción' : 'Artículo en el blog'}">📖 Blog</a>` : ''}${d.gallery?.length && !SET.hide.galeria ? ` <button type="button" class="btn gallery-btn" data-mosaic>▦ Galería (${tramoPhotos(d).length})</button>` : ''}</p>` : ''}
      ${communityBar(d, { compact: true })}
      ${d.verified ? '' : '<p class="warn">Tramo pendiente de revisar por Packrafting.cat: datos orientativos.</p>'}
      ${riverMapNote(d)}${wwNote(d)}
      ${d.done === false ? '<p class="warn nr-warn">🧭 <b>Tramo de guía, aún no lo hemos bajado.</b> Datos de otras fuentes, sin comprobar en el río.</p>' : ''}
      ${d.variants?.length ? `<p class="variants-note">↔ ${d.variants.length} ${d.variants.length === 1 ? 'variante' : 'variantes'} con otros embarques o desembarques: ${d.variants.slice(0, 3).map((v) => esc(v.name)).join(' · ')}${d.variants.length > 3 ? '…' : ''}${d.page ? ` · <a href="${esc(d.page)}#variantes">ver variantes, GPX y perfiles →</a>` : ''}</p>` : ''}
      <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <section class="block"><h3>Embarque y desembarque</h3>
        <p><b>Inicio:</b> ${esc(d.putIn || (d.start ? '' : '—'))} ${d.start ? pointLinks(d.start) : ''}</p>
        <p><b>Fin:</b> ${esc(d.takeOut || (d.end ? '' : '—'))} ${d.end ? pointLinks(d.end) : ''}</p>
        ${d.start ? '' : `<p class="note">Aún no sabemos dónde empieza este tramo, así que no sale en el mapa. <a href="/editar/?t=${encodeURIComponent(d.id)}">¿Lo conoces? Añade la ubicación</a></p>`}
        ${d.track ? `<p class="note">${d.track.source === 'gpx' ? 'La línea azul del mapa es el track GPS grabado durante el descenso.' : 'La línea azul del mapa sigue el cauce según OpenStreetMap; es orientativa.'}</p>` : ''}
      </section>
      ${d.description ? `<section class="block"><h3>Descripción</h3><p>${esc(d.description)}</p></section>` : ''}
      ${hazardInfo(d)?.level === 'info' || d.points?.length ? `<section class="block"><h3>Rápidos y puntos de interés${keyPoints(d.points).length ? ` <small>${keyPoints(d.points).length}</small>` : ''}</h3>${hazardInfo(d)?.level === 'info' ? `<p>${esc(d.highlights)}</p>` : ''}${pointsListHtml(d.points, { more: d.page ? `<a href="${esc(d.page)}#puntos">Ver los ${d.points?.length} puntos con su PK →</a>` : '' })}</section>` : ''}
      ${extraHtml(d)}
      ${flow}
      <section class="block card-descents" data-card-descents><div class="cd-top"><h3>Descensos <small></small></h3><button type="button" class="cd-link" data-add-descent>+ Añadir un descenso</button></div>
        <div class="note" data-descents-msg>${filasWait()}</div>
        <ul class="tr-descents" data-descents hidden></ul>
      </section>
      ${d.chronicles?.length ? `<section class="block"><h3>Crónicas de compañeros</h3>${chroniclesHtml(d.chronicles, { max: 2 })}</section>` : ''}
      ${d.videos?.length ? `<section class="block"><h3>Vídeos (${d.videos.length})</h3>${videosHtml(d.videos)}</section>` : ''}
      ${links || draftNote ? `<section class="block"><h3>Más en otras webs</h3>${links ? `<div class="links">${links}</div>` : ''}${draftNote}</section>` : ''}
      ${SET.hide.comunidad ? '' : communityBlock(d)}
      ${SET.hide.apoyo ? '' : supportBlock()}
      ${d.spotify ? `<section class="block"><h3>🎵 Banda sonora</h3>${spotifyHtml(d.spotify)}</section>` : ''}
      ${d.books?.length ? `<section class="block biblio-block"><h3>Bibliografía <small>${d.books.length}</small></h3>${booksSectionHtml(d.books)}</section>` : ''}
      ${d.page || d.author || d.reviewed ? `<p class="source">${d.page ? `<a href="${esc(d.page)}#creditos">Fuentes y créditos de este tramo →</a>` : ''}${d.page && (d.author || d.reviewed) ? '<br>' : ''}${d.author ? `<span>Ruta aportada por</span> ${authorHtml(d.author)}` : ''}${d.author && d.reviewed ? ' · ' : ''}${d.reviewed ? `<span>Revisado por</span> ${reviewedHtml(d.reviewed)}` : ''}</p>` : ''}
      ${d.source?.row && !d.rivermap ? `<p class="source">Origen de los datos: hoja de rutas de Packrafting.cat, pestaña «${esc(d.source.sheet)}», fila ${d.source.row}. <a href="https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228&amp;range=A${d.source.row}" target="_blank" rel="noopener">Abrir fila</a> (solo editores)</p>` : ''}
      ${d.rivermap ? '<p class="disclaimer">Datos de RiverMap, que Packrafting.cat no ha comprobado en el río. Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>' : d.dataSource === 'whitewater-guide' ? '<p class="disclaimer">Datos de whitewater.guide, que Packrafting.cat no ha comprobado en el río. Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>' : '<p class="disclaimer">Información basada en la experiencia de los socios de Packrafting.cat. Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>'}
      ${shareHtml(d)}
    </div>`;
}

/**
 * Lleva el mapa a `bounds` dejando libre la zona que ocupa la ficha (derecha en escritorio, abajo en móvil).
 * Sin `animate` va directo: el vuelo desde la vista general descarga los mapas de todos los zooms intermedios.
 */
function frame(bounds, { animate = true, ...o }) {
  const mobile = window.innerWidth < 720;
  const pad = mobile ? { paddingTopLeft: [20, 80], paddingBottomRight: [20, window.innerHeight * 0.55] }
                     : { paddingTopLeft: [40, 80], paddingBottomRight: [440, 40] };
  if (animate) map.flyToBounds(bounds, { ...pad, ...o }); else map.fitBounds(bounds, { ...pad, ...o, animate: false });
}
const frameTramo = (s, animate) => frame(L.latLngBounds(s.e ? [s.p, s.e] : [s.p, s.p]), { maxZoom: s.e ? 13 : 12, duration: 0.8, animate });

async function select(id, { fly = true, first = false } = {}) {
  const s = findTramo(id);
  if (!s) return;
  if (window.innerWidth < 720) toggleDrawer('filters', false);
  // «Atrás» cierra la ficha y deja el mapa. Un enlace que ya trae la ficha no añade nada: ahí «atrás» sale, como siempre.
  if (!first || history.state?.rgCapa) abreCapa('ficha', hideDetail);
  state.selected = id; syncUrl();
  selectionLayer.clearLayers();
  if (s.p) L.circleMarker(s.p, { radius: 13, color: '#ffd400', weight: 3, fill: false }).addTo(selectionLayer);
  if (s.e) {
    L.polyline([s.p, s.e], { color: '#ffd400', weight: 4, opacity: 0.9, dashArray: '10 8' })
      .bindTooltip('Línea recta de embarque a desembarque (no es el recorrido)', { sticky: true }).addTo(selectionLayer);
    if (!s.tr) flowArrows(L, [s.p, s.e], { color: '#b38f00', count: 1 }).addTo(selectionLayer);
    L.circleMarker(s.e, { radius: 6, color: '#fff', weight: 2, fillColor: '#c0392b', fillOpacity: 1 })
      .bindTooltip('Fin del tramo').addTo(selectionLayer);
  }
  const panel = $('#detail'); const body = $('#detail-body');
  panel.hidden = false;
  document.body.classList.add('detail-open');
  if (fly && s.p) frameTramo(s, !first);
  // Mientras llega la ficha, lo que el mapa ya sabe del tramo y la silueta del resto.
  body.innerHTML = fichaWait(`<p class="crumbs">${esc([mainCountry(s.c, s.cs) || s.c, s.rg].filter(Boolean).join(' › '))}</p>
    <h2>${esc(s.r)}</h2><p class="subtitle">${esc(s.s)}</p>
    <dl class="keyline">${s.at || s.g ? `<div><dd><span class="grade ${gradeClass(s)}">${esc(s.at ? 'AT · aguas tranquilas' : s.g)}</span></dd></div>` : ''}${s.k ? `<div><dd>${fmtDist(s.k)}</dd></div>` : ''}</dl>`, s.b > 0); // con artículo en el blog, casi siempre hay foto
  $('#detail-name').innerHTML = `${esc(s.r)} <span>· ${esc(s.s)}</span>`;
  panel.scrollTop = 0;
  try {
    const d = await loadSection(id);
    if (state.selected !== id) return;
    if (rmLinks[id] && !d.links?.rivermap) d.links = { ...d.links, rivermap: riverMapUrl(rmLinks[id]) };
    else if (d.links?.rivermap) d.links = { ...d.links, rivermap: riverMapLink(d.links.rivermap) };
    body.innerHTML = detailHtml(d);
    $('#detail-name').innerHTML = `${esc(d.river)} <span>· ${esc(d.section)}</span>`;
    // 52 · Rápidos, peligros y otros puntos en el mapa (solo los situados).
    for (const p of (d.points || []).filter((x) => x.lat != null && /hazard|rapid|weir|portage/.test(x.type))) {
      const [ico, lab] = POINT_TYPE[p.type] || POINT_TYPE.info;
      L.marker([p.lat, p.lon], { icon: L.divIcon({ className: `pt-marker pt-${p.type}`, html: ico, iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: false })
        .bindTooltip(`${p.pk != null ? `PK ${String(Math.round(p.pk * 10) / 10).replace('.', ',')} · ` : ''}${esc(p.name || lab)}${p.grade ? ` (${esc(p.grade)})` : ''}`).addTo(selectionLayer);
    }
    // Si la foto no carga, se cambia por el logo de relleno (y deja de abrir el visor).
    body.querySelector('[data-hero-img]')?.addEventListener('error', (ev) => { ev.target.closest('.hero-wrap')?.replaceWith(Object.assign(document.createElement('div'), { innerHTML: heroPlaceholder() }).firstElementChild); }, { once: true });
    body.querySelector('[data-gallery]')?.addEventListener('click', () => openGallery(galleryItems(d), 0, { albums: d.albums || [] }));
    bindCommunity(body, d);
    import('./quedadas-aviso.js?v=1').then((m) => m.sectionMeet(body, d)).catch(() => {});
    import('./descensos.js?v=8').then((m) => m.mountCardDescents(body, d)).catch(() => {});
    const more = body.querySelector('.flow-more'), openFlow = () => { if (more.open) { more.removeEventListener('toggle', openFlow); mountFlow(more.querySelector('[data-flow-live]'), d); } };
    if (more) { more.addEventListener('toggle', openFlow); openFlow(); }
    mountFlowStatus(body.querySelector('[data-flow-status]'), d, 'map');
    // Migas de pan: el país y la región llevan a su página; la zona no tiene, así que se busca en el mapa sin recargar.
    body.querySelector('[data-crumb="area"]')?.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      state.country = d.country || '';
      state.region = d.region || '';
      state.q = d.area;
      $('#q').value = state.q;
      closeDetail();
      refreshSelects();
      render({ fit: true });
    });
    body.querySelector('[data-mosaic]')?.addEventListener('click', () => openGallery(galleryItems(d), 0, { mosaic: true, albums: d.albums || [] }));
    body.querySelector('[data-copy]')?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(b.dataset.copy); } catch { prompt('Copia este enlace:', b.dataset.copy); }
      b.querySelector('span').textContent = 'Enlace copiado ✓';
    });
    body.querySelector('[data-native]')?.addEventListener('click', () => {
      navigator.share({ title: `${d.river} · ${d.section}`, text: 'The River Guide by Packrafting.cat', url: shareUrl(d) }).catch(() => {});
    });
    selTrack = null;
    if (s.tr) drawTrack(s, fly, false, !first);
    // Ruta circular: el mapa muestra solo el río; el botón añade (o quita) la vuelta fuera del agua.
    body.querySelector('[data-loop-full]')?.addEventListener('click', (e) => {
      const b = e.currentTarget;
      const full = b.getAttribute('aria-pressed') !== 'true';
      setLoopToggle(b, d.split, full);
      drawTrack(s, true, full);
    });
    panel.scrollTop = 0;
    document.title = `${d.river} · ${d.section} · The River Guide`;
    hit(id, 'mapa');
  } catch (err) {
    body.innerHTML = `<p class="loading">No se pudo cargar la ficha (${esc(err.message)}).</p>`;
  }
}

/**
 * Dibuja el trayecto por el cauce (si la sincronización lo ha calculado). En las rutas circulares, por
 * defecto solo el río; `full` añade la aproximación y la vuelta fuera del agua.
 */
let selTrack = null;
async function drawTrack(s, fly, full = false, animate = true) {
  const t = await loadTrack(s.id);
  if (!t || state.selected !== s.id) return;
  const d = await loadSection(s.id).catch(() => null);
  if (state.selected !== s.id) return;
  if (selTrack) selectionLayer.removeLayer(selTrack);
  selTrack = L.layerGroup().addTo(selectionLayer);
  const { line, landHidden } = drawTrackParts(L, selTrack, t, d?.split || null, { full });
  const whole = landHidden ? line : L.polyline(t.coords);
  if (fly) frame(whole.getBounds(), { maxZoom: 14, duration: 0.6, animate });
}

/** Con entrada propia en el historial, la dirección se arregla al llegar a la de antes (rg:atras). */
function closeDetail() { hideDetail(); if (!cierraCapa('ficha')) syncUrl(); }
function hideDetail() {
  $('#detail').hidden = true;
  document.body.classList.remove('detail-open');
  selectionLayer.clearLayers();
  state.selected = '';
  document.title = 'Mapa · The River Guide by Packrafting.cat';
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#detail').hidden) closeDetail(); });
$('#detail').addEventListener('scroll', (e) => e.target.classList.toggle('is-scrolled', e.target.scrollTop > 150), { passive: true });
// «Adelante» vuelve a abrir la ficha; al volver atrás, la dirección recupera los filtros de ahora.
document.addEventListener('rg:adelante', () => {
  const id = new URLSearchParams(location.search).get('t');
  if (id && $('#detail').hidden) select(id);
});
document.addEventListener('rg:atras', () => { if (all.length) syncUrl(); });
// La visita virtual abre una ficha de ejemplo y la cierra al seguir, sin dejar entrada en el historial.
let visit = null; // { view, open }: la vista de antes y la ficha que se está abriendo
const endVisit = ({ view }) => { if (!$('#detail').hidden) { hideDetail(); syncUrl(); } map.stop(); map.setView(...view, { animate: false }); };
document.addEventListener('rg:visita', (e) => {
  if (e.detail) { visit = { view: visit?.view || [map.getCenter(), map.getZoom()], open: select(e.detail, { fly: true, first: true }) }; return; }
  if (!visit) return;
  const was = visit; visit = null; endVisit(was);
  // Si se pasa deprisa, la ficha acaba de abrirse después: se vuelve a dejar el mapa como estaba.
  Promise.resolve(was.open).catch(() => {}).then(() => { if (!visit) endVisit(was); });
});

// ------------------------------------------------------------------ init
/** Vista inicial según los ajustes (si el enlace no pide un tramo, filtros o una expedición). */
function initialView() {
  if (state.selected || urlHasFilters || params.has('t')) return;
  if (SET.view === 'last') {
    try { const v = JSON.parse(localStorage.getItem('rg-view')); if (v?.c) map.setView([v.c.lat, v.c.lng], v.z); } catch { /* nada */ }
  } else if (SET.view === 'location') {
    map.locate({ setView: true, maxZoom: 9 });
  } else if (SET.view === 'place' && SET.place.pais) {
    const pts = all.filter((x) => inCountry(x, SET.place.pais) && (!SET.place.region || inZone(x, currentZone(SET.place.region, SET.place.pais)))).map((x) => x.p).filter(Boolean);
    if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 11 });
  }
}

const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
(async function init() {
  try {
    all = await loadIndex();
    allLoaded();
  } catch (e) {
    $('#count').textContent = 'Error cargando datos';
    console.error(e);
    return;
  }
  // Un enlace a un tramo enseña primero su ficha y su sitio en el mapa; los demás tramos y trazados, justo después.
  if (/^(rm-\d+|ww-[0-9a-f-]{36})$/.test(state.selected)) await ensureRiverMap();
  const linked = state.selected && findTramo(state.selected);
  if (linked) {
    await Promise.race([select(linked.id, { fly: true, first: true }), wait(3000)]);
    await Promise.race([new Promise((ok) => { requestAnimationFrame(() => setTimeout(ok)); }), wait(200)]); // que se pinte (en una pestaña de fondo no hay fotogramas)
  }
  for (const s of all) if (s.p) markers.set(s.id, markerFor(s));
  if (state.exp) {
    const exps = await fetch('/data/expediciones.json').then((r) => r.json()).catch(() => []);
    const e = exps.flatMap((x) => [x, ...(x.parts || [])]).find((x) => x.id === state.exp);
    if (e) {
      expIds = new Set(e.sections.map((x) => x.id));
      const bar = document.createElement('div');
      bar.className = 'exp-banner';
      bar.innerHTML = `<span>Expedición: <b>${esc(e.name)}</b> · ${expIds.size} tramos</span> <a href="/expediciones/${encodeURIComponent(e.id)}/">Ver ficha</a> <button type="button" class="btn-link">Quitar</button>`;
      bar.querySelector('button').onclick = () => { expIds = null; state.exp = ''; bar.remove(); render({ fit: true }); };
      document.body.appendChild(bar);
      firstRender = true;
    } else state.exp = '';
  }
  if (SET.slalom) map.addLayer(coursesLayer);
  if (layersOn.has('puntos')) map.addLayer(pointsLayer);
  // Los de RiverMap llegan después y se añaden solos: no retrasan el mapa. Si solo se piden ellos, se esperan.
  if (state.onlyRm || state.onlyWw) await ensureRiverMap();
  showWwPoints();
  map.addLayer(riverMapLayer);
  if (!state.ownOnly) ensureRiverMap().then(() => { syncSource(); refreshSelects(); render(); });
  if (layersOn.has('guias')) { map.addLayer(guidesLayer); loadExternal('guias'); }
  if (layersOn.has('canada')) { map.addLayer(canadaLayer); loadExternal('canada'); }
  if (layersOn.has('estaciones')) { map.addLayer(stationsLayer); loadExternal('estaciones'); }
  if (layersOn.has('trazados')) map.addLayer(tracksLayer);
  if (layersOn.has('vueltas')) map.addLayer(returnsLayer);
  if (layersOn.has('caudales')) { map.addLayer(flowLayer); showFlowLayer(); }
  layersReady = true;
  wished.splice(0).forEach(applyWish);
  if (layersOn.has('trazados') || layersOn.has('vueltas')) ensureTracksData().then(() => paint());
  buildChips();
  refreshSelects();
  bindFilters();
  bindSearch();
  render();
  applyFlowFilter();
  initialView();
  import('./quedadas-aviso.js?v=1').then((m) => m.mapMeet($('#place-link'))).catch(() => {});
  map.on('moveend', () => { try { localStorage.setItem('rg-view', JSON.stringify({ c: map.getCenter(), z: map.getZoom() })); } catch { /* nada */ } });
  if (state.selected && !linked) {
    // Ficha unida a otra (descenso repetido del mismo tramo): se abre la que queda.
    const rep = await fetch('/data/repetidos.json').then((r) => r.json()).catch(() => ({}));
    if (rep[state.selected]) state.selected = rep[state.selected];
  }
  if (state.selected) {
    const s = findTramo(state.selected);
    if (s && !s.rm && !s.ww && !s.ok && !state.pending) { state.all = true; $('#f-all').checked = true; render(); }
    if (!linked) select(state.selected, { fly: true, first: true });
  }
})();
