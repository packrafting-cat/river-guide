// Entrada común a todas las páginas de /admin/. Cada página llama a gate('zona', cargar) y usa api() en vez de fetch().
// La sesión va en una cookie que JavaScript no puede leer: aquí no se guarda ninguna clave.
import { call, login, supported } from '/js/passkey.js?v=4';
import { mountBar, paintBar, paintPending } from './barra.js?v=3';
import { markTeam } from '/js/equipo.js?v=1';

const OLD = 'rg-fotos-v2'; // donde se guardaba antes la clave compartida (y donde el asistente de fotos guarda lo suyo)
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const ROLE = { owner: 'Responsable', editor: 'Editor', moderator: 'Moderador' };
export const me = { user: null, areas: [], passkeys: false, site: '' };
export const can = (area) => me.areas.includes(area);
export const oldKey = () => { try { return JSON.parse(localStorage.getItem(OLD))?.token || ''; } catch { return ''; } };
export function forgetOldKey() {
  try { const s = JSON.parse(localStorage.getItem(OLD)); delete s.token; localStorage.setItem(OLD, JSON.stringify(s)); } catch { /* nada guardado */ }
}

const bar = mountBar(); // el menú de la cuenta va en la barra de arriba
globalThis.rgEspera = true; // la pantalla de carga de la app sigue hasta «rg:listo» (scripts/pantalla-carga.mjs)
const opened = () => dispatchEvent(new Event('rg:listo'));
let area = null, onReady = () => {}, started = false, paint = true;

const css = document.createElement('style');
css.textContent = `
  .rg-in { box-sizing: border-box; width: min(460px, calc(100vw - 32px)); margin: 24px auto; padding: 22px 20px; background: #fff; color: #1d2b33; border-radius: 10px; box-shadow: 0 1px 3px #0002; font: 16px/1.5 system-ui, sans-serif; text-align: left; }
  .rg-in h2 { font-size: 19px; line-height: 1.3; margin: 0 0 8px; color: #0d4f6c; } .rg-in p { margin: 0 0 14px; }
  .rg-in button, .rg-menu button, .rg-menu a { box-sizing: border-box; display: block; width: 100%; min-height: 46px; margin: 0 0 8px; padding: 10px 14px; font: inherit; border: 0; border-radius: 8px; background: #e3ebef; color: #1d2b33; cursor: pointer; text-align: center; text-decoration: none; }
  .rg-in button.go { background: #0d4f6c; color: #fff; font-weight: 600; } .rg-in button:disabled { opacity: .6; cursor: wait; }
  .rg-in summary { cursor: pointer; padding: 10px 0; color: #40515c; } .rg-in label { display: block; font-weight: 600; margin: 4px 0 10px; }
  .rg-in input { box-sizing: border-box; display: block; width: 100%; min-height: 46px; margin-top: 4px; padding: 9px 11px; font: inherit; border: 1px solid #8a9ca7; border-radius: 8px; background: #fff; color: inherit; }
  .rg-in .bad { background: #fbe3e0; color: #7d1f14; border-radius: 8px; padding: 9px 12px; } .rg-in [hidden] { display: none; }
  .rg-in :focus-visible, .rg-menu :focus-visible { outline: 3px solid #19a7a0; outline-offset: 2px; }
  dialog.rg-in { border: 0; margin: auto; } dialog.rg-in::backdrop { background: #0b2230aa; }
  dialog.rg-menu { width: min(340px, calc(100vw - 32px)); box-sizing: border-box; border: 0; border-radius: 12px; padding: 18px; color: #1d2b33; font: 16px/1.5 system-ui, sans-serif; } .rg-menu p { margin: 0 0 14px; } .rg-menu::backdrop { background: #0b2230aa; }`;
document.head.append(css);

const logout = async () => { await call('logout', 'POST', {}); location.href = '/admin/'; };
function status() {
  if (bar) paintBar({ user: me.user, role: ROLE[me.user?.role], devices: can('accesos') ? 'Accesos y dispositivos' : 'Mis dispositivos', logout });
  const b = document.querySelector('#conn');
  if (!b || !paint) return;
  const u = me.user;
  b.classList.toggle('on', !!u); b.classList.toggle('off', !u);
  b.style.display = u && bar ? 'none' : ''; // con sesión basta el menú de la barra
  b.textContent = u ? `● ${u.name || 'Emergencia'}` : '○ Sin entrar';
}
async function refresh() { Object.assign(me, await call('me')); if (me.user) { markTeam(); paintPending(); } status(); } // sus visitas, aparte en las estadísticas

function card(html) {
  let el = document.querySelector('#rg-in');
  if (!el) {
    // Con la página ya abierta va por encima de todo, también de un formulario a medio rellenar.
    el = document.createElement(started ? 'dialog' : 'section'); el.id = 'rg-in'; el.className = 'rg-in';
    if (started) { document.body.append(el); el.onclose = () => el.remove(); } else { const main = document.querySelector('main'); if (main) main.before(el); else document.querySelector('header').after(el); }
  }
  el.innerHTML = html;
  if (started && !el.open) el.showModal();
  return el;
}
const uncard = () => document.querySelector('#rg-in')?.remove();

/** Tras entrar: abre la página, o explica por qué no se puede. */
async function enter() {
  await refresh();
  if (!me.user) return ask();
  if (area && !can(area)) {
    card(`<h2>Tu acceso no incluye esta página</h2><p>Has entrado como ${esc(me.user.name)} (${ROLE[me.user.role]}). Si la necesitas, pídeselo a quien lleva los accesos.</p><button type="button" class="go">Volver a administración</button>`)
      .querySelector('button').onclick = () => { location.href = '/admin/'; };
    return undefined;
  }
  uncard();
  // Si la sesión caducó con la página abierta, no se recarga: se perdería lo que se estuviera escribiendo.
  if (!started) { started = true; await onReady(); }
  return undefined;
}

function ask(note = '') {
  const el = card(`<h2>Entrar en administración</h2>
    <p class="bad" role="alert" ${note ? '' : 'hidden'}>${esc(note)}</p>
    ${!me.passkeys ? `<p>Las passkeys solo funcionan en la dirección oficial de la guía.</p><button type="button" class="go" data-site>Ir a la dirección oficial</button>`
    : supported() ? '<p>Usa la huella, la cara o el PIN de tu dispositivo.</p><button type="button" class="go" data-key>Entrar con passkey</button>'
      : '<p>Este navegador no admite passkeys. Actualízalo o abre la página en Chrome, Safari, Edge o Firefox. Si has llegado desde otra aplicación, ábrela en el navegador.</p>'}
    <details><summary>Acceso de emergencia</summary><form><p>Con la clave ADMIN_TOKEN, durante una hora. Sirve para crear el primer acceso o si has perdido tus dispositivos.</p>
      <label>Clave<input type="password" name="token" autocomplete="current-password" required></label><button>Entrar con la clave</button>
      ${oldKey() ? '<button type="button" data-old>Usar la clave guardada en este navegador</button>' : ''}</form></details>`);
  const bad = el.querySelector('.bad');
  const run = async (fn) => {
    const all = el.querySelectorAll('button'); all.forEach((b) => { b.disabled = true; }); bad.hidden = true;
    try { await fn(); await enter(); } catch (e) { bad.textContent = e.message; bad.hidden = false; all.forEach((b) => { b.disabled = false; }); }
  };
  const on = (s, fn) => { const b = el.querySelector(s); if (b) b.onclick = fn; };
  on('[data-site]', () => { location.href = me.site; });
  on('[data-key]', () => run(login));
  on('[data-old]', () => run(() => call('emergency', 'POST', { token: oldKey() })));
  el.querySelector('form').onsubmit = (ev) => { ev.preventDefault(); const token = ev.target.elements.token.value; run(() => call('emergency', 'POST', { token })); };
  el.scrollIntoView({ block: 'nearest' });
}

function menu() {
  if (!me.user) { if (!document.querySelector('#rg-in')) ask(); document.querySelector('#rg-in').scrollIntoView(); return; }
  const d = document.createElement('dialog'), u = me.user;
  d.className = 'rg-menu';
  d.innerHTML = `<p>${u.id ? `Has entrado como <b>${esc(u.name)}</b> (${ROLE[u.role]}).` : 'Has entrado con el <b>acceso de emergencia</b>.'}</p>
    <a href="/admin/accesos/">${can('accesos') ? 'Accesos y dispositivos' : 'Mis dispositivos'}</a><button type="button" data-out>Cerrar sesión</button><button type="button" data-x>Seguir aquí</button>`;
  document.body.append(d);
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelector('[data-out]').onclick = async () => { try { await logout(); } catch (e) { d.querySelector('p').textContent = e.message; } };
  d.onclose = () => d.remove();
  d.showModal();
}

/** Pide entrar si hace falta y luego llama a cargar(). conn: false si la página pinta ella misma el botón #conn. */
export async function gate(zone, ready, { conn = true } = {}) {
  area = zone; onReady = ready; paint = conn;
  document.querySelector('#conn')?.addEventListener('click', menu);
  try { await enter(); } catch (e) { card(`<h2>No se ha podido abrir</h2><p>${esc(e.message)}</p><button type="button" class="go">Reintentar</button>`).querySelector('button').onclick = () => location.reload(); }
  opened();
}

/** Para las páginas que no piden entrar: solo el menú de la cuenta en la barra. */
export const showAccount = () => refresh().catch(() => {}).finally(opened);

export function relock(note) { me.user = null; me.areas = []; status(); ask(note); }

// Lo que cambia la cuenta de «por revisar» de la barra (SOURCES, en functions/_lib/digest.js).
const COUNTED = /^\/api\/(community|propuestas|patos|fotos|regalos|compras)(\/|$|\?)/;
let recount = 0;

/** Como fetch(), para las API privadas. Si la sesión ha caducado, vuelve a pedir la passkey sin perder la página. */
export async function api(url, opts = {}) {
  const r = await fetch(url, { cache: 'no-store', ...opts });
  if (r.status === 401 && me.user) relock('La sesión ha terminado. Entra otra vez: lo que tenías en la página sigue aquí, y puede que tengas que repetir el último cambio.');
  if (r.ok && (opts.method || 'GET') !== 'GET' && COUNTED.test(url)) { clearTimeout(recount); recount = setTimeout(paintPending, 300); }
  return r;
}

/** Cambios de accesos: si hace rato que no se usa la passkey, la pide y repite el cambio. */
export async function sensitive(path, method, body = {}) {
  try { return await call(path, method, method === 'DELETE' ? undefined : body); } catch (e) {
    if (e.status === 401) { relock('La sesión ha terminado. Entra otra vez.'); throw e; }
    if (e.code !== 'verify') throw e;
    if (!me.user?.id) { relock('Escribe otra vez la clave para seguir.'); throw e; }
    await login();
    return call(path, method, method === 'DELETE' ? undefined : body);
  }
}
