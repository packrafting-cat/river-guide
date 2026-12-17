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
  if (n === 'espana' && (CAT_REGIONS.has(norm(s.region)) || CAT_AREAS.has(norm(s.area)))) add('Catalunya');
  if (n === 'reino unido' && SCO_REGIONS.has(norm(s.region))) add('Escocia');
  // Río frontera: «Suiza-Francia» → Suiza y Francia (si se pasa la lista de países, solo si los dos existen).
  if (/[-–\/]/.test(c)) {
    const parts = c.split(/\s*[-–\/]\s*/).filter(Boolean);
    if (parts.length > 1 && (!known.size || parts.every((p) => known.has(p)))) parts.forEach(add);
  }
  return out;
}
