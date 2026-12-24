/**
 * Un rango solo vale en su medidor. RiverMap da el rango de cada tramo para una estación concreta, que puede no ser la que hay
 * en la hoja. Si se sabe cuál es (scripts/rivermap-stations.json), aquí se pone delante la suya: es la que da el color, los
 * avisos y el mapa. La de la hoja sigue en la ficha, sin color. Si la suya no se puede leer, su rango no se usa.
 */
import { gaugeStations } from './gauges.mjs';
import { fromSheet } from './flow-ranges.mjs';

/** Se puede leer: con nuestra API o, el SAIH Ebro, desde el navegador (public/js/saih-ebro-directo.js). */
const live = (x) => !!x?.id && (x.api || x.src === 'saih-ebro');
/** El SAIH Ebro deja anotado de qué estación es el rango: la ficha solo lo aplica a esa. */
const note = (flow, st) => { if (st.src === 'saih-ebro') flow.rangeStation = `${st.src}:${st.id}`; };

/** Hub'Eau: varias estaciones de un mismo sitio (8 primeras cifras) dan el mismo caudal, pero no la misma altura. */
const same = (a, b, on) => a.src === b.src && (a.id === b.id || (on === 'q' && a.src === 'hubeau' && a.id.slice(0, 8) === b.id.slice(0, 8)));

/** Cambia flow. known: { name, url } del medidor de RiverMap → 'mismo' | 'cambiado' | 'sin-rango' | null (nada que comprobar). */
export function matchRangeGauge(flow, known) {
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
  flow.ranges = flow.ranges.filter((r) => r !== range);
  if (!flow.ranges.length) delete flow.ranges;
  return 'sin-rango';
}
