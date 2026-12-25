/**
 * Caudales de los SAIH a través del Observatorio GOTA, el visor del Ministerio (MITECO) que reúne los de todas las confederaciones:
 * https://observatorioagua.miteco.es/hidrologia/
 *
 * Para las cuencas cuya web no podemos leer. Júcar: saih.chj.es pide una comprobación del navegador, que no se esquiva.
 * Cantábrico: su servicio de datos no admite peticiones de fuera de su web.
 * El código de la estación sigue siendo el del SAIH (el del enlace de la hoja); aquí se empareja con el identificador de GOTA.
 *
 * Es el servicio del propio visor, sin documentar: puede cambiar sin aviso. Da una lectura cada 10 min, con el retraso de cada cuenca
 * (Júcar, unos 35 min; Cantábrico, entre 15 y 70), y no deja pedir un mes seguido (HTTP 403): se piden como mucho 48 h y el resto lo va guardando la guía.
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
};
export const gotaStation = (src, id) => (Object.hasOwn(GOTA, src) && Object.hasOwn(GOTA[src], id) ? GOTA[src][id] : null);

/** { dates: [ISO], values: [n], productUnits } → [[t, valor]]. Otra unidad u otra forma: error, para no enseñar un dato equivocado. */
export function gotaRows(j, unit) {
  if (!Array.isArray(j?.dates) || !Array.isArray(j.values) || j.dates.length !== j.values.length) throw new Error('GOTA: respuesta no válida');
  if (j.dates.length && j.productUnits !== unit) throw new Error(`GOTA: unidad inesperada (${String(j.productUnits).slice(0, 12)})`);
  return j.dates.map((d, i) => [Date.parse(d), j.values[i]])
    .filter(([t, v]) => Number.isFinite(t) && typeof v === 'number' && Number.isFinite(v) && (unit !== 'm³/s' || v >= 0));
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
    const [q, h] = await Promise.allSettled([read(FLOW, st.el, from, now, 'm³/s'), read(LEVEL, st.el, from, now, 'm')]);
    // El nivel es un extra: sin caudal se avisa del fallo, que es lo que se usa en los tramos.
    if (q.status === 'rejected') throw q.reason;
    const m = new Map(q.value.map(([t, v]) => [t, { t, q: v, h: null }]));
    for (const [t, v] of h.status === 'fulfilled' ? h.value : []) (m.get(t) || m.set(t, { t, q: null, h: null }).get(t)).h = v;
    return { points: [...m.values()].sort((a, b) => a.t - b.t) };
  };
}
