/**
 * Galicia-Costa: red de aforos de MeteoGalicia y Augas de Galicia (servicio JSON «estadoActual»).
 * Solo el estado actual (último caudal y nivel): la serie se forma con las lecturas que guardamos.
 * Datos nuevos cada 10 min (más 2–3 de proceso); piden no consultar más a menudo. La guía lee cada 20 min como mucho.
 * Clave personal en la variable secreta METEOGALICIA_KEY de Cloudflare Pages: nunca en el código ni en los errores.
 */
const num = (v) => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > -9999 ? n : null;
};

/** Estructura de una respuesta inesperada, para el diagnóstico: solo nombres de campos y códigos de estación, nunca otros valores. */
const shape = (j) => {
  if (!j || typeof j !== 'object') return `respuesta: ${typeof j}`;
  const list = Array.isArray(j) ? j : Object.values(j).find(Array.isArray);
  const ids = (list || []).map((x) => x?.idEstacion ?? x?.ide ?? x?.id).filter((x) => /^\d+$/.test(String(x))).slice(0, 12);
  return `campos: ${Object.keys(j).slice(0, 6).join(',')}; filas: ${list ? list.length : 'no'}; de fila: ${Object.keys(list?.[0] || {}).join(',')}; códigos: ${ids.join(',')}`.slice(0, 230);
};

export function parseGalicia(j, id) {
  const list = j?.listEstadoActual || [];
  // Nunca la lectura de otra estación: sin coincidencia, solo vale una fila única que no diga de qué estación es.
  const e = list.find((x) => String(x.idEstacion) === String(id)) || (list.length === 1 && list[0].idEstacion == null ? list[0] : null);
  if (!e) throw new Error(`MeteoGalicia: sin datos de la estación ${id} (${shape(j)})`);
  const t = Date.parse(`${String(e.dataUTC).slice(0, 19)}Z`);
  if (!Number.isFinite(t)) throw new Error(`MeteoGalicia: lectura sin fecha en la estación ${id}`);
  const h = num(e.valorNivel);
  return [{ t, q: num(e.valorCaudal), h: h == null ? null : h / 100 }]; // nivel en cm
}

export const augasGalicia = {
  name: 'Augas de Galicia · MeteoGalicia', country: 'España',
  license: 'CC BY-SA 4.0 (red de aforos de MeteoGalicia y Augas de Galicia)', credit: 'MeteoGalicia · Augas de Galicia (Xunta de Galicia)',
  home: 'https://servizos.meteogalicia.gal/mgafos/estacions/estacions.action?request_locale=es',
  page: (id) => `https://servizos.meteogalicia.gal/mgafos/estacionshistorico/historico.action?idEst=${id}`,
  async fetch(id, since, env) {
    const key = env?.METEOGALICIA_KEY?.trim();
    if (!key) throw new Error('Falta la clave de MeteoGalicia (METEOGALICIA_KEY)');
    let j;
    // Los errores se publican en /api/flow/status y la clave va en la URL: solo mensajes propios.
    try {
      const r = await fetch(`https://servizos.meteogalicia.gal/mgafos/json/estadoActual.action?cod=${encodeURIComponent(key)}&idEst=${encodeURIComponent(id)}`, { headers: { accept: 'application/json', 'user-agent': 'TheRiverGuide/1.0' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw Object.assign(new Error(), { status: r.status });
      j = await r.json();
    } catch (e) {
      if (e?.name === 'TimeoutError') throw e;
      throw new Error(e?.status ? `MeteoGalicia ${e.status}` : 'MeteoGalicia: respuesta no válida o sin conexión');
    }
    return { points: parseGalicia(j, id) };
  },
};
