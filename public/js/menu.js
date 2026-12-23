// Menú de hamburguesa (mobile first): en pantallas estrechas el menú principal se abre como un panel. Lo usan todas las
// páginas con cabecera: casi todas a través de lang.js, y las de compras conjuntas directamente.
import { abreCapa, cierraCapa, sueltaCapa } from './atras.js';
import { initApp } from './instalar.js';

const bar = document.querySelector('.topbar');
const nav = bar?.querySelector('.mainnav');
if (bar && nav && !bar.dataset.menu) {
  bar.dataset.menu = '1'; nav.id ||= 'mainnav';
  // Viene en el HTML (scripts/cabecera-html.mjs); se crea solo en una página guardada de antes.
  const old = bar.querySelector('.nav-toggle'), t = old || document.createElement('button');
  t.type = 'button';
  t.className = 'nav-toggle';
  t.setAttribute('aria-controls', nav.id);
  t.setAttribute('aria-expanded', 'false');
  t.setAttribute('aria-label', 'Menú');
  t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="l1" d="M3 6h18"/><path class="l2" d="M3 12h18"/><path class="l3" d="M3 18h18"/></svg>';
  if (!old) bar.insertBefore(t, nav);
  const isOpen = () => bar.classList.contains('nav-open');
  const paint = (open) => { bar.classList.toggle('nav-open', open); t.setAttribute('aria-expanded', String(open)); document.body.classList.toggle('nav-lock', open); };
  const set = (open) => {
    if (open === isOpen()) return;
    paint(open);
    if (open) abreCapa('menu', () => paint(false)); else cierraCapa('menu');
  };
  t.addEventListener('click', (e) => { e.stopPropagation(); set(!isOpen()); });
  nav.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]:not(.lang-btn)');
    if (!a || !isOpen()) return;
    const plain = e.button === 0 && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) && !e.defaultPrevented;
    const same = a.origin === location.origin && a.pathname + a.search === location.pathname + location.search && a.hash;
    if (!plain || a.target === '_blank' || same || !/^https?:$/.test(a.protocol)) { set(false); return; }
    // La página nueva ocupa la entrada del menú: así «atrás» vuelve aquí con un solo toque.
    paint(false);
    if (sueltaCapa('menu')) { e.preventDefault(); location.replace(a.href); }
  });
  document.addEventListener('click', (e) => { if (isOpen() && !bar.contains(e.target)) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  matchMedia('(min-width: 1641px)').addEventListener('change', (m) => { if (m.matches) set(false); });
  initApp(bar, nav);
}
