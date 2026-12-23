// Fila de la pestaña «RiverMap» → tramo de la capa del mapa (/data/rivermap.json).
import { gradeRange, okPoint, km } from './external/rivermap-match.mjs';

export const RIVERMAP_SOURCE = {
  name: 'RiverMap', url: 'https://rivermap.org/', extract: 'https://rivermap.org/public/ODBL/extract.json',
  license: 'ODbL 1.0', licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: 'RiverMap, con datos de Riverzone y Jonathan Riddell; trazados © colaboradores de OpenStreetMap',
  note: 'Este fichero deriva del extracto ODbL de RiverMap y se ofrece con la misma licencia (ODbL 1.0).',
};
const n = (v) => { const t = String(v ?? '').trim().replace(',', '.'); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null; };
const yes = (v) => /^(s|si|sí|x|1|true)$/i.test(String(v ?? '').trim());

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
    p, e, k: n(r.Km), flow, ind: yes(r['Medidor indirecto']) ? 1 : 0, ban: yes(r.Prohibido) ? 1 : 0, va: r['Variante de'] || '', d: r['Descripción'] || '', l: tracks[uuid] || null,
  };
}
