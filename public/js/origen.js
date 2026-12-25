// De dónde ha llegado esta visita. Sin cookies ni identificadores: se guarda en la pestaña (sessionStorage) y al servidor
// solo va el nombre de la fuente («instagram», «chatgpt»…), nunca la dirección completa de la página anterior.
import { isArrival, sourceOf } from './origen-modelo.js?v=1';
import { team } from './equipo-pagina.js?v=1';

const KEY = 'rg-origen', nav = performance.getEntriesByType('navigation')[0];
const opened = nav?.name || location.href; // el mapa reescribe la suya enseguida
const source = sourceOf({ url: opened, referrer: document.referrer, agent: navigator.userAgent });
let saved = '';
try { saved = sessionStorage.getItem(KEY) || ''; } catch { /* sin almacenamiento */ }
export const arrived = isArrival({ source, saved, nav: nav?.type });
/** Fuente de toda la visita. */
export const origin = arrived ? source : saved || 'guia';
try { sessionStorage.setItem(KEY, origin); } catch { /* sin almacenamiento */ }

export function send(path, data) {
  try {
    const body = new Blob([JSON.stringify(team ? { ...data, team } : data)], { type: 'application/json' });
    if (!navigator.sendBeacon?.(path, body)) fetch(path, { method: 'POST', body, keepalive: true }).catch(() => {});
  } catch { /* nada */ }
}
if (arrived) send('/api/stats/visit', { src: origin });

const first = new URL(opened).searchParams.get('t');
const before = (() => { try { const u = new URL(document.referrer); return u.host === location.host ? u.pathname.replace(/^\/(en|ca|fr|it|pl)(?=\/)/, '') : ''; } catch { return ''; } })();
/** Cómo se ha abierto una ficha: «fuera» (el enlace llevaba a ella), «mapa» o «guia» (otra página de la guía). */
export function openedFrom(id, via) {
  if (via === 'mapa' && id !== first) return 'mapa';
  if (arrived) return 'fuera';
  return via === 'ficha' && before === '/' ? 'mapa' : 'guia';
}
