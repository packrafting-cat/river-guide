import { mountCommunityNotices } from './community-notices.js?v=1';
// Descensos de la ficha de un tramo: añade a la lista los aportados por la comunidad (ya revisados) y
// abre el formulario «Añadir un descenso» (el de js/descenso-form.js).
import { cid } from './comunidad.js?v=6';
import { creditHtml, mountCredit, readCredit } from './credits.js?v=1';
import { mountDescentForm, sendDescent, dateHtml, flowText, durationText, isVideo, FEEL, CRAFT, esc } from './descenso-form.js?v=1';

const API = '/api/community';

/** x: descenso de la comunidad. known: compañeros que ya salen en ese día de la lista (sus enlaces). */
function details(x, known = new Set()) {
  const crew = x.crew.filter((c) => !known.has(`/companeros/${encodeURIComponent(c.id)}/`));
  const others = known.size ? 0 : x.others;
  const chip = (c) => `<a class="cp-chip" href="/companeros/${encodeURIComponent(c.id)}/"><span class="cp-av cp-ini">${esc(c.n.charAt(0).toUpperCase())}</span>${esc(c.n)}</a>`;
  const more = others ? ` <span class="muted">${crew.length ? 'y ' : ''}${others} ${others === 1 ? 'compañero' : 'compañeros'}${crew.length ? ' más' : ''}</span>` : '';
  let photo = 0;
  const link = (u) => `<a href="${esc(u)}" target="_blank" rel="noopener nofollow ugc">${isVideo(u) ? '▶️ Vídeo' : `📷 Fotos${photo++ ? ` ${photo}` : ''}`}</a>`;
  return `${
    crew.length || others ? `<p class="tr-crew"><span class="muted">Con</span> ${crew.map(chip).join('')}${more}</p>` : ''}${
    x.flow || x.feel ? `<p class="tr-d-flow">${x.flow ? `💧 <b>${esc(flowText(x.flow.on, x.flow.v))}</b> <small>${x.flow.src === 'hist' ? 'según el histórico del medidor' : 'según quien lo bajó'}</small>` : ''}${FEEL[x.feel] ? ` <span class="tr-d-tag">${FEEL[x.feel]}</span>` : ''}</p>` : ''}${
    x.minutes || x.craft?.length ? `<p class="tr-d-flow">${x.minutes ? `⏱️ <b>${esc(durationText(x.minutes))}</b> ` : ''}${(x.craft || []).map((k) => `<span class="tr-d-tag">${CRAFT[k] || ''}</span>`).join(' ')}</p>` : ''}${
    x.portage ? `<p class="tr-d-flow">🥾 <span>${x.portage === 'no' ? 'Sin porteos' : x.portages ? `${x.portages} ${x.portages === 1 ? 'porteo' : 'porteos'}` : 'Con porteos'}</span></p>` : ''}${
    x.hazards ? `<p class="tr-d-notes">⚠️ <b>Obstáculos ese día:</b> <span>${esc(x.hazards)}</span></p>` : ''}${
    x.notes ? `<p class="tr-d-notes">${esc(x.notes)}</p>` : ''}${
    x.albums.length ? `<p class="tr-albums">${x.albums.map(link).join(' ')}</p>` : ''}`;
}
const item = (x) => `<li data-d="${esc(x.d)}" data-cm><span class="tr-d-date">${dateHtml(x.d)}</span> <span class="tr-d-tag">Comunidad</span>${details(x)}</li>`;

async function loadCommunity(list, sid) {
  const r = await fetch(`${API}/descents/${encodeURIComponent(sid)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  for (const x of r?.descents || []) {
    // Mismo día que uno de la lista: es el mismo descenso; se completan sus datos.
    const same = x.d.length === 10 && [...list.children].find((li) => li.dataset.d === x.d);
    if (same) {
      const extra = details(x, new Set([...same.querySelectorAll('a.cp-chip')].map((a) => new URL(a.href).pathname.replace(/^\/(en|ca|fr|it)(?=\/)/, ''))));
      if (extra) same.insertAdjacentHTML('beforeend', extra);
      continue;
    }
    const next = [...list.children].find((li) => li.dataset.d < x.d);
    if (next) next.insertAdjacentHTML('beforebegin', item(x)); else list.insertAdjacentHTML('beforeend', item(x));
  }
  if (list.children.length) list.hidden = false;
  if (list.querySelector('[data-cm]')) {
    const n = list.closest('section')?.querySelector(':is(h2, h3) small');
    if (n) n.textContent = list.children.length;
  }
}

function openForm(d) {
  const dlg = document.createElement('dialog');
  dlg.className = 'cm-dialog ds-dialog';
  dlg.innerHTML = `<form method="dialog" class="cm-close"><button aria-label="Cerrar">×</button></form><h2>Añadir un descenso</h2>
    <p class="cm-sub">${esc(d.title)}</p>
    <p class="ds-what"><span>Un descenso es un día en que bajaste este tramo.</span> <a href="/editar/?t=${encodeURIComponent(d.id)}">¿Quieres corregir la ficha del tramo? Edítala aquí</a></p>
    <form class="ds-form" novalidate>
      <div data-ds></div>
      ${creditHtml()}
      <p class="cm-sub">Se publicará en la ficha cuando lo revisemos. Pon solo nombres de personas que estén de acuerdo en aparecer.</p>
      <input name="web" class="cm-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="cm-msg" role="alert"></p>
      <div class="cm-actions"><button type="submit" class="btn primary">Enviar el descenso</button></div>
    </form>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  const f = dlg.querySelector('.ds-form'), form = mountDescentForm(f.querySelector('[data-ds]'), { sid: d.id, onChange: () => { f.querySelector('.cm-msg').textContent = ''; } });
  mountCredit(f);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = f.querySelector('.cm-msg'), btn = f.querySelector('[type=submit]'), bad = form.check();
    if (bad) { msg.textContent = bad.text; bad.el.focus(); return; }
    btn.disabled = true; msg.textContent = 'Enviando…';
    const r = await sendDescent(d.id, { ...form.get(), credit: readCredit(f) }, cid(), f.elements.web.value);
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

const CARD_MAX = 3; // descensos a la vista en la ficha del mapa; el resto, con un botón

/**
 * Descensos en la ficha del mapa. Los de la hoja se leen de la página completa del tramo (d.page), que ya los
 * lleva escritos: así las dos fichas dicen siempre lo mismo. Los de la comunidad se añaden después, como allí.
 */
export async function mountCardDescents(root, d) {
  const box = root.querySelector('[data-card-descents]');
  if (!box) return;
  const list = box.querySelector('[data-descents]'), msg = box.querySelector('[data-descents-msg]'), fact = root.querySelector('[data-descents-fact]');
  box.querySelector('[data-add-descent]').addEventListener('click', () => openForm({ ...d, title: `${d.river} · ${d.section}` }));
  const html = d.page ? await fetch(d.page).then((r) => (r.ok ? r.text() : null)).catch(() => null) : null;
  const src = html && new DOMParser().parseFromString(html, 'text/html').querySelector('#descensos');
  if (src) {
    list.append(...(src.querySelector('[data-descents]')?.children || []));
    const rest = src.querySelector(':scope > .tr-crew'); // compañeros sin fecha
    if (rest) list.after(rest);
  }
  await loadCommunity(list, d.id);
  const rows = [...list.children], n = rows.length;
  list.hidden = !n;
  if (!n) {
    msg.textContent = !src ? 'No se han podido cargar los descensos. Inténtalo más tarde.' : src.querySelector('.tr-none')?.textContent || 'Aún no lo hemos bajado.';
    if (fact) fact.textContent = src ? '0' : '—';
    return;
  }
  msg.remove();
  box.querySelector('h3 small').textContent = n;
  if (fact) {
    const last = rows[0].querySelector('.tr-d-date')?.textContent.trim();
    fact.innerHTML = `<button type="button" class="fact-go" title="Ver los descensos">${n}</button>${last ? `<span class="fact-sub">Último descenso</span><span class="fact-note">${esc(last)}</span>` : ''}`;
    fact.querySelector('button').addEventListener('click', () => box.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  if (n <= CARD_MAX) return;
  for (const li of rows.slice(CARD_MAX)) li.hidden = true;
  const more = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: `Ver los ${n} descensos` });
  more.addEventListener('click', () => { for (const li of rows) li.hidden = false; more.remove(); });
  box.querySelector('.tr-add').prepend(more, ' ');
}
