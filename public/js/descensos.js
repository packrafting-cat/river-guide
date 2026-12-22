import { mountCommunityNotices } from './community-notices.js?v=1';
// Descensos de la ficha de un tramo: añade a la lista los aportados por la comunidad (ya revisados) y
// abre el formulario «Añadir un descenso» (solo la fecha es obligatoria).
import { cid } from './comunidad.js?v=6';

const API = '/api/community';
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtDate = (d) => { const [y, m, x] = d.split('-').map(Number); return `${x} de ${MONTHS[m - 1]} de ${y}`; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function item(x) {
  const chip = (c) => { const i = `<span class="cp-av cp-ini">${esc(c.n.charAt(0).toUpperCase())}</span>${esc(c.n)}`; return c.id ? `<a class="cp-chip" href="/companeros/${encodeURIComponent(c.id)}/">${i}</a>` : `<span class="cp-chip">${i}</span>`; };
  return `<li data-d="${esc(x.d)}"><span class="tr-d-date">${esc(fmtDate(x.d))}</span> <span class="tr-d-tag">Comunidad</span>${
    x.crew.length ? `<p class="tr-crew"><span class="muted">Con</span> ${x.crew.map(chip).join('')}</p>` : ''}${
    x.albums.length ? `<p class="tr-albums">${x.albums.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener nofollow ugc">📷 Álbum de fotos${x.albums.length > 1 ? ` ${i + 1}` : ''}</a>`).join('')}</p>` : ''}</li>`;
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
  dlg.className = 'cm-dialog';
  dlg.innerHTML = `<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2>Añadir un descenso</h2>
    <p class="cm-sub">${esc(d.title)}</p>
    <form class="cm-fix" novalidate>
      <label><span>Fecha del descenso</span><input name="date" type="date" min="1950-01-01" max="${today()}" required></label>
      <label><span>Compañeros (opcional)</span><textarea name="companions" rows="2" maxlength="2000" placeholder="Nombres separados por comas"></textarea></label>
      <label><span>Álbumes de fotos (opcional)</span><textarea name="albums" rows="2" maxlength="5000" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="Un enlace por línea: https://photos.app.goo.gl/…"></textarea></label>
      <p class="cm-sub">Se publicará en la ficha cuando lo revisemos. Pon solo nombres de personas que estén de acuerdo en aparecer.</p>
      <input name="web" class="cm-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="cm-actions"><button type="submit" class="btn primary">Enviar</button></div>
      <p class="cm-msg" role="status"></p>
    </form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  const f = dlg.querySelector('.cm-fix');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { date, companions, albums, web } = f.elements;
    const msg = f.querySelector('.cm-msg'), btn = f.querySelector('[type=submit]');
    if (!date.value) { msg.textContent = 'Indica la fecha del descenso.'; date.focus(); return; }
    if (date.value > today()) { msg.textContent = 'La fecha no puede ser futura.'; date.focus(); return; }
    btn.disabled = true; msg.textContent = 'Enviando…';
    const r = await fetch(`${API}/descent`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid: d.id, date: date.value, companions: companions.value, albums: albums.value, cid: cid(), web: web.value }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) {
      f.innerHTML = '<p class="cm-ok">¡Gracias! Hemos recibido el descenso y lo publicaremos cuando lo revisemos.</p><div class="cm-actions"><button type="button" class="btn" data-close>Cerrar</button></div>';
      mountCommunityNotices(f, cid());
      f.querySelector('[data-close]').onclick = () => dlg.close();
    } else { msg.textContent = j.error || 'No se ha podido enviar. Inténtalo más tarde.'; btn.disabled = false; }
  });
  dlg.showModal();
}

export function mountDescents(d) {
  const list = document.querySelector('[data-descents]');
  if (!list || !d.id) return;
  document.querySelector('[data-add-descent]')?.addEventListener('click', () => openForm(d));
  loadCommunity(list, d.id);
}

