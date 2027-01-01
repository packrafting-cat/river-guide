// Preguntas del equipo sobre lo que has enviado, en /mi/. Sale solo si hay alguna sin responder.
import { cid } from './comunidad.js?v=7';
import { showPhone } from './telefono.js';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const name = (a) => [a.river, a.section].filter(Boolean).join(' · ');

const askForm = (a) => `<form data-ask="${a.id}" novalidate><h2>💬 Tenemos una pregunta sobre tu ruta</h2><p class="pq-ref">${esc(name(a))}</p>
  ${a.items.map((x, i) => `<label class="pq-q"><span>${esc(x.q)}</span><textarea name="a${i}" rows="1" maxlength="800"></textarea></label>`).join('')}
  <p class="ac-msg" role="status"></p><div class="pq-acts"><button class="btn primary">Enviar respuesta</button><small class="muted">Responde lo que sepas. Lo lee solo el equipo de la guía.</small></div></form>`;

const homeForm = (a) => `<form data-home="${a.id}" novalidate><h2>🏡 ¿Es tu patio de juegos?</h2><p class="pq-ref">${esc(name(a))}</p>
  <p>Tu ruta ya está en la guía. ¡Gracias! Si bajas este tramo a menudo y te apetece, podemos poner tu nombre en la ficha para quien quiera preguntar.</p>
  <p class="muted"><small>No hace falta ser experto ni hacer de guía, y puedes quitarte cuando quieras.</small></p>
  <div class="pq-acts" data-choices><button type="button" class="btn primary" data-choice="yes">Sí, es mi patio</button><button type="button" class="btn" data-choice="little">Lo conozco poco</button><button type="button" class="btn" data-choice="no">Prefiero no salir</button></div>
  <div data-contact hidden>${contactFields('pq')}<div class="pq-acts"><button class="btn primary">Pueden preguntarme</button><button type="button" class="btn-link" data-back>Volver</button></div></div>
  <p class="ac-msg" role="status"></p></form>`;

/** Cómo pueden preguntarle. También lo usa «Juega en casa» (conocen.js y juega-en-casa.js). how: lo que ya tiene puesto. */
export function contactFields(id, how = {}) {
  const own = ['instagram', 'web', 'wa', 'tel'].some((k) => how[k]), ig = (how.instagram || '').match(/instagram\.com\/([\w.]+)/)?.[1];
  const field = (k, text, value, more) => `<label for="${id}-${k}"><span>${text}</span><input id="${id}-${k}" name="${k}" maxlength="200" value="${esc(value)}" ${more}></label>`;
  return `<fieldset class="pq-how"><legend>¿Cómo pueden preguntarte?</legend>
    <label><input type="radio" name="how" value="via"${own ? '' : ' checked'}> <span>A través de Packrafting.cat</span></label>
    <label><input type="radio" name="how" value="own"${own ? ' checked' : ''}> <span>Directamente a mí</span></label>
    <div class="pq-own"${own ? '' : ' hidden'}><p>Rellena solo lo que quieras.</p>
      ${field('instagram', 'Instagram', ig ? `@${ig}` : '', 'autocapitalize="off" spellcheck="false" placeholder="@usuario"')}
      ${field('web', 'Otra red o web', how.web || '', 'inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://"')}
      ${field('wa', 'WhatsApp', showPhone(how.wa || ''), 'type="tel" autocomplete="tel"')}
      ${field('tel', 'Teléfono', showPhone(how.tel || ''), 'type="tel" autocomplete="tel"')}
      <p>Las redes y la web las ve todo el mundo. El WhatsApp y el teléfono, solo quien entra con su cuenta.</p></div></fieldset>`;
}
export function bindContact(form) {
  form.addEventListener('change', (e) => { if (e.target.name !== 'how') return; const own = form.querySelector('.pq-own'); own.hidden = form.elements.how.value !== 'own'; if (!own.hidden) own.querySelector('input').focus(); });
}
export const readContact = (form) => (form.elements.how.value === 'via' ? { via: true } : { contacts: Object.fromEntries(['instagram', 'web', 'wa', 'tel'].map((k) => [k, form.elements[k].value])) });

export async function mountAsks(el) {
  const d = await fetch(`/api/preguntas/mias?cid=${encodeURIComponent(cid())}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d?.asks?.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.innerHTML = d.asks.map((a) => (a.kind === 'home' ? homeForm(a) : askForm(a))).join('');
  el.hidden = false;
  const send = async (form, id, body, thanks) => {
    const buttons = form.querySelectorAll('button'), out = form.querySelector('.ac-msg');
    buttons.forEach((b) => { b.disabled = true; }); out.classList.remove('is-bad'); out.textContent = '';
    const r = await fetch(`/api/preguntas/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cid: cid(), ...body }) }).catch(() => null);
    if (r?.ok) { form.innerHTML = `<p class="ac-msg is-good" role="status" tabindex="-1">${thanks}</p>`; form.firstChild.focus({ preventScroll: true }); return; }
    out.classList.add('is-bad'); out.textContent = (await r?.json().catch(() => null))?.error || 'No se ha podido completar. Inténtalo más tarde.';
    buttons.forEach((b) => { b.disabled = false; });
  };
  el.querySelectorAll('[data-ask]').forEach((f) => { f.onsubmit = (e) => { e.preventDefault(); send(f, f.dataset.ask, { answers: [...f.querySelectorAll('textarea')].map((t) => t.value) }, '¡Gracias! Tu respuesta ya le ha llegado al equipo.'); }; });
  el.querySelectorAll('[data-home]').forEach((f) => {
    const id = f.dataset.home, show = (yes) => { f.querySelector('[data-choices]').hidden = yes; f.querySelector('[data-contact]').hidden = !yes; };
    bindContact(f);
    f.querySelector('[data-back]').onclick = () => show(false);
    f.querySelectorAll('[data-choice]').forEach((b) => { b.onclick = () => (b.dataset.choice === 'yes' ? show(true) : send(f, id, { choice: b.dataset.choice }, 'Entendido, no saldrás en la ficha. Gracias por responder.')); });
    f.onsubmit = (e) => { e.preventDefault(); if (!f.querySelector('[data-contact]').hidden) send(f, id, { choice: 'yes', ...readContact(f) }, '¡Gracias! Lo revisamos y saldrás en la ficha.'); };
  });
}
