// «Tu cuenta» en /mi/: crearla y entrar con passkey, unir lo enviado sin cuenta, dispositivos y borrado.
import * as passkey from './passkey.js?v=2';
import { emailField, emailNote, showEmail, signupByEmail, takeNews } from './alta-email.js';
import { cid } from './comunidad.js?v=7';
import { initials } from './cabecera-modelo.js';
import { photo } from './foto-cuenta.js';
import { getSettings } from './settings.js?v=3';

const { call, deviceName, login, register, supported } = passkey;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (t) => new Date(t * 1000).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
const saved = () => { try { return (JSON.parse(localStorage.getItem('rg-propuestas')) || []).map(({ id, key }) => ({ id, key })); } catch { return []; } };
/** Enlace para añadir un dispositivo: /mi/#alta=código. Se lee una vez y se quita de la dirección. */
let invite = (location.hash.match(/^#(?:alta|recuperar)=([\w-]{43})$/) || [])[1] || '';
const recovering = location.hash.startsWith('#recuperar=');
if (invite) history.replaceState(null, '', location.pathname);
/** Invitación de socio: /mi/#socio=código. Crea la cuenta, o se une a la que ya esté abierta aquí. */
let member = (location.hash.match(/^#socio=([\w-]{43})$/) || [])[1] || '', guest = null;
if (member) history.replaceState(null, '', location.pathname);
/** Confirmar el email: /mi/#correo=código. */
let confirmCode = (location.hash.match(/^#correo=([\w-]{43})$/) || [])[1] || '';
if (confirmCode) history.replaceState(null, '', location.pathname);
const lang = () => document.documentElement.lang.slice(0, 2);
let state = null, notice = '', good = false, show = !!(confirmCode || member);

const CONFIRMED = 'Email confirmado. Ya puedes recuperar tu cuenta con él.';
const me = async () => {
  state = await call('me').catch(() => null);
  // La cabecera enseña la cuenta (js/cabecera.js).
  if (state) document.dispatchEvent(new CustomEvent('rg:cuenta', { detail: state.account || null }));
  // Para que la campana sepa que aquí hay cuenta (js/mensajes.js).
  try { if (state?.account) localStorage.setItem('rg-con-cuenta', '1'); else if (state) localStorage.removeItem('rg-con-cuenta'); } catch { /* sin almacenamiento */ }
};
export const loadAccount = async () => {
  await me();
  // Con la sesión abierta en este navegador, el enlace confirma sin pulsar nada. Si no se puede, queda el botón.
  if (confirmCode && state?.account && !state.account.staff) {
    try {
      await call('email/confirm', 'POST', { code: confirmCode, auto: true, lang: lang() });
      confirmCode = ''; notice = CONFIRMED; good = true; await me();
    } catch (x) { if (x.code !== 'press' && (x.status === 410 || x.status === 409)) { confirmCode = ''; notice = x.message; } }
  }
  if (member && !guest) {
    try {
      guest = await call('register/info', 'POST', { invite: member });
      if (!guest.member) { invite = member; member = ''; }
    } catch (x) { if (x.status === 410) member = ''; notice = x.status === 410 ? 'Esta invitación ya se ha usado, ha caducado o hay otra más nueva. Mira si tienes un email más reciente o pídenos otra.' : x.message; }
  }
  return state?.account || null;
};

/** Hay algo que hacer o que leer en la cuenta: /mi/ abre su pestaña de entrada. */
export const attention = () => !!(confirmCode || member || notice);

/** unlinked: aportaciones de este navegador que no están en la cuenta. own: rutas propuestas que ya lo están. reload: vuelve a pintar la página.
 *  exit: hueco del final para «Salir» y «Borrar mi cuenta». open: enseña el bloque si está en una pestaña cerrada. flag: deja una señal en la pestaña porque hay algo pendiente. */
export function mountAccount(el, { unlinked = 0, own = [], reload, exit, open = () => {}, flag = () => {} }) {
  const a = state?.account;
  if (!state || !state.passkeys || (!a && !state.signup && !invite && !confirmCode && !member)) { el.remove(); return; }
  const $ = (s) => el.querySelector(s);
  const say = (t, bad = true) => { const m = $('[data-msg]'); m.textContent = t; m.classList.toggle('is-bad', bad); m.classList.remove('is-good'); if (t && bad) m.scrollIntoView({ block: 'nearest' }); };
  const again = async (text = '', ok = false) => { notice = text; good = ok; await loadAccount(); await reload(); };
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
  const news = a && !notice && takeNews(); // recién creada desde «Entrar»
  if (news) { notice = news.text; good = news.ok; }
  if (notice && el.closest('[hidden]')) open();
  const msg = `<p class="ac-msg${good ? ' is-good' : ''}" role="status" data-msg>${esc(notice)}</p>`; notice = ''; good = false;
  if (show) { show = false; setTimeout(() => el.scrollIntoView({ block: 'center' })); }

  if (confirmCode) {
    el.innerHTML = `<h2>👤 Confirmar tu email</h2><p class="ac-warn"><b>⚠️ Falta un paso:</b> <span>pulsa el botón para confirmar tu email.</span></p><p>Lo usaremos para que puedas recuperar tu cuenta y para avisarte cuando alguien te apunte en un descenso. El aviso se puede quitar en «Mi guía».</p><button type="button" class="btn primary" data-confirm>Confirmar mi email</button>${msg}`;
    on('[data-confirm]', async () => {
      const code = confirmCode;
      try { await call('email/confirm', 'POST', { code, lang: lang() }); } catch (x) { if (x.status !== 410 && x.status !== 409) throw x; confirmCode = ''; return again(x.message); }
      confirmCode = '';
      return again(CONFIRMED, true);
    });
    return;
  }
  if (!supported()) { el.innerHTML = '<h2>👤 Tu cuenta</h2><p>Este navegador no puede usar passkeys. Abre la guía en Chrome, Safari, Edge o Firefox, con el bloqueo de pantalla activado.</p>' + msg; return; }
  if (member && !guest) {
    el.innerHTML = `<h2>👤 Tu cuenta de socio</h2>${msg}<button type="button" class="btn primary" data-retry>Reintentar</button>`;
    on('[data-retry]', () => again());
    return;
  }
  if (member) {
    const done = async (text) => { member = ''; guest = null; await again(text, true); };
    // Si el enlace ya no vale, se dice y se deja de ofrecer.
    const use = async (fn) => { try { await fn(); } catch (x) { if (x.status !== 410) throw x; member = ''; guest = null; await again(x.message); return false; } return true; };
    if (a) {
      el.innerHTML = `<h2>👤 Tu cuenta de socio</h2><p>Ya tienes una cuenta abierta aquí:</p><p><b>${esc(a.name)}</b></p>
        <p>Únela a esta invitación y constará que eres socio.</p>${a.staff || a.email || !guest.email ? '' : `<p>Tu email quedará guardado para recuperar la cuenta: <b>${esc(guest.email)}</b></p><p>Te avisaremos también ahí cuando alguien te apunte en un descenso. Puedes quitarlo en «Mi guía».</p>`}
        <button type="button" class="btn primary" data-unite>Unir a mi cuenta</button><p><button type="button" class="btn-link" data-logout>No soy yo: salir de esta cuenta</button></p>${msg}`;
      on('[data-unite]', async () => { if (await use(() => call('register/join', 'POST', { invite: member }))) await done('Hecho: tu cuenta ya es de socio.'); });
      on('[data-logout]', async () => { await call('logout', 'POST', {}); await again(); });
      return;
    }
    el.innerHTML = `<h2>👤 Tu cuenta de socio</h2><p>Ya está preparada. Acepta y tu dispositivo te pedirá la huella, la cara o el PIN: así entrarás siempre, sin contraseña.</p>
      <form class="ac-new"><label>Nombre o alias<input name="name" maxlength="40" autocomplete="nickname" value="${esc(guest.name)}"></label><button class="btn primary">Aceptar y crear mi cuenta</button></form>
      <p class="muted">Con este nombre saldrás en la guía cuando elijas aparecer.</p>
      ${guest.email ? '<p class="muted">Guardaremos tu email, cifrado, para que puedas recuperar la cuenta y para avisarte cuando alguien te apunte en un descenso. El aviso se puede quitar en «Mi guía».</p>' : ''}
      <p><a href="/privacidad/">Política de privacidad</a> · <a href="/aviso-legal/#normas">Al crear la cuenta aceptas las normas para participar</a></p>
      <p><button type="button" class="btn" data-login>Ya tengo cuenta: entrar</button></p>${msg}`;
    const f = $('form');
    f.onsubmit = act(f.querySelector('button'), async () => {
      const name = f.elements.name.value.trim();
      if (!name) { f.elements.name.focus(); throw new Error('Pon un nombre o alias.'); }
      if (await use(async () => register(member, await call('register/options', 'POST', { invite: member, name }), deviceName()))) await done('¡Cuenta creada! Ya has entrado, y la próxima vez este dispositivo te recordará.');
    });
    on('[data-login]', async () => { await login(); await again(); });
    return;
  }
  if (invite && !a) {
    el.innerHTML = recovering
      ? `<h2>👤 Recuperar tu cuenta</h2><p>Entrarás desde este dispositivo, y los anteriores dejarán de tener acceso.</p><button type="button" class="btn primary" data-join>Usar este dispositivo</button>${msg}`
      : `<h2>👤 Añadir este dispositivo</h2><p>Podrás entrar en tu cuenta también desde aquí, con la huella, la cara o el PIN.</p><button type="button" class="btn primary" data-join>Añadir este dispositivo</button>${msg}`;
    on('[data-join]', async () => {
      const code = invite, o = await call('register/options', 'POST', { invite: code });
      await register(code, o, deviceName());
      invite = '';
      await again('Dispositivo añadido. Ya has entrado en tu cuenta.');
    });
    return;
  }
  if (!a) {
    el.innerHTML = `<div class="ac-out"><div><h2>👤 Tu cuenta</h2>
      <p>Con una cuenta tus aportaciones te siguen en cualquier dispositivo. Es opcional: puedes seguir usando la guía sin ella.</p>
      <form class="ac-new" novalidate>${emailField}<span class="ac-pair"><button class="btn primary">Crear mi cuenta</button><button type="button" class="btn" data-login>Ya tengo cuenta: entrar</button></span></form>${msg}${emailNote(getSettings().alias)}</div>
      <div class="ac-help">
      <details><summary>¿Entras desde otro dispositivo?</summary><p>¿Te sale un código QR? Este dispositivo aún no conoce tu cuenta. Escanéalo con la cámara del móvil en el que la creaste y confirma allí: se abrirá aquí. Los dos necesitan el Bluetooth encendido.</p><p>También puedes abrir «Mi guía» en ese móvil, ir a «Dispositivos y recuperación» y crear un enlace para este dispositivo.</p></details>
      ${state.mail ? '<details><summary>He perdido mi dispositivo</summary><form class="ac-new" data-recover novalidate><label>Tu email de recuperación<input name="email" type="email" maxlength="120" autocomplete="email"></label><button class="btn">Enviarme un enlace</button></form></details><details><summary>Soy socio y he olvidado mi cuenta @packrafting.cat</summary><form class="ac-new" data-forgot novalidate><label>El email que diste a la asociación<input name="email" type="email" maxlength="120" autocomplete="email"></label><button class="btn">Recordarme mi cuenta</button></form></details>' : ''}
      <details><summary>Cómo funciona y qué guardamos</summary>
        <p>Entras con la huella, la cara o el PIN de tu dispositivo (una passkey). No hay contraseña y tu huella nunca sale del dispositivo.</p>
        <p>Guardamos tu nombre o alias, la clave pública de cada dispositivo y qué aportaciones son tuyas. ${state.mail ? 'El email es opcional: se guarda cifrado y sirve para recuperar la cuenta y avisarte cuando te apunten en un descenso.' : 'No pedimos email.'} Puedes borrar la cuenta cuando quieras.</p><p><a href="/privacidad/">Política de privacidad</a></p></details></div></div>`;
    showEmail(el, state.mail);
    const f = $('form');
    f.onsubmit = act(f.querySelector('button'), async () => {
      const r = await signupByEmail(passkey, f.elements.email, lang(), getSettings().alias);
      await again(r.text, r.ok);
    });
    const rf = $('[data-recover]');
    if (rf) rf.onsubmit = act(rf.querySelector('button'), async () => {
      await call('recover', 'POST', { email: rf.elements.email.value, lang: lang() });
      say('Si ese email tiene una cuenta, te llegará un enlace en unos minutos. Mira también en el correo no deseado.', false);
    });
    const gf = $('[data-forgot]');
    if (gf) gf.onsubmit = act(gf.querySelector('button'), async () => {
      await call('google', 'POST', { email: gf.elements.email.value, lang: lang() });
      say('Si ese email es de un socio con cuenta, le llegará cuál es en unos minutos y avisaremos al equipo. Mira también en el correo no deseado.', false);
    });
    on('[data-login]', async () => { await login(); await again(); });
    return;
  }

  invite = '';
  // Como unos ajustes: grupos con su nombre, y en cada fila el dato a la izquierda y lo que se puede hacer a la derecha.
  const row = (label, value, acts = '', cls = '') => `<div class="set-row${cls}"><div>${label ? `<small>${label}</small>` : ''}${value}</div>${acts ? `<div class="set-acts">${acts}</div>` : ''}</div>`;
  const group = (title, body) => `<div class="set"><h2>${title}</h2><div class="set-body">${body}</div></div>`;
  const toggle = (attr, on, text) => `<label class="set-row set-sw"><span>${text}</span><input type="checkbox" role="switch" ${attr}${on ? ' checked' : ''}></label>`;
  const loose = unlinked || saved().some((x) => !own.includes(x.id) && !tried().includes(x.id));
  if (loose) flag();
  el.innerHTML = `${msg}
    ${loose ? '<div class="ac-link"><p>En este navegador hay aportaciones enviadas sin cuenta. Únelas solo si son tuyas.</p><button type="button" class="btn primary" data-link>Unirlas a mi cuenta</button></div>' : ''}
    ${group('Perfil', `<div class="set-row"><button type="button" class="ac-foto" data-photo aria-label="Cambiar la foto"><span class="ac-face" translate="no">${esc(initials(a.name))}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
      <div class="set-acts is-start"><button type="button" class="btn" data-photo>Cambiar la foto</button><button type="button" class="btn-link" data-photo-history>Historial de fotos</button>${a.photo ? '<button type="button" class="btn-link" data-nophoto>Quitar la foto</button>' : ''}</div></div>
      ${row('Nombre o alias', `<b translate="no">${esc(a.name)}</b>`, a.staff ? '' : '<button type="button" class="btn" data-rename>Cambiar el nombre</button>')}
      ${a.staff ? '' : `<form class="set-row ac-new" data-name hidden novalidate><label>Nombre o alias<input name="name" maxlength="40" autocomplete="nickname" value="${esc(a.name)}"></label><button class="btn primary">Guardar</button></form>`}`)}
    ${group('Acceso y recuperación', `${a.google ? row('Tu cuenta de Packrafting.cat', `<b translate="no">${esc(a.google.address)}</b>${a.google.help ? '<p>Hemos avisado al equipo: te ayudarán a entrar.</p>' : ''}`, a.google.help ? '' : '<button type="button" class="btn-link" data-google>No puedo entrar en ella</button>') : ''}
      ${a.staff ? '<div class="set-row"><p>Tu acceso también es de administración: tus dispositivos se gestionan en <a href="/admin/accesos/">Accesos</a>.</p></div>' : `${!state.mail ? '' : a.email ? row('Email de recuperación', `<b translate="no">${esc(a.email)}</b>`, '<button type="button" class="btn-link" data-nomail>Quitar</button>')
    : '<div class="set-row is-col"><div><small>Email de recuperación</small><p>Opcional. Si pierdes tus dispositivos, con él podrás volver a entrar. Se guarda cifrado. También te avisaremos ahí cuando alguien te apunte en un descenso, y puedes quitarlo.</p></div><form class="ac-new" data-mail novalidate><label>Email<input name="email" type="email" maxlength="120" autocomplete="email"></label><button class="btn">Guardar</button></form></div>'}
      <div data-devices></div>`}`)}
    ${a.email ? group('Avisos por email', `${toggle('data-crewmail', a.mailCompanion, 'Avísame por email cuando me apunten en un descenso')}${toggle('data-photomail', a.mailPhotos, 'Pregúntame por email si tengo fotos de mis descensos sin fotos')}${toggle('data-tuyasmail', a.mailTuyas, 'Avísame por email cuando haya fotos nuevas en las que salgo')}`) : ''}
    ${group('Salir', `${row('', '<p>Cierra tu cuenta solo en este dispositivo.</p>', '<button type="button" class="btn" data-logout>Salir</button>')}
      ${a.staff ? '' : '<details class="set-row is-col"><summary>Borrar mi cuenta</summary><p>Se borran tu nombre, tus fotos privadas, tus dispositivos, tus votos y las propuestas de fotos o de perfil sin revisar. Lo demás que has aportado se queda en la guía sin tu nombre. No se puede deshacer.</p><button type="button" class="btn danger" data-delete>Borrar mi cuenta para siempre</button></details>'}`)}`;
  on('[data-link]', async () => { await call('link', 'POST', { cid: cid(), proposals: saved() }); tried(saved().map((x) => x.id)); await again('Hecho: ya están en tu cuenta.'); });
  const mf = $('[data-mail]');
  if (mf) mf.onsubmit = act(mf.querySelector('button'), async () => {
    await call('email', 'PUT', { email: mf.elements.email.value, lang: lang() });
    say('Te hemos enviado un email: abre el enlace para confirmarlo. Mira también en el correo no deseado.', false);
  });
  for (const [cm, key] of [[$('[data-crewmail]'), 'companion'], [$('[data-photomail]'), 'photos'], [$('[data-tuyasmail]'), 'tuyas']]) if (cm) cm.onchange = async () => {
    cm.disabled = true;
    try { await call('avisos', 'PUT', { [key]: cm.checked, lang: lang() }); say(cm.checked ? 'Te avisaremos por email.' : 'Ya no te avisaremos por email. Lo verás en la campana.', false); } catch (x) { cm.checked = !cm.checked; say(x.message); }
    cm.disabled = false;
  };
  on('[data-nomail]', async () => {
    if (!confirm('¿Quitar tu email de recuperación?')) return;
    await call('email', 'DELETE'); await again('Email quitado.');
  });
  on('[data-google]', async () => {
    if (!confirm('¿Avisamos al equipo de que no puedes entrar en tu cuenta de Packrafting.cat?')) return;
    await call('google', 'POST', {}); await again();
  });
  on('[data-logout]', async () => { await call('logout', 'POST', {}); tried(null); await again('Has salido de tu cuenta en este dispositivo.'); });
  photo().then((url) => {
    if (!url) return;
    const i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.onload = () => $('.ac-face')?.replaceChildren(i); i.src = url;
  });
  const change = async () => { const r = await (await import('./foto-perfil.js')).changePhoto({ ficha: a.ficha }); if (r) await again(r.text, r.ok); };
  el.querySelectorAll('[data-photo]').forEach((b) => { b.onclick = act(b, change); });
  on('[data-photo-history]', async () => { const r = await (await import('./foto-perfil.js')).photoHistory({ ficha: a.ficha }); if (r) await again(r.text, r.ok); });
  on('[data-nophoto]', async () => {
    if (!confirm('¿Quitar tu foto de perfil? Podrás recuperarla desde el historial.')) return;
    await (await import('./foto-perfil.js')).removePhoto(); await again('Foto quitada.');
  });
  const nf = $('[data-name]');
  if (nf) {
    const field = nf.elements.name, b = $('[data-rename]');
    b.onclick = () => { b.closest('.set-row').hidden = true; nf.hidden = false; field.focus(); field.select(); };
    nf.onsubmit = act(nf.querySelector('button'), async () => {
      const name = field.value.trim();
      if (!name) { field.focus(); throw new Error('Pon un nombre o alias.'); }
      if (name === a.name) { nf.hidden = true; b.closest('.set-row').hidden = false; return; }
      await call('account', 'PUT', { name }); await again('Nombre cambiado.');
    });
  }
  on('[data-delete]', async () => {
    if (!confirm('¿Borrar tu cuenta para siempre?')) return;
    const gone = () => call('account', 'DELETE');
    try { await gone(); } catch (x) { if (x.code !== 'verify') throw x; await login(); await gone(); }
    tried(null); await again('Tu cuenta se ha borrado. Quita también la passkey en los ajustes de tu dispositivo.');
  });
  if (exit) exit.replaceChildren(el.lastElementChild);
  return a.staff ? undefined : devices();

  async function devices() {
    const box = $('[data-devices]'), d = await call('devices').catch(() => null);
    if (!d || !box) return;
    const one = d.devices.length < 2;
    const risk = one && !a.email && !d.devices[0]?.synced; // si pierde este dispositivo, pierde la cuenta
    if (risk) flag();
    box.innerHTML = `<div class="set-row is-col"><div><small>Dispositivos</small><ul class="ac-dev">${d.devices.map((x) => `<li><span><b translate="no">${esc(x.label)}</b>${x.current ? ' <span class="mi-tag ok">este</span>' : ''}<br><small>Añadido el ${day(x.created)}</small></span>${one ? '' : `<button type="button" class="btn-link" data-del="${esc(x.id)}">Quitar</button>`}</li>`).join('')}</ul>
      ${one ? `<p${risk ? ' class="ac-warn"' : ''}>${a.email ? 'Si lo pierdes, podrás volver a entrar con tu email.' : d.devices[0]?.synced ? 'Tu passkey se guarda también en tu cuenta de Google, Apple o tu gestor de contraseñas. Aun así, conviene añadir otro dispositivo.' : '⚠️ Tu passkey solo está en este dispositivo. Si lo pierdes, no podremos recuperar tu cuenta: añade otro.'}</p>` : ''}</div>
      ${d.devices.length < d.max ? '<button type="button" class="btn" data-add>Añadir otro dispositivo</button><div data-url hidden><p>Abre este enlace en el otro dispositivo. Vale una hora y una sola vez. No lo compartas con nadie: da acceso a tu cuenta.</p><input readonly aria-label="Enlace para el otro dispositivo"><button type="button" class="btn" data-copy>Copiar el enlace</button></div>' : ''}</div>`;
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
