// /reto/ · «Pon nivel a tu río»: tramos con caudal en directo a los que les falta el rango.
import { CHALLENGE } from './reto-datos.js?v=1';
import { countryLabel } from './paises.js';
import { mainCountry } from './places.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (v) => String(v || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const box = document.querySelector('#reto');
const day = (d) => d.split('-').reverse().join('/');

const [data, index] = await Promise.all(['reto-niveles', 'index'].map((f) => fetch(`/data/${f}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
if (!data || !index) box.innerHTML = '<p>No se ha podido cargar el reto. Inténtalo más tarde.</p>';
else {
  const by = new Map(index.map((s) => [s.id, s])), left = data.left.map((id) => by.get(id)).filter(Boolean), total = data.ids.length, done = total - data.left.length;
  const groups = new Map();
  for (const s of left) { const c = mainCountry(s.c, s.cs) || s.c || ''; if (!groups.has(c)) groups.set(c, []); groups.get(c).push(s); }
  const row = (s) => `<li data-q="${esc(plain([s.r, s.s, s.rg, s.c].join(' ')))}"><a href="/?t=${encodeURIComponent(s.id)}"><b>${esc(s.r)}</b> · ${esc(s.s)}</a><a class="btn" href="/editar/?t=${encodeURIComponent(s.id)}#rango">Poner el rango</a></li>`;
  box.innerHTML = `<section class="sect"><p class="gt-total"><b>${done}</b> <span>de ${total} tramos</span></p>
      <progress max="${total}" value="${done}" aria-label="Tramos con rango"></progress>
      <p class="muted">Del ${day(CHALLENGE.from)} al ${day(CHALLENGE.to)}</p></section>
    <section class="sect"><h2>Cómo se hace</h2><ol><li>Busca un tramo que conozcas bien.</li><li>Pulsa «Poner el rango» y escribe el caudal mínimo, el bueno y el máximo de ese medidor.</li><li>Di de dónde sale: tu experiencia, una guía o una web. Sin fuente no lo podemos aprobar.</li></ol>
      <p>Pon solo lo que sepas. Un rango mal puesto puede llevar a alguien al río con demasiada agua.</p></section>
    <section class="sect"><h2>Tramos que faltan</h2>${left.length ? `<label class="rt-find"><span>Busca un río</span><input type="search" autocomplete="off" spellcheck="false"></label><p class="muted" data-none hidden>No hay ningún tramo pendiente con ese nombre.</p>
      ${[...groups].sort((a, b) => b[1].length - a[1].length).map(([c, l], i) => `<details${i ? '' : ' open'}><summary><b>${esc(countryLabel(c))}</b> <small>${l.length}</small></summary><ul class="rt-list">${l.sort((a, b) => a.r.localeCompare(b.r, 'es') || a.s.localeCompare(b.s, 'es', { numeric: true })).map(row).join('')}</ul></details>`).join('')}` : '<p><b>¡Reto conseguido!</b></p>'}</section>`;
  box.querySelector('input')?.addEventListener('input', (e) => {
    const q = plain(e.target.value.trim()); let n = 0;
    box.querySelectorAll('details').forEach((d, i) => {
      let k = 0;
      d.querySelectorAll('li').forEach((li) => { li.hidden = !!q && !li.dataset.q.includes(q); if (!li.hidden) k++; });
      d.hidden = !k; d.open = q ? !!k : i === 0; n += k;
    });
    box.querySelector('[data-none]').hidden = n > 0;
  });
}
