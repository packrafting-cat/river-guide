/**
 * The River Guide · caudales del SAIH Ebro desde Google Apps Script (backlog 72).
 *
 * El SAIH Ebro no deja conectar desde GitHub ni desde Cloudflare (la conexión se queda colgada), pero sí desde
 * España. Este script prueba si también deja conectar desde los servidores de Google y, si es así, recoge cada
 * hora el último caudal (QRIO) y nivel (NRIO) de las estaciones de la guía y los guarda con POST /api/flow/ingest.
 *
 *  - saihEbroProbar: solo comprueba la conexión y la API (no guarda nada). Mira el registro.
 *  - saihEbroRecoger: lee las estaciones de /data/flow-stations.json, hace 2 llamadas (tipo_senal=QRIO y NRIO,
 *    inicio vacío = último valor de cada señal) y envía las lecturas a la guía.
 *  - saihEbroInstalar: crea el disparador horario de saihEbroRecoger.
 *
 * Propiedades del script (Configuración del proyecto → Propiedades del script):
 *   SAIH_EBRO_API_KEY = clave de la API Open Data del SAIH Ebro
 *   FLOW_INGEST_TOKEN = el mismo valor que el secreto FLOW_INGEST_TOKEN de GitHub y Cloudflare
 * Límites de la API: 5 llamadas por minuto y 100 señales por llamada (aquí: 2 llamadas por hora).
 * Condición de uso: citar «SAIH Ebro» en lugar visible (lo hace el pie del bloque Caudal de la ficha).
 */
const SAIH_EBRO = {
  base: 'https://www.saihebro.com/datos/apiopendata',
  site: 'https://kayak-whitewater-river-guide.packrafting.cat',
  tipos: { QRIO: 'q', NRIO: 'h' },
  tag: /^([A-Z]\d{3})[A-Z0-9]*?(QRIO|NRIO)(\d?)$/,
};

function saihEbroLlamar_(query, key) {
  const url = SAIH_EBRO.base + '?' + query + '&inicio=&apikey=' + encodeURIComponent(key);
  const t0 = Date.now();
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'cache-control': 'no-cache', accept: 'application/json' } });
  const text = r.getContentText();
  console.log(`${query.slice(0, 40)}: HTTP ${r.getResponseCode()} en ${((Date.now() - t0) / 1000).toFixed(1)} s, ${text.length} bytes`);
  if (r.getResponseCode() !== 200) throw new Error(`HTTP ${r.getResponseCode()}: ${text.slice(0, 200)}`);
  const data = JSON.parse(text);
  return Array.isArray(data) ? data : (data.senales || []);
}

function saihEbroProbar() {
  const key = PropertiesService.getScriptProperties().getProperty('SAIH_EBRO_API_KEY');
  if (!key) throw new Error('Falta la propiedad del script SAIH_EBRO_API_KEY');
  try {
    const senales = saihEbroLlamar_('tipo_senal=NRIO', key);
    console.log(`✓ La API responde desde Google: ${senales.length} señales de nivel. Primera: ${JSON.stringify(senales[0])}`);
  } catch (e) {
    console.log(`✗ No funciona desde Google: ${e.message}`);
    throw e;
  }
}

function saihEbroRecoger() {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('SAIH_EBRO_API_KEY');
  const token = props.getProperty('FLOW_INGEST_TOKEN');
  if (!key) throw new Error('Falta la propiedad del script SAIH_EBRO_API_KEY');
  if (!token) throw new Error('Falta la propiedad del script FLOW_INGEST_TOKEN');

  const stations = JSON.parse(UrlFetchApp.fetch(SAIH_EBRO.site + '/data/flow-stations.json').getContentText())
    .filter((s) => s.src === 'saih-ebro' && s.id);
  const wanted = new Set(stations.map((s) => s.id));
  console.log(`${wanted.size} estaciones del SAIH Ebro en la guía`);

  // señal → { id, field, idx, t, v }; por estación y magnitud gana la señal de índice más bajo (…QRIO1 antes que …QRIO2).
  const best = {};
  const errors = [];
  for (const tipo of Object.keys(SAIH_EBRO.tipos)) {
    let senales = [];
    try { senales = saihEbroLlamar_('tipo_senal=' + tipo, key); } catch (e) { errors.push(`${tipo}: ${e.message}`); continue; }
    for (const s of senales) {
      const m = String(s.senal || '').match(SAIH_EBRO.tag);
      if (!m || !wanted.has(m[1]) || m[2] !== tipo || typeof s.valor !== 'number') continue;
      const t = Utilities.parseDate(String(s.fecha), 'Europe/Madrid', 'yyyy-MM-dd HH:mm:ss').getTime();
      const k = m[1] + ':' + tipo;
      const idx = Number(m[3] || 0);
      if (!best[k] || idx < best[k].idx) best[k] = { id: m[1], field: SAIH_EBRO.tipos[tipo], idx, t, v: s.valor };
    }
  }

  const payload = { src: 'saih-ebro', stations: {}, errors: {} };
  for (const b of Object.values(best)) {
    const pts = payload.stations[b.id] || (payload.stations[b.id] = []);
    let p = pts.find((x) => x.t === b.t);
    if (!p) pts.push(p = { t: b.t, q: null, h: null });
    p[b.field] = b.v;
  }
  for (const id of wanted) {
    if (!payload.stations[id]) payload.errors[id] = errors.length ? `SAIH Ebro: ${errors[0]}` : 'SAIH Ebro: la estación no tiene caudal (QRIO) ni nivel (NRIO) en Open Data';
  }
  const ok = Object.keys(payload.stations);
  console.log(`Con datos: ${ok.length}/${wanted.size} (${ok.join(', ')})`);
  if (errors.length) console.log('Errores: ' + errors.join(' | '));

  const r = UrlFetchApp.fetch(SAIH_EBRO.site + '/api/flow/ingest', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { authorization: 'Bearer ' + token }, payload: JSON.stringify(payload),
  });
  console.log(`Guardado en la guía: HTTP ${r.getResponseCode()} ${r.getContentText().slice(0, 300)}`);
  if (r.getResponseCode() !== 200 || (errors.length && !ok.length)) throw new Error('No se han podido guardar las lecturas');
}

function saihEbroInstalar() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'saihEbroRecoger')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('saihEbroRecoger').timeBased().everyHours(1).create();
  console.log('Disparador creado: saihEbroRecoger cada hora');
}
