// Datos de tipo de río, tipo de kayak y suministro que la ficha no dice (dudas.json). Se confirman o se descartan aquí; la sincronización los suma a los de la hoja.
import { api as request, gate } from '/admin/session.js?v=1';
import { CHARACTER, CHARACTER_KEYS } from '/js/caracter.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const TAGS = Object.assign({}, ...CHARACTER_KEYS.map((k) => CHARACTER[k].tags)), name = (id) => TAGS[id][0];
let all = [], done = {}, busy = false;
const off = new Set(); // «tramo|dato» sin marcar en esta visita: no se pierden al filtrar

let msgT;
function say(t) { const m = $('#msg'); m.textContent = t; m.hidden = false; clearTimeout(msgT); msgT = setTimeout(() => { m.hidden = true; }, 5000); }
const visible = () => { const q = norm($('#q').value.trim()), tag = $('#tag').value, st = $('#state').value; return all.filter((x) => !!done[x.id] === (st === 'done') && (!tag || x.tags.includes(tag)) && (!q || norm(`${x.r} ${x.s}`).includes(q))); };

function row(x) {
  const d = done[x.id], title = `<p><a href="${esc(x.page)}" target="_blank" rel="noopener"><b>${esc(x.s || x.r)}</b></a> <span class="muted">${esc(x.why)}</span></p>`;
  if (d) return `<div class="t">${title}<p>${d.yes.length ? `Sí: <b>${esc(d.yes.map(name).join(', '))}</b>` : ''}${d.yes.length && d.no.length ? ' · ' : ''}${d.no.length ? `No: ${esc(d.no.map(name).join(', '))}` : ''}</p><div class="acts"><button type="button" data-undo="${esc(x.id)}">Volver a revisar</button></div></div>`;
  return `<div class="t" data-id="${esc(x.id)}">${title}<div class="acts">${x.tags.map((t) => `<label class="pick" title="${esc(TAGS[t][1])}"><input type="checkbox" value="${t}"${off.has(`${x.id}|${t}`) ? '' : ' checked'}><span>${esc(name(t))}</span></label>`).join('')}</div><div class="acts"><button type="button" class="main" data-save="${esc(x.id)}">Guardar</button></div></div>`;
}
function render() {
  const list = visible(), rivers = Map.groupBy ? Map.groupBy(list, (x) => x.r) : list.reduce((m, x) => m.set(x.r, [...(m.get(x.r) || []), x]), new Map()), st = $('#state').value;
  const left = all.filter((x) => !done[x.id]).length;
  $('#count').textContent = `${list.length} ${list.length === 1 ? 'tramo' : 'tramos'}${st ? ' revisados' : ` de ${left} por revisar`}`;
  $('#list').innerHTML = [...rivers].map(([r, l]) => `<section class="river"><div class="top"><h2>${esc(r)}</h2>${!st && l.length > 1 ? `<button type="button" data-river="${esc(r)}">Guardar los ${l.length}</button>` : ''}</div>${l.map(row).join('')}</section>`).join('') || `<p>${left || st ? 'No hay tramos con estos filtros.' : 'Todo revisado.'}</p>`;
}
async function save(list) {
  if (busy || !list.length) return;
  busy = true;
  const items = list.map((x) => ({ id: x.id, yes: x.tags.filter((t) => !off.has(`${x.id}|${t}`)), no: x.tags.filter((t) => off.has(`${x.id}|${t}`)) }));
  const r = await request('/api/tipos', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) }).catch(() => null);
  busy = false;
  if (!r?.ok) { say('No se ha podido guardar. Prueba otra vez.'); return; }
  for (const i of items) done[i.id] = i;
  render(); say(items.length === 1 ? 'Guardado.' : `Guardados ${items.length} tramos.`);
}
document.addEventListener('change', (e) => {
  const box = e.target.closest('.pick input'); if (!box) return;
  const k = `${box.closest('[data-id]').dataset.id}|${box.value}`; if (box.checked) off.delete(k); else off.add(k);
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.save) save(all.filter((x) => x.id === d.save));
  else if (d.river) save(visible().filter((x) => x.r === d.river));
  else if (d.undo) {
    const r = await request(`/api/tipos/${encodeURIComponent(d.undo)}`, { method: 'DELETE' }).catch(() => null);
    if (!r?.ok) { say('No se ha podido cambiar. Prueba otra vez.'); return; }
    for (const t of done[d.undo].no) off.add(`${d.undo}|${t}`);
    delete done[d.undo]; render(); say('Vuelve a estar por revisar.');
  }
});
for (const id of ['#q', '#tag', '#state']) $(id).addEventListener('input', render);

async function load() {
  const [a, b] = await Promise.all([fetch('/admin/tipos/dudas.json', { cache: 'no-store' }), request('/api/tipos')].map((p) => p.then((r) => (r.ok ? r.json() : null)).catch(() => null)));
  $('#panel').hidden = !(a && b); $('#err').textContent = a && b ? '' : 'No se han podido leer los datos. Recarga la página.';
  if (!a || !b) return;
  all = a; done = b.tipos;
  const n = (t) => all.filter((x) => x.tags.includes(t)).length;
  $('#tag').innerHTML = `<option value="">Todos los datos</option>${Object.keys(TAGS).filter(n).map((t) => `<option value="${t}">${esc(name(t))} (${n(t)})</option>`).join('')}`;
  render();
}
gate('hoja', load);
