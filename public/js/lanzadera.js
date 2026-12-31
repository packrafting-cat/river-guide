// Lanzadera: ruta en tierra del desembarque al embarque, según el transporte del tramo. Lo pintan igual la ficha del
// mapa (navegador) y la ficha completa (Node). Sin dependencias del navegador. El tiempo lo pone scripts/lanzadera.mjs.
import { splitTransport } from './tramo-info.js?v=25';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Modo → icono, texto y modo de Google Maps. En bus o tren no hay tiempo: depende del horario. */
const MODES = {
  car: ['🚗', 'Ruta en coche al embarque', 'driving'],
  bike: ['🚲', 'Ruta en bici al embarque', 'bicycling'],
  foot: ['🥾', 'Ruta a pie al embarque', 'walking'],
  transit: ['🚌', 'Ruta en transporte público al embarque', 'transit'],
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

export const shuttleUrl = (s, mode) => `https://www.google.com/maps/dir/?api=1&origin=${s.end[0]},${s.end[1]}&destination=${s.start[0]},${s.start[1]}&travelmode=${MODES[mode][2]}`;

/** Minutos → «20 min», «1 h 30 min»: de 5 en 5 hasta dos horas y de 15 en 15 después. */
export function minutesText(min) {
  const step = min < 120 ? 5 : 15, m = Math.max(5, Math.round(min / step) * step), h = Math.floor(m / 60);
  return [h && `${h} h`, m % 60 && `${m % 60} min`].filter(Boolean).join(' ');
}

const TIP = 'Se abre en Google Maps, del desembarque al embarque. La distancia y el tiempo son orientativos: no cuentan el tráfico, el estado de las pistas, el desnivel ni el peso del material.';
/** Enlaces de la lanzadera, uno por modo, para debajo del transporte. fmt: función que formatea los km. */
export function shuttleHtml(s, fmt = (k) => `${String(k).replace('.', ',')} km`) {
  return shuttleModes(s).map((m) => {
    const x = s.shuttle?.[m];
    return `<a class="fact-sub shuttle" href="${esc(shuttleUrl(s, m))}" target="_blank" rel="noopener" title="${TIP}"><span aria-hidden="true">${MODES[m][0]}</span> <span>${MODES[m][1]}</span>${x ? ` <span class="shuttle-t">${fmt(x.km)} · <span translate="no">≈ ${minutesText(x.min)}</span></span>` : ''} <span aria-hidden="true">↗</span></a>`;
  }).join('');
}
