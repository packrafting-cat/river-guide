// Cabecera de las páginas de compras conjuntas: campana y cuenta, como en el resto de la guía (allí lo monta lang.js).
import './equipo-pagina.js?v=1';
import './menu.js';
import './portada.js?v=1';
import { initHeader } from './cabecera.js?v=3';
import { initMensajes } from './mensajes.js?v=4';

const nav = document.querySelector('.mainnav');
if (nav && !document.querySelector('.topbar .nav-bell')) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'nav-bell'; b.dataset.push = '';
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 002.45-2h-4.9A2.5 2.5 0 0012 22zm7-6V11a7 7 0 00-5.5-6.84V3a1.5 1.5 0 00-3 0v1.16A7 7 0 005 11v5l-2 2v1h18v-1z"/></svg>';
  nav.append(b);
}
initHeader();
initMensajes();
