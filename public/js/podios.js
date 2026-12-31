// /podios/ · medallas del año, de los descensos con fecha.
import { podiums, years } from './podios-model.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = (n) => n.toLocaleString('es-ES');
const TITLE = { descents: 'Descensos', km: 'Km remados', rivers: 'Ríos distintos', sections: 'Tramos distintos', countries: 'Países', regions: 'Regiones', expeditions: 'Expediciones' };
const MEDAL = { 1: ['🥇', 'Oro'], 2: ['🥈', 'Plata'], 3: ['🥉', 'Bronce'] };
const row = (x, place, names) => `<li>${place} <a href="/companeros/${encodeURIComponent(x.id)}/">${esc(names.get(x.id) || x.id)}</a> <b>${nf(x.v)}</b></li>`;
const box = document.querySelector('#podios');
const get = (f) => fetch(`/data/${f}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const [calendar, people, expeditions] = await Promise.all([get('calendar'), get('companeros'), get('expediciones')]);
if (!calendar || !people) box.innerHTML = '<p>No se han podido cargar los podios. Inténtalo más tarde.</p>';
else {
  const list = years(calendar), names = new Map(people.map((p) => [p.id, p.name])), current = String(new Date().getFullYear());
  const draw = (y) => {
    const all = podiums(calendar, expeditions || [], people, y);
    box.innerHTML = `<label class="pd-year"><span>Año</span><select>${list.map((x) => `<option${x === y ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
      ${y >= current ? '<p class="muted">Provisional hasta que acabe el año.</p>' : ''}
      <div class="pd-grid">${all.filter((p) => p.list.length).map((p) => `<section><h2>${TITLE[p.id]}</h2><ol>${p.list.map((x) => row(x, `<span aria-hidden="true">${MEDAL[x.place][0]}</span><span class="sr-only">${MEDAL[x.place][1]}</span>`, names)).join('')}</ol>
        ${p.rest.length ? `<details class="pd-all"><summary>Ver toda la clasificación</summary><ol>${p.rest.map((x) => row(x, `<span>${x.place}</span>`, names)).join('')}</ol></details>` : ''}</section>`).join('') || '<p>Todavía no hay medallas de este año.</p>'}</div>`;
    box.querySelector('select').onchange = (e) => { history.replaceState(null, '', `?ano=${e.target.value}`); draw(e.target.value); };
  };
  const asked = new URLSearchParams(location.search).get('ano');
  draw(list.includes(asked) ? asked : list[0]);
}
if (location.hash === '#actividad') location.replace('/podios/actividad/');
