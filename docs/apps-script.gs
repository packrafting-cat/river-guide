/**
 * The River Guide — aviso a GitHub cuando cambia la hoja de rutas.
 *
 * Instalación (una sola vez):
 *  1. En la hoja: Extensiones → Apps Script → «+» → Secuencia de comandos, llámalo river-guide
 *     y pega este fichero (todo lleva el prefijo riverGuide para no chocar con otro código).
 *  2. Configuración del proyecto → Propiedades del script → añade:
 *       GITHUB_TOKEN = token «fine-grained» con acceso SOLO al repo
 *                      packrafting-cat/river-guide y permiso «Contents: Read and write».
 *  3. Activadores (icono del reloj) → Añadir activador:
 *       función: riverGuideOnChange · origen: De la hoja de cálculo · tipo: Al cambiar
 *     y otro para riverGuideOnEdit · tipo: Al editar.
 *
 * Para no lanzar un despliegue por cada celda, espera 3 minutos de calma:
 * cada edición reprograma el aviso y solo se envía el último.
 *
 * Antes de avisar rellena la columna «id» de las filas nuevas (Río + Tramo en minúsculas y sin
 * acentos). Ese id es fijo: es el enlace del tramo en la app aunque luego se renombre o se mueva
 * la fila. Si cambias un id a mano, se rompen los enlaces ya compartidos de ese tramo.
 */
const RIVER_GUIDE_REPO = 'packrafting-cat/river-guide';
const RIVER_GUIDE_DEBOUNCE_MIN = 3;

function riverGuideOnEdit(e) { riverGuideSchedule_(); }
function riverGuideOnChange(e) { riverGuideSchedule_(); }

function riverGuideSchedule_() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'riverGuideNotifyGitHub')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('riverGuideNotifyGitHub').timeBased().after(RIVER_GUIDE_DEBOUNCE_MIN * 60 * 1000).create();
}

function riverGuideSlug_(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');
}

/** Rellena los id vacíos de la hoja «Rutas». También se puede ejecutar a mano. */
function riverGuideFillIds() {
  const sh = SpreadsheetApp.getActive().getSheetByName('Rutas');
  if (!sh) return 0;
  const data = sh.getDataRange().getValues();
  const head = data[0].map((h) => String(h).trim());
  const cId = head.indexOf('id'), cRio = head.indexOf('Río'), cTramo = head.indexOf('Tramo');
  if (cId < 0 || cRio < 0) return 0;
  const used = new Set(data.slice(1).map((r) => String(r[cId]).trim()).filter(Boolean));
  let n = 0;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][cId]).trim() || !String(data[i][cRio]).trim()) continue;
    const base = riverGuideSlug_(`${data[i][cRio]} ${cTramo >= 0 ? data[i][cTramo] : ''}`);
    if (!base) continue;
    let id = base, k = 1;
    while (used.has(id)) id = `${base}-${++k}`;
    used.add(id);
    sh.getRange(i + 1, cId + 1).setValue(id);
    n++;
  }
  console.log('ids nuevos', n);
  return n;
}

function riverGuideNotifyGitHub() {
  try { riverGuideFillIds(); } catch (err) { console.log('riverGuideFillIds', err); }
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  const res = UrlFetchApp.fetch(`https://api.github.com/repos/${RIVER_GUIDE_REPO}/dispatches`, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ event_type: 'sheet-updated' }),
    muteHttpExceptions: true,
  });
  console.log('GitHub dispatch', res.getResponseCode(), res.getContentText());
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'riverGuideNotifyGitHub')
    .forEach((t) => ScriptApp.deleteTrigger(t));
}
