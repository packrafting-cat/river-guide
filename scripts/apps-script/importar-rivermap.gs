/**
 * The River Guide · pasa a la hoja los tramos de RiverMap validados en /admin/rivermap/.
 *
 *  - «Añadir» y «Es variante» → fila en la pestaña «RiverMap» (se crea sola la primera vez).
 *  - «Es el mismo» → rellena en «Rutas» las celdas de RiverMap que estén VACÍAS. Nunca pisa un valor.
 *  - Si te arrepientes de un tramo añadido, la fila se queda y pasa a Publicar = n.
 *
 * Instalación (una sola vez):
 *  1. En la hoja de rutas: Extensiones → Apps Script → archivo nuevo, pega este código y guarda.
 *  2. Configuración del proyecto (rueda dentada) → Propiedades del script → ADMIN_TOKEN = la clave de /admin/.
 *  3. Ejecuta «simularRiverMap» (no escribe nada; mira el registro) y después «instalarRiverMap».
 * El registro va contando cómo va cada tanda. Las pasadas automáticas se ven en Apps Script → Ejecuciones.
 */
const RM_SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const RM_TAB = 'RiverMap';
const RM_HEAD = ['UUID', 'ID', 'Río', 'Tramo', 'País', 'Tipo', 'Dificultad', 'Grados puntuales', 'Latitud', 'Longitud', 'LatitudFin', 'LongitudFin', 'Km',
  'Unidades', 'Mín', 'Bueno mín', 'Medio', 'Bueno máx', 'Máx', 'Estación UUID', 'Medidor indirecto', 'Prohibido', 'Variante de', 'Descripción', 'Enlace',
  'Fecha del extracto', 'Licencia', 'Semáforo', 'Publicar', 'Notas'];
const RM_NUM = ['ID', 'Latitud', 'Longitud', 'LatitudFin', 'LongitudFin', 'Km', 'Mín', 'Bueno mín', 'Medio', 'Bueno máx', 'Máx'];
const RM_MINE = ['Descripción', 'Notas']; // si la fila ya existe, manda lo que haya escrito el equipo

function instalarRiverMap() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'importarRiverMap').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('importarRiverMap').timeBased().everyMinutes(10).create();
  importarRiverMap();
}
function simularRiverMap() {
  const d = rmApi_('export');
  console.log(`${d.orders.length} órdenes pendientes${d.more ? ' (y más)' : ''}`);
  d.orders.slice(0, 30).forEach((o) => console.log(`${o.op} · ${o.row ? o.row['Río'] || o.target : o.uuid} · ${o.row ? o.row.Tramo || o.row['Rivermap Section'] : ''}`));
}

function importarRiverMap() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) { console.log('Ya hay otra importación en marcha: esta no hace nada.'); return; }
  const t0 = Date.now(), secs = () => `${Math.round((Date.now() - t0) / 1000)} s`;
  let total = 0, left = 0;
  try {
    for (let page = 0; page < 10; page++) {
      const d = rmApi_('export');
      if (!d.orders.length) { console.log(total ? `✓ Terminado: ${total} tramos en ${secs()}. No queda nada pendiente.` : 'No hay nada pendiente.'); return; }
      if (!page) { left = rmApi_('summary').pending || d.orders.length; console.log(`Empieza la importación: ${left} tramos pendientes.`); }
      console.log(`Tanda ${page + 1}: ${d.orders.length} tramos…`);
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const done = rmTab_(ss, d.orders.filter((o) => o.op !== 'enlazar')).concat(rmLink_(ss, d.orders.filter((o) => o.op === 'enlazar')));
      SpreadsheetApp.flush();
      rmApi_('ack', { items: done });
      total += done.length; left = Math.max(0, left - done.length);
      console.log(`Tanda ${page + 1} guardada: ${total} hechos, quedan ${left} (${secs()}).`);
      if (!d.more) { console.log(`✓ Terminado: ${total} tramos en ${secs()}. No queda nada pendiente.`); return; }
    }
    console.log(`Pausa: ${total} tramos en ${secs()}. Quedan ${left}; si el activador está instalado, sigue solo en unos 10 minutos.`);
  } finally { lock.releaseLock(); }
}

function rmApi_(path, body) {
  const token = PropertiesService.getScriptProperties().getProperty('ADMIN_TOKEN');
  if (!token) throw new Error('Falta la propiedad ADMIN_TOKEN');
  const res = UrlFetchApp.fetch(`${RM_SITE}/api/rivermap/${path}`, { method: body ? 'post' : 'get', contentType: 'application/json',
    payload: body ? JSON.stringify(body) : undefined, headers: { Authorization: `Bearer ${token}` }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error(`River Guide respondió ${res.getResponseCode()}: ${res.getContentText().slice(0, 200)}`);
  return JSON.parse(res.getContentText());
}

/** Textos que la hoja tomaría por fórmula. */
function rmSafe_(v) { return typeof v === 'string' && /^[=+@-]/.test(v) ? `'${v}` : v; }

function rmTab_(ss, orders) {
  if (!orders.length) return [];
  let sh = ss.getSheetByName(RM_TAB);
  if (!sh) {
    sh = ss.insertSheet(RM_TAB, ss.getNumSheets());
    sh.getRange(1, 1, 1, RM_HEAD.length).setValues([RM_HEAD]).setFontWeight('bold').setBackground('#cfe6f1');
    sh.setFrozenRows(1); sh.setFrozenColumns(4);
  }
  const last = sh.getLastRow(), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map((h) => String(h).trim());
  const col = (n) => head.indexOf(n);
  if (col('UUID') < 0 || col('Publicar') < 0) throw new Error('En la pestaña RiverMap faltan las columnas UUID o Publicar');
  const data = last > 1 ? sh.getRange(2, 1, last - 1, head.length).getValues() : [];
  const at = {};
  data.forEach((r, i) => { at[String(r[col('UUID')]).toLowerCase()] = i; });
  const fresh = [], done = [];
  let changed = 0, removed = 0;
  orders.forEach((o) => {
    const i = at[o.uuid];
    if (o.op === 'quitar') {
      if (i !== undefined) { sh.getRange(i + 2, col('Publicar') + 1).setValue('n'); removed++; }
      done.push({ uuid: o.uuid, updated: o.updated, op: 'quitar' });
      return;
    }
    const line = (old) => head.map((h, j) => {
      if (old && RM_MINE.indexOf(h) >= 0 && old[j] !== '') return rmSafe_(old[j]);
      return h in o.row ? rmSafe_(o.row[h]) : old ? rmSafe_(old[j]) : '';
    });
    if (i !== undefined) { rmFormat_(sh, i + 2, 1, head); sh.getRange(i + 2, 1, 1, head.length).setValues([line(data[i])]); changed++; }
    else fresh.push(line(null));
    done.push({ uuid: o.uuid, updated: o.updated, op: 'guardar' });
  });
  if (fresh.length) {
    const from = last + 1;
    if (sh.getMaxRows() < from + fresh.length) sh.insertRowsAfter(sh.getMaxRows(), fresh.length);
    rmFormat_(sh, from, fresh.length, head);
    sh.getRange(from, 1, fresh.length, head.length).setValues(fresh);
  }
  console.log(`  Pestaña «${RM_TAB}»: ${fresh.length} filas nuevas, ${changed} actualizadas, ${removed} pasadas a Publicar = n.`);
  return done;
}
/** Texto como texto (que «1-2» no se vuelva fecha) y coordenadas con todos sus decimales. */
function rmFormat_(sh, row, n, head) {
  sh.getRange(row, 1, n, head.length).setNumberFormats(Array(n).fill(head.map((h) => (RM_NUM.indexOf(h) < 0 ? '@' : /itud/.test(h) ? '0.000000' : h === 'ID' ? '0' : '0.####'))));
}

/** «Es el mismo»: completa las columnas de RiverMap de la fila de «Rutas» con ese id. */
function rmLink_(ss, orders) {
  if (!orders.length) return [];
  const sh = ss.getSheetByName('Rutas');
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map((h) => String(h).trim());
  const col = (n) => head.indexOf(n) + 1;
  if (!col('id')) throw new Error('No encuentro la columna id en «Rutas»');
  const ids = sh.getRange(1, col('id'), sh.getLastRow(), 1).getValues().map((r) => String(r[0]).trim());
  console.log(`  «Rutas»: ${orders.length} tramos por enlazar (es la parte más lenta)…`);
  const done = orders.map((o, k) => {
    if (k && k % 25 === 0) console.log(`  «Rutas»: ${k} de ${orders.length} revisados.`);
    const ack = { uuid: o.uuid, updated: o.updated, op: 'enlazar', msg: '' };
    const row = ids.indexOf(o.target) + 1;
    if (row < 2) { ack.msg = `No hay ninguna fila con id ${o.target}`; return ack; }
    const get = (n) => (col(n) ? String(sh.getRange(row, col(n)).getDisplayValue()).trim() : null);
    const empty = (n) => { const c = col(n); if (!c) return false; const r = sh.getRange(row, c); return r.getFormula() === '' && String(r.getValue()).trim() === ''; };
    const put = (n, v) => { if (v === '' || v === null || v === undefined || !empty(n)) return; sh.getRange(row, col(n)).setValue(rmSafe_(v)); };
    const other = get('Rivermap UUID');
    if (other && other.toLowerCase() !== o.uuid) { ack.msg = 'La fila ya está enlazada a otro tramo de RiverMap: no se toca'; return ack; }
    Object.keys(o.row).forEach((n) => put(n, o.row[n]));
    ack.msg = rmRange_(o.range, get, put);
    return ack;
  });
  const notes = done.filter((a) => a.msg);
  console.log(`  «Rutas»: ${done.length} revisados, ${notes.length} con aviso.`);
  notes.forEach((a) => console.log(`  Aviso · ${orders.find((o) => o.uuid === a.uuid).target}: ${a.msg}`));
  return done;
}
/**
 * Rango de caudal: o se completa entero o no se toca. Si la fila ya tiene números, solo se añaden las unidades
 * cuando esos números son los mismos que los de RiverMap: mezclar cm con m³/s sería peligroso.
 */
function rmRange_(r, get, put) {
  if (!r || !r.units) return '';
  const n = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(',', '.').match(/^\s*-?\d+(\.\d+)?\s*$/); return x ? Number(x[0]) : null; };
  const now = { units: get('Rivermap Units'), min: get('Rivermap Min'), good: get('Good'), gmin: get('Rivermap Good Min'), gmax: get('Rivermap Good Max'), max: get('Rivermap Max') };
  const has = ['min', 'good', 'gmin', 'gmax', 'max'].filter((k) => now[k]);
  const unit = (u) => String(u || '').toLowerCase().replace('³', '3').replace(/[^a-z0-9]/g, '');
  if (now.units && unit(now.units) !== unit(r.units)) return `Unidades distintas (${now.units} en la hoja, ${r.units} en RiverMap): caudal sin tocar`;
  if (has.some((k) => ['min', 'max'].indexOf(k) >= 0 ? n(now[k]) !== n(r[k]) : false) || (has.length && !now.min && !now.max)) return 'La hoja ya tiene otro rango de caudal: sin tocar';
  put('Rivermap Units', r.units); put('Rivermap Min', r.min); put('Good', r.good); put('Rivermap Good Min', r.gmin); put('Rivermap Good Max', r.gmax); put('Rivermap Max', r.max);
  put('Rivermap Station UUID', r.station); put('Rivermap Indirect', r.station ? (r.indirect ? 'TRUE' : 'FALSE') : '');
  return '';
}
