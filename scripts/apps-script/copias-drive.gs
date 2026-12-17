/**
 * The River Guide · copias en Google Drive (backlog 78 y copia de los GPX).
 *
 *  - riverGuideBackupSheet: copia diaria de la hoja «Mapa Rutas Packrafting.cat» a una carpeta de Drive,
 *    con la fecha en el nombre, guardando solo las últimas RG_BACKUP_KEEP copias.
 *  - riverGuideBackupGpx: copia a Drive los GPX subidos en /admin/gpx/ (D1). Solo baja los nuevos o los
 *    que se han vuelto a subir después de la última copia. Usa la API pública /api/gpx: no necesita claves.
 *
 * Instalación (una sola vez), en la misma hoja:
 *  1. Extensiones → Apps Script → «+» → Secuencia de comandos, llámalo copias-drive y pega este fichero.
 *  2. Opcional: Configuración del proyecto → Propiedades del script →
 *       BACKUP_FOLDER_ID = id de la carpeta de Drive para las copias de la hoja
 *       GPX_FOLDER_ID    = id de la carpeta de Drive para los GPX
 *     (el id es lo que va detrás de /folders/ en la dirección de la carpeta). Si no las pones, la primera
 *     ejecución crea las carpetas «River Guide · copias de la hoja» y «River Guide · GPX» en tu Drive
 *     y guarda sus id en esas propiedades. Las puedes mover luego a donde quieras.
 *  3. Ejecuta una vez «riverGuideInstalarCopias» y acepta los permisos (Drive y leer URL externas).
 * Desde entonces, cada noche hace las dos copias. Mira el resultado en Apps Script → Ejecuciones.
 */
const RG_COPIAS_SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const RG_BACKUP_KEEP = 30;          // copias de la hoja que se guardan (una por día)
const RG_GPX_BATCH = 20;            // descargas en paralelo
const RG_TIME_LIMIT_MS = 4.5 * 60e3; // Apps Script corta a los 6 min: lo que falte se copia la noche siguiente

function riverGuideInstalarCopias() {
  const fns = ['riverGuideBackupSheet', 'riverGuideBackupGpx'];
  ScriptApp.getProjectTriggers()
    .filter((t) => fns.includes(t.getHandlerFunction()))
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('riverGuideBackupSheet').timeBased().everyDays(1).atHour(3).create();
  ScriptApp.newTrigger('riverGuideBackupGpx').timeBased().everyDays(1).atHour(4).create();
  riverGuideBackupSheet();
  riverGuideBackupGpx();
}

/** Carpeta guardada en una propiedad del script; si no existe, la crea en la raíz de Drive. */
function riverGuideFolder_(prop, name) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(prop);
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (err) { console.log(`${prop} no es una carpeta accesible (${err}); se crea una nueva`); }
  }
  const folder = DriveApp.createFolder(name);
  props.setProperty(prop, folder.getId());
  console.log(`Carpeta creada: ${name} → ${folder.getUrl()}`);
  return folder;
}

/** Copia de la hoja con fecha; borra (a la papelera) las más antiguas. */
function riverGuideBackupSheet() {
  const ss = SpreadsheetApp.getActive();
  const folder = riverGuideFolder_('BACKUP_FOLDER_ID', 'River Guide · copias de la hoja');
  const stamp = Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyy-MM-dd HH.mm');
  const prefix = `${ss.getName()} · copia `;
  DriveApp.getFileById(ss.getId()).makeCopy(prefix + stamp, folder);

  const copies = [];
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (f.getName().startsWith(prefix)) copies.push(f);
  }
  copies.sort((a, b) => b.getDateCreated() - a.getDateCreated());
  copies.slice(RG_BACKUP_KEEP).forEach((f) => f.setTrashed(true));
  console.log(`Copia «${prefix + stamp}» hecha · ${Math.min(copies.length, RG_BACKUP_KEEP)} guardadas · ${Math.max(0, copies.length - RG_BACKUP_KEEP)} a la papelera`);
}

/** Copia a Drive los GPX de /api/gpx que faltan o que han cambiado. */
function riverGuideBackupGpx() {
  const t0 = Date.now();
  const folder = riverGuideFolder_('GPX_FOLDER_ID', 'River Guide · GPX');
  const res = UrlFetchApp.fetch(`${RG_COPIAS_SITE}/api/gpx`, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    throw new Error(`River Guide respondió ${res.getResponseCode()} en /api/gpx: ${res.getContentText().slice(0, 200)}`);
  }
  const list = JSON.parse(res.getContentText()).gpx || {};

  // Lo que ya hay en la carpeta, por nombre (wikiloc-<id>.gpx).
  const have = {};
  const it = folder.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    have[f.getName()] = f;
  }

  const todo = Object.keys(list).filter((wid) => {
    const f = have[`wikiloc-${wid}.gpx`];
    return !f || (list[wid].updated && new Date(list[wid].updated) > f.getLastUpdated());
  });

  let done = 0, failed = 0;
  for (let i = 0; i < todo.length; i += RG_GPX_BATCH) {
    if (Date.now() - t0 > RG_TIME_LIMIT_MS) break;
    const batch = todo.slice(i, i + RG_GPX_BATCH);
    const resps = UrlFetchApp.fetchAll(batch.map((wid) => ({ url: `${RG_COPIAS_SITE}/api/gpx/${wid}.gpx`, muteHttpExceptions: true })));
    resps.forEach((r, k) => {
      const wid = batch[k];
      const name = `wikiloc-${wid}.gpx`;
      if (r.getResponseCode() !== 200) { failed++; console.log(`${name}: respuesta ${r.getResponseCode()}`); return; }
      const blob = r.getBlob().setName(name).setContentType('application/gpx+xml');
      if (have[name]) have[name].setTrashed(true);
      folder.createFile(blob).setDescription(`https://www.wikiloc.com/wikiloc/view.do?id=${wid} · copia de ${RG_COPIAS_SITE}/api/gpx/${wid}.gpx`);
      done++;
    });
  }
  console.log(`GPX en la web: ${Object.keys(list).length} · por copiar: ${todo.length} · copiados: ${done} · fallidos: ${failed} · pendientes para la próxima vez: ${todo.length - done - failed}`);
}
