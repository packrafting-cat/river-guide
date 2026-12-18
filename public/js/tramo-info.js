// Datos de tramo que se pintan igual en la ficha del mapa (navegador) y en la ficha completa
// (generada en Node por la sincronización): transporte y duración. Sin dependencias del navegador.

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Columna «Transporte» (V) de la hoja: cómo se hace la lanzadera o el acceso. */
export const TRANSPORT = {
  'Dos coches': ['🚗', 'Dos coches', 'Lanzadera con dos coches: uno en el desembarque y otro en el embarque.'],
  'Packraft Solo': ['🎒', 'Packraft solo', 'Sin lanzadera: con el packraft a cuestas se vuelve a pie o por otros medios.'],
  'Packraft MultiDay': ['⛺', 'Travesía de varios días', 'Descenso de varios días con el material a bordo.'],
  'Packraft trek': ['🥾', 'Packraft + trekking', 'Se llega o se vuelve caminando con el packraft en la mochila.'],
  'Raft+Bike': ['🚲', 'Packraft + bici', 'La bici hace la lanzadera: se deja en el desembarque (o se lleva) para volver al coche.'],
  'Bikeraft': ['🚵', 'Bikerafting', 'Bici y packraft juntos: la bici viaja en el bote y el recorrido combina pedalear y remar.'],
  'BusRafting': ['🚌', 'Autobús', 'Lanzadera en autobús de línea.'],
  'Trainrafting': ['🚆', 'Tren', 'Lanzadera en tren.'],
  'Patinete-Packraft': ['🛴', 'Patinete', 'Lanzadera en patinete.'],
};

/** Normaliza el texto de la hoja (quita anotaciones como «Planes de futuro»). */
export function cleanTransport(v) {
  const t = String(v ?? '').replace(/planes de futuro/i, '').replace(/\s+/g, ' ').trim();
  return t || null;
}

export function transportHtml(t) {
  if (!t) return '';
  const [icon, label, help] = TRANSPORT[t] || ['🚐', t, ''];
  return `<span class="transport"${help ? ` title="${esc(help)}"` : ''}><span aria-hidden="true">${icon}</span> ${esc(label)}</span>`;
}

// ----------------------------------------------------------------- duración
const half = (h) => Math.max(0.5, Math.round(h * 2) / 2);
const fmtH = (h) => String(h).replace('.', ',');

/**
 * Tiempo de río estimado (sin contar lanzadera ni preparar el material).
 * Velocidad = (remada + corriente) × factor de dificultad (exploraciones, porteos, rescates).
 * La corriente sale de la pendiente del track GPS si la hay; si no, de la dificultad.
 *
 * @param {{km?:number, kind?:string, flatwater?:boolean, gmax?:number|null, gmin?:number|null}} s
 * @param {number|null} gradient  pendiente media en m/km (o null)
 */
const LAND_SPEED = { walk: 4, bike: 12, scooter: 10, canal: 3.5 };
export const LAND_MODE = { walk: ['🥾', 'a pie'], bike: ['🚲', 'en bici'], scooter: ['🛴', 'en patinete'], canal: ['🛶', 'por el canal'], car: ['🚗', 'en coche'], train: ['🚆', 'en tren'], bus: ['🚌', 'en autobús'] };

/**
 * Distancia repartida entre el río y la parte en tierra (rutas circulares y aproximaciones, 93).
 * fmt: función que formatea los km (unidades del usuario en el navegador).
 */
export function splitHtml(sp, fmt = (k) => `${String(k).replace('.', ',')} km`) {
  if (!sp) return '';
  const [icon, how] = LAND_MODE[sp.mode] || LAND_MODE.walk;
  const land = Math.round((sp.before + sp.after) * 10) / 10;
  const km = (k) => `${String(k).replace('.', ',')} km`;
  const parts = [sp.before >= 0.3 && `aproximación ${km(sp.before)}`, sp.after >= 0.3 && `vuelta ${km(sp.after)}`].filter(Boolean).join(' · ');
  const tip = `Calculado con el GPX: ${sp.src === 'hoja' ? 'el río va del embarque al desembarque de la ficha' : 'la parte de río se detecta por el perfil (punto más bajo o subida inicial)'}; el resto es ${how} (${parts}). El modo sale del transporte del tramo.`;
  if (sp.mode === 'canal') return `<span class="split" title="${esc(`Calculado con el GPX: se baja el río y se vuelve remando por el canal (${km(land)}). Todo el recorrido es en el agua.`)}">🚣 ${fmt(sp.river)} en el río <span class="split-land">${icon} ${fmt(land)} de vuelta por el canal (todo en el agua)</span></span>`;
  return `<span class="split" title="${esc(tip)}">🚣 ${fmt(sp.river)} en el río <span class="split-land">${icon} ${fmt(land)} ${how}</span></span>`;
}

/**
 * Caja con la distancia del trazado, junto a «Distancia»:
 *  - ruta circular o con aproximación → «Total» (río + tierra, todo el GPX)
 *  - si coincide con la distancia de la hoja (±10 %, mínimo 0,5 km) no se muestra: serían dos cajas iguales
 *  - si no, «Track GPS» o «Por el cauce» según de dónde sale el trazado.
 */
export function trackFact(s, fmt) {
  const t = s.track;
  if (!t?.km) return null;
  if (s.split || t.loop) return ['Total', `<span title="${esc('Distancia total del GPX: el río más la aproximación o la vuelta.')}">${fmt(t.km)}</span>`];
  if (s.km && Math.abs(t.km - s.km) <= Math.max(0.5, 0.1 * s.km)) return null;
  const gps = /gpx/i.test(t.source || '') || !!s.gpxId || !!s.links?.gpx;
  return [gps ? 'Track GPS' : 'Por el cauce', fmt(t.km)];
}

export function estimateDuration(s, gradient = null, split = null) {
  const km = Number(s.km);
  if (!Number.isFinite(km) || km <= 0) return null;
  const g = s.gmax ?? s.gmin ?? null;
  let speed, basis;
  if (s.kind === 'lake' || s.kind === 'sea') { speed = 3.5; basis = 'aguas sin corriente'; }
  else if (s.flatwater) { speed = 4.5; basis = 'río de aguas tranquilas'; }
  else {
    let current;
    if (Number.isFinite(gradient) && gradient > 0) {
      current = gradient < 1 ? 1 : gradient < 3 ? 2 : gradient < 8 ? 3 : 3.5;
      basis = `pendiente media de ${fmtH(Math.round(gradient * 10) / 10)} m/km y dificultad`;
    } else {
      current = g == null || g <= 1 ? 1.5 : g === 2 ? 2.5 : 3;
      basis = 'distancia y dificultad';
    }
    const factor = g == null || g <= 2 ? 1 : g === 3 ? 0.8 : g === 4 ? 0.6 : 0.45;
    speed = (3 + current) * factor;
  }
  // Solo suma tiempo la parte a pie, en bici o en patinete (la lanzadera en coche, tren o bus no es tiempo de ruta).
  const land = split && LAND_SPEED[split.mode] ? split.before + split.after : 0;
  const h = km / speed + (land ? land / LAND_SPEED[split.mode] : 0);
  if (land) basis += ` y ${String(Math.round(land * 10) / 10).replace('.', ',')} km ${(LAND_MODE[split.mode] || LAND_MODE.walk)[1]}`;
  const min = half(h * 0.85), max = Math.max(half(h * 1.2), min + 0.5);
  return { min, max, text: `${fmtH(min)}–${fmtH(max)} h${max > 9 ? ' (varias jornadas)' : ''}`, basis };
}

/** «Duración» para la lista de datos: la de la hoja manda; si no, la estimada. */
export function durationHtml(s) {
  if (s.duration) return esc(s.duration);
  const e = s.durationEst;
  if (!e) return '';
  return `≈ ${esc(e.text)} <small class="est" title="Estimación automática del tiempo en el agua (sin lanzadera) a partir de ${esc(e.basis)}. Depende mucho del caudal y del grupo.">estimada</small>`;
}
