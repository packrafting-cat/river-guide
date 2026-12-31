/**
 * The River Guide — radar de lluvia cada 10 minutos.
 *
 * Avisa a GitHub para que recoja el radar (.github/workflows/radar.yml): su propio horario llega con horas de retraso.
 * Instalación (una sola vez): en el mismo proyecto de Apps Script que lluvia-cada-hora.gs, fichero nuevo «radar-cada-10-min»,
 * pegar esto y ejecutar riverGuideInstalarRadar. Usa la misma clave (propiedad GITHUB_TOKEN).
 * Para pararlo: icono del reloj (Activadores) → borrar el de riverGuideRadar.
 */
function riverGuideInstalarRadar() {
  riverGuideRadar(); // si la clave no vale, falla aquí y no se instala nada
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'riverGuideRadar')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('riverGuideRadar').timeBased().everyMinutes(10).create();
  console.log('Listo: el radar se recogerá cada 10 minutos.');
}

function riverGuideRadar() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Falta la propiedad GITHUB_TOKEN: pega este fichero en el mismo proyecto que river-guide.');
  const res = UrlFetchApp.fetch('https://api.github.com/repos/packrafting-cat/river-guide/dispatches', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ event_type: 'radar' }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 204) throw new Error(`GitHub ha respondido HTTP ${res.getResponseCode()}`);
}
