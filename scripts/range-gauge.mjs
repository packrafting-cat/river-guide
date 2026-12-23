/**
 * Un rango solo vale en su medidor. RiverMap da el rango de cada tramo para una estación concreta, que puede no ser la que hay
 * en la hoja. Si se sabe cuál es (scripts/rivermap-stations.json), aquí se pone delante la suya: es la que da el color, los
 * avisos y el mapa. La de la hoja sigue en la ficha, sin color. Si la suya no se puede leer, su rango no se usa.
 */
import { gaugeStations } from './gauges.mjs';

/** Hub'Eau: varias estaciones de un mismo sitio (8 primeras cifras) dan el mismo caudal, pero no la misma altura. */
const same = (a, b, on) => a.src === b.src && (a.id === b.id || (on === 'q' && a.src === 'hubeau' && a.id.slice(0, 8) === b.id.slice(0, 8)));

/** Cambia flow. known: { name, url } del medidor de RiverMap → 'mismo' | 'cambiado' | 'sin-rango' | null (nada que comprobar). */
export function matchRangeGauge(flow, known) {
  const range = flow.ranges?.find((r) => r.src === 'Rivermap'), stations = flow.stations || [], first = stations.find((x) => x.api && x.id);
  if (!range || !first || !known) return null;
  const st = known.url ? gaugeStations(known.url, known.name)[0] : null;
  if (st?.id && same(st, first, range.on)) return 'mismo';
  // El rango de Packrafting.cat se pone para el medidor de la hoja: ese no se mueve.
  if (st?.api && st.id && !flow.ranges.some((r) => r.src === 'Packrafting.cat')) {
    flow.stations = [stations.find((x) => x.src === st.src && x.id === st.id) || st, ...stations.filter((x) => !(x.src === st.src && x.id === st.id))];
    return 'cambiado';
  }
  flow.ranges = flow.ranges.filter((r) => r !== range);
  if (!flow.ranges.length) delete flow.ranges;
  return 'sin-rango';
}
