// /podios/ · medallas del año, de los descensos con fecha.
import { packrafters, podiums, years } from './podios-model.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (n) => n.toLocaleString('es-ES');
const TITLE = { descents: 'Descensos', km: 'Km remados', rivers: 'Ríos distintos', sections: 'Tramos distintos', countries: 'Países', regions: 'Regiones', expeditions: 'Expediciones' };
const MEDAL = { 1: ['🥇', 'Oro'], 2: ['🥈', 'Plata'], 3: ['🥉', 'Bronce'] };
const row = (x, place, names) => `<li>${place} <a href="/companeros/${encodeURIComponent(x.id)}/">${esc(names.get(x.id) || x.id)}</a> <b>${nf(x.v)}</b></li>`;
const FOLD = 'rg-podio-plegado'; // «Packrafters del año» plegado, en este navegador
const folded = () => { try { return localStorage.getItem(FOLD) === '1'; } catch { return false; } };
/** Los tres del año en su escalón: 2.º, 1.º y 3.º. Un empate comparte escalón. Las fotos llegan después (faces). */
const topThree = (all, names) => {
  const top = packrafters(all); if (!top.length) return '';
  const who = (x) => `<a href="/companeros/${encodeURIComponent(x.id)}/"><span class="cp-av cp-ini" data-face="${esc(x.id)}" aria-hidden="true">${esc((names.get(x.id) || x.id).charAt(0))}</span><b translate="no">${esc(names.get(x.id) || x.id)}</b></a>`;
  const step = (n) => { const on = top.filter((x) => x.place === n); return on.length ? `<li class="pd-s${n}"><div class="pd-who">${on.map(who).join('')}</div><div class="pd-step"><span aria-hidden="true">${MEDAL[n][0]}</span><span class="sr-only">${MEDAL[n][1]}</span><small><span>Puesto medio</span> <b>${on[0].mean.toLocaleString('es-ES', { maximumFractionDigits: 1 })}</b></small></div></li>` : ''; };
  return `<details class="pd-top"${folded() ? '' : ' open'}><summary><h2>Packrafters del año</h2></summary><ol>${[1, 2, 3].map(step).join('')}</ol><p>Según el puesto medio en todos los podios del año.</p></details>`;
};
let photos = null;
const faces = async () => {
  photos ??= load('/api/companions/public-photos');
  const all = await photos;
  for (const el of box.querySelectorAll('[data-face]')) {
    const url = all?.[el.dataset.face]?.avatar?.url; if (!url) continue;
    const img = new Image(); img.className = 'cp-av'; img.alt = ''; img.referrerPolicy = 'no-referrer'; img.onload = () => el.replaceWith(img); img.src = /googleusercontent\.com/.test(url) ? `${url.replace(/=[^/=]*$/, '')}=w208-h208-p` : url;
  }
};
const box = document.querySelector('#podios');
const load = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null), get = (f) => load(`/data/${f}.json`);
const [calendar, people, expeditions] = await Promise.all([get('calendar'), get('companeros'), get('expediciones')]);
if (!calendar || !people) box.innerHTML = '<p>No se han podido cargar los podios. Inténtalo más tarde.</p>';
else {
  const list = years(calendar), names = new Map(people.map((p) => [p.id, p.name])), current = String(new Date().getFullYear());
  const draw = (y) => {
    const all = podiums(calendar, expeditions || [], people, y);
    box.innerHTML = `<label class="pd-year"><span>Año</span><select>${list.map((x) => `<option${x === y ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
      ${y >= current ? '<p class="muted">Provisional hasta que acabe el año.</p>' : ''}
      ${topThree(all, names)}
      <div class="pd-grid">${all.filter((p) => p.list.length).map((p) => `<section><h2>${TITLE[p.id]}</h2><ol>${p.list.map((x) => row(x, `<span aria-hidden="true">${MEDAL[x.place][0]}</span><span class="sr-only">${MEDAL[x.place][1]}</span>`, names)).join('')}</ol>
        ${p.rest.length ? `<details class="pd-all"><summary>Ver toda la clasificación</summary><ol>${p.rest.map((x) => row(x, `<span>${x.place}</span>`, names)).join('')}</ol></details>` : ''}</section>`).join('') || '<p>Todavía no hay medallas de este año.</p>'}</div>`;
    const top = box.querySelector('.pd-top');
    if (top) { faces(); top.ontoggle = () => { try { if (top.open) localStorage.removeItem(FOLD); else localStorage.setItem(FOLD, '1'); } catch { /* solo para esta visita */ } }; }
    box.querySelector('select').onchange = (e) => { history.replaceState(null, '', `?ano=${e.target.value}`); draw(e.target.value); };
  };
  const asked = new URLSearchParams(location.search).get('ano');
  draw(list.includes(asked) ? asked : list[0]);
}
if (location.hash === '#actividad') location.replace('/podios/actividad/');
