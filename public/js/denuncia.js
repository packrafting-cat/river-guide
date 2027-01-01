// Denunciar algo que ha publicado otra persona, o a esa persona. La puerta general es /denunciar/, enlazada en el pie; en las quedadas, además, un botón, porque también sirve para bloquear (Sergi, 1/1/2027).
// Llega al equipo con las correcciones (POST /api/community/report).
import { enviar } from './humano.js?v=1';
export const WHY = [['insulto', 'Insultos o acoso'], ['sexual', 'Contenido sexual'], ['violencia', 'Odio o violencia'], ['privado', 'Datos privados de alguien'], ['spam', 'Publicidad o engaño'], ['falso', 'Información falsa o peligrosa'], ['otro', 'Otro motivo']];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Botón para poner junto al contenido. Lo que se denuncia va en `reportDialog`. */
export const reportButton = (attrs = 'data-report') => `<button type="button" class="btn-link rp-btn" ${attrs}>Denunciar</button>`;

/**
 * what: qué es, en castellano, para el equipo · quote: su texto · sid: tramo · people: [{ id, name }] a quienes también se puede bloquear · block(id)
 * send: para probar sin servidor.
 */
export function reportDialog({ what, quote = '', sid = '', url = location.pathname + location.search, people = [], block, send }) {
  const d = document.createElement('dialog');
  d.className = 'cm-dialog';
  d.innerHTML = `<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2>${people.length ? 'Denunciar o bloquear' : 'Denunciar'}</h2>
    <form class="cm-fix" novalidate>
      ${people.length ? `<label><span>¿A quién?</span><select name="who"><option value="">La quedada, a nadie en concreto</option>${people.map((p) => `<option value="${esc(p.id)}" translate="no">${esc(p.name)}</option>`).join('')}</select></label>
      <label class="rp-check" data-block hidden><input type="checkbox" name="block"> <span>Bloquear a esta persona: dejaréis de ver lo que convoca y escribe la otra</span></label>` : ''}
      <label><span>¿Qué pasa?</span><select name="why"><option value="">Elige un motivo</option>${people.length ? '<option value="-">Nada que denunciar, solo quiero bloquear</option>' : ''}${WHY.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label><span>Cuéntanos más (opcional)</span><textarea name="text" rows="3" maxlength="1000"></textarea></label>
      <input name="web" class="cm-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="cm-sub"><span>Lo revisa el equipo de la guía. No diremos quién lo ha denunciado.</span> <a href="/aviso-legal/#normas" target="_blank" rel="noopener">Normas para participar</a></p>
      <div class="cm-actions"><button type="submit" class="btn primary">Enviar</button></div>
      <p class="cm-msg" role="status"></p></form>`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  const f = d.querySelector('.cm-fix'), e = f.elements, msg = f.querySelector('.cm-msg'), row = f.querySelector('[data-block]');
  e.who?.addEventListener('change', () => { row.hidden = !e.who.value; if (row.hidden) e.block.checked = false; });
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const only = e.why.value === '-', blocking = !!e.block?.checked;
    if (!e.why.value) { msg.textContent = 'Elige un motivo.'; e.why.focus(); return; }
    if (only && !blocking) { msg.textContent = 'Elige a quién quieres bloquear y marca la casilla.'; e.who.focus(); return; }
    const b = f.querySelector('[type=submit]'), name = people.find((p) => String(p.id) === e.who?.value)?.name;
    b.disabled = true; msg.textContent = 'Enviando…';
    try {
      if (!only) await (send || post)({ why: e.why.value, what: name ? `${what} · Sobre: ${name}` : what, quote, sid, url, text: e.text.value, web: e.web.value });
      if (blocking) await block(e.who.value);
      f.innerHTML = `<p class="cm-ok">${only ? 'Hecho. Puedes desbloquear a esa persona al final de la página.' : 'Gracias. Lo revisaremos lo antes posible.'}</p>`;
    } catch (x) { msg.textContent = x.message; b.disabled = false; }
  });
}
export async function post(x) {
  const r = await enviar('/api/community/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(x) }).catch(() => null);
  if (!r?.ok) throw new Error((await r?.json().catch(() => null))?.error || 'No se ha podido enviar. Inténtalo más tarde.');
}
