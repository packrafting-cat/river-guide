// Alta de un dispositivo con un enlace de invitación (/admin/accesos/alta/#código).
import { call, deviceName, register, supported } from '/js/passkey.js?v=1';

const $ = (s) => document.querySelector(s);
const code = location.hash.slice(1);
const show = (title, text) => { $('#t').textContent = title; $('#p').textContent = text; };
const fail = (text) => { $('#err').textContent = text; $('#err').hidden = false; };
const go = (el, text, url) => { el.textContent = text; el.hidden = false; el.onclick = () => { location.href = url; }; };

async function open() {
  if (!supported()) return show('Abre el enlace en tu navegador', 'Aquí no se pueden crear passkeys. Copia el enlace y ábrelo en Chrome, Safari, Edge o Firefox, con el bloqueo de pantalla activado.');
  let opt;
  try { opt = await call('register/options', 'POST', { invite: code }); } catch (e) { show('Este enlace no se puede usar', e.message); go($('#next'), 'Ir a administración', '/admin/'); return undefined; }
  const { user } = opt;
  show(`Hola, ${user.name}`, user.first ? 'Vas a crear tu passkey para entrar en la administración con la huella, la cara o el PIN de este dispositivo. Sin contraseñas.' : 'Vas a añadir este dispositivo a tu acceso.');
  $('#f').elements.label.value = deviceName();
  $('#f').hidden = false;
  let at = Date.now();
  $('#f').onsubmit = async (ev) => {
    ev.preventDefault();
    const b = ev.submitter || $('#f button');
    b.disabled = true; $('#err').hidden = true;
    try {
      if (Date.now() - at > 240e3 || opt.spent) { opt = await call('register/options', 'POST', { invite: code }); at = Date.now(); }
      opt.spent = true;
      const { devices } = await register(code, opt, $('#f').elements.label.value);
      history.replaceState(null, '', location.pathname);
      $('#f').hidden = true;
      if (devices < 2) {
        show('Ya puedes entrar', 'Añade ahora un segundo dispositivo, por ejemplo tu ordenador. Si pierdes este, podrás seguir entrando.');
        go($('#next'), 'Añadir otro dispositivo', '/admin/accesos/'); go($('#skip'), 'Más tarde', '/admin/');
      } else { show('Dispositivo añadido', 'Ya puedes entrar con cualquiera de tus dos dispositivos.'); go($('#next'), 'Ir a administración', '/admin/'); }
    } catch (e) { fail(e.message); } finally { b.disabled = false; }
  };
  return undefined;
}
open();
