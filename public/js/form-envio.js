// «Tus datos» y errores del formulario en /proponer/ y /editar/.
// El nombre y el email solo se recuerdan si se marca la casilla, y solo en este navegador (rg-autor).
import { dataNote } from '/js/aviso-datos.js?v=1';
import { getMe } from '/js/me.js?v=1';

const KEY = 'rg-autor';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };

/** Campos de nombre y email. Orden: lo ya escrito, lo recordado y el alias de Ajustes. */
/** mail: al enviarlo se avisa también por email cuando se aprueba (_lib/propuesta-avisos.js). Quien tiene cuenta y no escribe ninguno puede pedirlo al de su cuenta. */
export function contactHtml(nameLabel, contact = {}, editing = false, mail = false) {
  const saved = read(KEY);
  const name = contact.name ?? (saved.name || read('rg-settings').alias || '');
  const email = contact.email ?? (editing ? '' : saved.email || '');
  return `<div class="pp-form">
        <label>${nameLabel}<input id="cname" maxlength="80" autocomplete="name" value="${esc(name)}"></label>
        <label>${mail && !editing ? 'Email (opcional, para avisarte cuando se apruebe y para dudas; no se publica)' : 'Email (opcional, solo para dudas; no se publica)'}<input id="cmail" type="email" maxlength="120" autocomplete="email" value="${esc(email)}"></label>
      </div>
      ${mail && !editing ? '<label class="pp-check" id="cmailbox" hidden><input type="checkbox" id="cmailacct"> <span>Avisadme por email cuando se apruebe, en la dirección de mi cuenta.</span></label>' : ''}
      <label class="pp-check"><input type="checkbox" id="cremember"${saved.name || saved.email ? ' checked' : ''}> <span>Recordar mi nombre y mi email en este navegador para la próxima vez.</span></label>
      ${dataNote()}`;
}
/** La casilla sale solo con una cuenta que tenga email y sin otro escrito a mano. */
async function mailBox(root) {
  const box = root.querySelector('#cmailbox'), mail = root.querySelector('#cmail');
  let has = false;
  try { has = !!box && !!localStorage.getItem('rg-con-cuenta'); } catch { /* sin almacenamiento */ }
  if (!has) return;
  const me = await fetch('/api/auth/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!me?.account?.email) return;
  const show = () => { box.hidden = !!mail.value.trim(); };
  mail.addEventListener('input', show); show();
}
/** Permiso para avisar por email, con el idioma en que se está leyendo la página. */
export function readMail(root) {
  const typed = !!root.querySelector('#cmail')?.value.trim(), box = root.querySelector('#cmailbox');
  const to = typed ? 'form' : box && !box.hidden && root.querySelector('#cmailacct').checked ? 'account' : null;
  return to ? { to, lang: document.documentElement.lang.slice(0, 2) || 'es' } : null;
}
/** Sin nombre todavía: el del compañero que se eligió en /mi/. Desmarcar la casilla borra lo recordado en el acto. */
export async function mountContact(root) {
  const input = root.querySelector('#cname'), box = root.querySelector('#cremember');
  box.addEventListener('change', () => { if (!box.checked) try { localStorage.removeItem(KEY); } catch { /* nada */ } });
  mailBox(root);
  const id = getMe();
  if (!id || input.value) return;
  let touched = false;
  input.addEventListener('input', () => { touched = true; }, { once: true });
  const list = await fetch('/data/companeros.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const me = list.find((c) => c.id === id);
  if (me && !touched && !input.value) input.value = me.name;
}
/** Tras enviar: recuerda los datos si se ha pedido. Al editar una propuesta el email sale vacío: se conserva el recordado. */
export function rememberContact(contact, on, editing = false) {
  const email = contact.email || (editing ? read(KEY).email || '' : '');
  try { if (on && (contact.name || email)) localStorage.setItem(KEY, JSON.stringify({ name: contact.name, email })); else localStorage.removeItem(KEY); } catch { /* nada */ }
}

/**
 * Errores junto a su campo. `check()` devuelve [{ id, el, box, text }]: `el` recibe el foco y `box` se marca en rojo.
 * run() los enseña todos y lleva al primero; update() quita los que ya están arreglados, sin añadir otros.
 */
export function formErrors(check) {
  let shown = [];
  const clear = (e) => { e.note.remove(); e.box.classList.remove('pp-bad'); e.el.removeAttribute('aria-invalid'); e.el.removeAttribute('aria-describedby'); };
  return {
    run() {
      shown.forEach(clear);
      shown = check().map((e) => {
        const note = document.createElement('p');
        note.className = 'pp-err'; note.id = `err-${e.id}`; note.textContent = e.text;
        e.box.before(note); e.box.classList.add('pp-bad');
        e.el.setAttribute('aria-invalid', 'true'); e.el.setAttribute('aria-describedby', note.id);
        return { ...e, note };
      }).sort((a, b) => (a.note.compareDocumentPosition(b.note) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      if (!shown.length) return true;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      shown[0].el.focus({ preventScroll: true });
      shown[0].note.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      return false;
    },
    update() {
      shown = shown.filter((e) => e.note.isConnected); // se ha cambiado de pantalla
      if (!shown.length) return;
      const left = new Set(check().map((e) => e.id));
      shown = shown.filter((e) => left.has(e.id) || (clear(e), false));
    },
  };
}
/** Errores de «Tus datos», iguales en las dos páginas. */
export function contactErrors(root) {
  const out = [], mail = root.querySelector('#cmail'), ok = root.querySelector('#consent');
  if (!mail.validity.valid) out.push({ id: 'cmail', el: mail, box: mail.closest('.pp-form'), text: 'Revisa el email: parece que no está bien escrito. También puedes dejarlo vacío.' });
  if (ok && !ok.checked) out.push({ id: 'consent', el: ok, box: ok.closest('label'), text: 'Falta marcar esta casilla para poder enviarla.' });
  return out;
}
