/**
 * Caudales de los SAIH a través del Observatorio GOTA, el visor del Ministerio (MITECO) que reúne los de todas las confederaciones:
 * https://observatorioagua.miteco.es/hidrologia/
 *
 * Para las cuencas cuya web no podemos leer. Júcar: saih.chj.es pide una comprobación del navegador, que no se esquiva.
 * Cantábrico: su servicio de datos no admite peticiones de fuera de su web. Tajo: su web no tiene servicio de datos ni enlaces por estación.
 * Ebro: su servidor no contesta a Cloudflare ni a GitHub; aquí llega cada 15 min, con unos 20 de retraso (flow-saih-ebro.js).
 * El código de la estación sigue siendo el del SAIH (el del enlace de la hoja); aquí se empareja con el identificador de GOTA.
 *
 * Es el servicio del propio visor, sin documentar: puede cambiar sin aviso. Da una lectura cada 10 min, con el retraso de cada cuenca
 * (Júcar, unos 35 min; Cantábrico, entre 15 y 70; Tajo, unas 2 h y cada 15 min), y no deja pedir un mes seguido (HTTP 403): se piden como mucho 48 h y el resto lo va guardando la guía.
 */
const API = 'https://observatorioagua.miteco.es/api/Historical/chart/product';
const FLOW = '01928f80-65ec-75e6-bddc-6daa2b7c51f1', LEVEL = '01928f80-65ec-7479-95cb-288f07921f44';
const HOUR = 36e5, WINDOW = 48 * HOUR;

/** Fuente → código del SAIH → { el: identificador en GOTA, roea: código en el Anuario de Aforos (histórico) }. */
export const GOTA = {
  'saih-jucar': {
    12962: { el: '01961577-5a06-709f-9abd-c5c078c3002e', roea: 8130, name: 'Salida de Contreras' }, // Cabriel
    2726: { el: '01961577-5a17-7fba-86ba-97853e9d8c11', roea: 8145, name: 'Salida de Arenós' }, // Mijares
    2725: { el: '01961577-5a09-7c09-8ac9-3d3981e90c41', roea: 8134, name: 'Los Cantos (entrada de Arenós)' }, // Mijares
    16687: { el: '01961577-59fb-7af5-bb4d-00794b5c8802', roea: 8119, name: 'Salida de Sichar' }, // Mijares
    13670: { el: '01961577-5967-79a3-b6b5-6c5946e44ab6', roea: 8018, name: 'Zagra' }, // Turia
    13917: { el: '01961577-5a37-7f09-8251-939a5c12496e', roea: null, name: "Vall d'Alba" }, // Rambla de la Viuda
  },
  // Cantábrico: el código es el número de la estación, el mismo en su visor, en GOTA y en el Anuario. Sin `roea`, solo dan nivel.
  'saih-cantabrico': {
    1193: { el: '01961577-4652-7664-b4f4-db3d2ee9f2ec', roea: null, name: 'La Gándara' }, // Gándara
    1201: { el: '01961577-4657-75e3-8dae-1045af035e7b', roea: 1201, name: 'Ramales' }, // Asón
    1247: { el: '01961577-4689-796f-a11b-11adfdc2762c', roea: null, name: 'Fresneda' }, // Saja
    1268: { el: '01961577-469d-7863-bc5a-b7d9d3ac6c85', roea: 1268, name: 'Puentellés' }, // Deva
    1269: { el: '01961577-469f-7f72-9acf-bd32a2e3c7b4', roea: null, name: 'Panes' }, // Deva, ya con el Cares
    1274: { el: '01961577-46a4-70b2-8f44-d00a05729d3a', roea: 1274, name: 'Poncebos' }, // Cares
    1276: { el: '01961577-46a6-763b-a001-e4cfc9564e3d', roea: 1276, name: 'Mier' }, // Cares
    1292: { el: '01961577-46b5-791e-8e79-924a60924005', roea: 1292, name: 'Arriondas' }, // Sella, ya con el Piloña
    1293: { el: '01961577-46b7-7585-9939-0700e795137a', roea: 1293, name: 'Pervis' }, // Sella
    1296: { el: '01961577-46bb-7814-917c-5abd1ee35fa0', roea: 1296, name: 'Sobrefoz' }, // Ponga
    1298: { el: '01961577-46be-7b0b-ad06-10b15c494b5d', roea: null, name: 'Santillán' }, // Ponga
    1299: { el: '01961577-46c0-7e79-b09f-c5435b1ed8d8', roea: 1299, name: 'Santianes' }, // Sella
  },
  // Tajo: código AR del SAIH; las que no tienen, el número de GOTA. Los códigos unidos con «-» son la suma de caudales de varios ríos que se juntan
  // justo antes del tramo (el rango del libro se dio para esa suma): solo hay valor si todas las estaciones dan lectura a la misma hora.
  'saih-tajo': {
    AR04: { el: '01961577-4f63-75a7-823a-87f04c51dde5', roea: null, name: 'La Ruidera' }, // Guadiela
    AR06: { el: '01961577-4f8a-7a66-a08d-6d6629a0c7cd', roea: 3218, name: 'Miranda del Castañar' }, // Francia
    AR16: { el: '01961577-4f73-7ce8-b7af-1fa74feb55a5', roea: 3153, name: 'Valdepeñas de la Sierra' }, // Jarama
    AR21: { el: '01961577-4f78-7f9d-aaa8-a10c7566f4a4', roea: 3231, name: 'Navaluenga' }, // Alberche
    AR28: { el: '01961577-4f5f-7bb1-b8e7-10a387d93475', roea: null, name: 'La Iglesuela' }, // Tiétar
    AR29: { el: '01961577-4e65-7bbb-887d-db94f4bd27e1', roea: 3161, name: 'Ramacastañas' }, // Tiétar, antes del Arenal
    AR34: { el: '01961577-4f88-7fc4-a566-9e5deaa2236b', roea: null, name: 'Arenas de San Pedro' }, // Arenal
    AR35: { el: '01961577-4e86-7d99-ad67-6f44369b260e', roea: 3182, name: 'Garcibuey' }, // Alagón
    AR37: { el: '01961577-4f5b-7d90-bded-af2d6d2a6dcf', roea: null, name: 'Los Cotos' }, // Cuerpo de Hombre
    AR42: { el: '01961577-4f91-7b56-a968-2e330c8473fd', roea: 3146, name: 'El Torno' }, // Jerte
    AR50: { el: '01961577-4f9e-729f-b3b8-ab0a6c07ab5e', roea: 3168, name: 'Molino Buitrera' }, // Almonte
    29067: { el: '01961577-4dbe-7f3f-bbc7-58e8323c3862', roea: 3002, name: 'El Paular' }, // Lozoya
    29461: { el: '01961577-5026-75c1-aa9a-61e4d443d745', roea: 3940, name: 'Galisteo' }, // Alagón
    30243: { el: '01961577-4e02-7ec0-897c-9d24d014dddf', roea: 3049, name: 'Matallana' }, // Jarama
    30628: { el: '01961577-4dfd-7753-8075-3d73b2e7b2e5', roea: 3045, name: 'Priego' }, // Escabas
    31279: { el: '01961577-4dc2-7d31-84c6-949bc03c0e82', roea: 3005, name: 'Trillo' }, // Tajo, muy aguas abajo del Alto Tajo
    39159: { el: '01961577-4f59-7c10-b778-5cc820198643', roea: 3502, name: 'Pozo del Rey' }, // Tiétar
    'AR29-AR34': { sum: ['AR29', 'AR34'], roea: null, name: 'Tiétar en Ramacastañas + Arenal' },
    'AR35-AR06-AR37': { sum: ['AR35', 'AR06', 'AR37'], roea: null, name: 'Alagón + Francia + Cuerpo de Hombre' },
  },
  // Ebro: el código es el del SAIH (en GOTA, «ES091_A059»). Sin `roea`: su histórico lo da el propio SAIH (flow-ebro.js).
  // No está E051 (Canelles): es un embalse, sin caudal ni nivel de río. Identificadores: https://observatorioagua.miteco.es/api/Map/product/element
  'saih-ebro': {
    A017: { el: '019e97a2-f9ea-746e-8b1f-e3bb59000e7e', roea: null, name: 'Cinca en Fraga' }, // nivel parado desde el 24/12/2026: lo da RiverMap
    A026: { el: '019e97a3-1aee-7cf5-b7ba-f182605a6cf2', roea: null, name: 'Ebro en Arroyo' },
    A027: { el: '019e97a3-1d7e-7d88-9e5c-0821f15f1a30', roea: null, name: 'Ebro en Tortosa' },
    A034: { el: '019e97a3-2a6a-7a04-bb50-8b37ec292f84', roea: null, name: 'Najerilla en Mansilla' },
    A040: { el: '019e97a3-34bf-7054-b437-29226753e7f5', roea: null, name: 'Ara en Boltaña' },
    A047: { el: '019e97a3-3af7-78b2-b8f8-dfc995772ae8', roea: null, name: 'Isábena en Capella' },
    A059: { el: '019e97a3-4eb3-7f1d-9a1e-0707b97a5cc5', roea: null, name: 'Gállego en Santa Eulalia' },
    A061: { el: '019e97a3-5148-73f3-befe-a4fef81fba04', roea: null, name: 'Aragón Subordán en Javierregay' },
    A062: { el: '019e97a3-5351-7e23-b8e2-08325cb66606', roea: null, name: 'Veral en Biniés' },
    A064: { el: '019e97a3-5753-767d-a710-ba32b21f2bf2', roea: null, name: 'Salazar en Aspurz' },
    A070: { el: '019e97a3-6138-7a09-a1a2-baf6a9594593', roea: null, name: 'Urederra en Eraul' },
    A092: { el: '019e97a3-815c-74a0-8b49-3a40261f1fdc', roea: null, name: 'Nela en Trespaderne' },
    A093: { el: '019e97a3-8355-7871-857d-d2fe4ab908c7', roea: null, name: 'Oca en Oña' },
    A102: { el: '019e97a3-94d8-7937-ae5d-2876a03ab0c3', roea: null, name: 'Noguera Pallaresa en Collegats' },
    A145: { el: '019e97a3-b2bf-77ae-9b9a-1a397edce99a', roea: null, name: 'Ésera en Eriste' },
    A163: { el: '019e97a3-c298-711d-b1c3-bab25becee43', roea: null, name: 'Ebro en Ascó' },
    A166: { el: '019e97a3-c674-7b03-bba5-c031f112dd9b', roea: null, name: 'Jerea en Virués' },
    A172: { el: '019e97a3-ca80-7016-8baf-6850225af336', roea: null, name: 'Cinca en Lafortunada' },
    A252: { el: '019e97a3-f7f9-780e-9bd3-43d8e7f8e750', roea: null, name: 'Noguera Pallaresa en Escaló' },
    A258: { el: '019e97a4-0018-75f9-80c2-13f692edc480', roea: null, name: 'Ésera en Campo' },
    A381: { el: '019e97a4-714d-70cb-8912-2a385c49b329', roea: null, name: 'Ésera en el congosto de Olvena' },
    A383: { el: '019e97a4-715a-7e8a-b9a5-6dd03ac3845e', roea: null, name: 'Ara en Broto' }, // solo nivel
  },
};
export const gotaStation = (src, id) => (Object.hasOwn(GOTA, src) && Object.hasOwn(GOTA[src], id) ? GOTA[src][id] : null);

/** { dates: [ISO], values: [n], productUnits } → [[t, valor]]. Otra unidad u otra forma: error, para no enseñar un dato equivocado. */
export function gotaRows(j, unit) {
  if (!Array.isArray(j?.dates) || !Array.isArray(j.values) || j.dates.length !== j.values.length) throw new Error('GOTA: respuesta no válida');
  if (j.dates.length && j.productUnits !== unit) throw new Error(`GOTA: unidad inesperada (${String(j.productUnits).slice(0, 12)})`);
  return j.dates.map((d, i) => [Date.parse(d), j.values[i]])
    .filter(([t, v]) => Number.isFinite(t) && typeof v === 'number' && Number.isFinite(v) && (unit !== 'm³/s' || v >= 0));
}

/** Suma de varias series [[t, q]]: solo las horas que están en todas. El nivel no se puede sumar. */
export function sumRows(series) {
  const rest = series.slice(1).map((x) => new Map(x));
  return series[0].filter(([t]) => rest.every((m) => m.has(t)))
    .map(([t, q]) => ({ t, q: Math.round(rest.reduce((a, m) => a + m.get(t), q) * 1000) / 1000, h: null })).sort((a, b) => a.t - b.t);
}

async function read(product, el, from, to, unit) {
  let r;
  try {
    r = await fetch(`${API}/${product}/element/${el}?from=${new Date(from).toISOString()}&to=${new Date(to).toISOString()}`, {
      headers: { accept: 'application/json', 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat; info@packrafting.cat)' },
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'GOTA no responde (20 s)' : `GOTA: no se ha podido conectar (${String(e?.message || e).slice(0, 80)})`);
  }
  if (!r.ok) throw new Error(`GOTA: HTTP ${r.status}`);
  const j = await r.json().catch(() => null);
  return gotaRows(j, unit);
}

/** Adaptador para functions/_lib/flow-sources.js. */
export function gotaFetch(src) {
  return async (id, since) => {
    const st = gotaStation(src, id);
    if (!st) throw new Error(`GOTA: la estación ${id} no está emparejada`);
    const now = Date.now(), from = Math.max(since || 0, now - WINDOW);
    if (st.sum) return { points: sumRows(await Promise.all(st.sum.map((k) => read(FLOW, GOTA[src][k].el, from, now, 'm³/s')))) };
    const [q, h] = await Promise.allSettled([read(FLOW, st.el, from, now, 'm³/s'), read(LEVEL, st.el, from, now, 'm')]);
    // El nivel es un extra: sin caudal se avisa del fallo, que es lo que se usa en los tramos.
    if (q.status === 'rejected') throw q.reason;
    const m = new Map(q.value.map(([t, v]) => [t, { t, q: v, h: null }]));
    for (const [t, v] of h.status === 'fulfilled' ? h.value : []) (m.get(t) || m.set(t, { t, q: null, h: null }).get(t)).h = v;
    return { points: [...m.values()].sort((a, b) => a.t - b.t) };
  };
}
