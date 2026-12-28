// La guía como app: «Instalar la app» en el menú del móvil y, ya instalada, volver, compartir y recargar (sin la barra del
// navegador no los hay). En ordenador no se ofrece; quien la instale por su cuenta tiene atrás y recargar en la ventana.
import { deviceOf, installWay, showsBack, stepsFor } from './instalar-modelo.js';

const DESKTOP = '/manifest-ordenador.webmanifest'; // igual que el otro, con display «minimal-ui»
const device = deviceOf({ ua: navigator.userAgent, platform: navigator.platform, touch: navigator.maxTouchPoints });
const installed = () => navigator.standalone === true || ['standalone', 'minimal-ui', 'fullscreen'].some((m) => matchMedia(`(display-mode: ${m})`).matches);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

let ask = null; // aviso de instalación de Chrome y similares; vale para una sola vez
let paint = () => {};
window.addEventListener('beforeinstallprompt', (e) => { ask = e; paint(); });
window.addEventListener('appinstalled', () => { ask = null; paint(true); });
if (device === 'ordenador') document.querySelector('link[rel="manifest"]')?.setAttribute('href', DESKTOP);

function steps() {
  const d = el('dialog', 'push-dialog'), list = el('ol', 'app-steps');
  d.setAttribute('aria-labelledby', 'app-t');
  d.innerHTML = '<form method="dialog" class="pd-close"><button aria-label="Cerrar">×</button></form><h2 id="app-t">Instalar la app</h2>';
  list.append(...stepsFor({ device, ua: navigator.userAgent }).map((s) => el('li', '', s)));
  d.append(list, el('p', 'pd-text', 'Es esta misma web, con su icono y sin la barra del navegador. No ocupa casi nada y se actualiza sola.'));
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.onclose = () => d.remove();
  document.body.append(d); d.showModal();
}

/** Para ofrecerlo desde otra página: '' si ya está instalada o es un ordenador. */
export const canInstall = () => installWay({ device, installed: installed(), canPrompt: !!ask });
export async function install() {
  if (!ask) { steps(); return; }
  const e = ask; ask = null;
  try { await e.prompt(); await e.userChoice; } catch { steps(); }
  paint();
}

async function share(b) {
  // En el mapa, la dirección lleva la ficha abierta y los filtros.
  const here = new URL(location.href);
  here.searchParams.delete('leido');
  const link = here.origin + here.pathname + here.search;
  if (navigator.share) { navigator.share({ title: document.title, url: link }).catch(() => {}); return; }
  const s = b.querySelector('span');
  try { await navigator.clipboard.writeText(link); s.textContent = 'Enlace copiado ✓'; setTimeout(() => { s.textContent = 'Compartir esta página'; }, 2500); } catch { prompt('Copia este enlace:', link); }
}

function back() {
  const home = window.rgPath?.('/') || '/';
  // Navigation API donde la hay; si no, vale con haber llegado desde la propia guía.
  const can = window.navigation ? window.navigation.canGoBack : history.length > 1 && document.referrer.startsWith(location.origin);
  if (can) history.back(); else location.href = home;
}

export function initApp(bar, nav) {
  if (window.self !== window.top) return;
  const item = (icon, text, onclick) => {
    const b = el('button', 'nav-app'), i = el('b', '', icon);
    b.type = 'button'; i.setAttribute('aria-hidden', 'true'); b.append(i, ' ', el('span', '', text)); b.onclick = () => onclick(b);
    return b;
  };
  if (installed()) {
    // La página de invitados de una compra lleva una clave en el enlace: no se comparte desde aquí.
    if (!/\/compra\/$/.test(location.pathname)) nav.append(item('↗', 'Compartir esta página', share));
    nav.append(item('↻', 'Recargar', () => location.reload()));
    if (device !== 'ordenador' && showsBack(location.pathname)) {
      const b = el('button', 'nav-back'); b.type = 'button'; b.setAttribute('aria-label', 'Volver'); b.title = 'Volver'; b.onclick = back;
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
      bar.prepend(b);
    }
    return;
  }
  const b = item('📲', 'Instalar la app', () => { bar.querySelector('.nav-toggle').click(); install(); });
  paint = (done) => { b.hidden = done === true || !installWay({ device, installed: false, canPrompt: !!ask }); };
  nav.prepend(b); paint();
}
