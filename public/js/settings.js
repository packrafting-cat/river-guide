// Ajustes de cada usuario (se guardan en este navegador). Los usan el mapa, las fichas y /ajustes/.
const KEY = 'rg-settings';

export const DEFAULTS = {
  base: 'osm', // id de fondos.js · callejero y solo caudal de entrada: prueba de Sergi, 24/12/2026 (antes, topo con puntos y trazados)
  fade: 100, // intensidad del mapa de fondo, de 20 a 100
  layers: ['caudales'], // puntos, trazados, caudales, vueltas
  slalom: true, // capa «Canales de slalom»: aparte de layers, para que también la vea puesta quien ya tenía capas guardadas
  view: 'default', // default | last | location | place
  place: { pais: '', region: '' },
  maxGrade: 0, // 0 = sin límite; 4 = ocultar V o más; 3 = ocultar IV o más
  onlyAT: false,
  showUnverified: false,
  cluster: false, // agrupar los tramos cercanos en un número con el mapa alejado
  click: 'panel', // panel | page
  boats: [], // ids de /data/material.json (Mis packrafts, en /ajustes/)
  rango: 'auto', // fuente del rango en la capa de caudal (rango-modelo.js)
  weather: 'openmeteo', // openmeteo | windy (fuente de la previsión en la ficha)
  hide: { meteo: false, perfil: false, galeria: false, comunidad: false, apoyo: false },
  units: { dist: 'km', temp: 'c', flow: 'm3' },
  theme: 'light', // light | dark | auto
  alias: '',
};

const clone = (o) => JSON.parse(JSON.stringify(o));
function merge(base, extra) {
  const out = clone(base);
  for (const [k, v] of Object.entries(extra || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = { ...base[k], ...v };
    else if (k in base) out[k] = v;
  }
  return out;
}

/**
 * Hasta el 23/12/2026 el mapa guardaba las capas él solo al abrirse, así que quien ya lo había visitado se quedó con
 * «puntos», lo que venía entonces de entrada, y no veía los trazados (ni los cauces de RiverMap). Una sola vez, ese
 * valor se toma como «sin elegir». Cualquier otra combinación la eligió la persona y no se toca.
 * Devuelve si se ha quitado «puntos» de las capas guardadas.
 */
export function migrateLayers(store) {
  try {
    if (store.getItem('rg-capas-v')) return false;
    store.setItem('rg-capas-v', '2');
    const old = store.getItem('rg-capa') === 'puntos';
    if (old) store.removeItem('rg-capa');
    const s = JSON.parse(store.getItem(KEY) || 'null');
    if (Array.isArray(s?.layers) && s.layers.join() === 'puntos') { delete s.layers; store.setItem(KEY, JSON.stringify(s)); }
    return old;
  } catch { return false; /* sin almacenamiento */ }
}
export const layersReset = typeof localStorage !== 'undefined' && migrateLayers(localStorage);

export function getSettings() {
  try { return merge(DEFAULTS, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return clone(DEFAULTS); }
}
export function setSettings(patch) {
  const s = merge(getSettings(), patch);
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sin almacenamiento */ }
  applyTheme(s.theme);
  document.dispatchEvent(new CustomEvent('rg:settings', { detail: s }));
  return s;
}

export function applyTheme(theme = getSettings().theme) {
  const t = theme === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = t;
}

// --------------------------------------------------------------- unidades
const nf = (n, d) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
export function fmtDist(km, d = 1) {
  if (km == null || km === '') return '';
  const u = getSettings().units.dist;
  return u === 'mi' ? `${nf(km * 0.621371, d)} mi` : `${nf(km, d)} km`;
}
export function fmtTemp(c) {
  if (c == null) return '';
  return getSettings().units.temp === 'f' ? `${Math.round(c * 9 / 5 + 32)} °F` : `${Math.round(c)} °C`;
}
export const tempUnit = () => (getSettings().units.temp === 'f' ? '°F' : '°C');
export const toTemp = (c) => (getSettings().units.temp === 'f' ? c * 9 / 5 + 32 : c);
/** Convierte un caudal en m³/s a la unidad elegida (cfs si se pidió). */
export function fmtFlow(m3) {
  const n = Number(String(m3).replace(',', '.'));
  if (!Number.isFinite(n)) return String(m3);
  return getSettings().units.flow === 'cfs' ? `${nf(n * 35.3147, 0)} cfs` : `${nf(n, n < 10 ? 1 : 0)} m³/s`;
}

// ------------------------------------------------- exportar / importar
const PRIVATE = ['rg-fotos-v2', 'rg-equipo']; // de administración: no se exporta ni se borra
const SYNC = ['rg-guardado', 'rg-guardado-t']; // lo último que se supo de la cuenta (guardado.js): no sirve en otro navegador
export function exportData() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('rg-') && !PRIVATE.includes(k) && !SYNC.includes(k)) data[k] = localStorage.getItem(k);
  }
  return btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, data }))));
}
export function importData(code) {
  const obj = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
  if (!obj || obj.v !== 1 || typeof obj.data !== 'object') throw new Error('código no válido');
  let n = 0;
  // Con cuenta, lo que trae el código se suma a lo guardado en ella: sin esto, lo que falte en el código se tomaría por quitado.
  SYNC.forEach((k) => localStorage.removeItem(k));
  for (const [k, v] of Object.entries(obj.data)) if (k.startsWith('rg-') && !PRIVATE.includes(k) && !SYNC.includes(k) && typeof v === 'string') { localStorage.setItem(k, v); n++; }
  return n;
}
export function clearData() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('rg-') && !PRIVATE.includes(k)) keys.push(k); }
  keys.forEach((k) => localStorage.removeItem(k));
  return keys.length;
}
