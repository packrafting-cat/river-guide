// Avisos de peligro: con cuenta se ven en la ficha en cuanto se envían, como «sin confirmar»; sin cuenta, cuando el equipo los mira.
import { enviar } from './humano.js?v=1';
import { dataNote } from './aviso-datos.js?v=1';
import { reportButton, reportDialog } from './denuncia.js?v=1';
import { creditHtml, mountCredit, readCredit } from './credits.js?v=2';
import { mountCommunityNotices } from './community-notices.js?v=2';

export const HAZARD = { tree: 'Árbol o tronco', weir: 'Presa o azud', siphon: 'Sifón', debris: 'Hierros, cables o restos', access: 'Acceso peligroso o cortado', other: 'Otro peligro' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (d) => d.split('-').reverse().join('/');
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Pinta los avisos justo debajo de la botonera de la ficha. */
export async function mountHazards(bar, sid) {
  const r = await fetch(`/api/community/hazards/${encodeURIComponent(sid)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (!r?.hazards || !bar.isConnected) return;
  if (bar.nextElementSibling?.classList.contains('hz-live')) bar.nextElementSibling.remove();
  if (!r.hazards.length) return;
  const open = r.hazards.some((x) => !x.confirmed);
  bar.insertAdjacentHTML('afterend', `<section class="hz-live"><h3>⚠️ Avisos de peligro</h3><ul>${r.hazards.map((x, i) => `<li><b>${HAZARD[x.kind] || HAZARD.other}</b> <span class="hz-tag${x.confirmed ? ' is-ok' : ''}">${x.confirmed ? 'Confirmado' : 'Sin confirmar'}</span>
    <p>${esc(x.place)}</p>${x.text ? `<p>${esc(x.text)}</p>` : ''}<small><span>Visto el ${day(x.day)}</span> · ${reportButton(`data-report="${i}"`)}</small></li>`).join('')}</ul>${open ? '<small>Los avisos sin confirmar los envían otras personas y todavía no los hemos comprobado. Mira siempre el río antes de bajar.</small>' : ''}</section>`);
  bar.nextElementSibling.querySelectorAll('[data-report]').forEach((b) => { const x = r.hazards[b.dataset.report]; b.onclick = () => reportDialog({ what: `Aviso de peligro del ${day(x.day)} · ${HAZARD[x.kind] || HAZARD.other}`, quote: `${x.place} ${x.text || ''}`, sid }); });
}

/** `text`: lo que ya había escrito en «Proponer una corrección», para no perderlo. */
export function hazardDialog(d, cid, onSent, text = '') {
  const now = new Date(), min = new Date(now); min.setFullYear(min.getFullYear() - 1);
  const dlg = document.createElement('dialog');
  dlg.className = 'cm-dialog';
  dlg.innerHTML = `<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2>Avisar de un peligro</h2>
    <p class="cm-sub">${esc(d.river)} · ${esc(d.section)}</p>
    <p class="hz-note">Si alguien necesita ayuda ahora, llama a emergencias (112 en Europa). Este aviso no llega a los equipos de rescate.</p>
    <form class="cm-fix" novalidate>
      <label>¿Qué has visto?<select name="kind"><option value="">Elige…</option>${Object.entries(HAZARD).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label>¿Dónde está?<input name="place" maxlength="160" autocomplete="off" placeholder="Por ejemplo: 200 m después del puente, orilla derecha"></label>
      <label>¿Qué día lo viste?<input name="day" type="date" min="${ymd(min)}" max="${ymd(now)}" value="${ymd(now)}"></label>
      <label>Más detalles (opcional)<textarea name="text" rows="3" maxlength="400" placeholder="Si se puede pasar y por qué orilla se portea"></textarea></label>
      ${creditHtml()}
      <input name="web" class="cm-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="cm-sub">Lo miramos antes de publicarlo. Si has entrado con tu cuenta, sale ya como «sin confirmar». No pongas datos personales.</p>
      <p class="cm-msg" role="alert"></p>
      ${dataNote()}
      <div class="cm-actions"><button type="submit" class="btn primary">Enviar el aviso</button></div>
    </form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  const f = dlg.querySelector('.cm-fix'), el = f.elements;
  mountCredit(f);
  el.text.value = text.slice(0, 400);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = f.querySelector('.cm-msg'), btn = f.querySelector('[type=submit]');
    const bad = !el.kind.value ? [el.kind, 'Elige qué has visto.'] : el.place.value.trim().length < 4 ? [el.place, 'Di dónde está, para que los demás puedan encontrarlo.'] : !el.day.value ? [el.day, 'Pon el día en que lo viste.'] : null;
    if (bad) { msg.textContent = bad[1]; bad[0].focus(); return; }
    btn.disabled = true; msg.textContent = 'Enviando…';
    const r = await enviar('/api/community/hazard', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid: d.id, cid, kind: el.kind.value, place: el.place.value, day: el.day.value, text: el.text.value, credit: readCredit(f), web: el.web.value }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { msg.textContent = j.error || 'No se ha podido enviar. Inténtalo más tarde.'; btn.disabled = false; return; }
    f.innerHTML = (j.pending ? '<p class="cm-ok">¡Gracias! Lo miramos cuanto antes y, si está claro, lo publicamos en la ficha.</p>' : '<p class="cm-ok">¡Gracias! El aviso ya se ve en la ficha como «sin confirmar».</p>') + '<div class="cm-actions"><button type="button" class="btn" data-close>Cerrar</button></div>';
    mountCommunityNotices(f, cid);
    f.querySelector('[data-close]').onclick = () => dlg.close();
    onSent();
  });
  dlg.showModal();
}
