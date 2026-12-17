/**
 * Estación de aforo a partir del enlace del medidor (columna medidorUrl de la hoja).
 * Prepara el caudal en tiempo real (backlog 72): de cada enlace se saca la fuente y el código de la
 * estación, y si esa fuente tiene API abierta. Los enlaces genéricos (un mapa, una portada) no dan estación.
 *
 *   gaugeStation('https://www.vigicrues.gouv.fr/station/X045401001')
 *     → { src: 'hubeau', id: 'X045401001', api: true, name: "Hub'Eau (Francia)" }
 */
const SOURCES = [
  // [fuente, nombre, ¿API abierta?, regex de host, regex que captura el código]
  ['hubeau', "Hub'Eau / Vigicrues (Francia)", true, /vigicrues\.gouv\.fr|hydro\.eaufrance\.fr/, /(?:station|stationhydro)\/([A-Z]\d{9})/i],
  ['usgs', 'USGS (EE. UU.)', true, /waterdata\.usgs\.gov/, /USGS-(\d{8,15})/],
  ['sepa', 'SEPA (Escocia)', true, /sepa\.org\.uk/, /Station\/(\d+)/i],
  ['saih-ebro', 'SAIH Ebro', false, /saihebro\.com/, /(?:estaci[oó]n?:|estacion-aforos-|grafica-senal-)([A-Z]\d{3})/i],
  ['saih-minosil', 'SAIH Miño-Sil', false, /chminosil\.es/, /estacion:([A-Z]\d{3})/i],
  ['saih-duero', 'SAIH Duero', false, /saihduero\.es/, /risr\/([A-Z]{2}\d{3})/i],
  ['saih-jucar', 'SAIH Júcar', false, /saih\.chj\.es/, /aforos\/(\d+)/],
  ['augas-galicia', 'Augas de Galicia', false, /meteogalicia\.gal/, /Nest=(\d+)/i],
  ['arso', 'ARSO (Eslovenia)', true, /arso\.gov\.si/, /\/(H\d{4})_/i],
  ['smhi', 'SMHI (Suecia)', true, /smhi\.se/, /stationid=(\d+)/i],
  ['arpa-piemonte', 'ARPA Piemonte', false, /arpa\.piemonte\.it/, /CODTOT=(\d+)/i],
  ['cfr-toscana', 'CFR Toscana', false, /cfr\.toscana\.it/, /id=(TOS\d+)/i],
  ['meteo-me', 'Meteo Montenegro', false, /meteo\.co\.me/, /[?&]s=([A-Z0-9]+)/i],
  ['hcmr', 'HCMR (Grecia)', false, /hcmr\.gr/, /station\/([a-z0-9-]+)/i],
  ['voda-hr', 'Hrvatske vode (Croacia)', false, /voda\.hr/, /postajaID=(\d+)/i],
  ['riverapp', 'RiverApp', false, /riverapp\.net/, /station\/([0-9a-f]{24})/i],
  ['rivermap', 'Rivermap', false, /rivermap\.(org|ch)/, /uuid=([0-9a-f-]{36})/i],
  ['riverlevels-uk', 'riverlevels.uk', false, /riverlevels\.uk/, /riverlevels\.uk\/([a-z0-9-]+)/i],
  // Fuentes que aparecen en la hoja (17/12). Algunas solo dan un mapa o una portada: sin código de estación.
  ['saih-tajo', 'SAIH Tajo', false, /saihtajo\.chtajo\.es/, /estacion:([A-Z]{2}\d{2,3})/i],
  ['saih-cantabrico', 'SAIH Cantábrico', false, /saichcantabrico\.es/, /estacion[=:/]([A-Z0-9]+)/i],
  ['aca', 'ACA (Catalunya)', false, /aca\.gencat\.cat/, /(?:estacio|station|sensor)[=:/]([A-Z0-9]+)/i],
  ['embalses', 'embalses.net (embalse)', false, /embalses\.net/, /pantano-(\d+)/i],
  ['queyraft', 'Queyraft (nivel del Guil)', false, /queyraft\.com/, /water-levels-on-the-(guil)/i],
  ['4-paddlers', '4-paddlers', false, /4-paddlers\.com/, /pegel\/online\/([a-z0-9-]+)/i],
  ['jadran-ba', 'AVP Jadransko more (Bosnia)', false, /jadran\.ba/, /vodomjerne_stanice\/\d+\/([A-Za-z-]+)/],
  ['voda-ba', 'Vodostaji (Bosnia)', false, /vodostaji\.voda\.ba/, /stanica[=/](\d+)/i],
  ['adafruit', 'Adafruit IO (medidor particular)', false, /io\.adafruit\.com/, /dashboards\/([a-z0-9-]+)/i],
];

export function gaugeStation(url) {
  if (!url) return null;
  for (const [src, name, api, host, code] of SOURCES) {
    if (!host.test(url)) continue;
    const m = url.match(code);
    return m ? { src, id: m[1], api, name } : { src, id: null, api, name };
  }
  return null;
}

/** Resumen para la auditoría: tramos por fuente, enlaces sin estación concreta y tramos sin medidor. */
export function gaugeSummary(sections) {
  const bySource = {};
  const generic = [];
  const unknown = [];
  let withGauge = 0;
  for (const s of sections) {
    const f = s.flow;
    if (!f?.gaugeUrl) continue;
    withGauge++;
    const st = f.station || gaugeStation(f.gaugeUrl);
    if (!st) { unknown.push({ id: s.id, r: s.river, s: s.section, url: f.gaugeUrl }); continue; }
    const b = (bySource[st.src] ||= { name: st.name, api: st.api, n: 0, stations: new Set() });
    b.n++;
    if (st.id) b.stations.add(st.id); else generic.push({ id: s.id, r: s.river, s: s.section, url: f.gaugeUrl, src: st.src });
  }
  const missing = sections.filter((s) => s.verified && s.kind === 'river' && !s.flow?.gaugeUrl).map((s) => ({ id: s.id, r: s.river, s: s.section, c: s.country }));
  return {
    withGauge, missing: missing.length,
    bySource: Object.fromEntries(Object.entries(bySource).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, { name: v.name, api: v.api, tramos: v.n, estaciones: v.stations.size }])),
    generic, unknown, missingList: missing,
  };
}
