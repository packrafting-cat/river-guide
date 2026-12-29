// Dibuja el track de un tramo separando la parte en el río de la aproximación y la vuelta
// (a pie, en bici…). El reparto sale de la sincronización (s.split: km antes, en el río y después,
// medidos sobre las mismas coordenadas del track). El río va en azul continuo con las flechas de la
// corriente; la parte en tierra, en naranja punteado; la vuelta por un canal, en azul discontinuo.
// En las rutas circulares, por defecto solo se dibuja el río: la vuelta se muestra a petición
// (botón «Ver la ruta completa», opción `full`).
import { flowArrows } from './flow-arrows.js?v=2';
import { splitCoords, hasLandPart } from './split-coords.js';

export { splitCoords, hasLandPart };

const fmt = (n) => n.toFixed(1).replace('.', ',');

export const LAND_COLOR = '#e8730c';
export const MODES = {
  walk: 'a pie', bike: 'en bici', scooter: 'en patinete', car: 'en coche', train: 'en tren', bus: 'en autobús', plane: 'en avioneta', canal: 'por el canal',
};

/**
 * Añade a `group` el track (casing blanco + líneas + flechas) y devuelve la línea del río
 * (para encuadrar el mapa). `t` = /data/tracks/<id>.json; `split` = s.split o null.
 * `full`: dibuja también la aproximación y la vuelta fuera del río (si no, solo el río).
 * Devuelve { line, split, canal, how, landHidden }: landHidden = hay parte en tierra y no se ha dibujado.
 */
export function drawTrack(L, group, t, split, { full = false } = {}) {
  const gps = t.source === 'GPX';
  const parts = gps && split ? splitCoords(t.coords, split) : { before: [], river: t.coords, after: [] };
  const canal = split?.mode === 'canal';
  const how = MODES[split?.mode] || 'a pie';
  const landHidden = !!parts.km && !canal && !full && hasLandPart(split);
  const casing = L.polyline(landHidden ? parts.river : t.coords, { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(group);
  const land = (coords, label) => coords.length > 1 && L.polyline(coords, canal
    ? { color: '#1e6fd9', weight: 4, opacity: 0.9, dashArray: '9 7' }
    : { color: LAND_COLOR, weight: 4, opacity: 0.95, dashArray: '1 8', lineCap: 'round' })
    .bindTooltip(label, { sticky: true }).addTo(group);
  if (parts.km && !landHidden) {
    land(parts.before, `Aproximación ${how}: ${fmt(parts.km.before)} km`);
    land(parts.after, canal ? `Vuelta por el canal (en el agua): ${fmt(parts.km.after)} km` : `Vuelta ${how}: ${fmt(parts.km.after)} km`);
  }
  const riverKm = parts.km ? parts.km.river : t.km;
  const line = L.polyline(parts.river, { color: '#1e6fd9', weight: 4.5, opacity: 0.95 })
    .bindTooltip(gps ? `Track GPS${parts.km ? ' · en el río' : ''}: ${fmt(riverKm)} km` : t.source === 'whitewater.guide' ? `whitewater.guide${riverKm ? ` · ${fmt(riverKm)} km` : ''}` : `Por el cauce: ${fmt(riverKm)} km (OpenStreetMap)`, { sticky: true })
    .addTo(group);
  // rev: el GPX recorre el río aguas arriba (ajuste manual en track-split.mjs).
  flowArrows(L, split?.rev ? [...parts.river].reverse() : parts.river).addTo(group);
  casing.bringToBack?.();
  return { line, split: !!parts.km, canal, how, landHidden };
}

/**
 * Botón para ver en el mapa la ruta circular completa (con la vuelta) o solo el río.
 * Se pone junto a la etiqueta «↻ Ruta circular» de la ficha.
 */
export function loopToggleHtml(split, full = false) {
  if (!hasLandPart(split)) return '';
  const what = split.mode === 'bike' ? 'la vuelta en bici' : split.after >= 0.3 && split.before >= 0.3 ? 'la aproximación y la vuelta' : split.after >= 0.3 ? 'la vuelta' : 'la aproximación';
  return ` <button type="button" class="loop-toggle" data-loop-full aria-pressed="${full}" title="El mapa muestra solo el tramo por el río. Pulsa para añadir ${what} (fuera del agua).">`
    + `${full ? '🚣 Ver solo el río' : `🗺️ Ver en el mapa toda la ruta (con ${what})`}</button>`;
}

/** Actualiza el texto del botón tras cambiar de modo. */
export function setLoopToggle(btn, split, full) {
  const tmp = document.createElement('div');
  tmp.innerHTML = loopToggleHtml(split, full).trim();
  const n = tmp.firstElementChild;
  if (!n) return;
  btn.innerHTML = n.innerHTML;
  btn.setAttribute('aria-pressed', String(full));
}
