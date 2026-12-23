// Validación de los tramos de RiverMap: semáforo, acciones en lote y deshacer. Lo decidido se guarda en /api/rivermap
// y el Apps Script importar-rivermap.gs lo pasa a la hoja. Aquí no se publica ni se escribe nada en la hoja.
import { flowText } from '/js/rivermap-layer.js?v=6';
import { riverMapUrl, riverMapLink } from '/js/rivermap-enlace.js';
import { api as request, gate } from '/admin/session.js?v=1';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const api = (p = '', o = {}) => request(`/api/rivermap${p}`, { ...o, headers: o.body ? { 'content-type': 'application/json' } : {} });
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228&range=A';

const LIGHTS = { verde: 'Fiable', naranja: 'Mirar antes', rojo: 'Con errores' };
const TABS = { open: 'Por revisar', changed: 'Han cambiado', done: 'Validados', later: 'Más tarde', discard: 'Descartados' };
const KIND = { 'rio-nuevo': 'Río nuevo', 'tramo-nuevo': 'Tramo nuevo', enlazado: 'Ya enlazado', mismo: 'Es uno nuestro', variante: 'Se solapa con uno nuestro', 'sin-coordenadas': 'Fila nuestra sin coordenadas', 'sin-datos': 'Sin datos' };
const ACT = { add: 'Añadir', same: 'Es el mismo', variant: 'Es variante', later: 'Más tarde', discard: 'Descartar', none: 'Por revisar' };
const nice = (n, one, many) => `${n.toLocaleString('es-ES')} ${n === 1 ? one : many}`;

let data, dec = {}, paths = null, light = '', tab = 'open', shown = 40, undo = null, busy = false;
const sel = new Set();
const byId = new Map();

const stateOf = (x) => {
  const d = dec[x.uuid];
  if (!d || d.a === 'none') return 'open';
  if (d.h !== x.hash) return 'changed';
  return d.a === 'later' ? 'later' : d.a === 'discard' ? 'discard' : 'done';
};
function pass(x, skip = '') {
  const q = $('#f-q').value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return (skip === 'light' || !light || x.light === light) && (skip === 'tab' || stateOf(x) === tab)
    && (skip === 'country' || !$('#f-country').value || x.c === $('#f-country').value) && (skip === 'kind' || !$('#f-kind').value || x.kind === $('#f-kind').value)
    && (!q || `${x.r} ${x.s} ${x.id}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q));
}
const list = () => data.sections.filter((x) => pass(x));
const tally = (skip, key) => data.sections.filter((x) => pass(x, skip)).reduce((m, x) => { const k = key(x); m[k] = (m[k] || 0) + 1; return m; }, {});

function options(el, all, map, label) {
  const v = el.value;
  el.innerHTML = `<option value="">${all}</option>` + Object.entries(map).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<option value="${esc(k)}">${esc(label(k))} (${n})</option>`).join('');
  el.value = v; if (el.value !== v) { el.value = ''; }
}
function render() {
  const cl = tally('light', (x) => x.light), ct = tally('tab', stateOf);
  $('#lights').innerHTML = Object.entries(LIGHTS).map(([k, t]) => `<button type="button" data-light="${k}" aria-pressed="${light === k}"><b>${(cl[k] || 0).toLocaleString('es-ES')}</b><span class="dot ${k}"></span>${t}</button>`).join('');
  $('#tabs').innerHTML = Object.entries(TABS).filter(([k]) => k !== 'changed' || ct.changed || tab === k).map(([k, t]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${t} · ${ct[k] || 0}</button>`).join('');
  options($('#f-country'), 'Todos los países', tally('country', (x) => x.c), (k) => k || 'Sin país');
  options($('#f-kind'), 'Cualquier relación', tally('kind', (x) => x.kind), (k) => KIND[k] || k);
  const l = list();
  const ids = new Set(l.map((x) => x.uuid));
  for (const u of sel) if (!ids.has(u)) sel.delete(u); // nunca queda seleccionado algo que no se ve en los filtros
  const green = ['open', 'later', 'changed'].includes(tab) ? l.filter((x) => x.light === 'verde') : [];
  $('#batch').hidden = !green.length;
  $('#batch').innerHTML = `<p><span class="dot verde"></span><b>${nice(green.length, 'tramo fiable', 'tramos fiables')}</b> con estos filtros. Puedes validarlos de golpe y deshacerlo después.</p><button type="button" class="main" id="greens">Validar ${green.length === 1 ? 'el verde' : `los ${green.length.toLocaleString('es-ES')} verdes`}</button>`;
  $('#count').textContent = l.length ? nice(l.length, 'tramo', 'tramos') : 'No hay tramos con estos filtros.';
  $('#all').hidden = !l.length;
  $('#all').textContent = l.length && l.every((x) => sel.has(x.uuid)) ? 'Quitar la selección' : `Seleccionar ${l.length === 1 ? 'el tramo' : `los ${l.length.toLocaleString('es-ES')}`}`;
  $('#list').innerHTML = l.slice(0, shown).map(item).join('');
  $('#more').hidden = l.length <= shown;
  bar();
}
function item(x) {
  const d = dec[x.uuid], t = x.targets[0], st = stateOf(x);
  const act = st === 'open' ? `Propuesta: ${ACT[x.action].toLowerCase()}${x.action !== 'add' && x.action !== 'discard' && t ? ` · ${t.name}` : ''}` : `${ACT[d.a]}${d.t ? ` · ${d.t}` : ''}${st === 'done' ? (d.s ? (d.m ? ` · ⚠️ ${d.m}` : ' · en la hoja') : ' · en el mapa; falta pasar a la hoja') : ''}`;
  return `<div class="it"><label><input type="checkbox" data-sel="${x.uuid}" ${sel.has(x.uuid) ? 'checked' : ''} aria-label="Seleccionar ${esc(`${x.r} ${x.s}`)}"></label>
    <details data-id="${x.uuid}"><summary><span class="dot ${x.light}" title="${LIGHTS[x.light]}"></span><b>${esc(x.r)}</b>${x.s ? ` · ${esc(x.s)}` : ''} <span class="muted">${esc([x.g, x.km && `${String(x.km).replace('.', ',')} km`, x.c].filter(Boolean).join(' · '))}</span>
    <span class="why">${esc(x.why.join(' · '))}</span><span class="act">${esc(act)}</span>${x.prohibited ? ' <span class="act ban">⛔ Prohibido: saldrá con aviso</span>' : ''}</summary><div class="body"></div></details></div>`;
}
function bar() {
  const n = sel.size;
  $('#bar').hidden = !n;
  if (n) $('#bar').innerHTML = `<b>${nice(n, 'seleccionado', 'seleccionados')}</b><button type="button" class="main" data-bulk="ok">Validar lo propuesto</button><button type="button" data-bulk="add">Añadir</button><button type="button" data-bulk="later">Más tarde</button><button type="button" data-bulk="discard">Descartar</button>${tab !== 'open' ? '<button type="button" data-bulk="none">Volver a revisar</button>' : ''}<button type="button" data-bulk="clear">Quitar selección</button>`;
}

async function open(d) {
  const x = byId.get(d.dataset.id), box = d.querySelector('.body');
  if (box.childElementCount) return;
  const st = stateOf(x);
  box.innerHTML = `<div class="map"></div><p class="muted"><span class="key" style="color:#d6336c"></span>RiverMap <span class="key" style="color:#1c7ed6;margin-left:10px"></span>Nuestro</p>
    <ul>${x.why.map((w) => `<li>${esc(w)}</li>`).join('')}${flowText(toFlow(x.flow)) ? `<li>Caudal: ${esc(flowText(toFlow(x.flow)))}</li>` : ''}${x.type !== 'section' ? `<li>Tipo: ${esc(x.type)}</li>` : ''}</ul>
    ${x.targets.length ? `<p><b>Tramos nuestros relacionados:</b></p><ul>${x.targets.map((t) => `<li>${t.map ? `<a href="/?t=${encodeURIComponent(t.id)}" target="_blank" rel="noopener">${esc(t.name)}</a>` : `${esc(t.name)} (sin publicar)`}${t.row ? ` · <a href="${SHEET}${t.row}" target="_blank" rel="noopener">fila ${t.row}</a>` : ''}</li>`).join('')}</ul>` : ''}
    <p><a href="${esc(riverMapLink(x.url))}" target="_blank" rel="noopener">Ver en RiverMap ↗</a></p>
    <div class="acts">${x.targets.length ? `<select aria-label="Tramo nuestro">${x.targets.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}${t.row ? ` (fila ${t.row})` : ''}</option>`).join('')}</select><button type="button" data-one="same">Es el mismo</button>${x.p ? '<button type="button" data-one="variant">Es variante</button>' : ''}` : ''}
    ${x.p ? '<button type="button" class="main" data-one="add">Añadir</button>' : ''}<button type="button" data-one="later">Más tarde</button><button type="button" data-one="discard">Descartar</button>${st !== 'open' ? '<button type="button" data-one="none">Volver a revisar</button>' : ''}</div>`;
  paths ||= fetch('/data/rivermap-trazados.json').then((r) => r.json()).then((j) => j.paths || {}).catch(() => ({}));
  const line = (await paths)[x.uuid];
  const el = box.querySelector('.map');
  if (!el || !x.p) { el?.remove(); return; }
  const map = L.map(el, { scrollWheelZoom: false });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap' }).addTo(map);
  const g = L.featureGroup().addTo(map);
  for (const t of x.targets) if (t.a) {
    if (t.b) L.polyline([t.a, t.b], { color: '#1c7ed6', weight: 3, dashArray: '5 6' }).addTo(g);
    for (const p of [t.a, t.b].filter(Boolean)) L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: '#1c7ed6', fillOpacity: 1 }).bindTooltip(esc(t.name)).addTo(g);
  }
  const pts = line || [x.p, x.e].filter(Boolean);
  if (pts.length > 1) L.polyline(pts, { color: '#d6336c', weight: 4, dashArray: line ? null : '5 6' }).addTo(g);
  for (const p of [x.p, x.e].filter(Boolean)) L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: '#d6336c', fillOpacity: 1 }).addTo(g);
  map.fitBounds(g.getBounds().pad(0.2), { maxZoom: 14 });
}
const toFlow = (f) => (f ? { u: f.units, min: f.lw, gmin: f.mwMin, mid: f.mw, gmax: f.mwMax, max: f.hw } : null);

/** items: [{ x, action, target }]. Se guarda por tandas; si una falla, las anteriores quedan guardadas y se dice. */
async function save(items, { remember = true } = {}) {
  if (busy || !items.length) return;
  busy = true;
  const before = items.map(({ x }) => ({ x, action: dec[x.uuid]?.a || 'none', target: dec[x.uuid]?.t || '', hash: dec[x.uuid]?.h }));
  let ok = 0, error = '';
  for (let i = 0; i < items.length; i += 150) {
    const part = items.slice(i, i + 150);
    if (items.length > 150) say(`Guardando ${i} de ${items.length}…`, false);
    const body = JSON.stringify({ items: part.map(({ x, action, target, hash }) => ({ uuid: x.uuid, action, target: ['same', 'variant'].includes(action) ? target : '', hash: hash || x.hash, light: x.light,
      ...(['add', 'variant', 'same'].includes(action) ? { data: { id: x.id, r: x.r, s: x.s, c: x.c, type: x.type, g: x.g, spots: x.spots, p: x.p, e: x.e, km: x.km, flow: x.flow, station: x.station, indirect: x.indirect, prohibited: x.prohibited, date: data.extractDate } } : {}) })) });
    const r = await api('', { method: 'POST', body }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (!r?.ok) { error = j?.error || 'sin conexión'; break; }
    for (const { x, action, target, hash } of part) dec[x.uuid] = { a: action, t: ['same', 'variant'].includes(action) ? target : '', h: hash || x.hash, d: j.updated, s: 0, m: '' };
    ok += part.length;
  }
  busy = false;
  undo = remember && ok ? before.slice(0, ok) : null;
  for (const { x } of items.slice(0, ok)) sel.delete(x.uuid);
  render();
  say(error ? `Se han guardado ${ok} de ${items.length}: ${error}.` : remember ? `${nice(ok, 'tramo guardado', 'tramos guardados')}.` : 'Deshecho.', true, !!undo);
}
let timer;
function say(t, hide = true, canUndo = false) {
  $('#say').hidden = false;
  $('#say').innerHTML = `<span>${esc(t)}</span>${canUndo ? '<button type="button" id="undo">Deshacer</button>' : ''}`;
  clearTimeout(timer);
  if (hide) timer = setTimeout(() => { $('#say').hidden = true; }, canUndo ? 20000 : 5000);
}
const proposed = (x) => ({ x, action: x.action, target: x.targets[0]?.id || '' });

function confirmBatch(items, title) {
  const n = (a) => items.filter((i) => i.action === a).length;
  const ban = items.filter((i) => i.x.prohibited && ['add', 'variant'].includes(i.action)).length, warn = items.filter((i) => i.x.light !== 'verde').length;
  const li = [['add', 'se añaden a la capa de RiverMap'], ['same', 'se enlazan con un tramo nuestro, sin crear otro'], ['variant', 'se añaden como variante de uno nuestro'], ['later', 'quedan para más tarde'], ['discard', 'se descartan'], ['none', 'vuelven a «Por revisar»']]
    .filter(([a]) => n(a)).map(([a, t]) => `<li><b>${n(a).toLocaleString('es-ES')}</b> ${t}</li>`).join('');
  const dlg = $('#dlg');
  dlg.innerHTML = `<h2 id="dlg-t">${esc(title)}</h2><ul>${li}</ul>${warn && (n('add') || n('same') || n('variant')) ? `<div class="warn">${nice(warn, 'no es verde', 'no son verdes')}: conviene haberlos mirado.</div>` : ''}${ban ? `<div class="warn">⛔ ${nice(ban, 'está señalado como prohibido', 'están señalados como prohibidos')}: se publicarán con el aviso.</div>` : ''}
    <p class="muted">El color mide si los datos son fiables, no si el tramo es seguro ni su dificultad.</p><div class="acts"><button type="button" value="no">Cancelar</button><button type="button" class="main" value="ok">Confirmar</button></div>`;
  return new Promise((res) => {
    let answer = false;
    dlg.onclick = (e) => { const b = e.target.closest('button'); if (b) { answer = b.value === 'ok'; dlg.close(); } };
    dlg.onclose = () => res(answer);
    dlg.showModal();
  });
}
async function bulk(items, title) { if (items.length && await confirmBatch(items, title)) await save(items); }

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || busy || b.closest('dialog')) return;
  if (b.dataset.light) { light = light === b.dataset.light ? '' : b.dataset.light; shown = 40; render(); }
  else if (b.dataset.tab) { tab = b.dataset.tab; shown = 40; sel.clear(); render(); }
  else if (b.id === 'more') { shown += 60; render(); }
  else if (b.id === 'all') { const l = list(); const on = l.every((x) => sel.has(x.uuid)); l.forEach((x) => (on ? sel.delete(x.uuid) : sel.add(x.uuid))); render(); }
  else if (b.id === 'greens') { const l = list().filter((x) => x.light === 'verde').map(proposed); await bulk(l, `Validar ${nice(l.length, 'tramo verde', 'tramos verdes')}`); }
  else if (b.id === 'undo') { const u = undo; undo = null; if (u) await save(u, { remember: false }); }
  else if (b.dataset.bulk === 'clear') { sel.clear(); render(); }
  else if (b.dataset.bulk) {
    const xs = list().filter((x) => sel.has(x.uuid)), a = b.dataset.bulk;
    const items = xs.filter((x) => a !== 'add' || x.p).map((x) => (a === 'ok' ? proposed(x) : { x, action: a, target: '' }));
    await bulk(items, a === 'ok' ? `Validar ${nice(items.length, 'tramo', 'tramos')}` : `${ACT[a]}: ${nice(items.length, 'tramo', 'tramos')}`);
  } else if (b.dataset.one) {
    const d = b.closest('details');
    await save([{ x: byId.get(d.dataset.id), action: b.dataset.one, target: d.querySelector('select')?.value || '' }]);
  }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset?.sel) { e.target.checked ? sel.add(e.target.dataset.sel) : sel.delete(e.target.dataset.sel); bar(); const l = list(); $('#all').textContent = l.every((x) => sel.has(x.uuid)) ? 'Quitar la selección' : `Seleccionar los ${l.length.toLocaleString('es-ES')}`; }
  else if (['f-country', 'f-kind'].includes(e.target.id)) { shown = 40; render(); }
});
let qt; $('#f-q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { shown = 40; render(); }, 200); });
$('#list').addEventListener('toggle', (e) => { if (e.target.open) open(e.target); }, true);

async function load() {
  data ||= await fetch('/data/rivermap-candidatos.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!data) { $('#when').textContent = 'Todavía no hay datos: lanza la Action «Auditorías externas» con «rivermap».'; return; }
  data.sections.forEach((x) => byId.set(x.uuid, x));
  const f = (d) => new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  $('#when').innerHTML = `${data.total.toLocaleString('es-ES')} tramos · datos de RiverMap del ${f(data.extractDate)} · <a href="${esc(data.source.licenseUrl)}" target="_blank" rel="noopener">${esc(data.source.license)}</a>`;
  $('#notes').innerHTML = data.crossedWith === 'hoja' ? '' : '<div class="warn">Esta vez no se pudo leer la hoja: solo se ha comparado con lo publicado. <b>No valides en lote</b>, puede haber repetidos.</div>';
  const r = await api().catch(() => null);
  $('#app').hidden = !r?.ok;
  if (!r?.ok) { $('#when').textContent = 'No se han podido leer las decisiones guardadas.'; return; }
  dec = (await r.json()).decisions;
  render();
}
/** Tramos publicados sin cauce y el motivo (los deja scripts/rivermap-cauces.mjs). */
async function noPath() {
  const l = await fetch('/data/rivermap-sin-cauce.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  if (!l.length) return;
  $('#nopath').hidden = false; $('#nopath-n').textContent = l.length;
  $('#nopath-l').innerHTML = l.map((x) => `<li><a href="/?t=${esc(x.id)}" target="_blank" rel="noopener"><b>${esc(x.r)}</b> · ${esc(x.s)}</a> (${esc(x.c)}): ${esc(x.why)} · <a href="${riverMapUrl(x.rm)}" target="_blank" rel="noopener">RiverMap</a></li>`).join('');
}
gate('hoja', () => { noPath(); return load(); });
