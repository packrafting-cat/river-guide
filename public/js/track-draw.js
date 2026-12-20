// Dibuja el track de un tramo separando la parte en el río de la aproximación y la vuelta
// (a pie, en bici…). El reparto sale de la sincronización (s.split: km antes, en el río y después,
// medidos sobre las mismas coordenadas del track). El río va en azul continuo con las flechas de la
// corriente; la parte en tierra, en naranja punteado; la vuelta por un canal, en azul discontinuo.
import { flowArrows } from './flow-arrows.js';

const R = 6371, rad = Math.PI / 180;
function km(a, b) {
  const x = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const fmt = (n) => n.toFixed(1).replace('.', ',');

export const LAND_COLOR = '#e8730c';
export const MODES = {
  walk: 'a pie', bike: 'en bici', scooter: 'en patinete', car: 'en coche', train: 'en tren', bus: 'en autobús', canal: 'por el canal',
};

/** Parte las coordenadas en { before, river, after } según los km de split (con el punto de corte interpolado). */
export function splitCoords(coords, split) {
  if (!split || !(coords?.length > 1)) return { before: [], river: coords || [], after: [] };
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + km(coords[i - 1], coords[i]));
  const total = cum.at(-1);
  const a = Math.max(0, Math.min(total, split.before || 0));
  const b = Math.max(a, Math.min(total, total - (split.after || 0)));
  const at = (d) => {
    let i = cum.findIndex((x) => x >= d);
    if (i <= 0) return { i: 0, p: coords[0] };
    const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
    const p = [coords[i - 1][0] + f * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + f * (coords[i][1] - coords[i - 1][1])];
    return { i, p };
  };
  const A = at(a), B = at(b);
  const before = a > 0.02 ? [...coords.slice(0, A.i), A.p] : [];
  const river = [A.p, ...coords.slice(A.i, B.i), B.p];
  const after = total - b > 0.02 ? [B.p, ...coords.slice(B.i)] : [];
  return { before, river, after, km: { before: a, river: b - a, after: total - b } };
}

/**
 * Añade a `group` el track (casing blanco + líneas + flechas) y devuelve la línea del río
 * (para encuadrar el mapa). `t` = /data/tracks/<id>.json; `split` = s.split o null.
 */
export function drawTrack(L, group, t, split) {
  const gps = t.source === 'GPX';
  const parts = gps && split ? splitCoords(t.coords, split) : { before: [], river: t.coords, after: [] };
  const canal = split?.mode === 'canal';
  const how = MODES[split?.mode] || 'a pie';
  const casing = L.polyline(t.coords, { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(group);
  const land = (coords, label) => coords.length > 1 && L.polyline(coords, canal
    ? { color: '#1e6fd9', weight: 4, opacity: 0.9, dashArray: '9 7' }
    : { color: LAND_COLOR, weight: 4, opacity: 0.95, dashArray: '1 8', lineCap: 'round' })
    .bindTooltip(label, { sticky: true }).addTo(group);
  if (parts.km) {
    land(parts.before, `Aproximación ${how}: ${fmt(parts.km.before)} km`);
    land(parts.after, canal ? `Vuelta por el canal (en el agua): ${fmt(parts.km.after)} km` : `Vuelta ${how}: ${fmt(parts.km.after)} km`);
  }
  const riverKm = parts.km ? parts.km.river : t.km;
  const line = L.polyline(parts.river, { color: '#1e6fd9', weight: 4.5, opacity: 0.95 })
    .bindTooltip(gps ? `Track GPS${parts.km ? ' · en el río' : ''}: ${fmt(riverKm)} km` : `Por el cauce: ${fmt(riverKm)} km (OpenStreetMap)`, { sticky: true })
    .addTo(group);
  flowArrows(L, parts.river).addTo(group);
  casing.bringToBack?.();
  return { line, split: !!parts.km, canal, how };
}
