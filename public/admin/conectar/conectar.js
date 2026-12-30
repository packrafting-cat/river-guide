// Claude trae aquí para pedir permiso (functions/_lib/conector.js). Solo la persona responsable, con su passkey.
import { gate, sensitive } from '/admin/session.js?v=1';

const $ = (s) => document.querySelector(s), ask = Object.fromEntries(new URLSearchParams(location.search));
const say = (t) => { $('#msg').textContent = t; $('#msg').className = 'msg err'; $('#msg').hidden = !t; };

gate('accesos', () => {
  $('#app').hidden = false;
  let host = '';
  try { host = new URL(ask.redirect_uri).hostname; } catch { /* sin petición */ }
  if (!host) { say('Esta página se abre desde Claude, al añadir el conector.'); return; }
  $('#host').textContent = host; $('#ask').hidden = false;
});
$('#yes').onclick = async () => {
  $('#yes').disabled = true; say('');
  try { location.href = (await sensitive('../conector/permitir', 'POST', ask)).url; } catch (e) { say(e.message); $('#yes').disabled = false; }
};
