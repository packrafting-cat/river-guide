/**
 * The River Guide — aviso a GitHub cuando cambia la hoja de rutas.
 *
 * Instalación (una sola vez):
 *  1. En la hoja: Extensiones → Apps Script, pega este fichero.
 *  2. Configuración del proyecto → Propiedades del script → añade:
 *       GITHUB_TOKEN = token «fine-grained» con acceso SOLO al repo
 *                      packrafting-cat/river-guide y permiso «Contents: Read and write».
 *  3. Activadores (icono del reloj) → Añadir activador:
 *       función: onSheetChange · origen: De la hoja de cálculo · tipo: Al cambiar
 *     y otro para onSheetEdit · tipo: Al editar.
 *
 * Para no lanzar un despliegue por cada celda, espera 3 minutos de calma:
 * cada edición reprograma el aviso y solo se envía el último.
 */
const REPO = 'packrafting-cat/river-guide';
const DEBOUNCE_MIN = 3;

function onSheetEdit(e) { scheduleNotify_(); }
function onSheetChange(e) { scheduleNotify_(); }

function scheduleNotify_() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'notifyGitHub')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('notifyGitHub').timeBased().after(DEBOUNCE_MIN * 60 * 1000).create();
}

function notifyGitHub() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  const res = UrlFetchApp.fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ event_type: 'sheet-updated' }),
    muteHttpExceptions: true,
  });
  console.log('GitHub dispatch', res.getResponseCode(), res.getContentText());
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'notifyGitHub')
    .forEach((t) => ScriptApp.deleteTrigger(t));
}
