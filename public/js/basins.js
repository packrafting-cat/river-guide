// Cuenca hidrográfica en la ficha (casilla «Cuenca»).
// Lo usan la ficha del mapa (map.js) y la página del tramo (scripts/section-pages.mjs).
// En España, la columna «Cuenca Hidrográfica» guarda la demarcación oficial: se enlaza a su
// sistema de datos en tiempo real (SAIH de la confederación o red de la comunidad autónoma).
// Fuera de España guarda la cuenca del río que llega al mar y sale como texto.
// Debajo, la cadena «Río principal › afluentes» (columna EP de la hoja, s.basinChain).
// Textos en castellano: los traducen el diccionario (i18n/ui2.mjs) e i18n-runtime.js.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Código de la demarcación (INSPIRE / MITECO), organismo y web de datos en tiempo real.
export const BASINS = {
  'Miño-Sil': { code: 'ES010', org: 'Confederación Hidrográfica del Miño-Sil', src: 'SAIH Miño-Sil', url: 'https://saih.chminosil.es/' },
  'Galicia-Costa': { code: 'ES014', org: 'Augas de Galicia', src: 'Red de aforos de Augas de Galicia y MeteoGalicia', url: 'https://servizos.meteogalicia.gal/mgafos/estacions/estacions.action?request_locale=es' },
  'Cantábrico Oriental': { code: 'ES017', org: 'Confederación Hidrográfica del Cantábrico', src: 'SAI CH Cantábrico', url: 'https://visor.saichcantabrico.es/' },
  'Cantábrico Occidental': { code: 'ES018', org: 'Confederación Hidrográfica del Cantábrico', src: 'SAI CH Cantábrico', url: 'https://visor.saichcantabrico.es/' },
  'Duero': { code: 'ES020', org: 'Confederación Hidrográfica del Duero', src: 'SAIH Duero', url: 'https://www.saihduero.es/risr/datos-tiempo-real' },
  'Tajo': { code: 'ES030', org: 'Confederación Hidrográfica del Tajo', src: 'SAIH Tajo', url: 'https://saihtajo.chtajo.es/' },
  'Guadiana': { code: 'ES040', org: 'Confederación Hidrográfica del Guadiana', src: 'SAIH Guadiana', url: 'https://www.siraguadiana.com/' },
  'Guadalquivir': { code: 'ES050', org: 'Confederación Hidrográfica del Guadalquivir', src: 'SAIH Guadalquivir', url: 'https://www.chguadalquivir.es/saih/' },
  'Segura': { code: 'ES070', org: 'Confederación Hidrográfica del Segura', src: 'SAIH Segura', url: 'https://www.chsegura.es/' },
  'Júcar': { code: 'ES080', org: 'Confederación Hidrográfica del Júcar', src: 'SAIH Júcar', url: 'https://saih.chj.es/' },
  'Ebro': { code: 'ES091', org: 'Confederación Hidrográfica del Ebro', src: 'SAIH Ebro', url: 'https://www.saihebro.com/' },
  'Cuencas Internas de Cataluña': { code: 'ES100', org: 'Agència Catalana de l’Aigua', src: 'ACA · Aigua en temps real', url: 'https://aplicacions.aca.gencat.cat/aetr/vishid/' },
};

// Nombres antiguos o con otra grafía que aún pueden venir de la hoja.
const ALIAS = {
  'cantabrico': 'Cantábrico Occidental',
  'galicia costa': 'Galicia-Costa',
  'cuencas internas de cataluna': 'Cuencas Internas de Cataluña',
  'aca, conques internes': 'Cuencas Internas de Cataluña',
  'mino-sil': 'Miño-Sil',
  'jucar': 'Júcar',
};
const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const BY_NORM = Object.fromEntries(Object.keys(BASINS).map((k) => [norm(k), k]));

/** Nombre oficial de la demarcación española, o null si no es una (p. ej. una cuenca de fuera). */
export function spanishBasin(name) {
  const n = norm(name);
  const key = BY_NORM[n] || ALIAS[n];
  return key ? { name: key, ...BASINS[key] } : null;
}

/** Nombre con que se agrupa la cuenca (el oficial si es una demarcación española). */
export const basinName = (name) => spanishBasin(name)?.name || String(name || '').trim();
/** Mares y lagos no son cuencas: no tienen página en /cuencas/. */
export const isSeaOrLake = (name) => /^(mar|lago)\b/i.test(basinName(name));
/** Ruta de la página de la cuenca: /cuencas/<nombre>/. Vacía si no la tiene. */
export function basinPath(name) {
  if (isSeaOrLake(name)) return '';
  const s = norm(basinName(name)).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return s ? `/cuencas/${s}/` : '';
}

/** HTML de la casilla «Cuenca»: enlace a la página de la cuenca y al SAIH (España), y la cadena de afluentes debajo. */
export function basinHtml(basin, chain) {
  if (!basin && !chain) return '';
  const es = spanishBasin(basin);
  const name = basinName(basin);
  const page = basinPath(basin);
  const main = (page ? `<a class="basin-page" href="${page}" title="Todos los tramos de la cuenca">${esc(name)}</a>` : esc(name))
    + (es ? ` <a class="basin-link fact-sub" href="${esc(es.url)}" target="_blank" rel="noopener" title="Datos en tiempo real de la demarcación ${esc(es.name)} (${esc(es.code)}): ${esc(es.org)}"><small>${esc(es.src)} ↗</small></a>` : '');
  const sub = chain && norm(chain) !== norm(basin)
    ? `<span class="basin-chain fact-note" title="Del río principal al afluente">${esc(chain)}</span>`
    : '';
  return main + sub;
}
