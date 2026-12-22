/**
 * Austria: «Aktuelle Pegelstände Österreich» (ehyd.gv.at), API abierta OGC API Features con licencia CC BY 4.0.
 * Reúne las estaciones de los servicios hidrográficos regionales (Tirol, Salzburgo…) y da solo la última lectura,
 * así que el histórico lo va formando la guía. El código es el HZB de la estación (p. ej. 202036, Landeck-Bruggen).
 */
const API = 'https://gis.lfrz.gv.at/api/geodata/i000501/ogc/features/v1/collections/i000501:pegel_aktuell/items';
const UA = 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)';

/** Feature (o FeatureCollection) GeoJSON → [{ t, q (m³/s), h (m) }]. Vacío si no hay lectura o la unidad no es la esperada. */
export function parseEhyd(data, sid) {
  const p = (data?.features ? data.features[0] : data)?.properties;
  if (!p || String(p.hzbnr) !== String(sid)) throw new Error(`ehyd: la estación ${sid} no aparece en la respuesta`);
  const t = Date.parse(p.zeitpunkt);
  const v = p.wert == null || p.wert === '' ? NaN : Number(p.wert);
  if (!Number.isFinite(t) || !Number.isFinite(v)) return [];
  const unit = String(p.einheit || '').trim();
  if (p.parameter === 'Q' && unit === 'm³/s' && v >= 0) return [{ t, q: v, h: null }];
  if (p.parameter === 'W' && unit === 'cm') return [{ t, q: null, h: v / 100 }];
  if (p.parameter === 'W' && unit === 'm') return [{ t, q: null, h: v }];
  return [];
}

export const ehyd = {
  name: 'ehyd.gv.at (Austria)', country: 'Austria', license: 'CC BY 4.0',
  credit: 'Datenquelle: ehyd.gv.at', home: 'https://ehyd.gv.at',
  page: () => 'https://ehyd.gv.at',
  async fetch(sid) {
    if (!/^\d{6}$/.test(sid)) throw new Error('ehyd: código de estación no válido');
    const r = await fetch(`${API}/pegel_aktuell.${sid}?f=application%2Fgeo%2Bjson`, {
      headers: { accept: 'application/geo+json, application/json', 'user-agent': UA }, signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`ehyd ${r.status}`);
    return { points: parseEhyd(await r.json(), sid) };
  },
};
