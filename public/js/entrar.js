/**
 * La pantalla de «Entrar», la misma en la cabecera, «Mi guía» y la guía de inicio (Sergi, 1/1/2027): el email y un código, tenga cuenta o no.
 * Antes, probar() intenta la passkey sin enseñar ningún error si no hay (solo Chrome 148 y posteriores). Servidor: functions/_lib/codigo.js.
 */
import * as passkey from './passkey.js?v=3';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const lang = () => document.documentElement.lang.slice(0, 2);
/** En las vistas previas no hay base de datos: se enseña entero sin enviar nada (entrar-demo.js). */
const DEMO = /\.river-guide\.pages\.dev$/.test(location.hostname);
let api = null;
const load = async () => (api ||= DEMO ? (await import('./entrar-demo.js?v=2')).demo(passkey) : passkey);

/** Con la passkey de este dispositivo, en un toque. → true si ha entrado; false si aquí no hay o no se puede saber. */
export async function probar() {
  const k = await load();
  try { return await k.quick(); } catch (e) { if (e.code === 'unknown') return false; throw e; }
}
/**
 * «Entrar» desde cualquier página: con la passkey de este dispositivo, directo; si no, la pantalla. Se llama al pulsar un botón.
 * extra: lo que va debajo · pintado(dialogo) · dentro(): nada más entrar. → { como } al acabar, o null si se cierra sin entrar.
 */
export async function entrar({ status = null, extra = '', pintado = () => {}, dentro = () => {} } = {}) {
  let bad = '', now = status;
  try { if (await probar()) { if (DEMO) { alert('Vista previa: has entrado con la huella. Aquí no queda ninguna sesión abierta.'); return null; } await dentro(); return { como: 'entra' }; } if (!now) now = DEMO ? { mail: true, signup: true, passkeys: true } : await (await load()).call('me'); } catch (x) { bad = x.message || 'Ahora mismo no se puede entrar. Prueba más tarde.'; }
  return new Promise((ok) => {
    const d = document.createElement('dialog'); let r = null;
    d.className = 'push-dialog acct-dialog'; d.setAttribute('aria-labelledby', 'acct-t');
    d.innerHTML = `<form method="dialog" class="pd-close"><button aria-label="Cerrar">×</button></form><div data-in></div>${extra}`;
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.onclose = () => { d.remove(); if (DEMO && r) alert('Vista previa: ha funcionado. Aquí no queda ninguna sesión abierta.'); ok(DEMO ? null : r); }; // cerrar a medias, ya dentro, también es haber entrado
    document.body.append(d); pintado(d); d.showModal();
    const box = d.querySelector('[data-in]');
    if (bad) { box.innerHTML = `<h2 id="acct-t">Entrar en la guía</h2><p class="en-msg" role="alert">${esc(bad)}</p>`; return; }
    montarEntrar(box, { status: now, foco: true, dentro: async (x) => { r = x; await dentro(); }, alEntrar: () => d.close() });
  });
}
const HUELLA = 'Entrar con la huella, la cara o el PIN';
const KIND = {
  entra: ['¡Ya estás dentro!', ''],
  socio: ['¡Te damos la bienvenida!', 'Tu cuenta de socio está lista.'],
  nueva: ['¡Cuenta creada!', 'Ya estás dentro.'],
};

/**
 * el: dónde se pinta · status: lo que ha dicho /api/auth/me · alEntrar({ como, name }) cuando ha acabado · dentro({ como }) nada más entrar, por si se cierra a medias ·
 * titulo: si la página ya tiene el suyo, '' · foco: pone el cursor en el email.
 */
export async function montarEntrar(el, { status, alEntrar, dentro = () => {}, titulo = 'Entrar en la guía', foco = false }) {
  const k = await load(), mail = status.mail !== false, keys = k.supported() && status.passkeys !== false;
  let email = '', ticket = '';
  const H = (t) => `<h2 id="acct-t" tabindex="-1">${t}</h2>`, MSG = '<p class="en-msg" role="alert"></p>';
  const show = (html) => { el.innerHTML = `<div class="en">${html}</div>`; }, $ = (s) => el.querySelector(s);
  const say = (t, ok = false) => { const m = $('.en-msg'); if (m) { m.textContent = t; m.classList.toggle('is-good', ok); } };
  /** Con el botón ocupado mientras dura; el error, en la pantalla. */
  const act = (fn) => async (e) => {
    e?.preventDefault(); say(''); const all = [...el.querySelectorAll('button')]; all.forEach((b) => { b.disabled = true; });
    try { await fn(); } catch (x) { say(x.message); if (x.code === 'old' && $('[data-again]')) $('[data-again]').hidden = false; }
    all.forEach((b) => { b.disabled = false; });
  };
  const on = (s, fn) => { const b = $(s); if (b) b.onclick = act(fn); };

  function inicio() {
    const quick = k.known() && keys; // aquí ya se ha entrado alguna vez con passkey: la huella va primero
    const huella = (cls) => `<button type="button" class="btn${cls}" data-key>${HUELLA}</button>`;
    show(`${titulo ? H(titulo) : ''}
      ${mail ? `<p class="en-lead">Escribe tu email y te enviamos un código. Si aún no tienes cuenta, la creamos. Sin contraseñas.</p>` : '<p class="en-lead">Con la huella, la cara o el PIN de tu dispositivo. Sin contraseña.</p>'}
      ${quick ? huella(' primary') : ''}
      ${mail ? `<form novalidate><label for="en-mail">Tu email</label><input id="en-mail" name="email" type="email" maxlength="120" autocomplete="email" inputmode="email" enterkeyhint="send" value="${esc(email)}"><button class="btn${quick ? '' : ' primary'}">Continuar</button></form>` : ''}
      ${MSG}
      ${mail ? '<p class="en-note">Si eres socio, pon el email que diste a la asociación y te reconoceremos.</p>' : ''}
      ${keys && !quick ? `<details class="en-more"${mail ? '' : ' open'}><summary>Otras formas de entrar</summary>${huella('')}<p class="en-note">¿Te sale un código QR? Escanéalo con el móvil en el que tienes la cuenta. Los dos necesitan el Bluetooth encendido.</p>${status.signup ? '<button type="button" class="btn" data-sin>Crear una cuenta sin email</button><p class="en-note">Sin email, si pierdes el móvil no podremos devolverte la cuenta.</p>' : ''}</details>` : ''}
      <p class="en-note en-legal">${mail ? '<span>El email se guarda cifrado. Lo usamos para tu cuenta y para avisarte si alguien te apunta en un descenso, y eso puedes quitarlo.</span> ' : ''}<span>Responsable: Asociación Packrafting.cat.</span> <a href="/privacidad/" target="_blank" rel="noopener">Privacidad</a> · <a href="/aviso-legal/#normas" target="_blank" rel="noopener">Al crear la cuenta aceptas las normas para participar</a></p>`);
    const f = $('form');
    if (f) f.onsubmit = act(async () => {
      email = f.elements.email.value.trim();
      if (!email || !f.elements.email.checkValidity()) { f.elements.email.focus(); throw new Error('Revisa el email: parece que no está bien escrito.'); }
      await mandar(); cifras();
    });
    on('[data-key]', async () => {
      try { await k.login(); } catch (x) { if (!['NotAllowedError', 'unknown'].includes(x.code)) throw x; sinLlave(); return; }
      await dentro({ como: 'entra' }); alEntrar({ como: 'entra' });
    });
    on('[data-sin]', crear);
    if (foco && f && !quick) f.elements.email.focus();
  }
  async function crear() { await k.signup(undefined, k.deviceName()); await dentro({ como: 'nueva' }); alEntrar({ como: 'nueva' }); }
  /** Ha probado con la huella y aquí no hay llave (o lo ha cancelado: el navegador no distingue). En vez de dejarlo en un error, se crea aquí. */
  function sinLlave() {
    show(`${H('Aquí no está tu llave')}<p class="en-lead">Este dispositivo no tiene ninguna llave de la guía, o se ha cancelado.</p>
      ${mail ? '<button type="button" class="btn primary" data-code>Ya tengo cuenta: enviarme un código</button><p class="en-note">Entras con tu email y después activas la huella en este dispositivo.</p>' : ''}
      ${status.signup ? `<button type="button" class="btn${mail ? '' : ' primary'} en-two" data-sin>Es mi primera vez: crear cuenta con la huella</button><p class="en-note">Crea la llave y entras en el mismo paso. Después puedes añadir tu email en «Mi guía», para no perder la cuenta.</p>` : ''}
      ${MSG}<p class="en-links"><button type="button" class="btn-link" data-retry>Volver a probar con la huella</button></p>`);
    on('[data-sin]', crear); on('[data-retry]', async () => { await k.login(); await dentro({ como: 'entra' }); alEntrar({ como: 'entra' }); });
    if ($('[data-code]')) $('[data-code]').onclick = () => { inicio(); $('#en-mail').focus(); };
    $('h2').focus();
  }
  async function mandar() { ({ ticket } = await k.call('code', 'POST', { email, lang: lang() })); }

  function cifras() {
    show(`${H('Escribe el código')}<p class="en-lead"><span>Lo hemos enviado a</span> <b translate="no">${esc(email)}</b></p>
      <form novalidate><label for="en-code">Código de 6 cifras</label><input id="en-code" class="en-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" enterkeyhint="done"><button class="btn primary">Entrar</button></form>${MSG}
      ${DEMO ? '<p class="en-note en-demo">Vista previa: no se envía nada. El código es 123456.</p>' : ''}
      <p class="en-note">¿No te llega? Mira en el correo no deseado. Vale 10 minutos.</p>
      <p class="en-links"><button type="button" class="btn-link" data-again>Enviar otro código</button><button type="button" class="btn-link" data-back>Cambiar el email</button></p>`);
    const f = $('form'), i = f.elements.code;
    f.onsubmit = act(async () => {
      const code = i.value.replace(/\D/g, '');
      if (code.length !== 6) { i.focus(); throw new Error('El código tiene 6 cifras.'); }
      let r; try { r = await k.call('code/verify', 'POST', { ticket, code, lang: lang() }); } catch (x) { i.value = ''; i.focus(); throw x; }
      await dentro(r); listo(r);
    });
    i.oninput = () => { if (i.value.replace(/\D/g, '').length === 6 && !f.querySelector('.btn').disabled) f.requestSubmit(); };
    on('[data-again]', async () => { await mandar(); i.value = ''; i.focus(); say('Te hemos enviado otro código. El anterior ya no vale.', true); });
    $('[data-back]').onclick = inicio; i.focus();
  }

  /** Ya ha entrado. Lo de la huella es opcional: si falla o no quiere, sigue dentro igual. */
  function listo(r) {
    const [title, text] = KIND[r.como] || KIND.entra, fin = () => alEntrar(r), name = r.como === 'entra' ? '' : `<p class="en-lead"><span>Tu nombre en la guía:</span> <b translate="no">${esc(r.name)}</b>. <span>Puedes cambiarlo en «Mi guía».</span></p>`;
    if (!r.passkey || !keys) { if (!name) { fin(); return; } show(`${H(title)}<p class="en-lead">${text}</p>${name}<button type="button" class="btn primary" data-fin>Seguir</button>`); $('[data-fin]').onclick = fin; $('h2').focus(); return; }
    show(`${H(title)}${text ? `<p class="en-lead">${text}</p>` : ''}${name}
      <div class="en-key"><p><b>¿Entrar la próxima vez con la huella?</b></p><p>O con la cara o el PIN de este dispositivo, sin esperar ningún código. Tu huella nunca sale de él.</p>
      <button type="button" class="btn primary" data-yes>Sí, activarlo</button><button type="button" class="btn-link" data-no>Ahora no</button></div>${MSG}`);
    on('[data-yes]', async () => { await k.add(k.deviceName()); fin(); });
    $('[data-no]').onclick = fin; $('h2').focus();
  }
  inicio();
}

/**
 * Para lo delicado (cambiar el email, borrar la cuenta…), el servidor pide confirmar que sigues siendo tú. Con passkey, la huella;
 * si no tiene ninguna, un código a su email.
 */
export async function confirmarme({ devices = 0 } = {}) {
  const k = await load();
  if (devices) { try { await k.login(); return; } catch (x) { if (x.code !== 'NotAllowedError') throw x; } } // quizá la passkey está en otro dispositivo
  let c; try { c = await k.call('code/own', 'POST', { lang: lang() }); } catch (x) { throw x.code === 'noemail' ? Object.assign(new Error('No se ha podido confirmar que eres tú.'), { code: 'NotAllowedError' }) : x; }
  await new Promise((ok, no) => {
    const d = document.createElement('dialog'); d.className = 'push-dialog acct-dialog'; d.setAttribute('aria-labelledby', 'en-own');
    d.innerHTML = `<form method="dialog" class="pd-close"><button aria-label="Cerrar">×</button></form><div class="en"><h2 id="en-own">Confirma que eres tú</h2><p class="en-lead"><span>Lo hemos enviado a</span> <b translate="no">${esc(c.sent)}</b></p>
      <form data-f novalidate><label for="en-oc">Código de 6 cifras</label><input id="en-oc" class="en-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7"><button class="btn primary">Confirmar</button></form><p class="en-msg" role="alert"></p></div>`;
    let done = false; d.onclose = () => { d.remove(); if (!done) no(new Error('No se ha podido confirmar que eres tú.')); };
    const f = d.querySelector('[data-f]');
    f.onsubmit = async (e) => {
      e.preventDefault(); const b = f.querySelector('button'); b.disabled = true; d.querySelector('.en-msg').textContent = '';
      try { await k.call('code/verify', 'POST', { ticket: c.ticket, code: f.elements.code.value }); done = true; d.close(); ok(); } catch (x) { d.querySelector('.en-msg').textContent = x.message; b.disabled = false; }
    };
    document.body.append(d); d.showModal(); f.elements.code.focus();
  });
}
/** Las demás pantallas de «Tu cuenta» usan la misma passkey.js; en la vista previa, la de muestra. */
export const acceso = load;
