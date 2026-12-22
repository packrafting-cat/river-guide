/**
 * Piamonte · ARPA Piemonte: nivel horario de cada estación (GeoJSON público de su web, sin clave).
 * Trae unos 6 días de lecturas en metros, con hora UTC, y ningún caudal. Solo se usan las que ARPA da por
 * válidas (valid_type «OK»). El código es el CODTOT de 9 cifras del enlace de la hoja (002025900 = Campertogno).
 */
const BASE = 'https://www.arpa.piemonte.it/rischi_naturali/data/tr/idro';

export function parseArpa(j, id, since = 0) {
  const p = j?.properties;
  if (!p || String(p.sensor) !== String(id) || p.units_sym !== 'm') return [];
  const out = [];
  for (const [k, x] of Object.entries(p.idro || {})) {
    const d = k.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?(?:Z|\+00:00)?$/);
    if (!d || x?.valid_type !== 'OK' || typeof x.value !== 'number' || !Number.isFinite(x.value)) continue;
    const t = Date.parse(`${d[1]}:00Z`);
    if (Number.isFinite(t) && t >= since) out.push({ t, q: null, h: x.value });
  }
  return out.sort((a, b) => a.t - b.t);
}

export const arpaPiemonte = {
  name: 'ARPA Piemonte', country: 'Italia',
  license: 'Creative Commons Attribution 4.0 (Arpa Piemonte). Datos en tiempo real sin valor oficial',
  credit: 'Fonte: Arpa Piemonte - www.arpa.piemonte.it', home: 'https://www.arpa.piemonte.it/',
  page: (id) => `https://webgis.arpa.piemonte.it/bancadatimeteo/php/meteo.php?CODTOT=${id}`,
  async fetch(id, since) {
    if (!/^\d{9}$/.test(id)) throw new Error(`ARPA Piemonte: código de estación no válido (${id})`);
    const r = await fetch(`${BASE}/${id}.geojson`, { headers: { accept: 'application/json', 'user-agent': 'TheRiverGuide/1.0' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} en www.arpa.piemonte.it`);
    const points = parseArpa(await r.json(), id, since);
    if (!points.length) throw new Error(`ARPA Piemonte: sin lecturas válidas recientes de la estación ${id}`);
    return { points };
  },
};
