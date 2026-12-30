/**
 * Países en los que cuenta un tramo (para filtros, índices y estadísticas).
 *
 * Decisión de Sergi (17/12/2026): Catalunya y Escocia son países, pero sus tramos cuentan también en
 * España y en Reino Unido. Como en la hoja está mezclado (unos tramos con país «Catalunya» o «Escocia»
 * y la mayoría con país «España»/«Reino Unido» y la región), se deduce así:
 *  - país Catalunya → también España; país Escocia → también Reino Unido
 *  - país España con región o zona de Cataluña → también Catalunya
 *  - país Reino Unido con región Escocia → también Escocia
 *  - país «A-B» (río frontera, p. ej. «Suiza-Francia») → los dos
 * El primero de la lista es siempre el país tal cual de la hoja.
 */
const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const PARENT = { catalunya: 'España', escocia: 'Reino Unido' };
// Regiones y zonas de la hoja que son Cataluña (la «Región 1» mezcla comunidad, provincia y comarca).
const CAT_REGIONS = new Set(['cataluna', 'catalunya', 'lleida', 'girona', 'gerona', 'tarragona', 'barcelona', 'pirineos lleida']);
const CAT_AREAS = new Set(['miravet', 'ponts']); // filas con región «Ebro» o «Slalom»
const SCO_REGIONS = new Set(['escocia', 'scotland']);

export function countriesOf(s, known = new Set()) {
  const c = (s.country || '').trim();
  if (!c) return [];
  const out = [c];
  const add = (x) => { if (x && !out.includes(x)) out.push(x); };
  const n = norm(c);
  if (PARENT[n]) add(PARENT[n]);
  if (n === 'espana' && s.zones?.includes('Cataluña')) add('Catalunya'); // también si solo la toca (scripts/zonas.mjs)
  if (n === 'espana' && (CAT_REGIONS.has(norm(s.region)) || CAT_AREAS.has(norm(s.area)))) add('Catalunya');
  if (n === 'reino unido' && s.zones?.includes('Escocia')) add('Escocia');
  if (n === 'reino unido' && SCO_REGIONS.has(norm(s.region))) add('Escocia');
  // Río frontera: «Suiza-Francia» → Suiza y Francia (si se pasa la lista de países, solo si los dos existen).
  if (/[-–\/]/.test(c)) {
    const parts = c.split(/\s*[-–\/]\s*/).filter(Boolean);
    if (parts.length > 1 && (!known.size || parts.every((p) => known.has(p)))) parts.forEach(add);
  }
  return out;
}

/**
 * Lo mismo para los tramos de RiverMap, que no traen región: Escocia y Catalunya se deducen del embarque con una
 * frontera aproximada (unos pocos km de margen). Devuelve null si el tramo solo cuenta en su país.
 */
const SCO_BORDER = [[-5.3, 54.6], [-3.6, 54.8], [-3.05, 54.99], [-2.86, 55.08], [-2.69, 55.17], [-2.35, 55.36], [-2.17, 55.47], [-2.3, 55.63], [-2.03, 55.81], [-1.9, 55.81]]; // [lon, lat]
const CAT_BORDER = [[40.52, 0.5], [40.72, 0.25], [41.1, 0.22], [41.35, 0.36], [41.75, 0.36], [41.95, 0.6], [42.2, 0.7], [42.5, 0.71], [42.7, 0.67], [42.86, 0.66]]; // [lat, lon]
function edge(line, x) {
  const i = line.findIndex(([a]) => a >= x);
  if (i <= 0) return null;
  const [a, b] = [line[i - 1], line[i]];
  return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
}
export function countriesAt(country, start) {
  if (!start) return null;
  const [lat, lon] = start;
  if (country === 'Reino Unido') {
    const y = lon < -5.3 ? 55.3 : edge(SCO_BORDER, lon) ?? 59; // al oeste, Kintyre y las islas; al este, Orkney y Shetland
    return lat > y ? ['Reino Unido', 'Escocia'] : null;
  }
  if (country === 'España') {
    const x = edge(CAT_BORDER, lat);
    return x !== null && lon > x ? ['España', 'Catalunya'] : null;
  }
  return null;
}
