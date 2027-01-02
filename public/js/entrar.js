/**
 * La pantalla de «Entrar», la misma en la cabecera, «Mi guía» y la guía de inicio (Sergi, 1/1/2027): si en el dispositivo no hay llave, se crea en un toque; quien ya tiene cuenta entra con su email y un código.
 * Antes, probar() intenta la passkey sin enseñar ningún error si no hay (solo Chrome 148 y posteriores). Servidor: functions/_lib/codigo.js.
 */
import * as passkey from './passkey.js?v=4';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const lang = () => document.documentElement.lang.slice(0, 2);
/** En las vistas previas no hay base de datos: se enseña entero sin enviar nada (entrar-demo.js). */
const DEMO = /\.river-guide\.pages\.dev$/.test(location.hostname);
let api = null;
const load = async () => (api ||= DEMO ? (await import('./entrar-demo.js?v=3')).demo(passkey) : passkey);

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
  const k = await load(), mail = status.mail !== false, keys = k.supported() && status.passkeys !== false, silent = await k.silent();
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

  const entra = async () => { await dentro({ como: 'entra' }); alEntrar({ como: 'entra' }); }, huella = async () => { await k.login(); await entra(); };
  const legal = (html = '') => `<p class="en-note en-legal">${html}<span>Responsable: Asociación Packrafting.cat.</span> <a href="/privacidad/" target="_blank" rel="noopener">Privacidad</a> · <a href="/aviso-legal/#normas" target="_blank" rel="noopener">Al crear la cuenta aceptas las normas para participar</a></p>`;

  /**
   * Lo directo primero: si aquí no hay llave, crearla es un toque y ya está dentro (Sergi, 2/1/2027). Nunca se le manda a una ventana de «No hay llaves».
   * La guía no puede saber si ya tenía cuenta: por eso queda al lado «Ya tengo cuenta», y no se crea sola.
   */
  function inicio() {
    const back = keys && !silent && k.known(); // ya entró aquí con la huella, y este navegador no deja probarla sin preguntar
    if (mail && (!keys || (!back && !status.signup))) { correo(); return; }
    show(`${titulo ? H(titulo) : ''}
      ${back || !status.signup ? `<button type="button" class="btn primary" data-key>${HUELLA}</button>` : `<button type="button" class="btn primary" data-sin>Crear cuenta con la huella</button><p class="en-note">Un toque y ya estás dentro. También vale la cara o el PIN. Sin contraseña.</p>`}
      ${mail ? `<button type="button" class="btn en-two" data-mail>${back ? 'Entrar con mi email' : 'Ya tengo cuenta o soy socio'}</button>` : back || !status.signup ? '' : `<button type="button" class="btn en-two" data-key>${HUELLA}</button>`}
      ${MSG}${legal()}`);
    on('[data-key]', huella);
    on('[data-sin]', async () => { await k.signup(undefined, k.deviceName()); await dentro({ como: 'nueva' }); alEntrar({ como: 'nueva' }); });
    // Por si canceló la huella sin querer, o esta pantalla va dentro de otra página y aún no se ha probado.
    on('[data-mail]', async () => { if (!back && await k.quick()) await entra(); else correo(true); });
  }
  function correo(volver = false) {
    show(`${titulo || volver ? H(volver ? 'Entrar con tu email' : titulo) : ''}<p class="en-lead">Te enviamos un código para entrar. Si aún no tienes cuenta, la creamos.</p>
      <form novalidate><label for="en-mail">Tu email</label><input id="en-mail" name="email" type="email" maxlength="120" autocomplete="email" inputmode="email" enterkeyhint="send" value="${esc(email)}"><button class="btn primary">Enviarme el código</button></form>${MSG}
      <p class="en-note">Si eres socio, pon el email que diste a la asociación y te reconoceremos.</p>
      <p class="en-links">${keys ? `<button type="button" class="btn-link" data-key>${silent ? 'Usar la llave de otro móvil' : HUELLA}</button>` : ''}${volver ? '<button type="button" class="btn-link" data-back>Volver</button>' : ''}</p>
      ${legal('<span>El email se guarda cifrado. Lo usamos para tu cuenta y para avisarte si alguien te apunta en un descenso o una quedada, y eso puedes quitarlo.</span> ')}`);
    const f = $('form');
    f.onsubmit = act(async () => {
      email = f.elements.email.value.trim();
      if (!email || !f.elements.email.checkValidity()) { f.elements.email.focus(); throw new Error('Revisa el email: parece que no está bien escrito.'); }
      await mandar(); cifras(() => correo(volver));
    });
    on('[data-key]', huella);
    if (volver) $('[data-back]').onclick = inicio;
    if (foco || volver) f.elements.email.focus();
  }
  async function mandar() { ({ ticket } = await k.call('code', 'POST', { email, lang: lang() })); }

  function cifras(atras) {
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
    $('[data-back]').onclick = atras; i.focus();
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
