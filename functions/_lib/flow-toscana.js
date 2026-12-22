/**
 * Toscana · SIR / Centro Funzionale: nivel (m) y caudal (m³/s, si la estación lo tiene) de los últimos días.
 * La página de detalle de cada estación lleva las lecturas en arrays de JavaScript:
 *   VALUES[n] = new Array("n","22/12/2026 06.30","2.10","45.20");
 * La hora es la «ora solare» (UTC+1 todo el año). Datos con licencia CC BY-SA 4.0 (https://www.sir.toscana.it/licenze).
 */
const BASE = 'https://www.sir.toscana.it/monitoraggio/dettaglio.php';
const num = (s) => {
  const v = String(s).replace(/<[^>]*>|&nbsp;/g, '').trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null;
};

export function parseToscana(text, since = 0) {
  const pts = new Map();
  for (const m of String(text).matchAll(/\w+\[\d+\]\s*=\s*new Array\(\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*\)/g)) {
    const d = m[2].match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2})[.:](\d{2})$/);
    if (!d) continue;
    const t = Date.UTC(+d[3], +d[2] - 1, +d[1], +d[4] - 1, +d[5]);
    const h = num(m[3]), q = num(m[4]);
    // Sin nivel creíble no vale la lectura (los fallos de sensor salen vacíos o como -999).
    if (t < since || h == null || h < -20 || h > 50) continue;
    pts.set(t, { t, q: q != null && q >= 0 ? q : null, h });
  }
  return [...pts.values()].sort((a, b) => a.t - b.t);
}

export const cfrToscana = {
  name: 'SIR / CFR Toscana', country: 'Italia',
  license: 'Creative Commons BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Datos en tiempo real no validados',
  credit: 'Settore Idrologico e Geologico Regionale (SIR) - Regione Toscana', home: 'https://www.sir.toscana.it/',
  page: (id) => `https://www.cfr.toscana.it/monitoraggio/dettaglio.php?id=${id}&type=idro`,
  async fetch(id, since) {
    if (!/^TOS\d{8}$/.test(id)) throw new Error(`Toscana: código de estación no válido (${id})`);
    const r = await fetch(`${BASE}?id=${id}&type=idro`, { headers: { 'user-agent': 'TheRiverGuide/1.0' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} en www.sir.toscana.it`);
    const text = await r.text();
    const points = parseToscana(text, since);
    if (!points.length) throw new Error(`Toscana: sin lecturas recientes de ${id} (${text.length} caracteres, ${(text.match(/new Array\(/g) || []).length} filas)`);
    return { points };
  },
};
