// Tramos de whitewater.guide: qué nos falta y qué queremos. Lo decidido se guarda en /api/wwguide; los elegidos salen en el mapa (scripts/wwguide-capa.mjs).
import { api as request, gate } from '/admin/session.js?v=1';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const flat = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const num = (v) => String(v).replace('.', ',');
const api = (o = {}) => request('/api/wwguide', { ...o, headers: o.body ? { 'content-type': 'application/json' } : {} });
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228&range=A';
const KIND = { 'rio-nuevo': 'Río nuevo', 'tramo-nuevo': 'Tramo nuevo', 'sin-coordenadas': 'Fila nuestra sin coordenadas', variante: 'Se solapa con uno nuestro', mismo: 'Es uno nuestro', enlazado: 'Ya enlazado', 'sin-datos': 'Sin datos' };
const TABS = { open: 'Por revisar', add: 'Los queremos', same: 'Son nuestros', later: 'Más tarde', discard: 'Descartados' };
const FILTERS = { c: ['Todos los países', (x) => x.c || 'Sin país'], kind: ['Cualquier relación', (x) => KIND[x.kind]], g: ['Cualquier grado', (x) => (x.g1 ? `Hasta ${['', 'I', 'II', 'III', 'IV', 'V', 'VI'][x.g1]}` : 'Sin grado')], light: ['Con y sin dudas', (x) => ({ verde: 'Datos sin dudas', naranja: 'Mirar antes', rojo: 'Con errores' }[x.light])], open: ['Cualquier licencia', (x) => (x.open ? 'Licencia abierta' : 'Derechos reservados')] };
let data, dec = {}, paths, tab = 'open', shown = 40, busy = false, undo = null, timer, qt;
const byId = new Map(), sel = new Set();

const stateOf = (x) => dec[x.uuid]?.a || 'open';
function list(skip = '') {
  const q = flat($('#f-q').value.trim());
  return data.sections.filter((x) => (skip === 'tab' || stateOf(x) === tab) && Object.entries(FILTERS).every(([k, [, f]]) => k === skip || !$(`#f-${k}`).value || f(x) === $(`#f-${k}`).value) && (!q || flat(`${x.r} ${x.s} ${x.rg}`).includes(q)));
}
const tally = (l, f) => l.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
function render() {
  const t = tally(list('tab'), stateOf);
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, n]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${n} · ${t[k] || 0}</button>`).join('');
  for (const [k, [all, f]] of Object.entries(FILTERS)) {
    const el = $(`#f-${k}`), v = el.value, m = tally(list(k), f);
    if (v && !m[v]) m[v] = 0;
    el.innerHTML = `<option value="">${all}</option>${Object.entries(m).sort((a, b) => (k === 'g' ? 0 : b[1] - a[1]) || a[0].localeCompare(b[0], 'es')).map(([o, n]) => `<option value="${esc(o)}">${esc(o)} (${n})</option>`).join('')}`;
    el.value = v;
  }
  const l = list(), ids = new Set(l.map((x) => x.uuid));
  for (const u of sel) if (!ids.has(u)) sel.delete(u);
  $('#count').textContent = l.length ? `${l.length.toLocaleString('es-ES')} ${l.length === 1 ? 'tramo' : 'tramos'}` : 'No hay tramos con estos filtros.';
  $('#all').hidden = !l.length;
  $('#all').textContent = l.length && sel.size === l.length ? 'Quitar la selección' : `Seleccionar ${l.length === 1 ? 'el tramo' : `los ${l.length.toLocaleString('es-ES')}`}`;
  $('#list').innerHTML = l.slice(0, shown).map(item).join('');
  $('#more').hidden = l.length <= shown;
  bar();
}
const item = (x) => `<div class="it"><label><input type="checkbox" data-sel="${x.uuid}" ${sel.has(x.uuid) ? 'checked' : ''} aria-label="Seleccionar ${esc(`${x.r} ${x.s}`)}"></label>
  <details data-id="${x.uuid}"><summary><span class="dot ${x.light}" title="${{ verde: 'Datos sin dudas', naranja: 'Mirar antes', rojo: 'Con errores' }[x.light]}"></span><b>${esc(x.r)}</b> · ${esc(x.s)} <span class="muted">${esc([x.g, x.km && `${num(x.km)} km`, x.c].filter(Boolean).join(' · '))}</span>
  <span class="why">${esc(x.why.join(' · '))}</span></summary><div class="body"></div></details></div>`;
function bar() {
  $('#bar').hidden = !sel.size;
  $('#bar').innerHTML = `<b>${sel.size.toLocaleString('es-ES')} ${sel.size === 1 ? 'seleccionado' : 'seleccionados'}</b><button type="button" class="main" data-bulk="add">Los queremos</button><button type="button" data-bulk="later">Más tarde</button><button type="button" data-bulk="discard">Descartar</button>${tab === 'open' ? '' : '<button type="button" data-bulk="none">Volver a revisar</button>'}<button type="button" data-bulk="clear">Quitar selección</button>`;
}
const flowLine = (f, what) => (f ? `<li>${what}${f.u ? ` (${esc(f.u)})` : ''}: ${[['mínimo', f.min], ['ideal', f.opt], ['máximo', f.max], ['imposible', f.imp]].filter(([, v]) => v !== null).map(([n, v]) => `${n} ${num(v)}`).join(' · ')}${f.ap ? ' (aproximado)' : ''}</li>` : '');
async function open(d) {
  const x = byId.get(d.dataset.id), box = d.querySelector('.body');
  if (box.childElementCount) return;
  const link = (u, t) => (/^https?:\/\//i.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : t);
  box.innerHTML = `${x.p ? '<div class="map"></div><p class="muted"><span class="key" style="color:#d6336c"></span>whitewater.guide <span class="key" style="color:#1c7ed6;margin-left:10px"></span>Nuestro</p>' : ''}<ul>
    ${flowLine(x.flow, 'Caudal')}${flowLine(x.level, 'Nivel')}${x.gauge ? `<li>Medidor: ${link(x.gauge.url, esc(x.gauge.n))}</li>` : ''}${x.season ? `<li>Época: ${esc(x.season)}</li>` : ''}${x.drop ? `<li>Desnivel: ${num(x.drop)} m</li>` : ''}
    <li>Región: ${esc(x.rg)} · ${x.licUrl ? link(x.licUrl, esc(x.lic)) : esc(x.lic)}${x.by ? ` · ${esc(x.by)}` : ''}</li></ul>
    ${x.targets.length ? `<p><b>Relacionados en nuestra guía:</b></p><ul>${x.targets.map((t) => `<li>${t.map ? `<a href="/?t=${encodeURIComponent(t.id)}" target="_blank" rel="noopener">${esc(t.name)}</a>` : `${esc(t.name)} (sin publicar)`}${t.row ? ` · <a href="${SHEET}${t.row}" target="_blank" rel="noopener">fila ${t.row}</a>` : ''}</li>`).join('')}</ul>` : ''}
    <p><a href="${esc(x.url)}" target="_blank" rel="noopener">Ver en whitewater.guide ↗</a></p>
    <div class="acts">${x.targets.length ? `<select aria-label="Tramo nuestro">${x.targets.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select><button type="button" data-one="same">Es el mismo</button>` : ''}
    ${x.p ? '<button type="button" class="main" data-one="add">Lo queremos</button>' : ''}<button type="button" data-one="later">Más tarde</button><button type="button" data-one="discard">Descartar</button>${stateOf(x) === 'open' ? '' : '<button type="button" data-one="none">Volver a revisar</button>'}</div>`;
  if (!x.p) return;
  paths ||= fetch('/data/wwguide-trazados.json').then((r) => r.json()).then((j) => j.paths || {}).catch(() => ({}));
  const line = (await paths)[x.uuid], el = box.querySelector('.map');
  if (!el?.isConnected) return;
  const map = L.map(el, { scrollWheelZoom: false });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap' }).addTo(map);
  const g = L.featureGroup().addTo(map);
  const draw = (pts, color, path, name) => { if (pts.length > 1) L.polyline(path || pts, { color, weight: 4, dashArray: path ? null : '5 6' }).addTo(g); for (const p of pts) L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).bindTooltip(esc(name)).addTo(g); };
  for (const t of x.targets) draw([t.a, t.b].filter(Boolean), '#1c7ed6', null, t.name);
  draw([x.p, x.e].filter(Boolean), '#d6336c', line, x.s);
  map.fitBounds(g.getBounds().pad(0.2), { maxZoom: 14 });
}
function say(t, canUndo = false) {
  $('#say').hidden = false;
  $('#say').innerHTML = `<span>${esc(t)}</span>${canUndo ? '<button type="button" id="undo">Deshacer</button>' : ''}`;
  clearTimeout(timer); timer = setTimeout(() => { $('#say').hidden = true; }, canUndo ? 20000 : 5000);
}
async function save(items, remember = true) {
  if (busy || !items.length) return;
  busy = true;
  const before = items.map(({ uuid }) => ({ uuid, action: dec[uuid]?.a || 'none', target: dec[uuid]?.t || '' }));
  let ok = 0, error = '';
  for (let i = 0; i < items.length && !error; i += 200) {
    const part = items.slice(i, i + 200), r = await api({ method: 'POST', body: JSON.stringify({ items: part }) }).catch(() => null);
    if (!r?.ok) { error = (await r?.json().catch(() => null))?.error || 'sin conexión'; break; }
    for (const { uuid, action, target } of part) { if (action === 'none') delete dec[uuid]; else dec[uuid] = { a: action, t: target || '' }; sel.delete(uuid); }
    ok += part.length;
  }
  busy = false; undo = remember && ok ? before.slice(0, ok) : null;
  render();
  say(error ? `Se han guardado ${ok} de ${items.length}: ${error}.` : remember ? `${ok} ${ok === 1 ? 'tramo guardado' : 'tramos guardados'}${items[0].action === 'add' ? ': en el mapa en una hora como mucho' : ''}.` : 'Deshecho.', !!undo);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || busy) return;
  if (b.dataset.tab) { tab = b.dataset.tab; shown = 40; sel.clear(); render(); }
  else if (b.id === 'more') { shown += 60; render(); }
  else if (b.id === 'all') { const l = list(), on = sel.size === l.length; sel.clear(); if (!on) l.forEach((x) => sel.add(x.uuid)); render(); }
  else if (b.id === 'undo') save(undo || [], false);
  else if (b.dataset.bulk === 'clear') { sel.clear(); render(); }
  else if (b.dataset.bulk) save([...sel].filter((u) => b.dataset.bulk !== 'add' || byId.get(u).p).map((uuid) => ({ uuid, action: b.dataset.bulk })));
  else if (b.dataset.one) { const d = b.closest('details'); save([{ uuid: d.dataset.id, action: b.dataset.one, target: b.dataset.one === 'same' ? d.querySelector('select').value : '' }]); }
});
document.addEventListener('change', (e) => {
  if (e.target.dataset?.sel) { if (e.target.checked) sel.add(e.target.dataset.sel); else sel.delete(e.target.dataset.sel); bar(); }
  else if (/^f-/.test(e.target.id) && e.target.id !== 'f-q') { shown = 40; render(); }
});
$('#f-q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { shown = 40; render(); }, 200); });
$('#list').addEventListener('toggle', (e) => { if (e.target.open) open(e.target); }, true);

gate('hoja', async () => {
  data ||= await fetch('/data/wwguide-candidatos.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!data) { $('#when').textContent = 'Todavía no hay datos: lanza la Action «Auditorías externas» con «wwguide-tramos».'; return; }
  data.sections.forEach((x) => byId.set(x.uuid, x));
  $('#when').textContent = `${data.total.toLocaleString('es-ES')} tramos · datos del ${new Date(data.at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('#notes').innerHTML = data.crossedWith === 'hoja' ? '' : '<div class="warn">Esta vez no se pudo leer la hoja: solo se ha comparado con lo publicado.</div>';
  const r = await api().catch(() => null);
  $('#app').hidden = !r?.ok;
  if (!r?.ok) { $('#when').textContent = 'No se han podido leer las decisiones guardadas.'; return; }
  dec = (await r.json()).decisions;
  render();
});
