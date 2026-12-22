import { mountCommunityNotices } from './community-notices.js?v=1';
// Descensos de la ficha de un tramo: añade a la lista los aportados por la comunidad (ya revisados) y
// abre el formulario «Añadir un descenso» (el de js/descenso-form.js).
import { cid } from './comunidad.js?v=6';
import { mountDescentForm, sendDescent, dateHtml, flowText, durationText, isVideo, FEEL, CRAFT, esc } from './descenso-form.js?v=1';

const API = '/api/community';

function item(x) {
  const chip = (c) => `<a class="cp-chip" href="/companeros/${encodeURIComponent(c.id)}/"><span class="cp-av cp-ini">${esc(c.n.charAt(0).toUpperCase())}</span>${esc(c.n)}</a>`;
  const more = x.others ? ` <span class="muted">${x.crew.length ? 'y ' : ''}${x.others} ${x.others === 1 ? 'compañero' : 'compañeros'}${x.crew.length ? ' más' : ''}</span>` : '';
  let photo = 0;
  const link = (u) => `<a href="${esc(u)}" target="_blank" rel="noopener nofollow ugc">${isVideo(u) ? '▶️ Vídeo' : `📷 Fotos${photo++ ? ` ${photo}` : ''}`}</a>`;
  return `<li data-d="${esc(x.d)}"><span class="tr-d-date">${dateHtml(x.d)}</span> <span class="tr-d-tag">Comunidad</span>${
    x.crew.length || x.others ? `<p class="tr-crew"><span class="muted">Con</span> ${x.crew.map(chip).join('')}${more}</p>` : ''}${
    x.flow || x.feel ? `<p class="tr-d-flow">${x.flow ? `💧 <b>${esc(flowText(x.flow.on, x.flow.v))}</b> <small>${x.flow.src === 'hist' ? 'según el histórico del medidor' : 'según quien lo bajó'}</small>` : ''}${FEEL[x.feel] ? ` <span class="tr-d-tag">${FEEL[x.feel]}</span>` : ''}</p>` : ''}${
    x.minutes || x.craft?.length ? `<p class="tr-d-flow">${x.minutes ? `⏱️ <b>${esc(durationText(x.minutes))}</b> ` : ''}${(x.craft || []).map((k) => `<span class="tr-d-tag">${CRAFT[k] || ''}</span>`).join(' ')}</p>` : ''}${
    x.portage ? `<p class="tr-d-flow">🥾 <span>${x.portage === 'no' ? 'Sin porteos' : x.portages ? `${x.portages} ${x.portages === 1 ? 'porteo' : 'porteos'}` : 'Con porteos'}</span></p>` : ''}${
    x.hazards ? `<p class="tr-d-notes">⚠️ <b>Obstáculos ese día:</b> <span>${esc(x.hazards)}</span></p>` : ''}${
    x.notes ? `<p class="tr-d-notes">${esc(x.notes)}</p>` : ''}${
    x.albums.length ? `<p class="tr-albums">${x.albums.map(link).join(' ')}</p>` : ''}</li>`;
}

async function loadCommunity(list, sid) {
  const r = await fetch(`${API}/descents/${encodeURIComponent(sid)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  for (const x of r?.descents || []) {
    const next = [...list.children].find((li) => li.dataset.d < x.d);
    if (next) next.insertAdjacentHTML('beforebegin', item(x)); else list.insertAdjacentHTML('beforeend', item(x));
  }
  if (list.children.length) list.hidden = false;
}

function openForm(d) {
  const dlg = document.createElement('dialog');
  dlg.className = 'cm-dialog ds-dialog';
  dlg.innerHTML = `<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2>Añadir un descenso</h2>
    <p class="cm-sub">${esc(d.title)}</p>
    <p class="ds-what"><span>Un descenso es un día en que bajaste este tramo.</span> <a href="/editar/?t=${encodeURIComponent(d.id)}">¿Quieres corregir la ficha del tramo? Edítala aquí</a></p>
    <form class="ds-form" novalidate>
      <div data-ds></div>
      <p class="cm-sub">Se publicará en la ficha cuando lo revisemos. Pon solo nombres de personas que estén de acuerdo en aparecer.</p>
      <input name="web" class="cm-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="cm-msg" role="alert"></p>
      <div class="cm-actions"><button type="submit" class="btn primary">Enviar el descenso</button></div>
    </form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  const f = dlg.querySelector('.ds-form'), form = mountDescentForm(f.querySelector('[data-ds]'), { sid: d.id, onChange: () => { f.querySelector('.cm-msg').textContent = ''; } });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = f.querySelector('.cm-msg'), btn = f.querySelector('[type=submit]'), bad = form.check();
    if (bad) { msg.textContent = bad.text; bad.el.focus(); return; }
    btn.disabled = true; msg.textContent = 'Enviando…';
    const r = await sendDescent(d.id, form.get(), cid(), f.elements.web.value);
    if (r.ok) {
      f.innerHTML = '<p class="cm-ok">¡Gracias! Hemos recibido el descenso y lo publicaremos cuando lo revisemos.</p><div class="cm-actions"><button type="button" class="btn" data-close>Cerrar</button></div>';
      mountCommunityNotices(f, cid());
      f.querySelector('[data-close]').onclick = () => dlg.close();
    } else { msg.textContent = r.error; btn.disabled = false; }
  });
  dlg.showModal();
}

export function mountDescents(d) {
  const list = document.querySelector('[data-descents]');
  if (!list || !d.id) return;
  document.querySelector('[data-add-descent]')?.addEventListener('click', () => openForm(d));
  loadCommunity(list, d.id);
}
