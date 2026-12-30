// Crear la cuenta solo con el email, que es opcional: lo comparten «Entrar» (cabecera.js) y «Mi guía» (cuenta.js).
// El alias no se pregunta: es lo que va antes de la @ y se cambia en «Mi guía» (Sergi, 25/12/2026).
import { aliasOf } from './bienvenida-modelo.js?v=4';

const KEY = 'rg-alta'; // qué ha pasado con el email, para contarlo en la página siguiente
export const emailField = '<label data-mail-only>Email (opcional)<input name="email" type="email" maxlength="120" autocomplete="email"></label>';
/** alias: el que esa persona ya tenía escrito en Ajustes; con él no hace falta sacarlo del email. */
export const emailNote = (alias = '') => `<p class="alta-note" data-mail-only><span>Añade tu email para no perder la cuenta si cambias de dispositivo. Si eres socio, pon el que diste a la asociación y te reconoceremos.</span> <span>Se guarda cifrado. Solo te escribiremos por tu cuenta y cuando alguien te apunte en un descenso, y eso puedes quitarlo.</span>${alias ? '' : ' <span>Si creas la cuenta solo con el email, tu alias es lo que va antes de la @. Puedes cambiarlo en «Mi guía».</span>'}</p>
  <p class="alta-note"><span>Responsable: Asociación Packrafting.cat.</span> <a href="/privacidad/" target="_blank" rel="noopener">Privacidad</a> · <a href="/aviso-legal/#normas" target="_blank" rel="noopener">Al crear la cuenta aceptas las normas para participar</a></p>`;
/** Si hoy no se pueden enviar emails, no se pide. */
export const showEmail = (root, yes) => root.querySelectorAll('[data-mail-only]').forEach((x) => { x.hidden = !yes; });

/** Crea la cuenta y guarda el email. k: passkey.js. Si solo falla el email, la cuenta ya existe: se cuenta en `text` y se puede añadir después. */
export async function signupByEmail(k, input, lang, alias = '') {
  const email = input.closest('[hidden]') ? '' : input.value.trim();
  // Se mira antes de crear la cuenta: después, una errata la dejaría sin forma de recuperarla.
  if (email && !input.checkValidity()) { input.focus(); throw new Error('Revisa el email: parece que no está bien escrito.'); }
  await k.signup(undefined, k.deviceName(), alias || aliasOf(email));
  if (!email) return { text: '¡Cuenta creada!', ok: true };
  try { await k.call('email', 'PUT', { email, lang }); } catch (x) { return { text: x.message, ok: false }; }
  return { text: 'Te hemos enviado un email: abre el enlace para confirmarlo. Mira también en el correo no deseado.', ok: true };
}
export const keepNews = (news) => { try { sessionStorage.setItem(KEY, JSON.stringify(news)); } catch { /* sin almacenamiento */ } };
export const takeNews = () => { try { const n = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); return n; } catch { return null; } };
