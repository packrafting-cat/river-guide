/**
 * Un rango solo vale en su medidor. RiverMap da el rango de cada tramo para una estación concreta, que puede no ser la que hay
 * en la hoja. Si se sabe cuál es (scripts/rivermap-stations.json), aquí se pone delante la suya: es la que da el color, los
 * avisos y el mapa. La de la hoja sigue en la ficha, sin color. Si la suya no la leemos nosotros, pero sí la API de RiverMap, se
 * lee por ahí (`rangeGauge: 'rivermap'`, sin avisos). Si no se puede leer de ninguna forma, su rango no se usa.
 */
import { gaugeStations } from './gauges.mjs';
import { fromSheet } from './flow-ranges.mjs';

/** Se puede leer: con nuestra API o, el SAIH Ebro, desde el navegador (public/js/saih-ebro-directo.js). */
const live = (x) => !!x?.id && (x.api || x.src === 'saih-ebro');
/** El SAIH Ebro deja anotado de qué estación es el rango: la ficha solo lo aplica a esa. */
const note = (flow, st) => { if (st.src === 'saih-ebro') flow.rangeStation = `${st.src}:${st.id}`; };

/** Hub'Eau: varias estaciones de un mismo sitio (8 primeras cifras) dan el mismo caudal, pero no la misma altura. */
const same = (a, b, on) => a.src === b.src && (a.id === b.id || (on === 'q' && a.src === 'hubeau' && a.id.slice(0, 8) === b.id.slice(0, 8)));

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** El rango de RiverMap se lee con su propio medidor (applyOwnRiverMap lo pone delante). false si no hay UUID o manda el rango de la hoja. */
export function useRiverMapGauge(flow, uuid) {
  if (!UUID.test(uuid || '') || !flow.ranges?.some((r) => r.src === 'Rivermap') || flow.ranges.some(fromSheet)) return false;
  flow.rangeGauge = 'rivermap';
  return true;
}

/**
 * Rango del extracto de RiverMap para un tramo enlazado cuya fila no lo trae: [mín, ideal, máx, unidad] o null.
 * Solo si es el mismo tramo (embarque a menos de 1,5 km y desembarque a menos de 2,5): hay enlaces que van al tramo de al lado.
 */
export function extractRange(rm, start, end) {
  const f = rm?.flow;
  if (!f || (f.lw == null && f.hw == null) || !(kmBetween(start, rm.p) <= 1.5)) return null;
  if (end && rm.e && !(kmBetween(end, rm.e) <= 2.5)) return null;
  const good = f.mwMin != null && f.mwMax != null ? `${f.mwMin}-${f.mwMax}` : f.mw ?? f.mwMin ?? f.mwMax ?? '';
  return [f.lw ?? '', good, f.hw ?? '', f.units || ''].map(String);
}
function kmBetween(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return Infinity;
  const k = Math.PI / 180, x = (b[1] - a[1]) * k * Math.cos(((a[0] + b[0]) / 2) * k), y = (b[0] - a[0]) * k;
  return 6371 * Math.hypot(x, y);
}

/** Cambia flow. known: { name, url } del medidor de RiverMap; uuid: el suyo → 'mismo' | 'cambiado' | 'rivermap' | 'sin-rango' | null (nada que comprobar). */
export function matchRangeGauge(flow, known, uuid) {
  const range = flow.ranges?.find((r) => r.src === 'Rivermap'), stations = flow.stations || [], first = stations.find(live);
  if (!range || !first || !known) return null;
  const st = known.url ? gaugeStations(known.url, known.name)[0] : null;
  if (st?.id && same(st, first, range.on)) { note(flow, first); return 'mismo'; }
  // El rango de la hoja (nuestro o de un libro) se pone para el medidor de la hoja: ese no se mueve.
  if (live(st) && !flow.ranges.some(fromSheet)) {
    flow.stations = [stations.find((x) => x.src === st.src && x.id === st.id) || st, ...stations.filter((x) => !(x.src === st.src && x.id === st.id))];
    note(flow, st);
    return 'cambiado';
  }
  if (useRiverMapGauge(flow, uuid)) return 'rivermap';
  flow.ranges = flow.ranges.filter((r) => r !== range);
  if (!flow.ranges.length) delete flow.ranges;
  return 'sin-rango';
}
