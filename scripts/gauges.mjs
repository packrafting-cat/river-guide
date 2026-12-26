/**
 * Estación de aforo a partir del enlace del medidor (columna medidorUrl de la hoja).
 * Prepara el caudal en tiempo real (backlog 72): de cada enlace se saca la fuente y el código de la
 * estación, y si esa fuente tiene API abierta. Los enlaces genéricos (un mapa, una portada) no dan estación.
 *
 *   gaugeStation('https://www.vigicrues.gouv.fr/station/X045401001')
 *     → { src: 'hubeau', id: 'X045401001', api: true, name: "Hub'Eau (Francia)" }
 */
import { gotaStation } from '../functions/_lib/flow-gota.js';
import { fromSheet } from './flow-ranges.mjs';
import { EBRO_UUID, hasEbro } from '../functions/_lib/flow-rivermap.js';

const SOURCES = [
  // [fuente, nombre, ¿API abierta?, regex de host, regex que captura el código]
  ['hubeau', "Hub'Eau / Vigicrues (Francia)", true, /vigicrues\.gouv\.fr|hydro\.eaufrance\.fr/, /(?:station|stationhydro)\/([A-Z]\d{9})/i],
  ['usgs', 'USGS (EE. UU.)', true, /waterdata\.usgs\.gov/, /USGS-(\d{8,15})/],
  ['sepa', 'SEPA (Escocia)', true, /sepa\.org\.uk/, /Station\/(\d+)/i],
  // SAIH Ebro: su servidor rechaza las peticiones desde Cloudflare. Sigue en false aunque leamos casi todas por otra vía
  // (flow-saih-ebro.js): la ficha usa esas lecturas si las hay y, si no, el navegador y el histórico (public/js/flow-live.js).
  ['saih-ebro', 'SAIH Ebro', false, /saihebro\.com/, /(?:estaci[oó]n?:|estacion-aforos-|grafica-senal-)([A-Z]\d{3})/i],
  // Miño-Sil: último nivel de la tabla resumen de su web (flow-sources.js, «saih-minosil»).
  ['saih-minosil', 'SAIH Miño-Sil', true, /chminosil\.es/, /estacion:([A-Z]\d{3})/i],
  // Duero: JSON abierto «Estado aforos» de la CHD (flow-sources.js, «saih-duero»). Activado por decisión de Sergi
  // (19/12) mientras se pide el consentimiento escrito que menciona su aviso legal (claude/correos-pendientes.md).
  ['saih-duero', 'SAIH Duero', true, /saihduero\.es/, /risr\/([A-Z]{2}\d{3})/i],
  // Guadalquivir: enlace a su página de tiempo real con el punto tras «#» (p. ej. EmbalJA.aspx#E01 → «EmbalJA:E01»).
  ['saih-guadalquivir', 'SAIH Guadalquivir', true, /chguadalquivir\.es\/saih/, /saih\/([A-Za-z]+\.aspx#[A-Z]\d{2,3})/],
  // Júcar: se lee con el Observatorio GOTA del Ministerio, y solo las estaciones emparejadas en flow-gota.js. Las demás, enlace.
  ['saih-jucar', 'SAIH Júcar', (id) => !!gotaStation('saih-jucar', id), /saih\.chj\.es/, /aforos\/(\d+)/],
  // Galicia-Costa: JSON de MeteoGalicia con clave (METEOGALICIA_KEY en Cloudflare Pages, flow-meteogalicia.js).
  ['augas-galicia', 'Augas de Galicia', true, /meteogalicia\.gal/, /(?:Nest|idEst)=(\d+)/i],
  ['arso', 'ARSO (Eslovenia)', true, /arso\.gov\.si/, /\/(H\d{4})_/i],
  ['smhi', 'SMHI (Suecia)', true, /smhi\.se/, /stationid=(\d+)/i],
  // SYKE: API abierta con la media diaria (flow-nordic.js). El enlace de la hoja es la propia consulta.
  ['syke', 'SYKE (Finlandia)', true, /rajapinnat\.ymparisto\.fi/, /Paikka_Id(?:%20|\+)eq(?:%20|\+)(\d+)/i],
  // NVE: HydAPI con clave (NVE_API_KEY, flow-nordic.js). Pasar a true cuando esté la clave.
  ['nve', 'NVE (Noruega)', false, /sildre\.nve\.no/, /station\/(\d+\.\d+\.\d+)/i],
  // Piamonte: GeoJSON público con el nivel horario (flow-arpa.js).
  ['arpa-piemonte', 'ARPA Piemonte', true, /arpa\.piemonte\.it/, /CODTOT=(\d+)/i],
  // Toscana: nivel y caudal de la página de detalle de cada estación (flow-toscana.js).
  ['cfr-toscana', 'CFR Toscana', true, /cfr\.toscana\.it/, /id=(TOS\d+)/i],
  ['meteo-me', 'Meteo Montenegro', false, /meteo\.co\.me/, /[?&]s=([A-Z0-9]+)/i],
  ['hcmr', 'HCMR (Grecia)', false, /hcmr\.gr/, /station\/([a-z0-9-]+)/i],
  ['voda-hr', 'Hrvatske vode (Croacia)', false, /voda\.hr/, /postajaID=(\d+)/i],
  // DHMZ: tabla pública con el último nivel (flow-dhmz.js). Enlace a la tabla con el código tras «#» (…&jezik=en#7401).
  ['dhmz', 'DHMZ (Croacia)', true, /hidro\.dhz\.hr/, /#(\d{4})$/],
  // Austria: última lectura de la API abierta de ehyd.gv.at (flow-ehyd.js). Enlace a la estación en la web del Tirol o de Salzburgo.
  ['ehyd', 'ehyd.gv.at (Austria)', true, /hydro\.tirol\.gv\.at|salzburg\.gv\.at\/wasser\/hydro/, /[?&]station=(\d{6})/],
  ['riverapp', 'RiverApp', false, /riverapp\.net/, /station\/([0-9a-f]{24})/i],
  ['rivermap', 'Rivermap', false, /rivermap\.(org|ch)/, /uuid=([0-9a-f-]{36})/i],
  ['riverlevels-uk', 'riverlevels.uk', false, /riverlevels\.uk/, /riverlevels\.uk\/([a-z0-9-]+)/i],
  // Fuentes que aparecen en la hoja (17/12). Algunas solo dan un mapa o una portada: sin código de estación.
  // Tajo: como el Júcar (flow-gota.js). «estacion:AR21» o, en los enlaces nuevos, «#estacion=AR21», «#estacion=30628» o una suma, «#estacion=AR29-AR34».
  ['saih-tajo', 'SAIH Tajo', (id) => !!gotaStation('saih-tajo', id), /saihtajo\.chtajo\.es/, /estacion[:=]([A-Z]{2}\d{2}(?:-[A-Z]{2}\d{2})*|\d{5})/i],
  // Cantábrico: como el Júcar (flow-gota.js). Su visor no tiene dirección por estación: el código va detrás de «#estacion=».
  ['saih-cantabrico', 'SAI Cantábrico', (id) => !!gotaStation('saih-cantabrico', id), /saichcantabrico\.es/, /estacion[=:/]([A-Z0-9]+)/i],
  // ACA: API REST abierta (plataforma Sentilo). El enlace es el de la API del sensor de caudal:
  // https://aplicacions.aca.gencat.cat/sdim2/apirest/data/<provider>/<sensor> (lo propone scripts/gauge-suggest-aca.mjs).
  ['aca', 'ACA (Catalunya)', true, /aplicacions\.aca\.gencat\.cat\/sdim2\/apirest\/data\//, /apirest\/data\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/],
  ['aca', 'ACA (Catalunya)', false, /aca\.gencat\.cat/, /(?:estacio|station|sensor)[=:/]([A-Z0-9]+)/i],
  ['embalses', 'embalses.net (embalse)', false, /embalses\.net/, /pantano-(\d+)/i],
  ['queyraft', 'Queyraft (nivel del Guil)', false, /queyraft\.com/, /water-levels-on-the-(guil)/i],
  ['4-paddlers', '4-paddlers', false, /4-paddlers\.com/, /pegel\/online\/([a-z0-9-]+)/i],
  ['jadran-ba', 'AVP Jadransko more (Bosnia)', false, /jadran\.ba/, /vodomjerne_stanice\/\d+\/([A-Za-z-]+)/],
  // Cuenca del Sava: JSON horario de la última semana (flow-sources.js, «voda-ba»). Enlace: https://vodostaji.voda.ba/#2020
  ['voda-ba', 'AVP Sava (Bosnia)', true, /vodostaji\.voda\.ba/, /(?:#|stanica[=/])(\d{4}(?:-[A-Z])?)$/i],
  ['adafruit', 'Adafruit IO (medidor particular)', false, /io\.adafruit\.com/, /dashboards\/([a-z0-9-]+)/i],
];

export function gaugeStation(url) {
  if (!url) return null;
  for (const [src, name, api, host, code] of SOURCES) {
    if (!host.test(url)) continue;
    const m = url.match(code);
    const open = typeof api === 'function' ? !!m && api(m[1]) : api;
    return { src, id: m ? m[1] : null, api: open, name };
  }
  return null;
}

/**
 * Todos los medidores de un tramo. La celda medidorUrl puede llevar varios enlaces (uno por línea, o
 * separados por espacios, «|» o comas seguidas de otro enlace): cada uno es una fuente que se podrá elegir en el desplegable de la
 * ficha. El primero es el principal y lleva el nombre de la columna «Medidor».
 *   → [{ src, id, api, name, url, label }]
 */
export function gaugeStations(cell, label) {
  const urls = String(cell || '').split(/[\s|]+|,(?=\s*https?:)/).map((u) => u.trim()).filter((u) => /^https?:\/\//i.test(u));
  const out = [];
  for (const [i, u] of urls.entries()) {
    const st = gaugeStation(u);
    if (out.some((x) => x.url === u || (st?.id && x.src === st.src && x.id === st.id))) continue;
    out.push({
      // La API de la ACA devuelve JSON: para «ver en la fuente original», su visor público.
      src: st?.src || 'web', id: st?.id || null, api: !!(st?.api && st?.id), name: st?.name || hostName(u), url: st?.src === 'aca' && st?.id ? ACA_VIEWER : u,
      // En el SAIH Ebro manda el nombre de la hoja.
      label: (st?.src !== 'saih-ebro' && gotaStation(st?.src, st?.id)?.name) || (i === 0 && label && !/^https?:/i.test(label) ? label : (st?.src === 'voda-ba' && VODA_BA[st.id]) || (st?.src === 'dhmz' && DHMZ[st.id]) || null),
    });
  }
  // Si hay sensor de la ACA con API, sobra el enlace genérico a su visor.
  return out.some((x) => x.src === 'aca' && x.api) ? out.filter((x) => !(x.src === 'aca' && !x.id)) : out;
}
// Nombre de las estaciones del Sava, para distinguirlas en el desplegable cuando un tramo tiene más de una.
const VODA_BA = {
  2010: 'HS Martin Brod', 2020: 'HS Kulen Vakuf', 2031: 'HS Bihać', 2060: 'HS Bosanska Otoka', 2110: 'HS Drvar', 2120: 'HS Rmanj Manastir',
  2310: 'HS Ključ', 2320: 'HS Sanski Most', 3020: 'HS Daljan', 4220: 'HS Visoko (Fojnica)', 4410: 'HS Olovo', 4411: 'HS Bioštica',
  4420: 'HS Maoča', 5010: 'HS Goražde', 5101: 'HS Prača', 9017: 'HS Hrustovo', 9018: 'HS Sanica',
};
// Estaciones del DHMZ (Croacia) de los tramos de la hoja.
const DHMZ = {
  4022: 'Mrežnica - Juzbašići', 4042: 'Mrežnica - Mrzlo Polje', 7232: 'Cetina - Tisne Stine',
  7237: 'Zrmanja - Žegar', 7251: 'Zrmanja - Mokro Polje', 7401: 'Zrmanja - Muškovci',
};
const ACA_VIEWER ='https://aplicacions.aca.gencat.cat/aetr/vishid/';
const hostName = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'web'; } };

/**
 * Referencias revisadas editorialmente, independientes de los medidores propios y sus rangos.
 * Se recalculan también al reutilizar fichas de disco: eliminar la entrada elimina la referencia.
 */
export function applyGaugeReferences(sections, config) {
  for (const s of sections) {
    if (s.flow) delete s.flow.references;
    const refs = config[s.id];
    if (!refs?.length || s.kind !== 'river') continue;
    const own = stationsForFlow(s.flow);
    const out = [];
    for (const ref of refs) {
      const st = gaugeStations(ref.url, ref.label)[0];
      if (!st?.api || !st.id || !ref.label?.trim() || !ref.note?.trim()) throw new Error(`Referencia de caudal inválida: ${s.id}`);
      const same = x => x.src === st.src && x.id === st.id;
      if (out.some(same)) continue;
      if (own.some(same)) {
        if (!ref.replacesOwn) continue;
        dropOwnStation(s.flow, same);
      }
      out.push({ ...st, note: ref.note, ...(ref.direct ? { direct: true } : {}), ...(ref.sourceSection ? { sourceSection: ref.sourceSection } : {}) });
    }
    if (out.length) (s.flow ||= {}).references = out;
  }
}

/** `replacesOwn`: el medidor de la hoja está fuera del tramo y pasa a orientativo (sin rangos, colores ni avisos). */
function dropOwnStation(flow, same) {
  const rest = stationsForFlow(flow).filter(x => !same(x));
  delete flow.station;
  if (rest.length) { flow.stations = rest; flow.gauge = rest[0].label || null; flow.gaugeUrl = rest[0].url; return; }
  delete flow.stations;
  flow.gauge = null;
  flow.gaugeUrl = null;
}

/** Estación oficial cercana de un tramo importado de RiverMap (scripts/rivermap-gauges.json): nunca lleva rangos, colores ni avisos. `direct` = está en el propio tramo; si no, es orientativa. */
export function applyRiverMapGauge(s, g) {
  const st = g && gaugeStation(g.url);
  const src = g?.src === 'ehyd' ? { src: 'ehyd', id: g.id, api: /^\d{6}$/.test(g.id), name: 'ehyd.gv.at (Austria)' } : st;
  if (!src?.api || !src.id || src.src !== g.src || src.id !== g.id || !g.note || s.kind !== 'river') return;
  (s.flow ||= {}).references = [{ ...src, url: g.url, label: g.label || null, note: g.note, ...(g.direct ? { direct: true } : { unconfirmed: true }) }];
}

/** El medidor para el que RiverMap dio el rango: con él sí hay nivel y colores (functions/_lib/flow-rivermap-red.js). Va delante de la referencia. */
export function applyRiverMapStation(s) {
  const id = s.links?.rivermapGauge?.match(/calibration\/([0-9a-f-]{36})/)?.[1];
  if (id && s.kind === 'river') (s.flow ||= {}).stations = [{ src: 'rivermap', id, api: true, name: 'Medidor de RiverMap', label: null, url: `https://graph.rivermap.org/calibration/${id}` }];
}
/**
 * Tramos nuestros que están en RiverMap: su medidor se añade el último, así que cuenta si los de la hoja no dan lectura; va el primero
 * si el rango solo vale en él (`rangeGauge`, scripts/range-gauge.mjs). Su rango es
 * solo el de RiverMap. gaugeOf(id de RiverMap) → { station, indirect }. Se recalcula también al reutilizar fichas de disco.
 */
export function applyOwnRiverMap(sections, gaugeOf) {
  for (const s of sections) {
    if (s.flow?.stations) {
      s.flow.stations = s.flow.stations.filter((x) => !(x.src === 'rivermap' && x.api));
      if (!s.flow.stations.length) delete s.flow.stations;
    }
    if (s.kind && s.kind !== 'river') continue;
    const g = gaugeOf(s.links?.rivermap?.match(/[?&](?:id|inf)=(\d+)/)?.[1]), id = String(g?.station || '').toLowerCase();
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) continue;
    const eb = Object.keys(EBRO_UUID).find((k) => EBRO_UUID[k] === id);
    if (eb && s.flow?.stations?.some((x) => x.src === 'saih-ebro' && x.id === eb)) continue; // ya es la de la hoja
    ((s.flow ||= {}).stations ||= stationsForFlow(s.flow))[s.flow.rangeGauge === 'rivermap' ? 'unshift' : 'push']({ src: 'rivermap', id, api: true, name: g.indirect ? 'Medidor de RiverMap (indirecto: lejos del tramo o en otro río)' : 'Medidor de RiverMap', label: null, url: `https://graph.rivermap.org/calibration/${id}` });
  }
}
/** /data/rivermap-medidores.json: { <UUID>: { <tramo>: [magnitud, mín, ideal mín, ideal máx, máx] | null } }. */
export function riverMapGaugeMap(imported) {
  const out = {};
  for (const s of [...imported].sort((a, b) => a.id.localeCompare(b.id))) {
    const st = s.flow?.stations?.find((x) => x.src === 'rivermap' && x.api);
    if (!st) continue;
    const r = s.flow.ranges?.find((x) => x.src === 'Rivermap');
    (out[st.id] ||= {})[s.id] = r ? [r.on, r.min, r.gmin, r.gmax, r.max].map((v) => v ?? null) : null;
  }
  return out;
}

/** Lista de estaciones con API para el recolector de caudales (/data/flow-stations.json). */
export function flowStationList(sections, imported = []) {
  const map = new Map();
  for (const s of sections) {
    for (const st of [...(s.flow?.stations || []), ...(s.flow?.references || [])]) {
      if (st.src === 'rivermap') continue; // se leen todas juntas: /data/rivermap-medidores.json
      const reference = (s.flow?.references || []).includes(st);
      // El SAIH Ebro entra aunque aún no se muestre en las fichas: así el recolector ya puede guardar lecturas.
      if (!st.api && !(st.src === 'saih-ebro' && st.id)) continue;
      const k = `${st.src}:${st.id}`;
      const e = map.get(k) || { src: st.src, id: st.id, name: st.label || null, url: st.url, tramos: [] };
      if (reference) {
        const ids = (e.referenceTramos ||= []);
        if (!ids.includes(s.id)) ids.push(s.id);
      } else if (!e.tramos.includes(s.id)) e.tramos.push(s.id);
      map.set(k, e);
    }
  }
  // Referencias de los tramos importados de RiverMap: `lazy` = son cientos, así que se leen cuando alguien abre la ficha
  // y, para la capa de caudal, cada unas 3 h desde el recolector. No cuentan como atrasadas. En `referenceTramos`, como toda referencia, van sin rangos ni avisos.
  for (const s of imported) {
    for (const st of s.flow?.references || []) {
      if (!st.api) continue;
      const k = `${st.src}:${st.id}`;
      if (!map.has(k)) map.set(k, { src: st.src, id: st.id, name: st.label || null, url: st.url, tramos: [], lazy: true });
      const ids = (map.get(k).referenceTramos ||= []);
      if (!ids.includes(s.id)) ids.push(s.id);
    }
  }
  return [...map.values()].sort((a, b) => `${a.src}:${a.id}`.localeCompare(`${b.src}:${b.id}`));
}

/**
 * 54 · Avisos por caudal (/data/flow-alerts.json): tramos que se pueden vigilar porque tienen estación con
 * API y rango de navegación. Lo lee /api/push/flow-alerts para decidir cuándo un tramo «está en su punto».
 * Mismos datos y mismo orden de rangos que el resumen de la ficha (public/js/flow-live.js).
 */
export function flowAlertList(sections) {
  const out = [];
  for (const s of sections) {
    if (s.kind && s.kind !== 'river') continue;
    // Solo la estación principal: el rango no vale para las demás.
    const usable = (s.flow?.stations || []).filter((st) => st.id && st.src !== 'rivermap' && (st.api || (st.src === 'saih-ebro' && (gotaStation(st.src, st.id) || hasEbro(st.id)))));
    const key = (st) => `${st.src}:${st.id}`;
    // Con varias del SAIH Ebro, la principal es la del rango (rangeStation), aunque no sea la primera.
    const main = (usable[0]?.src === 'saih-ebro' && usable.find((st) => key(st) === s.flow.rangeStation)) || usable[0];
    const stations = main ? [key(main)] : [];
    // SAIH Ebro: solo los rangos que son de esta estación (igual que rangesFor en public/js/flow-live.js).
    // Un rango que solo vale en el medidor de RiverMap no se juzga con el nuestro.
    const mine = (r) => !(r.src === 'Rivermap' && s.flow.rangeGauge === 'rivermap') && (main?.src !== 'saih-ebro' || (fromSheet(r) && s.flow.stations[0].id === main.id) || (r.src === 'Rivermap' && s.flow.rangeStation === stations[0]));
    const ranges = (s.flow?.ranges || []).filter(mine).map(({ src, on, min, gmin, gmax, max }) => ({ src, on, min, gmin, gmax, max }));
    if (!stations.length || !ranges.length) continue;
    out.push({ id: s.id, river: s.river, section: s.section || null, grade: s.grade || null, url: s.page || `/?t=${encodeURIComponent(s.id)}`, stations, ranges });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** Todas las estaciones de una ficha, con compatibilidad con el formato antiguo de una sola. */
export function stationsForFlow(flow) {
  if (flow?.stations?.length) return flow.stations;
  if (flow?.station?.id) {
    const st = gaugeStation(flow.gaugeUrl);
    return [{ ...st, ...flow.station, url: flow.gaugeUrl || null }];
  }
  return gaugeStations(flow?.gaugeUrl, flow?.gauge);
}

/** Existe al menos una estación identificada con API, aunque no sea el primer enlace. */
export function hasApiGauge(flow) {
  return stationsForFlow(flow).some((st) => st.id && st.api);
}

/** Resumen para la auditoría: todas las fuentes por tramo, sin contar dos veces el mismo tramo o estación. */
export function gaugeSummary(sections) {
  const bySource = {};
  const generic = [];
  const unknown = [];
  let withGauge = 0;
  let withApi = 0;
  const missing = [];
  const references = [];
  let withReference = 0, referenceOnlyApi = 0;
  for (const s of sections) {
    const stations = stationsForFlow(s.flow);
    const refs = s.flow?.references || [];
    if (refs.length) {
      withReference++;
      if (!hasApiGauge(s.flow)) referenceOnlyApi++;
      for (const st of refs) {
        references.push({ id: s.id, r: s.river, s: s.section, c: s.country, url: st.url, src: st.src, code: st.id, label: st.label, note: st.note, sourceSection: st.sourceSection || null, api: !!st.api });
        const b = (bySource[st.src] ||= { name: st.name, api: false, tramos: new Set(), stations: new Set() });
        b.references ||= new Set();
        b.references.add(s.id);
        b.stations.add(st.id);
        b.api ||= !!st.api;
      }
    }
    if (!stations.length) {
      if (s.verified && s.kind === 'river') missing.push({ id: s.id, r: s.river, s: s.section, c: s.country });
      continue;
    }
    withGauge++;
    if (hasApiGauge(s.flow)) withApi++;
    const hasConcrete = stations.some((st) => st.id);
    for (const st of stations) {
      const row = { id: s.id, r: s.river, s: s.section, url: st.url };
      if (!st.src || st.src === 'web') {
        if (!hasConcrete && st.url) unknown.push(row);
        continue;
      }
      const b = (bySource[st.src] ||= {
        name: st.name || SOURCES.find(([src]) => src === st.src)?.[1] || st.src,
        api: false, tramos: new Set(), stations: new Set(),
      });
      b.tramos.add(s.id);
      if (st.id) {
        b.stations.add(st.id);
        b.api ||= !!st.api;
      } else if (!hasConcrete && st.url) {
        generic.push({ ...row, src: st.src });
      }
    }
  }
  return {
    withGauge, withApi, withReference, referenceOnlyApi, references, missing: missing.length,
    bySource: Object.fromEntries(Object.entries(bySource).sort((a, b) => b[1].tramos.size - a[1].tramos.size)
      .map(([k, v]) => [k, { name: v.name, api: v.api, tramos: v.tramos.size, estaciones: v.stations.size, orientativos: v.references?.size || 0 }])),
    generic, unknown, missingList: missing,
  };
}
