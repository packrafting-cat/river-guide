/**
 * Galicia-Costa: red de aforos de Augas de Galicia y MeteoGalicia (servicio JSON con clave personal).
 * Documentación: https://meteo-estaticos.xunta.gal/datosred/infoweb/aforos/json/JSON_Aforos_Estado_Actual_es.pdf
 *
 * La clave (METEOGALICIA_KEY, secreto de Cloudflare Pages) viaja en la URL y la revocan si se expone. Por eso aquí
 * ningún error lleva la URL, el cuerpo de la respuesta ni el mensaje original de fetch, y no se siguen
 * redirecciones (llevarían la clave a otra dirección). Los errores se guardan en D1 y salen en /api/flow/status.
 *
 * Una sola petición trae el estado actual de toda la red: se comparte entre estaciones durante 10 min, que es
 * cada cuánto mide la red. La serie se forma con las lecturas que guarda la guía.
 */
const URL_ACTUAL = 'https://servizos.meteogalicia.gal/mgafos/json/estadoActual.action';
const TTL_OK = 10 * 60e3, TTL_ERROR = 2 * 60e3;

/**
 * Los enlaces de la hoja usan el número antiguo (Nest=30552: 30 + código de estación 552) y la red tiene también
 * códigos nuevos (140530). Se acepta cualquiera de los dos. Tabla de Augas de Galicia, consultada el 23/12/2026:
 * https://augasdegalicia.xunta.gal/docs/7/7?content=%2FPortal-Web%2FContidos_Augas_Galicia%2FSeccions%2Frede-aforos%2Fseccion.html&std=descripcion.html
 */
const NEW_CODE = { 30440: '141640', 30441: '141670', 30544: '140510', 30546: '140515', 30552: '140530', 30554: '140540' };
const RIVER = { 30440: /\bSor\b|Mañón/i, 30441: /\bSor\b|Mañón/i, 30544: /\bUlla\b/i, 30546: /Arnego|Agolada/i, 30552: /Deza|Silleda/i, 30554: /\bUlla\b/i };

const num = (v) => {
  if (v == null || String(v).trim() === '') return null;
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) && n > -9999 ? n : null;
};

/** «2026-12-23T12:40:00» o «23/12/2026 12:40», siempre en UTC → milisegundos, o null. */
export function parseUtc(s) {
  const x = String(s ?? '').trim();
  let m = x.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) { const d = x.match(/^(\d{2})\/(\d{2})\/(\d{4})[T ](\d{2}):(\d{2})/); if (d) m = [d[0], d[3], d[2], d[1], d[4], d[5]]; }
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

/** Lectura de una estación dentro de la respuesta de toda la red. */
export function readStation(list, id) {
  const ids = [String(id), NEW_CODE[id]].filter(Boolean);
  const e = list.find((x) => ids.includes(String(x.idEstacion))) || list.find((x) => ids.includes(String(x.codigo)));
  if (!e) {
    // Para el diagnóstico: las estaciones del mismo río, por si han cambiado de número (solo código y nombre).
    const river = RIVER[id];
    const near = list.filter((x) => river && river.test(String(x.estacion))).map((x) => `${x.idEstacion} ${x.estacion}`);
    throw new Error(`MeteoGalicia: la estación ${id} no está ahora en servicio (${list.length} en la red; del mismo río: ${near.join(', ') || 'ninguna'})`.slice(0, 250));
  }
  const t = parseUtc(e.dataUTC);
  const q = num(e.valorCaudal);
  if (t == null) throw new Error(`MeteoGalicia: la estación ${id} no trae fecha`);
  if (q == null) throw new Error(`MeteoGalicia: la estación ${id} no da caudal ahora`);
  // valorNivel no se guarda: la documentación no dice en qué unidad viene y un error sería de 100 veces.
  return { t, q, h: null };
}

let shared = null;   // { key, until, list: Promise }
async function load(key) {
  let r;
  try {
    r = await fetch(`${URL_ACTUAL}?cod=${encodeURIComponent(key)}`, {
      headers: { accept: 'application/json', 'user-agent': 'TheRiverGuide/1.0' },
      redirect: 'manual', signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'MeteoGalicia no responde (20 s)' : 'MeteoGalicia: no se ha podido conectar');
  }
  if (!r.ok) throw new Error(`MeteoGalicia: HTTP ${r.status}`);
  let list;
  try { list = (await r.json())?.listEstadoActual; } catch { /* sin detalle: el mensaje original puede traer parte de la respuesta */ }
  if (!Array.isArray(list)) throw new Error('MeteoGalicia: respuesta no válida (¿clave incorrecta o servicio parado?)');
  return list;
}
function network(key) {
  if (shared && shared.key === key && Date.now() < shared.until) return shared.list;
  const entry = { key, until: Date.now() + TTL_OK, list: load(key) };
  entry.list.catch(() => { entry.until = Math.min(entry.until, Date.now() + TTL_ERROR); });
  shared = entry;
  return entry.list;
}
/** Solo para las pruebas. */
export const resetNetwork = () => { shared = null; };

export const augasGalicia = {
  name: 'Augas de Galicia · MeteoGalicia', country: 'España',
  credit: 'MeteoGalicia y Augas de Galicia (Xunta de Galicia)', home: 'https://servizos.meteogalicia.gal/mgafos/estacions/estacions.action?request_locale=es',
  license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.es',
  // CC BY-SA pide decir qué se ha cambiado y mantener la licencia en lo derivado.
  changes: 'La guía guarda una lectura cada 30 min, calcula medias y tendencias e incorpora los resúmenes históricos oficiales (excluye valores no válidos). Esta serie se comparte con la misma licencia.',
  page: (id) => `https://servizos.meteogalicia.gal/mgafos/estacionshistorico/historico.action?idEst=${NEW_CODE[id] || id}`,
  async fetch(id, since, env) {
    const key = String(env?.METEOGALICIA_KEY || '').trim();
    if (!key) throw new Error('Falta la clave de MeteoGalicia (METEOGALICIA_KEY)');
    return { points: [readStation(await network(key), id)] };
  },
};
