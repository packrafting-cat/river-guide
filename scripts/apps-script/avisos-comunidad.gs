/**
 * The River Guide · correo a info@packrafting.cat con las correcciones y comentarios nuevos.
 *
 * Instalación (una sola vez):
 *  1. En la hoja de rutas: Extensiones → Apps Script → archivo nuevo, pega este código y guarda.
 *  2. Configuración del proyecto (rueda dentada) → Propiedades del script → añade
 *     ADMIN_TOKEN = la misma clave de administración que usas en /admin/ (no la pongas en el código).
 *  3. Ejecuta una vez «instalarAvisosComunidad» y acepta los permisos (leer URL externas y enviar correo).
 * Desde entonces, cada hora mira si hay novedades y, si las hay, envía un único correo.
 */
const RG_SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const RG_TO = 'info@packrafting.cat';

function instalarAvisosComunidad() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'revisarComunidad')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('revisarComunidad').timeBased().everyHours(1).create();
  revisarComunidad();
}

function revisarComunidad() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('ADMIN_TOKEN');
  if (!token) throw new Error('Falta la propiedad ADMIN_TOKEN');
  const since = props.getProperty('RG_SINCE') || new Date(Date.now() - 864e5).toISOString();
  const res = UrlFetchApp.fetch(`${RG_SITE}/api/community/admin/new?since=${encodeURIComponent(since)}`, {
    headers: { Authorization: `Bearer ${token}` }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error(`River Guide respondió ${res.getResponseCode()}`);
  const d = JSON.parse(res.getContentText());
  props.setProperty('RG_SINCE', d.now);
  if (!d.corrections.length && !d.comments.length) return;

  const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const link = (sid) => `<a href="${RG_SITE}/?t=${encodeURIComponent(sid)}">${esc(sid)}</a>`;
  let html = '';
  if (d.corrections.length) {
    html += `<h2>Correcciones propuestas (${d.corrections.length})</h2>`;
    html += d.corrections.map((c) => `<p><b>${link(c.sid)}</b>${c.email ? ` · ${esc(c.email)}` : ''}<br>${esc(c.text).replace(/\n/g, '<br>')}</p>`).join('');
  }
  if (d.comments.length) {
    html += `<h2>Comentarios pendientes de revisar (${d.comments.length})</h2>`;
    html += d.comments.map((c) => `<p><b>${link(c.sid)}</b> · ${'★'.repeat(c.stars)} · ${esc(c.name || 'Anónimo')}<br>${esc(c.text).replace(/\n/g, '<br>')}</p>`).join('');
  }
  html += `<p><a href="${RG_SITE}/admin/comunidad/">Abrir el panel de la comunidad</a></p>`;
  const n = d.corrections.length + d.comments.length;
  MailApp.sendEmail({ to: RG_TO, subject: `The River Guide: ${n} novedad${n > 1 ? 'es' : ''} de la comunidad`, htmlBody: html });
}
