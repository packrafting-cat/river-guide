/**
 * The River Guide — mapas de lluvia cada hora.
 *
 * GitHub lanza sus tareas programadas con horas de retraso (del 26 al 29/12/2026, cada 3,5 a 11 horas). Este script le avisa
 * cada hora para que haga los mapas (.github/workflows/lluvia.yml). El horario de GitHub se queda de respaldo.
 *
 * Instalación (una sola vez), en la hoja «Rutas»:
 *  1. Extensiones → Apps Script → «+» → Secuencia de comandos, llámalo lluvia-cada-hora y pega este fichero.
 *  2. Arriba, elige la función riverGuideInstalarLluvia, pulsa Ejecutar y acepta los permisos si los pide.
 * Usa la misma clave que river-guide.gs (propiedad GITHUB_TOKEN del script): no hay que crear otra.
 *
 * Para pararlo: icono del reloj (Activadores) → borrar el de riverGuideLluvia.
 */
function riverGuideInstalarLluvia() {
  riverGuideLluvia(); // si la clave no vale, falla aquí y no se instala nada
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'riverGuideLluvia')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('riverGuideLluvia').timeBased().everyHours(1).create();
  console.log('Listo: los mapas de lluvia se harán cada hora.');
}

function riverGuideLluvia() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Falta la propiedad GITHUB_TOKEN: pega este fichero en el mismo proyecto que river-guide.');
  const res = UrlFetchApp.fetch('https://api.github.com/repos/packrafting-cat/river-guide/dispatches', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ event_type: 'lluvia' }),
    muteHttpExceptions: true,
  });
  // Con un error, Google manda un correo con el resumen de fallos.
  if (res.getResponseCode() !== 204) throw new Error(`GitHub ha respondido HTTP ${res.getResponseCode()}`);
}
