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

function riverGuideNotifyGitHub() {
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
