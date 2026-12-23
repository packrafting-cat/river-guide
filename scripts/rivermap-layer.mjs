// Fila de la pestaña «RiverMap» → tramo de la capa del mapa (/data/rivermap.json).
import { gradeRange, okPoint, km } from './external/rivermap-match.mjs';

export const RIVERMAP_SOURCE = {
  name: 'RiverMap', url: 'https://rivermap.org/', extract: 'https://rivermap.org/public/ODBL/extract.json',
  license: 'ODbL 1.0', licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: 'RiverMap, con datos de Riverzone y Jonathan Riddell; trazados © colaboradores de OpenStreetMap',
  note: 'Este fichero deriva del extracto ODbL de RiverMap y se ofrece con la misma licencia (ODbL 1.0).',
};
/** «Nombre (A - B)» o «A - B» → [A, B]; si no está claro, vacío. */
export function endsOf(section) {
  const t = String(section || '').match(/\(([^()]+)\)\s*$/)?.[1] || String(section || '');
  const p = t.split(/\s+[-–]\s+/).map((x) => x.trim()).filter(Boolean);
  return p.length === 2 ? p : ['', ''];
}
/** Texto que genera el panel al importar: la ficha ya lo dice con sus propios avisos, así que ahí no se repite. */
const AUTO = [/⚠️ Posible prohibición:.*?navegarlo\.\s*/, /Tramo importado de RiverMap: Packrafting\.cat aún no lo ha bajado ni comprobado\.\s*/, /El medidor de referencia es indirecto: está lejos del tramo o en otro río\.\s*/];
export const ownText = (d) => AUTO.reduce((t, re) => t.replace(re, ''), String(d || '')).trim();

/** Fila de la pestaña «RiverMap» con los nombres de columna de «Rutas»: así su ficha sale del mismo código que las nuestras. */
export function asRutas(r) {
  const [a, b] = endsOf(r.Tramo), u = r.Unidades ? (v) => v || '' : () => ''; // sin unidades no se publica ningún número
  const m = {
    'Río': r['Río'], Tramo: r.Tramo || 'Tramo sin nombre', 'País': r['País'], Inicio: a, Fin: b, km: r.Km,
    Latitud_inicio: r.Latitud, Longitud_inicio: r.Longitud, LatitudFin: r.LatitudFin, LongitudFin: r.LongitudFin,
    'Rivermap Level': r.Dificultad, 'Rivermap Min': u(r['Mín']), Good: u(r.Medio), 'Rivermap Good Min': u(r['Bueno mín']), 'Rivermap Good Max': u(r['Bueno máx']), 'Rivermap Max': u(r['Máx']), 'Rivermap Units': r.Unidades,
    riverMapUrl: `https://rivermap.org/map/?inf=${r.ID}`, custom_excerpt: ownText(r['Descripción']), Map: '1',
  };
  return (k) => m[k] || '';
}
const n = (v) => { const t = String(v ?? '').trim().replace(',', '.'); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null; };
const yes = (v) => /^(s|si|sí|x|1|true)$/i.test(String(v ?? '').trim());

/** Gráfico público del medidor en RiverMap: H = nivel (cm), Q = caudal (m³/s). Solo es un enlace: la guía no lee esa lectura. */
export function riverMapGraph(uuid, units) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(uuid || '')) return null;
  return `https://graph.rivermap.org/calibration/${uuid.toLowerCase()}${/cm/i.test(units || '') ? '.H' : /m³|m3/i.test(units || '') ? '.Q' : ''}`;
}

export function riverMapSection(r, tracks = {}) {
  const uuid = String(r.UUID || '').toLowerCase(), id = n(r.ID);
  const p = okPoint(n(r.Latitud), n(r.Longitud));
  if (!uuid || !id || !p || !r['Río'] || !yes(r.Publicar)) return null;
  let e = okPoint(n(r.LatitudFin), n(r.LongitudFin));
  if (e && km(p, e) > 150) e = null;
  const [g0, g1] = gradeRange(r.Dificultad);
  const f = { u: r.Unidades || '', min: n(r['Mín']), gmin: n(r['Bueno mín']), mid: n(r.Medio), gmax: n(r['Bueno máx']), max: n(r['Máx']) };
  // Sin unidades no se publica ningún número: podría leerse cm como m³/s.
  const flow = f.u && [f.min, f.gmin, f.mid, f.gmax, f.max].some((v) => v !== null) ? f : null;
  return {
    id: `rm-${id}`, rm: id, uuid, r: r['Río'], s: r.Tramo || '', c: r['País'] || '', t: 'river', ty: r.Tipo || 'section', g: r.Dificultad || '', g0, g1, sp: r['Grados puntuales'] || '',
    p, e, k: n(r.Km), flow, ind: yes(r['Medidor indirecto']) ? 1 : 0, ban: yes(r.Prohibido) ? 1 : 0, va: r['Variante de'] || '', d: r['Descripción'] || '', l: tracks[uuid] || null, graph: riverMapGraph(r['Estación UUID'], r.Unidades),
  };
}
