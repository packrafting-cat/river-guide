// /juega-en-casa/: responder a la invitación recibida por email (functions/_lib/home-invites.js). El código va tras «#», que no llega al servidor de la página.
import { bindContact, contactFields, readContact } from './preguntas.js?v=1';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const el = document.querySelector('#jc'), code = new URLSearchParams(location.hash.slice(1)).get('i') || '';
const url = `/api/referencias/invitacion/${encodeURIComponent(code)}`;
const FAIL = 'No se ha podido completar. Inténtalo más tarde.';

async function draw(note = '') {
  const r = code ? await fetch(url, { cache: 'no-store' }).catch(() => null) : { status: 404 };
  if (!r?.ok) { el.innerHTML = `<p>${r?.status === 404 ? 'Este enlace no es válido. Ábrelo desde el email o escríbenos a info@packrafting.cat.' : FAIL}</p>`; return; }
  const d = await r.json(), index = await fetch('/data/index.json').then((x) => (x.ok ? x.json() : [])).catch(() => []), names = new Map(index.map((s) => [s.id, s.s]));
  const yes = d.choice === 'yes';
  el.innerHTML = `<h2><span>Río</span> <span translate="no">${esc(d.river)}</span></h2>
    ${note ? `<p class="ac-msg is-good" role="status" tabindex="-1" data-note>${esc(note)}</p>` : ''}
    <p><span>Saldrías como</span> <b translate="no">${esc(d.name)}</b> <span>en estos tramos:</span></p><ul>${d.sids.map((id) => `<li><a href="/?t=${encodeURIComponent(id)}" target="_blank" rel="noopener" translate="no">${esc(names.get(id) || id)}</a></li>`).join('')}</ul>
    <p>No hace falta ser experto ni hacer de guía: es orientación entre compañeros. No publicamos tu email ni tu teléfono.</p>
    <form novalidate>${contactFields('jc')}<div class="pq-acts"><button class="btn primary">${yes ? 'Guardar cambios' : 'Sí, pueden preguntarme'}</button><button type="button" class="btn" data-no>${yes ? 'Dejar de aparecer' : 'Prefiero no salir'}</button></div><p class="ac-msg" role="status" data-msg></p></form>
    <p class="muted"><small>Puedes cambiarlo cuando quieras con este mismo enlace.</small></p>`;
  const f = el.querySelector('form');
  bindContact(f);
  if (d.contact) { f.elements.how.value = 'own'; f.querySelector('.pq-own').hidden = false; f.elements.contact.value = d.contact; }
  const send = async (body, ok) => {
    f.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const x = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    if (x?.ok) { await draw(ok); el.querySelector('[data-note]')?.focus({ preventScroll: true }); return; }
    f.querySelector('[data-msg]').textContent = (await x?.json().catch(() => null))?.error || FAIL;
    f.querySelectorAll('button').forEach((b) => { b.disabled = false; });
  };
  f.onsubmit = (e) => { e.preventDefault(); send({ choice: 'yes', ...readContact(f) }, '¡Gracias! Ya sales en la ficha de estos tramos.'); };
  f.querySelector('[data-no]').onclick = () => send({ choice: 'no' }, 'Entendido, no saldrás en la ficha. Gracias por responder.');
}
draw();
