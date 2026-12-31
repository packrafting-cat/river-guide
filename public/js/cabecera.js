// Zona derecha de la cabecera: café, idioma, campana y cuenta. Sin sitio para la barra ancha, el idioma va en el menú; el café, solo en el móvil.
// Se monta aquí porque las páginas son estáticas. Sin sesión: «Entrar». Con sesión: foto o iniciales, con su menú.
import { emailField, emailNote, keepNews, showEmail, signupByEmail } from './alta-email.js';
import { meFromAccount } from './me.js?v=2';
import { openPush } from './push.js?v=3';
import { initials, needsCheck } from './cabecera-modelo.js';
import { photo, setOwnPhoto } from './foto-cuenta.js';

export { photo }; // para la barra de /admin/

const FLAG = 'rg-con-cuenta', NAME = 'rg-cuenta', SEEN = 'rg-cuenta-vista', LETTERS = 'rg-iniciales', STAFF = 'rg-equipo';
const read = (s, k) => { try { return s().getItem(k); } catch { return null; } };
const write = (s, k, v) => { try { if (v === null) s().removeItem(k); else s().setItem(k, v); } catch { /* sin almacenamiento */ } };
const local = () => localStorage, session = () => sessionStorage;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const onMine = /^(\/(en|ca|fr|it|pl))?\/mi\//.test(location.pathname);

/** Lo que no está en el menú principal. También lo usa la barra de /admin/ (admin/barra.js). */
export const MORE = [['Remanso', '/remanso/'], ['Quedadas', '/quedadas/'], ['Tu Wrapped del año', '/wrapped/'], ['Estadísticas', '/estadisticas/'], ['Compañeros', '/companeros/'], ['Podios', '/podios/'], ['Gotas y regalos', '/gotas/'], ['Material', '/material/'], ['Compras conjuntas', '/compras/']];

let name = read(local, FLAG) ? read(local, NAME) || '' : '';
// Solo para enseñar el enlace desde el principio: quién puede administrar lo decide siempre el servidor.
let staff = !!name && read(local, STAFF) === '1';
let fault = ''; // por qué no se ha podido preguntar por la sesión, la última vez
let status = null; // última respuesta de /api/auth/me: dice si se pueden abrir cuentas

function face() {
  // La que ya pinta el HTML con lo guardado: se conserva para que no parpadee.
  let f = box.querySelector('.acct-face');
  const letters = () => { const i = el('span', '', initials(name)); i.translate = false; f.replaceChildren(i); };
  if (!f || (!f.querySelector('img') && f.textContent !== initials(name))) { f = el('span', 'acct-face'); letters(); }
  f.setAttribute('aria-hidden', 'true');
  photo().then((url) => {
    const now = f.querySelector('img');
    if (!url) { if (now) letters(); return; }
    if (now?.getAttribute('src') === url) { now.onerror = letters; if (now.complete && !now.naturalWidth) letters(); return; }
    const img = el('img'); img.alt = ''; img.referrerPolicy = 'no-referrer';
    img.onload = () => f.replaceChildren(img); img.src = url;
  });
  return f;
}

function signDialog() {
  const d = el('dialog', 'push-dialog acct-dialog');
  d.setAttribute('aria-labelledby', 'acct-t');
  d.innerHTML = `<form method="dialog" class="pd-close"><button aria-label="Cerrar">×</button></form>
    <h2 id="acct-t">Entrar en la guía</h2>
    <p class="pd-text">Con la huella, la cara o el PIN de tu dispositivo. Sin contraseña.</p>
    <div data-ways><button type="button" class="btn primary" data-login>Ya tengo cuenta: entrar</button>
    <details class="acct-qr"><summary>¿Entras desde otro dispositivo?</summary><p>¿Te sale un código QR? Este dispositivo aún no conoce tu cuenta. Escanéalo con la cámara del móvil en el que la creaste y confirma allí: se abrirá aquí. Los dos necesitan el Bluetooth encendido.</p><p>También puedes abrir «Mi guía» en ese móvil, ir a «Dispositivos y recuperación» y crear un enlace para este dispositivo.</p></details>
    <form class="acct-new" data-new novalidate><h3>¿Es tu primera vez?</h3>${emailField}<button class="btn">Crear mi cuenta</button>${emailNote()}</form></div>
    <p class="pd-msg" role="status"></p>
    <p class="acct-more"><a href="/mi/">Abrir Mi guía sin cuenta</a><a href="/mi/#cuenta" data-lost>He perdido mi dispositivo</a><a href="/?bienvenida=1" data-how>Guía de inicio</a><a href="/?tour=1" data-tour>Visita virtual</a></p>`;
  const $ = (s) => d.querySelector(s), msg = $('.pd-msg'), buttons = d.querySelectorAll('[data-ways] button');
  $('[data-how]').onclick = openHow; $('[data-tour]').onclick = openTour;
  const key = import('./passkey.js?v=2');
  const act = (fn) => async (e) => {
    e.preventDefault(); msg.textContent = '';
    buttons.forEach((b) => { b.disabled = true; });
    try { await fn(await key); } catch (x) { msg.textContent = x.code === 'unknown' ? 'Esta passkey no es de ninguna cuenta de la guía.' : x.message; if (x.code === 'NotAllowedError' && e.type === 'click') $('.acct-qr').open = true; }
    buttons.forEach((b) => { b.disabled = false; });
  };
  $('[data-login]').onclick = act(async (k) => {
    await k.login(); await check();
    d.close();
    if (onMine) location.reload(); // «Mi guía» se pinta entera con los datos de la cuenta
  });
  $('[data-new]').onsubmit = act(async (k) => {
    keepNews(await signupByEmail(k, d.querySelector('input'), document.documentElement.lang.slice(0, 2)));
    await check();
    d.close();
    // Allí se dice qué ha pasado con el email y se unen las aportaciones de este navegador.
    if (onMine) location.reload(); else location.href = window.rgPath?.('/mi/#cuenta') || '/mi/#cuenta';
  });
  const allow = () => {
    if (!status) { if (fault) { msg.textContent = fault; $('[data-new]').hidden = true; } return; } // queda «entrar», para reintentar
    $('[data-new]').hidden = !status.signup; showEmail(d, status.mail);
    if (!status.passkeys) { $('[data-ways]').hidden = true; msg.textContent = 'Las passkeys no funcionan en esta dirección.'; }
  };
  allow(); if (!status) check().then(allow);
  key.then((k) => { if (!k.supported()) { $('[data-ways]').hidden = true; msg.textContent = 'Este navegador no puede usar passkeys. Abre la guía en Chrome, Safari, Edge o Firefox, con el bloqueo de pantalla activado.'; } }).catch(() => {});
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('a')) d.close(); });
  d.onclose = () => d.remove();
  document.body.append(d); d.showModal(); $('[data-login]').focus();
}

// Iconos del menú de la cuenta: libro con marcapáginas y rueda dentada, con el color del texto (también en modo oscuro).
const ICONS = {
  guide: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20M10 2v8l3-2.5L16 10V2',
  cog: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
};
function icon(d) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  svg.style.flex = 'none'; path.setAttribute('d', d); svg.append(path);
  return svg;
}

let box, bar;
const shut = (focus) => {
  const b = box?.querySelector('[aria-expanded="true"]');
  if (!b) return;
  b.setAttribute('aria-expanded', 'false'); box.querySelector('.acct-menu').hidden = true; bar.classList.remove('acct-open');
  if (focus) b.focus();
};

/** «Guía de inicio» y «Visita virtual», aquí mismo. En el mapa no hay pie: sin sesión se llega desde «Entrar». */
const openHow = (e) => walk(e, 'openWelcome'), openTour = (e) => walk(e, 'openTour');
function walk(e, which) {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault(); shut(true);
  import('./bienvenida.js?v=10').then((m) => m[which]());
}

async function logout(b) {
  b.disabled = true;
  try {
    const { call } = await import('./passkey.js?v=2');
    await call('logout', 'POST', {});
  } catch (x) { b.disabled = false; box.querySelector('.acct-msg').textContent = x.message; return; }
  write(local, 'rg-sin-leer', null); write(local, 'rg-linked', null); write(session, 'rg-mios', null);
  apply(null);
  if (onMine) location.reload(); else box.querySelector('button').focus();
}

/** El menú de la cuenta, cerrado. Sin sesión solo lo enseña la visita virtual, como muestra. */
let touring = false;
function accountMenu() {
  const menu = el('div', 'acct-menu'), who = el('p', 'acct-who');
  menu.id = 'acct-menu'; menu.hidden = true;
  if (name) { const n = el('b', '', name); n.translate = false; who.append(el('span', '', 'Has entrado como'), ' ', n); } else who.textContent = 'Así es el menú cuando entras';
  const link = (text, href, cls) => { const a = el('a', cls, text); a.href = window.rgPath?.(href) || href; if (location.pathname === a.pathname) a.setAttribute('aria-current', 'page'); return a; };
  if (name) { const f = link('Cambiar la foto', '/mi/#cuenta', 'acct-foto'); f.removeAttribute('aria-current'); who.append(f); }
  const mine = el('div', 'acct-two'), more = el('div', 'acct-two acct-more-links');
  mine.append(...[['Mi guía', '/mi/', ICONS.guide], ['Ajustes', '/ajustes/', ICONS.cog]].map(([t, h, d]) => { const x = link(t, h); x.prepend(icon(d)); x.style.gap = '8px'; return x; }));
  more.setAttribute('role', 'group'); more.setAttribute('aria-label', 'Más apartados');
  more.append(...MORE.map(([t, h]) => link(t, h)));
  const push = el('button', '', 'Notificaciones push'), out = el('button', 'acct-out', 'Cerrar sesión'), msg = el('p', 'acct-msg');
  push.type = out.type = 'button'; msg.setAttribute('role', 'status');
  push.onclick = () => { shut(true); openPush(); };
  out.onclick = () => logout(out);
  const how = el('div', 'acct-two');
  how.append(...[['Guía de inicio', '/?bienvenida=1', openHow], ['Visita virtual', '/?tour=1', openTour]].map(([t, h, fn]) => { const x = link(t, h); x.removeAttribute('aria-current'); x.onclick = fn; return x; }));
  menu.append(who, mine, more, push, how);
  if (staff) { const a = el('a', 'acct-admin', 'Administrar'); a.href = '/admin/'; menu.append(a); }
  if (name) menu.append(out, msg);
  return menu;
}

function paint() {
  write(local, LETTERS, name ? initials(name) : null);
  bar.classList.remove('acct-open');
  if (!name) {
    const old = box.querySelector('.acct-in'), b = old || el('button', 'acct-in', 'Entrar'); b.type = 'button'; b.setAttribute('aria-haspopup', 'dialog');
    b.onclick = () => { closeNav(); signDialog(); };
    if (!old || box.children.length > 1) box.replaceChildren(b);
    if (touring) { const m = accountMenu(); m.hidden = false; box.append(m); bar.classList.add('acct-open'); }
    return;
  }
  const b = el('button', 'acct-me'), menu = accountMenu();
  b.type = 'button'; b.title = 'Tu cuenta'; b.setAttribute('aria-label', 'Tu cuenta'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'acct-menu');
  b.append(face());
  b.onclick = () => {
    const open = menu.hidden;
    if (open) closeNav();
    menu.hidden = !open; b.setAttribute('aria-expanded', String(open)); bar.classList.toggle('acct-open', open);
  };
  box.replaceChildren(b, menu);
  if (touring) b.click();
}
const closeNav = () => { if (bar.classList.contains('nav-open')) bar.querySelector('.nav-toggle').click(); };

/** account: { name } o null. */
function apply(account) {
  write(local, FLAG, account ? '1' : null); write(local, NAME, account ? account.name : null); write(session, SEEN, String(Date.now()));
  const next = account?.name || '', team = account && !('staff' in account) ? staff : !!account?.staff, other = next !== name;
  const pic = (!account || 'photo' in account) && setOwnPhoto(account?.photo);
  write(local, STAFF, team ? '1' : null);
  if (other || pic || team !== staff) { name = next; staff = team; const open = !!box.querySelector('[aria-expanded="true"]'); paint(); if (open && !other) box.querySelector('.acct-me')?.click(); }
  if (!account || 'ficha' in account) meFromAccount(account?.ficha || null);
  if (account) import('./guardado.js').then((g) => { g.start(); if (other) g.sync(); }).catch(() => {});
  if (other) document.dispatchEvent(new Event('rg:sesion'));
}
async function check() {
  try {
    const { call } = await import('./passkey.js?v=2');
    status = await call('me'); fault = ''; apply(status.account);
  } catch (x) { // sin conexión o con la API caída: se queda como estaba y no se insiste en cada página
    if (x.status !== undefined) fault = x.message;
    write(session, SEEN, String(Date.now()));
  }
}

export function initHeader() {
  bar = document.querySelector('.topbar');
  const nav = bar?.querySelector('.mainnav'), toggle = bar?.querySelector('.nav-toggle');
  if (!nav || !toggle) return;
  const wide = matchMedia('(min-width: 1641px)'), roomy = matchMedia('(min-width: 720px)'), end = bar.querySelector('.nav-end') || el('div', 'nav-end');
  const [coffee, lang, bell] = ['.nav-coffee', '.lang-sw', '.nav-bell'].map((s) => bar.querySelector(s));
  box = end.querySelector('.acct') || el('div', 'acct');
  const place = () => {
    const extra = [coffee, lang].filter(Boolean);
    if (wide.matches) { if (extra.some((x) => x.parentNode !== end)) end.prepend(...extra); if (nav.nextElementSibling !== end) nav.after(end); }
    else {
      const inMenu = roomy.matches ? extra.filter((x) => x !== coffee) : extra;
      if (inMenu.some((x) => x.parentNode !== nav)) nav.append(...inMenu.reverse());
      if (coffee && roomy.matches && coffee.parentNode !== end) end.prepend(coffee);
      if (end.nextElementSibling !== toggle) toggle.before(end); if (toggle.nextElementSibling !== nav) toggle.after(nav);
    }
  };
  if (bell && bell.parentNode !== end) end.append(bell);
  if (box.parentNode !== end) end.append(box);
  place(); paint(); for (const q of [wide, roomy]) q.addEventListener('change', () => { shut(); place(); });
  toggle.addEventListener('click', () => shut());
  document.addEventListener('click', (e) => { if (!box.contains(e.target)) shut(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(true); });
  // La visita virtual enseña este menú abierto (visita.js).
  document.addEventListener('rg:visita-cuenta', (e) => { touring = e.detail; shut(); paint(); });
  // Otra ficha elegida en «Mi guía»: puede cambiar la foto.
  document.addEventListener('rg:me', () => paint());
  // Con cuenta, lo guardado en ella se pone al día sin esperar a preguntar por la sesión.
  if (name) import('./guardado.js').then((g) => g.start()).catch(() => {});
  // «Mi guía» ya pregunta por la sesión y avisa aquí (js/cuenta.js).
  document.addEventListener('rg:cuenta', (e) => apply(e.detail));
  if (!onMine && needsCheck({ flag: !!read(local, FLAG), name, seen: Number(read(session, SEEN)) || 0, now: Date.now() })) check();
}
