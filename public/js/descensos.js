import { dataNote } from './aviso-datos.js?v=1';
import { mountCommunityNotices } from './community-notices.js?v=2';
// Descensos de la ficha de un tramo: añade a la lista los aportados por la comunidad (ya revisados) y
// abre el formulario «Añadir un descenso» (el de js/descenso-form.js).
import { cid } from './comunidad.js?v=7';
import { creditHtml, mountCredit, readCredit } from './credits.js?v=2';
import { mountDescentForm, sendDescent, dateHtml, flowText, durationText, isVideo, FEEL, CRAFT, esc } from './descenso-form.js?v=3';

import { idDescenso } from './fotos-modelo.js?v=4';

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

/** → { día: cuántas fotos ha subido la gente a ese descenso } */
async function loadCommunity(list, sid, river) {
  const rio = idDescenso('2000-01-01', river).slice(11), r = await fetch(`${API}/descents/${encodeURIComponent(sid)}${rio ? `?r=${rio}` : ''}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  for (const x of r?.descents || []) {
    // Mismo día que uno de la lista: es el mismo descenso; se completan sus datos.
    const same = x.d.length === 10 && [...list.children].find((li) => li.dataset.d === x.d);
    if (same) {
      const extra = details(x, new Set([...same.querySelectorAll('a.cp-chip')].map((a) => new URL(a.href).pathname.replace(/^\/(en|ca|fr|it|pl)(?=\/)/, ''))));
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
  return r?.fotos || {};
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
      ${dataNote()}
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
    const credit = readCredit(f), r = await sendDescent(d.id, { ...form.get(), credit }, cid(), f.elements.web.value);
    if (r.ok) {
      f.innerHTML = `<p class="cm-ok">${r.pending ? '¡Gracias! Hemos recibido el descenso y lo publicaremos cuando lo revisemos.' : '¡Gracias! Ya está publicado.'}</p><div data-subida></div><div class="cm-actions"><button type="button" class="btn" data-close>Cerrar</button></div>`;
      form.subirFotos(`tramo:${d.id}`, f.querySelector('[data-subida]'), credit || '');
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
  const box = list.closest('section');
  box.classList.add('card-descents');
  loadCommunity(list, d.id, d.river).then((fotos) => {
    addPhotos(list, d, fotos);
    compactList(list, (more) => list.after(more));
    // Con los de la comunidad que acaban de llegar.
    const count = box.querySelector('h2 small');
    if (count && list.children.length > Number(count.textContent)) count.textContent = list.children.length;
  });
}

/** «+ Fotos» en cada descenso con día exacto y, si la gente ya ha subido alguna, cuántas. Va con los enlaces de los álbumes. */
function addPhotos(list, d, fotos) {
  for (const li of list.children) {
    const day = li.dataset.d, id = idDescenso(day, d.river);
    if (!id) continue;
    let n = fotos[day] || 0;
    const p = Object.assign(document.createElement('p'), { className: 'tr-albums' });
    const button = (label, name) => { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'cd-photo', textContent: label }); b.title = name; b.setAttribute('aria-label', name); b.onclick = open; return b; };
    const see = button('', 'Fotos de la comunidad'), add = button('+ Fotos', 'Añadir fotos'), paint = () => { see.textContent = `📷 ${n}`; see.hidden = !n; };
    async function open() {
      add.disabled = true;
      const date = new Date(`${day}T12:00:00Z`).toLocaleDateString(window.RG_LANG || 'es', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      await import('./descenso-fotos.js?v=1').then((m) => m.abrirFotos({ id, title: d.title, day: date, n, alSubir: (k) => { n += k; paint(); } })).catch(() => {});
      add.disabled = false;
    }
    paint(); p.append(see, add); li.append(p);
  }
}

const CARD_MAX = 5; // descensos a la vista en las dos fichas; el resto, con un botón

const div = (className, ...kids) => { const e = document.createElement('div'); e.className = className; e.append(...kids); return e; };

/**
 * Descenso compacto para las dos fichas, con los mismos datos: fecha y caudal en la primera línea, compañeros en
 * la segunda, datos sueltos en una sola línea y los textos recortados a dos, que se abren con «Ver más». Los
 * obstáculos no se recortan nunca.
 */
function compact(li) {
  const date = li.querySelector('.tr-d-date'), crew = li.querySelector('.tr-crew');
  if (/^\d{4}-\d{2}-\d{2}$/.test(li.dataset.d)) {
    date.title = date.textContent;
    date.textContent = new Date(`${li.dataset.d}T12:00:00Z`).toLocaleDateString(window.RG_LANG || 'es', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  const head = div('cd-head', date, ...li.querySelectorAll(':scope > .tr-d-tag'));
  const meta = div('cd-meta'), text = div('cd-text'), hazards = [];
  for (const p of [...li.querySelectorAll(':scope > p')]) {
    if (p === crew) continue;
    if (p.matches('.tr-d-flow')) {
      const water = p.textContent.includes('💧') && p.querySelector('b');
      if (water) {
        water.title = p.querySelector('small')?.textContent || '';
        water.className = 'cd-flow';
        head.append(water);
        p.querySelector('small')?.remove();
        p.firstChild?.nodeType === 3 && p.firstChild.remove(); // 💧
      }
      for (const n of [...p.children]) meta.append(n);
      p.remove();
    } else if (p.matches('.tr-dfacts, .tr-albums')) { meta.append(...p.children); p.remove(); } else if (p.textContent.startsWith('⚠️')) { p.className = 'cd-hazard'; hazards.push(p); } else text.append(p, ' ');
  }
  // Álbumes en corto: «📷 Fotos · 2». Si solo hay enlaces y la primera línea tiene sitio, van en ella.
  [...meta.querySelectorAll('a')].filter((a) => a.textContent.startsWith('📷')).forEach((a, i) => { a.title = a.textContent; a.textContent = i ? `${i + 1}` : '📷 Fotos'; });
  const only = (s) => [...meta.children].every((n) => n.hidden || n.matches(s)), inHead = meta.children.length && (head.querySelector('.cd-flow') ? only('.cd-photo') : only('a, .cd-photo'));
  if (inHead) head.append(meta);
  li.replaceChildren(...[head, crew, !inHead && meta.children.length && meta, ...hazards, text.children.length && text].filter(Boolean));
}

/** «Ver más» solo si el texto o los compañeros no caben en dos líneas (se mide ya pintado). */
function moreText(li) {
  if (li.hidden || li.querySelector('.cd-more') || ![...li.querySelectorAll('.cd-text, .tr-crew')].some((e) => e.scrollHeight > e.clientHeight + 2)) return;
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'cd-link cd-more', textContent: 'Ver más' });
  b.setAttribute('aria-expanded', 'false');
  b.addEventListener('click', () => { const open = li.classList.toggle('cd-open'); b.textContent = open ? 'Ver menos' : 'Ver más'; b.setAttribute('aria-expanded', open); });
  li.append(b);
}

/**
 * Descensos en la ficha del mapa. Los de la hoja se leen de la página completa del tramo (d.page), que ya los
 * lleva escritos: así las dos fichas dicen siempre lo mismo. Los de la comunidad se añaden después, como allí.
 */
export async function mountCardDescents(root, d) {
  const box = root.querySelector('[data-card-descents]');
  if (!box) return;
  const list = box.querySelector('[data-descents]'), msg = box.querySelector('[data-descents-msg]');
  box.querySelector('[data-add-descent]').addEventListener('click', () => openForm({ ...d, title: `${d.river} · ${d.section}` }));
  const html = d.page ? await fetch(d.page).then((r) => (r.ok ? r.text() : null)).catch(() => null) : null;
  const src = html && new DOMParser().parseFromString(html, 'text/html').querySelector('#descensos');
  if (src) {
    list.append(...(src.querySelector('[data-descents]')?.children || []));
    const rest = src.querySelector(':scope > .tr-crew'); // compañeros sin fecha
    if (rest) list.after(rest);
  }
  addPhotos(list, { ...d, title: `${d.river} · ${d.section}` }, await loadCommunity(list, d.id, d.river));
  const rows = [...list.children], n = rows.length;
  list.hidden = !n;
  if (!n) {
    msg.textContent = !src ? 'No se han podido cargar los descensos. Inténtalo más tarde.' : src.querySelector('.tr-none')?.textContent || 'Aún no lo hemos bajado.';
    return;
  }
  msg.remove();
  box.querySelector('h3 small').textContent = n;
  compactList(list, (more) => box.append(more));
}

/** Pone todos los descensos en formato compacto y deja a la vista los últimos. */
function compactList(list, place) {
  const rows = [...list.children], n = rows.length;
  rows.forEach(compact);
  rows.slice(CARD_MAX).forEach((li) => { li.hidden = true; });
  rows.forEach(moreText);
  if (n <= CARD_MAX) return;
  const more = Object.assign(document.createElement('button'), { type: 'button', className: 'cd-link cd-all', textContent: `Ver los ${n} descensos` });
  more.addEventListener('click', () => { for (const li of rows) { li.hidden = false; moreText(li); } more.remove(); });
  place(more);
}
