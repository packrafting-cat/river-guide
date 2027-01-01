// Lanzadera: ruta en tierra del desembarque al embarque, según el transporte del tramo. Lo pintan igual la ficha del
// mapa (navegador) y la ficha completa (Node). Sin dependencias del navegador. El tiempo lo pone scripts/lanzadera.mjs.
import { splitTransport } from './tramo-info.js?v=25';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Modo → icono, cómo se dice, enlace cuando no hay tiempo y modo de Google Maps. En bus o tren no hay tiempo: depende del horario. */
const MODES = {
  car: ['🚗', 'en coche', 'Ver la ruta en coche', 'driving'],
  bike: ['🚲', 'en bici', 'Ver la ruta en bici', 'bicycling'],
  foot: ['🥾', 'a pie', 'Ver la ruta a pie', 'walking'],
  transit: ['🚌', 'en transporte público', 'Ver la ruta en transporte público', 'transit'],
};
export const TIMED = ['car', 'bike', 'foot'];
const BY_TRANSPORT = {
  'Dos coches': 'car', Autostop: 'car', 'Packraft MultiDay': 'car',
  'Raft+Bike': 'bike', Bikeraft: 'bike', 'Patinete-Packraft': 'bike',
  'Packraft Solo': 'foot', 'Packraft trek': 'foot', BusRafting: 'transit', Trainrafting: 'transit', Avioneta: null,
};

const rad = (x) => (x * Math.PI) / 180;
/** Distancia en línea recta, en km. */
export function straightKm(a, b) {
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** Modos de la lanzadera de un tramo. Vacío si no hay los dos puntos, es circular o acaba donde empieza. */
export function shuttleModes(s) {
  if (!s?.start || !s.end || s.slalom || s.track?.loop || straightKm(s.start, s.end) < 0.3) return [];
  const list = splitTransport(s.transport);
  if (!list.length) return ['car'];
  // La travesía de varios días dice cuánto dura, no cómo se vuelve: solo cuenta si no hay otro transporte.
  const own = list.filter((t) => t !== 'Packraft MultiDay');
  return [...new Set((own.length ? own : list).map((t) => (t in BY_TRANSPORT ? BY_TRANSPORT[t] : 'car')).filter(Boolean))];
}

export const shuttleUrl = (s, mode) => `https://www.google.com/maps/dir/?api=1&origin=${s.end[0]},${s.end[1]}&destination=${s.start[0]},${s.start[1]}&travelmode=${MODES[mode][3]}`;

/** Minutos → «20 min», «1 h 30 min»: de 5 en 5 hasta dos horas y de 15 en 15 después. */
export function minutesText(min) {
  const step = min < 120 ? 5 : 15, m = Math.max(5, Math.round(min / step) * step), h = Math.floor(m / 60);
  return [h && `${h} h`, m % 60 && `${m % 60} min`].filter(Boolean).join(' ');
}

/** Metros → «850 m», «1,5 km». */
export const metersText = (m) => (m < 950 ? `${Math.round(m / 50) * 50} m` : `${String(Math.round(m / 100) / 10).replace('.', ',')} km`);

/**
 * Ruta en coche demasiado lenta para fiarse del tiempo: OSRM pone las pistas a 5-10 km/h y Google Maps da la mitad o menos.
 * En esas no se enseña el tiempo y los km van redondos. Las muy cortas no cuentan: pocos minutos de error, y son calles.
 */
const SLOW = { kmh: 25, km: 3 };
export const slowRoute = (x, mode) => mode === 'car' && x?.km >= SLOW.km && x.min > 0 && x.km / (x.min / 60) < SLOW.kmh;

const TIP = 'Se abre en Google Maps, del desembarque al embarque. La distancia y el tiempo son orientativos: no cuentan el tráfico, el estado de las pistas, el desnivel ni el peso del material.';
/** Valor de la fila «Lanzadera»: km y tiempo por tierra entre los dos puntos, uno por modo, y qué trayecto es. fmt: función que formatea los km. */
export function shuttleHtml(s, fmt = (k) => `${String(k).replace('.', ',')} km`) {
  const rows = shuttleModes(s).map((m) => {
    const x = s.shuttle?.[m], [icon, how, see] = MODES[m];
    const text = slowRoute(x, m) ? `<b><span translate="no">≈ </span>${fmt(Math.round(x.km)).replace(/[.,]0(?=\s)/, '')}</b> <span>${how}</span>`
      : x ? `<b>${fmt(x.km)} · <span translate="no">≈ ${minutesText(x.min)}</span></b> <span>${how}</span>` : `<span>${see}</span>`;
    return `<a class="shuttle" href="${esc(shuttleUrl(s, m))}" target="_blank" rel="noopener" title="${TIP}"><span aria-hidden="true">${icon}</span> ${text} <span aria-hidden="true">↗</span></a>`;
  });
  const far = [['start', 'El embarque'], ['end', 'El desembarque']].filter(([k]) => s.walkIn?.[k]).map(([k, who]) => `<small class="shuttle-what">${who} queda a unos ${metersText(s.walkIn[k])} de la carretera, en línea recta</small>`);
  const slow = shuttleModes(s).some((m) => slowRoute(s.shuttle?.[m], m)) ? '<small class="shuttle-what">Ruta lenta, seguramente con pistas: mira el tiempo en Google Maps</small>' : '';
  return rows.length ? `${rows.join('')}<small class="shuttle-what">Entre embarque y desembarque</small>${slow}${far.join('')}` : '';
}
