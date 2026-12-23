// Cabecera: selector de idioma (enlaza la misma página en los otros idiomas) y menú de hamburguesa en móvil.
import './app-links.js';
import { initMensajes } from './mensajes.js?v=2';
import { initHeader } from './cabecera.js?v=1';
import { initWelcome, openWelcome } from './bienvenida.js?v=2';
// La dirección con la que se abrió la página: el mapa reescribe la suya y quitaría ?bienvenida=1.
const opened = new URL(performance.getEntriesByType('navigation')[0]?.name || location.href);

// Menú de hamburguesa (mobile first): en pantallas estrechas el menú principal se abre como un panel.
const bar = document.querySelector('.topbar');
const nav = bar?.querySelector('.mainnav');
// También actualiza las páginas estáticas generadas antes del cambio.
const calendarLabels = {es:'Calendario y eventos',ca:'Calendari i esdeveniments',en:'Calendar & events',fr:'Calendrier et événements',it:'Calendario ed eventi'};
const calendarLocale = location.pathname.match(/^\/(en|ca|fr|it)(\/|$)/)?.[1] || 'es';
nav?.querySelectorAll('a[href]').forEach(a => { if (/\/(?:calendario)\/$/.test(new URL(a.href, location.href).pathname)) a.textContent = calendarLabels[calendarLocale]; });
// «Cómo funciona»: vuelve a abrir la bienvenida, en el menú y en el pie. Se añade aquí porque las páginas son estáticas.
const howTo = () => {
  const a = document.createElement('a');
  a.href = '/?bienvenida=1'; a.append(Object.assign(document.createElement('span'), { textContent: 'Cómo funciona' }));
  a.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); openWelcome(); });
  return a;
};
// En pantallas anchas el menú ya va lleno: ahí queda solo el «?» (css/app.css).
const inMenu = howTo(), mark = document.createElement('b');
mark.textContent = '?'; mark.setAttribute('aria-hidden', 'true'); inMenu.className = 'nav-how'; inMenu.title = 'Cómo funciona'; inMenu.prepend(mark);
nav?.querySelector('#lang-sw')?.before(inMenu);
document.querySelector('footer nav:not(.social)')?.prepend(howTo());
if (bar && nav && !bar.querySelector('.nav-toggle')) {
  nav.id ||= 'mainnav';
  const t = document.createElement('button');
  t.type = 'button';
  t.className = 'nav-toggle';
  t.setAttribute('aria-controls', nav.id);
  t.setAttribute('aria-expanded', 'false');
  t.setAttribute('aria-label', 'Menú');
  t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="l1" d="M3 6h18"/><path class="l2" d="M3 12h18"/><path class="l3" d="M3 18h18"/></svg>';
  bar.insertBefore(t, nav);
  const set = (open) => { bar.classList.toggle('nav-open', open); t.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('nav-lock', open); };
  t.addEventListener('click', (e) => { e.stopPropagation(); set(!bar.classList.contains('nav-open')); });
  nav.addEventListener('click', (e) => { if (e.target.closest('a[href]:not(.lang-btn)')) set(false); });
  document.addEventListener('click', (e) => { if (bar.classList.contains('nav-open') && !bar.contains(e.target)) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  matchMedia('(min-width: 1641px)').addEventListener('change', (m) => { if (m.matches) set(false); });
}

const LANGS = { es: 'ES', en: 'EN', ca: 'CA', fr: 'FR', it: 'IT' };
const NAMES = { es: 'Castellano', en: 'English', ca: 'Català', fr: 'Français', it: 'Italiano' };
const box = document.getElementById('lang-sw');
if (box) {
  const m = location.pathname.match(/^\/(en|ca|fr|it)(\/.*)?$/);
  const cur = m ? m[1] : 'es';
  const rest = m ? (m[2] || '/') : location.pathname;
  const href = (l) => (l === 'es' ? rest : `/${l}${rest}`) + location.search + location.hash;
  box.innerHTML = `<button type="button" class="lang-btn" aria-haspopup="true" aria-expanded="false" title="Idioma / Language">🌐 ${LANGS[cur]}</button>
    <span class="lang-menu" hidden>${Object.keys(LANGS).map((l) => `<a href="${href(l)}" hreflang="${l}" lang="${l}"${l === cur ? ' aria-current="true"' : ''} data-lang="${l}">${NAMES[l]}</a>`).join('')}</span>`;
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
