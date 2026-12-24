// Cabecera: selector de idioma (enlaza la misma página en los otros idiomas). El menú de hamburguesa está en menu.js.
import './app-links.js';
import './menu.js';
import './portada.js?v=1';
import './origen.js?v=1'; // cuenta la visita y de dónde viene
import { initMensajes } from './mensajes.js?v=5';
import { initHeader } from './cabecera.js?v=3';
import { initWelcome, openWelcome } from './bienvenida.js?v=4';
// La dirección con la que se abrió la página: el mapa reescribe la suya y quitaría ?bienvenida=1.
const opened = new URL(performance.getEntriesByType('navigation')[0]?.name || location.href);

const bar = document.querySelector('.topbar');
const nav = bar?.querySelector('.mainnav');
// También actualiza las páginas estáticas generadas antes del cambio.
const calendarLabels = {es:'Calendario y eventos',ca:'Calendari i esdeveniments',en:'Calendar & events',fr:'Calendrier et événements',it:'Calendario ed eventi',pl:'Kalendarz i wydarzenia'};
const calendarLocale = location.pathname.match(/^\/(en|ca|fr|it|pl)(\/|$)/)?.[1] || 'es';
nav?.querySelectorAll('a[href]').forEach(a => { if (/\/(?:calendario)\/$/.test(new URL(a.href, location.href).pathname)) a.textContent = calendarLabels[calendarLocale]; });
// «Cómo funciona»: vuelve a abrir la bienvenida, en el pie; también está en el menú de la cuenta (cabecera.js). Se añade aquí porque las páginas son estáticas.
const howTo = () => {
  const a = document.createElement('a');
  a.href = '/?bienvenida=1'; a.append(Object.assign(document.createElement('span'), { textContent: 'Cómo funciona' }));
  a.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); openWelcome(); });
  return a;
};
document.querySelector('footer nav:not(.social)')?.prepend(howTo());

const LANGS = { es: 'ES', en: 'EN', ca: 'CA', fr: 'FR', it: 'IT', pl: 'PL' };
const NAMES = { es: 'Castellano', en: 'English', ca: 'Català', fr: 'Français', it: 'Italiano', pl: 'Polski' };
const box = document.getElementById('lang-sw');
if (box) {
  const m = location.pathname.match(/^\/(en|ca|fr|it|pl)(\/.*)?$/);
  const cur = m ? m[1] : 'es';
  const rest = m ? (m[2] || '/') : location.pathname;
  const href = (l) => (l === 'es' ? rest : `/${l}${rest}`) + location.search + location.hash;
  box.innerHTML = `<button type="button" class="lang-btn" aria-haspopup="true" aria-expanded="false" title="Idioma / Language">🌐 ${LANGS[cur]}</button>
    <span class="lang-menu" translate="no" hidden>${Object.keys(LANGS).map((l) => `<a href="${href(l)}" hreflang="${l}" lang="${l}"${l === cur ? ' aria-current="true"' : ''} data-lang="${l}">${NAMES[l]}</a>`).join('')}</span>`;
  const btn = box.querySelector('.lang-btn'), menu = box.querySelector('.lang-menu');
  btn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); });
  document.addEventListener('click', () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); });
  // Al cambiar de idioma, se recuerda.
  menu.addEventListener('click', (e) => { const a = e.target.closest('[data-lang]'); if (a) { try { localStorage.setItem('rg-lang', a.dataset.lang); } catch { /* nada */ } } });
}

// Café, idioma, campana y cuenta a la derecha (después del menú y del selector de idioma).
initHeader();

// Mensajes destacados y campana.
// La invitación a la bienvenida espera a los mensajes: nunca salen los dos a la vez.
initWelcome(opened, initMensajes());
