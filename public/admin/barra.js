// Barra de arriba de /admin/: lo principal del menú público, en versión reducida, y el menú de la cuenta.
// Va en un shadow root porque cada página de administración tiene sus propios estilos para header, a y button.
// La monta session.js; el hueco #rg-barra viene en el HTML para que la página no salte al cargar.
import { MORE, photo } from '/js/cabecera.js?v=3';
import { initials } from '/js/cabecera-modelo.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const link = (text, href, cls) => { const a = el('a', cls, text); a.href = href; if (location.pathname === href) a.setAttribute('aria-current', 'page'); return a; };
// Los que no caben en el móvil (wide) se quedan en la guía, a un toque.
const NAV = [['Mapa', '/'], ['Guía', '/guia/'], ['Ríos A–Z', '/rios/'], ['Tramos', '/tramos/', 'wide'], ['Calendario y eventos', '/calendario/', 'wide'], ['Expediciones', '/expediciones/', 'wide']];

const CSS = `
  :host { display: block; } * { box-sizing: border-box; }
  .bar { display: flex; align-items: center; gap: 4px; height: 52px; padding: 0 14px; background: #0b2230; color: #fff; font: 14px/1.4 system-ui, sans-serif; }
  a { color: #d6e6ee; text-decoration: none; }
  .logo { flex: none; width: 50px; height: 44px; margin-right: 6px; overflow: hidden; } .logo img { display: block; height: 44px; }
  nav { display: flex; gap: 2px; min-width: 0; } nav a { display: flex; align-items: center; min-height: 44px; padding: 0 9px; border-radius: 8px; white-space: nowrap; }
  nav a:hover { background: rgba(255,255,255,.1); color: #fff; }
  .acct { position: relative; flex: none; } nav { margin-right: auto; }
  .todo { flex: none; display: flex; align-items: center; min-height: 32px; margin: 0 8px; padding: 0 12px; border-radius: 999px; background: #ffd566; color: #2b2100; font-weight: 700; white-space: nowrap; } .todo[hidden] { display: none; }
  .me { display: block; width: 44px; height: 44px; padding: 2px; border: 0; background: none; cursor: pointer; border-radius: 50%; }
  .face { display: grid; place-items: center; width: 100%; height: 100%; overflow: hidden; border: 2px solid #9fe3dd; border-radius: 50%; background: #12364a; color: #fff; font: 700 14px system-ui, sans-serif; } .face img { width: 100%; height: 100%; object-fit: cover; }
  .menu { position: absolute; right: 0; top: calc(100% + 8px); z-index: 4000; width: min(300px, calc(100vw - 28px)); max-height: calc(100dvh - 72px); overflow-y: auto; padding: 6px; border-radius: 12px; background: #fff; box-shadow: 0 8px 28px rgba(0,0,0,.3); } .menu[hidden] { display: none; }
  .menu p { margin: 0 0 4px; padding: 8px 12px; border-bottom: 1px solid #d5dee3; color: #52626d; font-size: 13px; overflow-wrap: anywhere; } .menu p b { color: #0f1f2a; font-size: 15px; } .menu p.msg { border: 0; color: #a32a1d; } .menu p.msg:empty { display: none; }
  .menu a, .menu button { display: flex; align-items: center; width: 100%; min-height: 44px; padding: 6px 12px; border: 0; border-radius: 8px; background: none; color: #0f1f2a; font: 15px/1.3 system-ui, sans-serif; text-align: left; cursor: pointer; }
  .menu a:hover, .menu button:hover, .menu [aria-current] { background: rgba(25,167,160,.16); }
  .two { display: grid; grid-template-columns: 1fr 1fr; } .more { margin: 4px 0; padding: 4px 0; border-block: 1px solid #d5dee3; } .more a { min-height: 40px; font-size: 14px; color: #40515c; }
  .strong { font-weight: 700; } .out { color: #52626d !important; }
  :focus-visible { outline: 3px solid #9fe3dd; outline-offset: -3px; } .menu :focus-visible { outline-color: #19a7a0; }
  @media (max-width: 760px) { .wide { display: none; } }
  /* En el móvil, solo el número: con el texto tapaba «Ríos A–Z». */
  @media (max-width: 480px) { .todo { margin: 0 4px; } .todo span { display: none; } .bar { gap: 2px; padding: 0 10px; } .logo { margin-right: 2px; } nav { gap: 0; } nav a { padding: 0 6px; } }`;

let acct = null, todo = null;

/** Monta la barra sin cuenta. Devuelve false si la página no tiene hueco. */
export function mountBar() {
  const host = document.querySelector('#rg-barra');
  if (!host) return false;
  const root = host.attachShadow({ mode: 'open' }), css = el('style'), bar = el('div', 'bar'), logo = el('a', 'logo'), img = el('img'), nav = el('nav');
  css.textContent = CSS;
  logo.href = '/guia/'; logo.title = 'The River Guide by Packrafting.cat';
  img.alt = 'The River Guide'; img.src = 'https://storage.ghost.io/c/0c/a7/0ca797d5-9193-4d00-9009-692677964eb1/content/images/2024/11/LogoPackraftingCatAllargatBlanc.png';
  logo.append(img); nav.setAttribute('aria-label', 'La guía'); nav.append(...NAV.map((x) => link(...x)));
  acct = el('div', 'acct'); todo = el('a', 'todo'); todo.hidden = true; bar.append(logo, nav, todo, acct); root.append(css, bar);
  const shut = (focus) => { const b = acct.querySelector('[aria-expanded="true"]'); if (!b) return; b.setAttribute('aria-expanded', 'false'); acct.querySelector('.menu').hidden = true; if (focus) b.focus(); };
  document.addEventListener('click', (e) => { if (!e.composedPath().includes(acct)) shut(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(true); });
  return true;
}

/** Cuánto espera revisión, en todas las páginas de /admin/ (functions/api/pendiente.js). */
export async function paintPending() {
  const d = todo && await fetch('/api/pendiente', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d) return;
  todo.hidden = !d.total;
  if (!d.total) return;
  const text = d.items.map((x) => `${x.n} ${x.text}`).join(', ');
  todo.replaceChildren(String(d.total), el('span', '', '\u00a0por revisar'));
  todo.title = text; todo.setAttribute('aria-label', `${d.total} por revisar: ${text}`);
  // Desde una página con cosas pendientes, lleva a lo que queda en otra.
  todo.href = (d.items.find((x) => x.url !== location.pathname) || d.items[0]).url;
}

/** Pinta el menú de la cuenta. user: null sin sesión. logout: cierra la sesión. */
export function paintBar({ user, role, devices, logout }) {
  if (!acct) return;
  if (!user) { acct.replaceChildren(); return; }
  const name = user.name || 'Emergencia', b = el('button', 'me'), face = el('span', 'face', initials(name)), menu = el('div', 'menu'), who = el('p'), two = el('div', 'two'), more = el('div', 'two more'), out = el('button', 'out', 'Cerrar sesión'), msg = el('p', 'msg');
  b.type = out.type = 'button'; b.title = 'Tu cuenta'; b.setAttribute('aria-label', 'Tu cuenta'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'menu');
  face.setAttribute('aria-hidden', 'true'); b.append(face); menu.id = 'menu'; menu.hidden = true; msg.setAttribute('role', 'status');
  who.append(el('b', '', name), ` · ${user.id ? role : 'acceso de emergencia'}`);
  two.append(link('Mi guía', '/mi/'), link('Ajustes', '/ajustes/')); more.append(...MORE.map(([t, h]) => link(t, h)));
  menu.append(who, link('Administrar', '/admin/', 'strong'), link(devices, '/admin/accesos/'), more, two, out, msg);
  b.onclick = () => { menu.hidden = !menu.hidden; b.setAttribute('aria-expanded', String(!menu.hidden)); };
  out.onclick = async () => { out.disabled = true; try { await logout(); } catch (e) { out.disabled = false; msg.textContent = e.message; } };
  acct.replaceChildren(b, menu);
  if (user.id) photo().then((url) => { if (!url) return; const i = el('img'); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.onload = () => face.replaceChildren(i); i.src = url; }).catch(() => {});
}
