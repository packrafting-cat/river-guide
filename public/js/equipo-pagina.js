// En cada página: lee ?interno=1 y, si el dispositivo es del equipo, no mide con Cloudflare y apunta la página aparte (js/equipo.js).
// Lo carga origen.js; las páginas sin él lo importan directamente. Tiene que ejecutarse antes de que Cloudflare mida.
import { isTeam, markTeam, muteRum, notice, readMark, withoutMark } from './equipo.js?v=1';

const mark = readMark(location.href);
if (mark !== null) {
  notice(mark, markTeam(mark));
  history.replaceState(history.state, '', withoutMark(location.href));
}
export const team = isTeam();
if (team) {
  muteRum();
  // «visit», como lo cuenta Cloudflare: no se llega desde la propia guía.
  let visit = true;
  try { visit = new URL(document.referrer).host !== location.host; } catch { /* sin página anterior */ }
  fetch('/api/stats/page', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: location.pathname, visit, team }) }).catch(() => {});
}
