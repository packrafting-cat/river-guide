// Mapas de fondo de la guía: cuatro principales y, en el desplegable del mapa general, los oficiales de cada país.
const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const wmts = (url, layer, set, style, format) => `${url}?service=WMTS&request=GetTile&version=1.0.0&layer=${layer}&style=${style}&format=${format}&tilematrixset=${set}&tilematrix={z}&tilerow={y}&tilecol={x}`;
const ES = [[27.4, -18.4], [44, 4.6]], FR = [[41.2, -5.3], [51.3, 9.8]], CH = [[45.7, 5.8], [47.9, 10.6]], AT = [[46.3, 9.4], [49.1, 17.3]];
const link = (href, text) => `&copy; <a href="${href}">${text}</a>`;

/** id → [nombre, dirección, zoom máximo, atribución, límites]. Con límites, fuera del país se ve debajo el topográfico de Esri. */
const MAPS = {
  topo: ['Topográfico', 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', 17, '&copy; OpenStreetMap, SRTM | <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)'],
  esri: ['Topográfico claro (Esri)', `${ESRI}World_Topo_Map/MapServer/tile/{z}/{y}/{x}`, 19, 'Mapa &copy; Esri, HERE, Garmin, FAO, NOAA, USGS y colaboradores'],
  osm: ['Callejero (OSM)', 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', 19, OSM],
  sat: ['Satélite', `${ESRI}World_Imagery/MapServer/tile/{z}/{y}/{x}`, 19, 'Imágenes &copy; Esri'],
  gris: ['Gris claro (Esri)', `${ESRI}Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, 19, 'Mapa &copy; Esri, HERE, Garmin y colaboradores'],
  icgc: ['Cataluña · ICGC', 'https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/topografic/MON3857NW/{z}/{x}/{y}.png', 19, link('https://www.icgc.cat/', 'Institut Cartogràfic i Geològic de Catalunya (CC BY 4.0)'), [[40.5, 0.1], [42.9, 3.4]]],
  'ign-es': ['España · IGN', wmts('https://www.ign.es/wmts/mapa-raster', 'MTN', 'GoogleMapsCompatible', 'default', 'image/jpeg'), 18, link('https://www.ign.es/', 'Instituto Geográfico Nacional (CC BY 4.0)'), ES],
  'foto-es': ['España · foto aérea', wmts('https://www.ign.es/wmts/pnoa-ma', 'OI.OrthoimageCoverage', 'GoogleMapsCompatible', 'default', 'image/jpeg'), 19, link('https://pnoa.ign.es/', 'PNOA, Instituto Geográfico Nacional (CC BY 4.0)'), ES],
  'ign-fr': ['Francia · IGN', wmts('https://data.geopf.fr/wmts', 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'PM', 'normal', 'image/png'), 19, link('https://www.ign.fr/', 'IGN-F/Géoportail'), FR],
  'foto-fr': ['Francia · foto aérea', wmts('https://data.geopf.fr/wmts', 'ORTHOIMAGERY.ORTHOPHOTOS', 'PM', 'normal', 'image/jpeg'), 19, link('https://www.ign.fr/', 'IGN-F/Géoportail'), FR],
  swisstopo: ['Suiza · swisstopo', 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg', 18, link('https://www.swisstopo.admin.ch/', 'swisstopo'), CH],
  'foto-ch': ['Suiza · foto aérea', 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', 19, link('https://www.swisstopo.admin.ch/', 'swisstopo'), CH],
  'basemap-at': ['Austria · basemap.at', 'https://mapsneu.wien.gv.at/basemap/geolandbasemap/normal/google3857/{z}/{y}/{x}.png', 19, link('https://basemap.at/', 'basemap.at (CC BY 4.0)'), AT],
  'foto-at': ['Austria · foto aérea', 'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg', 19, link('https://basemap.at/', 'basemap.at (CC BY 4.0)'), AT],
  'basemap-de': ['Alemania · basemap.de', 'https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png', 18, link('https://basemap.de/', 'basemap.de / BKG (CC BY 4.0)'), [[47.2, 5.8], [55.1, 15.1]]],
  kartverket: ['Noruega · Kartverket', 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png', 18, link('https://www.kartverket.no/', 'Kartverket (CC BY 4.0)'), [[57.8, 4], [71.4, 31.5]]],
};
/** El que sale de entrada en todos los mapas de la guía: el topográfico claro (Sergi, 31/12/2026). */
export const DEFAULT_MAP = 'esri';
export const MAIN = ['topo', 'esri', 'osm', 'sat'];
export const MORE = Object.keys(MAPS).filter((id) => !MAIN.includes(id));
export const mapName = (id) => MAPS[id][0];
export const isMap = (id) => Object.hasOwn(MAPS, id);

/** Dirección de una tesela suelta de uno de los cuatro principales (la muestra de la bienvenida). */
export const tileUrl = (id, z, x, y) => MAPS[id][1].replace('{s}', 'a').replace('{z}', z).replace('{x}', x).replace('{y}', y);

/** Capa de fondo de Leaflet; sin id o con uno desconocido, el de entrada. */
export function baseLayer(L, id) {
  const [, url, maxZoom, attribution, bounds] = MAPS[isMap(id) ? id : DEFAULT_MAP];
  // Fuera de las ciudades, Esri no tiene mapa más allá del 16: se amplía el último.
  const layer = L.tileLayer(url, { maxZoom, attribution, ...(id === 'esri' || id === 'gris' ? { maxNativeZoom: 16 } : {}), ...(bounds ? { bounds } : {}) });
  return bounds ? L.layerGroup([baseLayer(L, 'esri').setZIndex(0), layer.setZIndex(1)]) : layer;
}
/** Los cuatro principales para L.control.layers, con `base` ya puesto si es otro: { byId, named }. */
export function mainLayers(L) {
  const byId = Object.fromEntries(MAIN.map((id) => [id, baseLayer(L, id)]));
  return { byId, named: Object.fromEntries(MAIN.map((id) => [mapName(id), byId[id]])) };
}
