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

/**
 * Tirol: la API nacional da el caudal, pero los rangos de los kayakistas van en cm. El CSV abierto de niveles del
 * Land Tirol trae las últimas 24 h de sus estaciones (no las de TIWAG, como Magerbach). Codificación Windows-1252.
 * Columnas: nombre;número;río;parámetro;hora ISO;valor;unidad;…
 */
const TIROL_W = 'https://wiski.tirol.gv.at/hydro/ogd/OGD_W.csv';
const TIROL_LEVEL = new Set(['202036']); // Landeck-Bruggen (Sanna)
export function parseTirolLevels(csv, sid) {
  const out = [];
  for (const line of String(csv).split('\n')) {
    const c = line.split(';');
    if (c[1] !== String(sid) || c[3] !== 'W' || c[6] !== 'cm' || c[5] === '') continue;
    const t = Date.parse(String(c[4]).replace(/([+-]\d{2})(\d{2})$/, '$1:$2')), v = Number(c[5]);
    if (Number.isFinite(t) && Number.isFinite(v)) out.push({ t, q: null, h: v / 100 });
  }
  return out;
}
/** Une caudal y nivel: el caudal va en la lectura de nivel de su misma hora, o suelto si no la hay. */
export function mergeLevels(flow, levels) {
  const m = new Map(levels.map((p) => [p.t, { ...p }]));
  for (const p of flow) m.set(p.t, { ...(m.get(p.t) || { t: p.t, h: null }), q: p.q, h: p.h ?? m.get(p.t)?.h ?? null });
  return [...m.values()].sort((a, b) => a.t - b.t);
}
async function tirolLevels(sid) {
  const r = await fetch(TIROL_W, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Tirol ${r.status}`);
  return parseTirolLevels(new TextDecoder('windows-1252').decode(await r.arrayBuffer()), sid);
}

export const ehyd = {
  name: 'ehyd.gv.at (Austria)', country: 'Austria', license: 'CC BY 4.0',
  credit: 'Datenquelle: ehyd.gv.at · Land Tirol - data.tirol.gv.at', home: 'https://ehyd.gv.at',
  page: () => 'https://ehyd.gv.at',
  async fetch(sid) {
    if (!/^\d{6}$/.test(sid)) throw new Error('ehyd: código de estación no válido');
    const r = await fetch(`${API}/pegel_aktuell.${sid}?f=application%2Fgeo%2Bjson`, {
      headers: { accept: 'application/geo+json, application/json', 'user-agent': UA }, signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`ehyd ${r.status}`);
    const flow = parseEhyd(await r.json(), sid);
    if (!TIROL_LEVEL.has(sid)) return { points: flow };
    // Si el CSV falla, se guarda al menos el caudal.
    return { points: mergeLevels(flow, await tirolLevels(sid).catch(() => [])) };
  },
};
