/**
 * Croacia · DHMZ (Državni hidrometeorološki zavod): último nivel de las estaciones automáticas.
 * Su página pública es una tabla HTML con todas las estaciones: nivel en cm, sin caudal. Solo da el último
 * dato: el histórico se va guardando en D1 con cada lectura, como en ARSO.
 */
const TABLE = 'https://hidro.dhz.hr/hidroweb/skripte/hidrobazahtml.py?funkc=podaciautomatskih&jezik=en';

// La tabla pesa 200 KB y trae todas las estaciones: se guarda 5 min para no pedirla una vez por estación.
let html = null, at = 0;
async function table() {
  if (html && Date.now() - at < 5 * 60e3) return html;
  const r = await fetch(TABLE, { headers: { 'user-agent': 'TheRiverGuide/1.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} en hidro.dhz.hr`);
  html = await r.text();
  at = Date.now();
  return html;
}

/** Fila de una estación: nombre, código, río, cuenca, hora (la tabla indica CET: UTC+1) y nivel en cm. */
export function parseDhmz(text, id) {
  for (const row of String(text).split(/<tr\b/i).slice(1)) {
    const c = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1].replace(/<[^>]*>|&nbsp;/g, ' ').trim());
    if (c.length < 6 || c[1] !== String(id)) continue;
    const d = c[4].match(/^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/);
    if (!d || !/^-?\d+([.,]\d+)?$/.test(c[5])) return null;
    return { t: Date.UTC(+d[3], +d[2] - 1, +d[1], +d[4] - 1, +d[5]), q: null, h: Number(c[5].replace(',', '.')) / 100 };
  }
  return null;
}

export const dhmz = {
  name: 'DHMZ', country: 'Croacia',
  license: 'Datos públicos del DHMZ en tiempo real, no verificados (su página no indica una licencia de reutilización)',
  credit: 'Državni hidrometeorološki zavod (DHMZ)', home: 'https://meteo.hr/',
  page: (id) => `${TABLE}#${id}`,
  async fetch(id) {
    const p = parseDhmz(await table(), id);
    if (!p) throw new Error(`DHMZ: la estación ${id} no sale en la tabla o no tiene lectura`);
    return { points: [p] };
  },
};
