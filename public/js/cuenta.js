// «Tu cuenta» en /mi/: crearla y entrar con passkey, unir lo enviado sin cuenta, dispositivos y borrado.
import { call, deviceName, login, register, signup, supported } from './passkey.js?v=1';
import { cid } from './comunidad.js?v=6';
import { getSettings } from './settings.js?v=3';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (t) => new Date(t * 1000).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
const saved = () => { try { return (JSON.parse(localStorage.getItem('rg-propuestas')) || []).map(({ id, key }) => ({ id, key })); } catch { return []; } };
/** Enlace para añadir un dispositivo: /mi/#alta=código. Se lee una vez y se quita de la dirección. */
let invite = (location.hash.match(/^#alta=([\w-]{43})$/) || [])[1] || '';
if (invite) history.replaceState(null, '', location.pathname);
let state = null, notice = '';

export const loadAccount = async () => { state = await call('me').catch(() => null); return state?.account || null; };

/** unlinked: aportaciones de este navegador que no están en la cuenta. own: rutas propuestas que ya lo están. reload: vuelve a pintar la página. */
export function mountAccount(el, { unlinked = 0, own = [], reload }) {
  const a = state?.account;
  if (!state || !state.passkeys || (!a && !state.signup && !invite)) { el.remove(); return; }
  const $ = (s) => el.querySelector(s);
  const say = (t, bad = true) => { const m = $('[data-msg]'); m.textContent = t; m.classList.toggle('is-bad', bad); };
  const again = async (text = '') => { notice = text; await loadAccount(); await reload(); };
  /** Ejecuta una acción con el botón desactivado. Si el servidor pide confirmar quién eres, pasa la passkey y repite. */
  const act = (b, fn) => async (e) => {
    e?.preventDefault();
    b.disabled = true; say('');
    try {
      try { await fn(); } catch (x) { if (x.code !== 'verify') throw x; await login(); await fn(); }
    } catch (x) { say(x.code === 'unknown' ? 'Esta passkey no es de ninguna cuenta de la guía.' : x.message); }
    if (b.isConnected) b.disabled = false;
  };
  const on = (s, fn) => { const b = $(s); if (b) b.onclick = act(b, fn); };
  const msg = `<p class="ac-msg" role="status" data-msg>${esc(notice)}</p>`; notice = '';

  if (!supported()) { el.innerHTML = '<h2>👤 Tu cuenta</h2><p>Este navegador no puede usar passkeys. Abre la guía en Chrome, Safari, Edge o Firefox, con el bloqueo de pantalla activado.</p>'; return; }

  if (invite && !a) {
    el.innerHTML = `<h2>👤 Añadir este dispositivo</h2><p>Podrás entrar en tu cuenta también desde aquí, con la huella, la cara o el PIN.</p><button type="button" class="btn primary" data-join>Añadir este dispositivo</button>${msg}`;
    on('[data-join]', async () => {
      const code = invite, o = await call('register/options', 'POST', { invite: code });
      await register(code, o, deviceName());
      invite = '';
      await again('Dispositivo añadido. Ya has entrado en tu cuenta.');
    });
    return;
  }
  if (!a) {
    el.innerHTML = `<h2>👤 Tu cuenta</h2>
      <p>Con una cuenta tus aportaciones te siguen en cualquier dispositivo. Es opcional: puedes seguir usando la guía sin ella.</p>
      <form class="ac-new"><label>Nombre o alias<input name="name" maxlength="40" autocomplete="nickname" value="${esc(getSettings().alias || '')}"></label><button class="btn primary">Crear mi cuenta</button></form>
      <p><button type="button" class="btn" data-login>Ya tengo cuenta: entrar</button></p>${msg}
      <details><summary>Cómo funciona y qué guardamos</summary>
        <p>Entras con la huella, la cara o el PIN de tu dispositivo (una passkey). No hay contraseña y tu huella nunca sale del dispositivo.</p>
        <p>Guardamos tu nombre o alias, la clave pública de cada dispositivo y qué aportaciones son tuyas. No pedimos email. Puedes borrar la cuenta cuando quieras.</p></details>`;
    const f = $('form');
    f.onsubmit = act(f.querySelector('button'), async () => {
      const name = f.elements.name.value.trim();
      if (!name) { f.elements.name.focus(); throw new Error('Pon un nombre o alias.'); }
      await signup(name, deviceName());
      await again('¡Cuenta creada!');
    });
    on('[data-login]', async () => { await login(); await again('Has entrado.'); });
    return;
  }

  invite = '';
  el.innerHTML = `<h2>👤 Tu cuenta</h2><p>Has entrado como <b>${esc(a.name)}</b></p>
    ${unlinked || saved().some((x) => !own.includes(x.id) && !tried().includes(x.id)) ? `<div class="ac-link"><p>En este navegador hay aportaciones enviadas sin cuenta. Únelas solo si son tuyas.</p><button type="button" class="btn primary" data-link>Unirlas a mi cuenta</button></div>` : ''}
    ${msg}
    <div data-devices></div>
    <div class="ac-acts">${a.staff ? '' : '<button type="button" class="btn" data-rename>Cambiar el nombre</button>'}<button type="button" class="btn" data-logout>Salir</button></div>
    ${a.staff ? '<p class="muted">Tu acceso también es de administración: tus dispositivos se gestionan en <a href="/admin/accesos/">Accesos</a>.</p>' : '<details><summary>Borrar mi cuenta</summary><p>Se borran tu nombre, tus dispositivos, tus votos y las propuestas de fotos o de perfil sin revisar. Lo demás que has aportado se queda en la guía sin tu nombre. No se puede deshacer.</p><button type="button" class="btn" data-delete>Borrar mi cuenta para siempre</button></details>'}`;
  on('[data-link]', async () => { await call('link', 'POST', { cid: cid(), proposals: saved() }); tried(saved().map((x) => x.id)); await again('Hecho: ya están en tu cuenta.'); });
  on('[data-logout]', async () => { await call('logout', 'POST', {}); tried(null); await again('Has salido de tu cuenta en este dispositivo.'); });
  on('[data-rename]', async () => {
    const name = prompt('Nombre o alias', a.name);
    if (name == null || name.trim() === a.name) return;
    await call('account', 'PUT', { name }); await again('Nombre cambiado.');
  });
  on('[data-delete]', async () => {
    if (!confirm('¿Borrar tu cuenta para siempre?')) return;
    const gone = () => call('account', 'DELETE');
    try { await gone(); } catch (x) { if (x.code !== 'verify') throw x; await login(); await gone(); }
    tried(null); await again('Tu cuenta se ha borrado. Quita también la passkey en los ajustes de tu dispositivo.');
  });
  if (!a.staff) devices();

  async function devices() {
    const box = $('[data-devices]'), d = await call('devices').catch(() => null);
    if (!d || !box) return;
    const one = d.devices.length < 2;
    box.innerHTML = `<h3>Dispositivos</h3><ul class="ac-dev">${d.devices.map((x) => `<li><span><b>${esc(x.label)}</b>${x.current ? ' <small>este</small>' : ''}<br><small>Añadido el ${day(x.created)}</small></span>${one ? '' : `<button type="button" class="btn-link" data-del="${esc(x.id)}">Quitar</button>`}</li>`).join('')}</ul>
      ${one ? `<p>${d.devices[0]?.synced ? 'Tu passkey se guarda también en tu cuenta de Google, Apple o tu gestor de contraseñas. Aun así, conviene añadir otro dispositivo.' : '⚠️ Tu passkey solo está en este dispositivo. Si lo pierdes, no podremos recuperar tu cuenta: añade otro.'}</p>` : ''}
      ${d.devices.length < d.max ? '<button type="button" class="btn" data-add>Añadir otro dispositivo</button><div data-url hidden><p>Abre este enlace en el otro dispositivo. Vale una hora y una sola vez. No lo compartas con nadie: da acceso a tu cuenta.</p><input readonly aria-label="Enlace para el otro dispositivo"><button type="button" class="btn" data-copy>Copiar el enlace</button></div>' : ''}`;
    on('[data-add]', async () => {
      const { url } = await call('devices/invite', 'POST', {}), u = box.querySelector('[data-url]'), i = u.querySelector('input');
      i.value = url; u.hidden = false; box.querySelector('[data-add]').hidden = true;
      u.querySelector('[data-copy]').onclick = async (e) => { try { await navigator.clipboard.writeText(url); e.target.textContent = '¡Copiado!'; } catch { i.select(); } };
    });
    box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = act(b, async () => {
      if (!confirm('¿Quitar este dispositivo? Dejará de poder entrar en tu cuenta.')) return;
      await call(`devices/${b.dataset.del}`, 'DELETE'); await again('Dispositivo quitado.');
    }); });
  }
}
/** Rutas propuestas que ya se ha intentado unir, para no volver a preguntar por las que son de otra cuenta. */
function tried(v) {
  try {
    if (v) localStorage.setItem('rg-linked', JSON.stringify(v)); else if (v === null) localStorage.removeItem('rg-linked');
    return JSON.parse(localStorage.getItem('rg-linked')) || [];
  } catch { return []; }
}
