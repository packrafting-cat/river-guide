// /quedadas/: «Quedadas hechas», por años. Los datos los calcula scripts/quedadas-hechas.mjs con los descensos de la guía. Las ve todo el mundo.
const LOGO = '/img/icon-192.png';
const box = document.querySelector('#quedadas-hechas');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const lang = window.RG_LANG === 'en' ? 'en-GB' : window.RG_LANG || 'es';
const day = (d, o) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang, { timeZone: 'UTC', ...o });
/** «19–20 dic», «30 abr – 2 may» */
const span = (m) => { const end = day(m.e, { day: 'numeric', month: 'short' }); return m.d === m.e ? end : m.d.slice(0, 7) === m.e.slice(0, 7) ? `${Number(m.d.slice(8))}–${end}` : `${day(m.d, { day: 'numeric', month: 'short' })} – ${end}`; };
const title = (m) => m.name || (m.r.length > 3 ? `${m.r.slice(0, 3).join(', ')}…` : m.r.join(', '));
/** Miniatura: la portada del tramo o de la expedición; sin foto, el logo. */
const small = (u) => (/^https:\/\/lh3\./.test(u) ? `${u.replace(/=[^/=]*$/, '')}=w192-h144-c` : u.replace(/;resize\([^)]*\)/, ';resize(240,180,crop)'));
const thumb = (m) => `<img src="${esc(m.im ? small(m.im) : LOGO)}"${m.im ? ` data-full="${esc(m.im)}"` : ''}${m.im ? '' : ' class="is-logo"'} alt="" width="64" height="48" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
const num = (n, one, many) => `<span>${n} ${n === 1 ? one : many}</span>`;
const went = (m) => m.p.length + (m.more || 0);
function inside(m) {
  return `<ul class="qh-t">${m.t.map((t) => `<li><span translate="no"><b>${esc(t.r)}</b> ${t.id ? `<a href="/t/${encodeURIComponent(t.id)}/">${esc(t.s)}</a>` : esc(t.s)}${t.g ? ` · ${esc(t.g)}` : ''}</span>${(t.f || []).map((u) => ` <a class="qh-f" href="${esc(u)}" target="_blank" rel="noopener">Fotos</a>`).join('')}</li>`).join('')}</ul>
    ${m.p.length ? `<p class="qh-p">${m.p.map(([id, n]) => `<a href="/companeros/${encodeURIComponent(id)}/" translate="no">${esc(n)}</a>`).join(', ')}${m.more ? ` <span>y ${m.more} más</span>` : ''}</p>` : ''}
    ${m.crowd ? '<p class="qh-p">Fue más gente; faltan los nombres.</p>' : ''}${m.x ? `<p class="qh-p"><a href="/expediciones/${encodeURIComponent(m.x)}/">Ver la expedición</a></p>` : ''}`;
}
const row = (m, i) => `<details class="qh" data-i="${i}"><summary>${thumb(m)}<span class="qh-n"><b translate="no">${esc(title(m))}</b><small><time datetime="${m.d}" translate="no">${esc(span(m))}</time> · ${m.x ? '<span class="qh-x">Expedición</span> ' : ''}${num(m.t.length, 'tramo', 'tramos')}${m.crowd || went(m) < 2 ? '' : ` · ${num(went(m), 'persona', 'personas')}`}</small></span></summary></details>`;

const list = await fetch('/data/quedadas-hechas.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
if (box && list.length) {
  const years = new Map(); list.forEach((m, i) => { const y = m.d.slice(0, 4); years.set(y, [...(years.get(y) || []), [m, i]]); });
  box.innerHTML = `<section class="sect" id="hechas"><h2>Quedadas hechas <small>${list.length}</small></h2>
    ${[...years].map(([y, l]) => `<details class="qh-y"><summary><b>${y}</b> ${num(l.length, 'quedada', 'quedadas')}</summary>${l.map(([m, i]) => row(m, i)).join('')}</details>`).join('')}</section>`;
  box.addEventListener('error', (e) => { const i = e.target; if (i.tagName === 'IMG' && !i.classList.contains('is-logo')) { const full = i.dataset.full; delete i.dataset.full; if (full && full !== i.getAttribute('src')) i.src = full; else { i.classList.add('is-logo'); i.src = LOGO; } } }, true);
  // Lo de dentro se escribe al abrir: son más de cien.
  box.addEventListener('toggle', (e) => { const d = e.target; if (d.open && d.dataset.i && !d.dataset.ok) { d.dataset.ok = 1; d.insertAdjacentHTML('beforeend', `<div class="qh-in">${inside(list[d.dataset.i])}</div>`); } }, true);
  if (location.hash === '#hechas') box.scrollIntoView();
}
