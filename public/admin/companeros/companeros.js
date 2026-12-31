import { pendingAlbums, sheetAlbums } from './fotos/albumes.js?v=3';
import { filterCompanions, searchPeople } from './filters.js?v=3';
import { around, isMissing, isSolo, soloText, suggest } from './faltan.js?v=2';
import { api, gate, me } from '/admin/session.js?v=1';
// /admin/companeros/: repasar la lista de compañeros (pestaña «Compañeros» de la hoja) y quién fue en cada descenso
// (columna «Compañeros lista» de «Rutas»). Lee /api/companions/data (lo deja la sincronización) y guarda las decisiones
// en /api/companions/decisions; al acabar, «Instrucciones para la IA» las convierte en cambios para la hoja.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const nameKey = (s) => norm(s).replace(/[^a-z ]/g, '').replace(/([a-km-z])\1+/g, '$1').replace(/\s+/g, ' ').trim();
const slugify = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fmtDate = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const avatarUrl = (u, px = 96) => (u ? (/googleusercontent\.com/.test(u) ? `${u.replace(/=[^/=]*$/, '')}=w${px}-h${px}-p` : u) : '');

let DATA = { companions: [], rows: [] };
// Decisiones: comp[id] = { name, variants[], publish, socio, avatar, album, mergeInto, new: true } · rows[row] = [nombres]
// solo[row] = true (en solitario) · refs[row] = qué descenso era esa fila al decidirlo, por si la hoja cambia de orden.
// more[descenso] = true: falta añadir a más gente. Va por río, tramo y fecha, y sigue ahí aunque lo demás ya esté en la hoja.
let FIXES = {}; // álbumes puestos en /admin/companeros/fotos/: { «fecha|río|tramo»: enlace }
const toSheet = () => pendingAlbums(DATA.rows, FIXES);
const EMPTY = () => ({ comp: {}, rows: {}, solo: {}, refs: {}, more: {} });
let DEC = EMPTY();
let PHOTOS = {};

// ------------------------------------------------------------------ carga
async function load() {
  const [d, k, p, a] = await Promise.all([
    api('/api/companions/data'), api('/api/companions/decisions'), api('/api/companions/photos'), api('/api/companions/albumes'),
  ]);
  if (!d.ok) { $('#err').textContent = `No se pudieron leer los datos (${d.status}).`; return; }
  DATA = await d.json();
  if (p.ok) PHOTOS = await p.json();
  if (a.ok) FIXES = await a.json();
  if (k.ok) { const j = await k.json(); DEC = { ...EMPTY(), ...j }; }
  if (!DATA.companions.length) $('#err').textContent = 'Todavía no hay datos: aparecen después de la siguiente sincronización de la hoja.';
  else $('#err').textContent = `Datos de la sincronización del ${new Date(DATA.updated).toLocaleString('es-ES')}.`;
  $('#app').hidden = false; $('#bar').hidden = false;
  const kept = restoreFilters(); renderAll(); if (new URL(location.href).searchParams.get('ver') === 'faltan') $('[data-tab=faltan]').click(); backTo(new URL(location.href).searchParams.get('c'), kept);
}

// Al volver de los avatares: los mismos filtros y la misma persona a la vista.
const FILTERS = ['q1', 'f-publication', 'f-avatar', 'f-data', 'f-socio', 'only-notes'], KEEP = 'rg-comp-filtros';
function keepFilters() { try { sessionStorage.setItem(KEEP, JSON.stringify(FILTERS.map((id) => { const e = $(`#${id}`); return e.type === 'checkbox' ? e.checked : e.value; }))); } catch { /* sin almacenamiento */ } }
function restoreFilters() {
  if (!new URL(location.href).searchParams.has('c')) return false;
  try { JSON.parse(sessionStorage.getItem(KEEP)).forEach((v, i) => { const e = $(`#${FILTERS[i]}`); if (typeof v === 'boolean') e.checked = v; else e.value = v; }); return true; } catch { return false; }
}
function backTo(id, kept) {
  if (!id) return;
  history.replaceState(null, '', location.pathname);
  const c = active().find((x) => x.id === id), row = () => $(`#t-comp tr[data-id="${CSS.escape(id)}"]`);
  if (!c) return;
  // Con «Sin avatar», quien acaba de tenerlo sale de la lista: se dice y se sigue con los demás.
  if (!row() && kept) { $('#err').textContent = `${c.name} ya no entra en los filtros${c.avatar ? ': tiene avatar' : ''}.`; $('.cp-filters').scrollIntoView({ block: 'start' }); return; }
  if (!row()) { $('#q1').value = c.name; for (const f of FILTERS.slice(1, 5)) $(`#${f}`).value = 'all'; $('#only-notes').checked = false; renderComp(); }
  const tr = row(); if (!tr) return;
  tr.classList.add('here'); tr.scrollIntoView({ block: 'center' }); $('.cp-photo', tr)?.focus({ preventScroll: true });
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  $('#saved').textContent = 'Guardando…';
  saveTimer = setTimeout(async () => {
    const r = await api('/api/companions/decisions', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(DEC) }).catch(() => null);
    $('#saved').textContent = r?.ok ? 'Guardado ✓' : 'No se pudo guardar';
  }, 500);
  updateBar();
}

// ------------------------------------------------------------------ modelo con las decisiones aplicadas
function companions() {
  const list = DATA.companions.map((c) => { const p = PHOTOS[c.id] || {}; return { ...c, ...(DEC.comp[c.id] || {}), ...(Object.hasOwn(p,'avatar') ? {avatar:p.avatar?.url || '', album:p.avatar?.source || ''} : {}), gallery:p.gallery || [], orig:c }; });
  for (const [id, c] of Object.entries(DEC.comp)) if (c.new && !list.some((x) => x.id === id)) list.push({ id, variants: [], descents: 0, ...c, orig: null });
  return list;
}
const active = () => companions().filter((c) => !c.mergeInto && !c.deleted);
function finder() {
  const m = new Map();
  for (const c of companions()) {
    const target = c.mergeInto ? companions().find((x) => x.id === c.mergeInto) : c;
    for (const v of [c.name, ...(c.variants || []), ...(c.orig ? [c.orig.name, ...c.orig.variants] : [])]) if (v && target && !target.deleted) m.set(nameKey(v), target);
  }
  return (n) => m.get(nameKey(n)) || null;
}
const rowList = (r) => DEC.rows[r.row] || (r.list ? r.list.split(/\s*,\s*/).filter(Boolean) : null);

// ------------------------------------------------------------------ pintar
function renderAll() {
  const list = active();
  const unk = unknownNames();
  $('#kpis').innerHTML = [
    [list.length, 'compañeros en la lista'], [list.filter((c) => c.publish).length, 'públicos'],
    [list.filter((c) => c.socio).length, 'socios'], [DATA.rows.filter((r) => r.list || r.ids.length || r.unknown.length).length, 'descensos con compañeros'],
    [DATA.rows.filter((r) => r.review && !DEC.rows[r.row]).length, 'descensos para revisar'], [unk.length, 'nombres sin reconocer'],
    [missing().filter((r) => !closed(r)).length, 'descensos por completar'],
  ].map(([n, t]) => `<div class="kpi"><b>${n}</b><small>${t}</small></div>`).join('');
  renderComp(); renderRows(); renderMissing(); renderUnknown(); updateBar();
}

function renderComp() {
  const others = active();
  const list = filterCompanions(others, { query: $('#q1').value, publication: $('#f-publication').value, avatar: $('#f-avatar').value, data: $('#f-data').value, socio: $('#f-socio').value, notes: $('#only-notes').checked, decisions: DEC.comp });
  $('#comp-count').textContent = `${list.length} de ${others.length} compañeros${$('#q1').value.trim() && $('#f-publication').value === 'unpublished' ? ' · al buscar salen también los publicados' : ''}`;
  $('#t-comp').innerHTML = `<tr><th>Avatar</th><th>Nombre</th><th>Variantes (separadas por «;»)</th><th>Socio</th><th>Publicar</th><th class="n">Descensos</th><th>Fechas</th><th>Notas</th><th></th></tr>${list.map((c) => {
    const ch = !!DEC.comp[c.id];
    return `<tr data-id="${esc(c.id)}"${ch ? ' class="changed"' : ''}>
      <td>${c.orig ? `<a class="cp-photo" href="/admin/companeros/fotos/?c=${encodeURIComponent(c.id)}">${c.avatar ? `<img class="av" src="${esc(avatarUrl(c.avatar))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="av">${esc((c.name || '?').charAt(0))}</span>`}<span><b>${c.avatar ? 'Cambiar avatar' : 'Elegir avatar'}</b><small>${c.gallery?.length ? `${c.gallery.length} en la galería` : 'Sin galería'}</small></span></a>` : '<small class="muted">Avatar: tras la próxima sincronización</small>'}</td>
      <td><input type="text" data-f="name" value="${esc(c.name)}"></td>
      <td><input type="text" data-f="variants" value="${esc((c.variants || []).join('; '))}"></td>
      <td><input type="checkbox" data-f="socio"${c.socio ? ' checked' : ''}></td>
      <td><input type="checkbox" data-f="publish"${c.publish ? ' checked' : ''} title="Solo si esa persona ha dicho que sí"></td>
      <td class="n">${c.descents || 0}</td>
      <td class="muted">${c.first ? `${fmtDate(c.first)} – ${fmtDate(c.last)}` : ''}</td>
      <td class="orig">${esc(c.notes || '')}${c.notes ? ` <label><input type="checkbox" data-f="reviewed"${DEC.comp[c.id]?.reviewed ? ' checked' : ''}> revisado</label>` : ''}</td>
      <td><select data-merge><option value="">Fusionar con…</option>${others.filter((o) => o.id !== c.id).map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select> <button type="button" data-del title="Quitar de la lista (no es una persona)">🗑</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="9" class="muted">No hay compañeros que coincidan con los filtros.</td></tr>'}`;
}

function chipsHtml(names, find) {
  return `<span class="chips">${names.map((n) => { const c = find(n); return `<span class="chip${!c ? ' unk' : c.publish ? ' pub' : ''}" data-n="${esc(c ? c.name : n)}">${esc(c ? c.name : n)}<button type="button" data-rm aria-label="Quitar">×</button></span>`; }).join('')}<input placeholder="+ añadir" aria-label="Añadir compañero" data-add role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" autocapitalize="words" spellcheck="false"></span>`;
}
function renderRows() {
  const q = norm($('#q2').value), f = $('#f2').value;
  const find = finder();
  const list = DATA.rows.filter((r) => {
    if (q && !norm([r.r, r.s, r.text, r.list].join(' ')).includes(q)) return false;
    if (f === 'review') return r.review && !DEC.rows[r.row];
    if (f === 'nolist') return !r.list && !!r.text && !DEC.rows[r.row];
    if (f === 'unknown') return (rowList(r) || r.unknown || []).some((n) => !find(n)) || r.unknown?.length;
    return true;
  }).slice(0, 300);
  $('#t-rows').innerHTML = `<tr><th>Fila</th><th>Descenso</th><th>Texto original («Compañeros»)</th><th>Compañeros (lista)</th><th></th></tr>${list.map((r) => {
    const names = rowList(r) || [...r.ids.map((id) => DATA.companions.find((c) => c.id === id)?.name).filter(Boolean), ...r.unknown];
    return `<tr data-row="${r.row}"${DEC.rows[r.row] ? ' class="changed"' : ''}><td class="muted">${r.row}</td>
      <td>${r.page ? `<a href="${esc(r.page)}" target="_blank" rel="noopener">${esc(r.r)} · ${esc(r.s)}</a>` : `${esc(r.r)} · ${esc(r.s)}`}<br><span class="muted">${fmtDate(r.d)}</span></td>
      <td class="orig">${esc(r.text)}</td><td>${chipsHtml(names, find)}${names.length ? `<br>${moreBox(more(r))}` : ''}</td>
      <td>${DEC.rows[r.row] ? '<button type="button" data-undo>Deshacer</button>' : '<button type="button" data-ok title="Dar por buena la propuesta">✓ Bien</button>'}</td></tr>`;
  }).join('')}`;
}

// ------------------------------------------------------------------ descensos sin compañeros
const people = () => active().filter((c) => c.id !== 'sergi-tur'); // la hoja es su registro: él va en todos
const missing = () => { const p = people(); return DATA.rows.filter((r) => isMissing(r, p) || more(r) || visit.has(r.row)).sort((a, b) => b.d.localeCompare(a.d) || b.row - a.row); };
const moreBox = (on) => `<label class="ms-more"><input type="checkbox" data-more${on ? ' checked' : ''}> Pendiente de añadir más compañeros</label>`;
const more = (r) => !!DEC.more[refOf(r.row)];
const answered = (r) => !!DEC.solo[r.row] || !!rowList(r)?.length;
const closed = (r) => answered(r) && !more(r); // contestado del todo
const visit = new Set(); // contestados en esta visita: no desaparecen de la lista mientras se trabaja
const undoRow = (n) => { delete DEC.rows[n]; delete DEC.solo[n]; delete DEC.refs[n]; if (!DATA.rows.find((r) => r.row === Number(n))?.list) delete DEC.more[refOf(n)]; save(); renderRowsKeep(); };
let shown = [];
// Enlaces de un descenso, siempre en otra pestaña: su ficha (o, si no tiene, ese día en el calendario) y sus álbumes.
const out = (href, html, label) => `<a href="${esc(href)}" target="_blank" rel="noopener"${label ? ` aria-label="${esc(label)}"` : ''}>${html}</a>`;
const pageOf = (r) => r.page || `/calendario/?dia=${r.d}`;
const albumsOf = (r) => [...new Set(r.albums || [])];
const fullName = (r) => `${r.r}${r.s ? ` · ${r.s}` : ''}`;
function linksHtml(r) {
  const a = albumsOf(r);
  return `<p class="ms-links">${out(pageOf(r), r.page ? 'Ver el descenso ↗' : 'Ver en el calendario ↗')}${a.map((u, i) => out(u, `📷 Fotos${a.length > 1 ? ` ${i + 1}` : ''} ↗`)).join('') || '<span class="muted">Sin álbum de fotos</span>'}</p>`;
}
const short = (s) => { const v = String(s || '').replace(/\s*\(.*$/, '').trim(); return v.length > 28 ? `${v.slice(0, 26).trimEnd()}…` : v; };
/** Una línea por día: con quién, cuándo y qué ríos (con enlace y fotos). */
function dayHtml(label, g, who) {
  if (!g) return '';
  const people = [...new Set(g.rows.flatMap((x) => who(x).names))], solo = !people.length && g.rows.some((x) => who(x).solo);
  const when = !g.gap ? '' : `${fmtDate(g.d)}${g.gap === 1 ? '' : ` (${g.gap} días ${label.toLowerCase()})`}`;
  if (g.gap === 1) label = label === 'Antes' ? 'El día antes' : 'El día después';
  // Agrupado por río, sin repetir tramo y con el nombre corto; el entero, al pasar por encima o al abrirlo.
  const rivers = new Map();
  for (const x of g.rows) { const m = rivers.get(x.r) || rivers.set(x.r, new Map()).get(x.r), old = m.get(x.s); if (!old || (old.v && !x.v)) m.set(x.s, { ...x, albums: x.albums?.length ? x.albums : old?.albums }); }
  const list = [...rivers].map(([river, m]) => `${esc(river)}${[...m.values()].slice(0, 3).map((x, i) => `${i ? ', ' : ' '}<a href="${esc(pageOf(x))}" target="_blank" rel="noopener" title="${esc(fullName(x))}">${esc(short(x.s) || 'ver')}</a>${x.v ? ' (visita)' : ''}${albumsOf(x)[0] ? ` ${out(albumsOf(x)[0], '📷', `Fotos de ${fullName(x)}`)}` : ''}`).join('')}${m.size > 3 ? ` y ${m.size - 3} más` : ''}`).join(' · ');
  return `<li><b>${label}</b> ${people.length ? `<span class="ms-who">con ${esc(people.join(', '))}</span>` : `<span class="muted">${solo ? 'en solitario' : 'sin apuntar'}</span>`}<span class="muted">${when ? ` · ${when}` : ''} · ${list}</span></li>`;
}
function renderMissing() {
  const all = missing(), left = all.filter((r) => !closed(r)), sel = $('#f3'), yearSel = $('#y3'), y = yearSel.value;
  $('#faltan-n').textContent = left.length ? ` (${left.length})` : '';
  const years = [...new Set(all.map((r) => r.d.slice(0, 4)))];
  yearSel.innerHTML = `<option value="">Todos los años</option>${years.map((v) => `<option value="${v}">${v} (${left.filter((r) => r.d.startsWith(v)).length})</option>`).join('')}`;
  yearSel.value = years.includes(y) ? y : '';
  const find = finder(), own = people(), ids = new Set(own.map((c) => c.id));
  const namesOf = (x) => (DEC.solo[x.row] ? [] : rowList(x) || x.ids.map((id) => DATA.companions.find((c) => c.id === id)?.name)).map((n) => n && find(n)).filter((c) => c && ids.has(c.id)).map((c) => c.name);
  const who = (x) => ({ names: namesOf(x), solo: !!DEC.solo[x.row] || (!rowList(x)?.length && isSolo(x.text)) });
  shown = all.filter((r) => (!yearSel.value || r.d.startsWith(yearSel.value)) && (!sel.value || (sel.value === 'done' ? closed(r) : !closed(r) || visit.has(r.row))));
  $('#t-miss').innerHTML = shown.map((r, i) => {
    const names = rowList(r) || [], half = more(r), solo = !!DEC.solo[r.row], ctx = around(r, DATA.rows), prev = shown[i - 1];
    const tips = solo ? [] : suggest(r, DATA.rows, own, namesOf).filter((n) => !names.includes(n));
    return `<li data-row="${r.row}"${half ? ' class="half"' : closed(r) ? ' class="done"' : ''}>
      <div class="ms-head"><b>${esc(fullName(r))}</b><span class="muted">${fmtDate(r.d)}${r.kp ? ` · ${r.kp.toLocaleString('es-ES')} km` : ''} · fila ${r.row}</span></div>
      ${linksHtml(r)}
      ${r.text ? `<p class="orig">En la hoja: «${esc(r.text)}»</p>` : ''}
      <ul class="ms-ctx">${ctx.loose ? '<li><b>Salida suelta</b> <span class="muted">sin nada en los 3 días de antes ni de después</span></li>' : ''}${dayHtml('Mismo día', ctx.same, who)}${dayHtml('Antes', ctx.prev, who)}${dayHtml('Después', ctx.next, who)}</ul>
      ${solo ? '<p class="ms-solo">✓ En solitario <button type="button" data-undo>Deshacer</button></p>' : `<div class="ms-edit">
        ${names.length ? '' : '<button type="button" class="ms-main" data-solo>En solitario</button>'}${chipsHtml(names, find)}
        ${names.length ? `${moreBox(half)}${DEC.rows[r.row] ? '<button type="button" data-undo>Deshacer</button>' : ''}` : prev && answered(prev) ? '<button type="button" data-same>Igual que el de arriba</button>' : ''}</div>
        ${tips.length ? `<div class="ms-tips"><span class="muted">¿Iba…?</span> ${tips.map((n) => `<button type="button" data-tip="${esc(n)}">+ ${esc(n)}</button>`).join('')}</div>` : ''}`}
    </li>`;
  }).join('') || `<li class="muted">${sel.value === 'done' ? 'Todavía no hay ninguno contestado del todo.' : 'No falta ninguno. 🎉'}</li>`;
}
const setSolo = (n) => { DEC.solo[n] = true; DEC.refs[n] = refOf(n); delete DEC.rows[n]; delete DEC.more[refOf(n)]; visit.add(Number(n)); save(); renderRowsKeep(); };
const setNames = (li, names) => { if (!names.length && !DATA.rows.find((r) => r.row === Number(li.dataset.row))?.list) { undoRow(li.dataset.row); return; } visit.add(Number(li.dataset.row)); commitRow(li, names); };

function unknownNames() {
  const find = finder(), m = new Map();
  for (const r of DATA.rows) for (const n of (rowList(r) || r.unknown || [])) if (!find(n)) m.set(n, (m.get(n) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
function renderUnknown() {
  const list = unknownNames(), others = active();
  $('#t-unk').innerHTML = list.length ? `<tr><th>Nombre</th><th class="n">Veces</th><th></th></tr>${list.map(([n, k]) => `<tr data-n="${esc(n)}"><td>${esc(n)}</td><td class="n">${k}</td>
    <td><button type="button" data-new>+ Compañero nuevo</button> <select data-var><option value="">Es variante de…</option>${others.map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join('')}</select></td></tr>`).join('')}` : '<tr><td class="muted">Ninguno.</td></tr>';
}

// ------------------------------------------------------------------ desplegable de «+ añadir»
// Propio, porque el del navegador distingue los acentos («angel» no encontraba a «Ángel») y no mira las variantes.
const pick = document.createElement('ul');
pick.id = 'pick'; pick.setAttribute('role', 'listbox'); pick.setAttribute('aria-label', 'Compañeros'); pick.hidden = true; document.body.append(pick);
let pickFor = null, pickAt = 0;
function closePick() { pick.hidden = true; if (pickFor) { pickFor.setAttribute('aria-expanded', 'false'); pickFor.removeAttribute('aria-activedescendant'); } pickFor = null; }
function placePick() {
  if (!pickFor?.isConnected) { closePick(); return; }
  const r = pickFor.getBoundingClientRect(), vv = window.visualViewport, top = vv?.offsetTop || 0, bottom = top + (vv?.height || innerHeight);
  const below = bottom - r.bottom - 8, above = r.top - top - 8, up = below < 180 && above > below, w = Math.min(300, innerWidth - 16);
  Object.assign(pick.style, { width: `${w}px`, left: `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`, maxHeight: `${Math.min(280, Math.max(up ? above : below, 100))}px`, top: up ? '' : `${r.bottom + 2}px`, bottom: up ? `${innerHeight - r.top + 2}px` : '' });
}
function mark(i) {
  const all = $$('li', pick); if (!all.length) return;
  pickAt = (i + all.length) % all.length;
  all.forEach((li, k) => li.setAttribute('aria-selected', String(k === pickAt)));
  all[pickAt].scrollIntoView({ block: 'nearest' }); pickFor.setAttribute('aria-activedescendant', all[pickAt].id);
}
function openPick(input) {
  const q = input.value.trim(), found = searchPeople(active(), q, rowNames(input.closest('[data-row]'))), exact = q && finder()(q);
  if (!q && !found.length) { closePick(); return; }
  pickFor = input;
  pick.innerHTML = found.map((x) => `<li role="option" data-v="${esc(x.name)}">${esc(x.name)}${x.via ? ` <small>${esc(x.via)}</small>` : ''}</li>`).join('') + (q && !exact ? `<li role="option" class="new" data-v="${esc(q)}">Añadir «${esc(q)}» como nombre nuevo</li>` : '');
  if (!pick.children.length) { closePick(); return; }
  $$('li', pick).forEach((li, i) => { li.id = `pick-${i}`; });
  pick.hidden = false; input.setAttribute('aria-expanded', 'true'); placePick(); pick.scrollTop = 0; mark(0);
}
function choose(v) { const input = pickFor; closePick(); input.value = v; input.dispatchEvent(new CustomEvent('elegido', { bubbles: true })); }
document.addEventListener('input', (e) => { if (e.target.matches?.('[data-add]')) openPick(e.target); });
document.addEventListener('click', (e) => { if (e.target.matches?.('[data-add]')) { if (pick.hidden) openPick(e.target); } else if (!pick.contains(e.target)) closePick(); });
document.addEventListener('focusout', (e) => { if (e.target === pickFor) closePick(); });
document.addEventListener('keydown', (e) => {
  if (!e.target.matches?.('[data-add]')) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (pick.hidden) openPick(e.target); else mark(pickAt + (e.key === 'ArrowDown' ? 1 : -1)); }
  else if (e.key === 'Enter' && !pick.hidden) { e.preventDefault(); choose($$('li', pick)[pickAt].dataset.v); }
  else if (e.key === 'Escape') closePick();
});
pick.addEventListener('mousedown', (e) => e.preventDefault()); // el campo no pierde el foco al elegir
pick.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) choose(li.dataset.v); });
addEventListener('scroll', () => { if (!pick.hidden) placePick(); }, { passive: true, capture: true });
window.visualViewport?.addEventListener('resize', () => { if (!pick.hidden) placePick(); });

// ------------------------------------------------------------------ eventos
const setComp = (id, patch) => { DEC.comp[id] = { ...(DEC.comp[id] || {}), ...patch }; save(); };
$('#t-comp').addEventListener('change', (e) => {
  const tr = e.target.closest('tr[data-id]'); if (!tr) return;
  const id = tr.dataset.id, f = e.target.dataset.f;
  if (e.target.matches('[data-merge]') && e.target.value) {
    const into = active().find((x) => x.id === e.target.value);
    if (confirm(`¿Fusionar «${tr.querySelector('[data-f=name]').value}» con «${into.name}»? Sus descensos pasarán a ${into.name}.`)) { setComp(id, { mergeInto: into.id }); renderAll(); } else e.target.value = '';
    return;
  }
  if (f === 'variants') setComp(id, { variants: e.target.value.split(';').map((x) => x.trim()).filter(Boolean) });
  else if (f === 'name') setComp(id, { name: e.target.value.trim() });
  else if (f) setComp(id, { [f]: e.target.checked });
  tr.classList.add('changed'); renderAllLight();
});
$('#t-comp').addEventListener('click', (e) => {
  if (e.target.closest('.cp-photo')) { keepFilters(); return; }
  const tr = e.target.closest('tr[data-id]'); if (!tr) return;

  if (e.target.closest('[data-del]') && confirm('¿Quitar de la lista? Úsalo para cosas que no son personas (p. ej. «Compañía»).')) { setComp(tr.dataset.id, { deleted: true }); renderAll(); }
});
function renderAllLight() { const y = scrollY; renderAll(); scrollTo(0, y); }

function rowNames(tr) { return $$('.chip', tr).map((c) => c.dataset.n); }
const refOf = (row) => { const r = DATA.rows.find((x) => x.row === Number(row)); return r && `${r.r} · ${r.s} · ${r.d || 'sin fecha'}`; };
function commitRow(tr, names) { const n = tr.dataset.row; DEC.rows[n] = [...new Set(names)]; DEC.refs[n] = refOf(n); delete DEC.solo[n]; save(); renderRowsKeep(); }
function renderRowsKeep() { const y = scrollY; renderRows(); renderMissing(); renderUnknown(); scrollTo(0, y); }
$('#t-rows').addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-row]'); if (!tr) return;
  if (e.target.closest('[data-rm]')) { const n = e.target.closest('.chip').dataset.n; commitRow(tr, rowNames(tr).filter((x) => x !== n)); }
  if (e.target.closest('[data-ok]')) commitRow(tr, rowNames(tr));
  if (e.target.closest('[data-undo]')) { undoRow(tr.dataset.row); }
});
$('#t-rows').addEventListener('elegido', (e) => {
  const tr = e.target.closest('tr[data-row]'); if (!tr || !e.target.matches('[data-add]') || !e.target.value.trim()) return;
  const c = finder()(e.target.value);
  commitRow(tr, [...rowNames(tr), c ? c.name : e.target.value.trim()]);
});
$('#t-miss').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-row]'), b = e.target.closest('button'); if (!li || !b) return;
  const n = li.dataset.row;
  if (b.matches('[data-solo]')) setSolo(n);
  else if (b.matches('[data-undo]')) undoRow(n);
  else if (b.matches('[data-tip]')) setNames(li, [...rowNames(li), b.dataset.tip]);
  else if (b.matches('[data-rm]')) { const x = b.closest('.chip').dataset.n; setNames(li, rowNames(li).filter((v) => v !== x)); }
  else if (b.matches('[data-same]')) { const p = shown[shown.findIndex((r) => r.row === Number(n)) - 1]; if (DEC.solo[p.row]) setSolo(n); else setNames(li, [...rowList(p)]); }
  // Al repintar se pierde el foco: vuelve al mismo descenso, para seguir con el teclado.
  $(`#t-miss li[data-row="${n}"] ${DEC.rows[n] ? '[data-add]' : 'button'}`)?.focus({ preventScroll: true });
});
for (const box of ['#t-miss', '#t-rows']) $(box).addEventListener('change', (e) => {
  if (!e.target.matches('[data-more]')) return;
  const n = e.target.closest('[data-row]').dataset.row, ref = refOf(n);
  if (e.target.checked) DEC.more[ref] = true; else delete DEC.more[ref];
  visit.add(Number(n)); save(); renderRowsKeep(); $(`${box} [data-row="${n}"] [data-more]`)?.focus({ preventScroll: true });
});
$('#t-miss').addEventListener('elegido', (e) => {
  const li = e.target.closest('li[data-row]'); if (!li || !e.target.matches('[data-add]') || !e.target.value.trim()) return;
  const c = finder()(e.target.value);
  setNames(li, [...rowNames(li), c ? c.name : e.target.value.trim()]);
  $(`#t-miss li[data-row="${li.dataset.row}"] [data-add]`)?.focus({ preventScroll: true });
});
$('#t-unk').addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-n]'); if (!tr || !e.target.closest('[data-new]')) return;
  const n = tr.dataset.n; let id = slugify(n), k = 2;
  while (companions().some((c) => c.id === id)) id = `${slugify(n)}-${k++}`;
  setComp(id, { new: true, name: n, variants: [], publish: false, socio: false }); renderAll();
});
$('#t-unk').addEventListener('change', (e) => {
  const tr = e.target.closest('tr[data-n]'); if (!tr || !e.target.matches('[data-var]') || !e.target.value) return;
  const c = active().find((x) => x.id === e.target.value);
  setComp(c.id, { variants: [...new Set([...(c.variants || []), tr.dataset.n])] }); renderAll();
});
$$('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  $$('[data-tab]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  $$('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
}));
$('#q1').addEventListener('input', renderComp);
for (const id of ['f-publication','f-avatar','f-data','f-socio','only-notes']) $(`#${id}`).addEventListener('change', renderComp);
$('#f-reset').addEventListener('click', () => { $('#q1').value=''; $('#f-publication').value='unpublished'; for(const id of ['f-avatar','f-data','f-socio']) $(`#${id}`).value='all'; $('#only-notes').checked=false; renderComp(); });
$('#f3').addEventListener('change', () => { visit.clear(); renderMissing(); }); $('#y3').addEventListener('change', renderMissing);
$('#q2').addEventListener('input', renderRows); $('#f2').addEventListener('change', renderRows);

// ------------------------------------------------------------------ avatar desde los álbumes de sus descensos
let avFor = null;
function openAvatar(id) {
  avFor = id;
  const c = companions().find((x) => x.id === id);
  const target = new Set([id, ...companions().filter((x) => x.mergeInto === id).map((x) => x.id)]);
  const find = finder();
  const albums = new Map();
  for (const r of DATA.rows) {
    const names = rowList(r);
    const has = names ? names.some((n) => target.has(find(n)?.id)) : r.ids.some((x) => target.has(x));
    if (has) for (const a of r.albums || []) if (!albums.has(a)) albums.set(a, `${r.r} · ${r.s}${r.d ? ` · ${fmtDate(r.d)}` : ''}`);
  }
  $('#av-title').textContent = `Avatar de ${c.name}`;
  $('#av-album').innerHTML = albums.size ? [...albums].map(([u, t]) => `<option value="${esc(u)}"${u === c.album ? ' selected' : ''}>${esc(t)}</option>`).join('') : '<option value="">(sus descensos no tienen álbum de Google Fotos)</option>';
  $('#av-grid').innerHTML = ''; $('#av-msg').textContent = albums.size ? `${albums.size} álbumes de rutas con ${c.name}. Elige uno y toca una foto.` : '';
  $('#av-url').value = c.avatar || '';
  $('#dlg-av').showModal();
}
$('#av-load').addEventListener('click', async () => {
  const u = $('#av-album').value; if (!u) return;
  $('#av-msg').textContent = 'Cargando el álbum…'; $('#av-grid').innerHTML = '';
  const j = await fetch(`/api/album?todas=1&u=${encodeURIComponent(u)}`).then((r) => r.json()).catch(() => ({ error: 'sin conexión' }));
  if (j.error) { $('#av-msg').textContent = `No se pudo abrir: ${j.error}`; return; }
  const photos = (j.photos || []).filter((p) => !p.v);
  $('#av-msg').textContent = `${photos.length} fotos de «${j.title || 'álbum'}». Toca la que quieras (se recorta en círculo).`;
  $('#av-grid').innerHTML = photos.map((p) => `<button type="button" data-u="${esc(p.u)}"><img loading="lazy" src="${esc(p.u)}=w220-h220-p" alt="" referrerpolicy="no-referrer"></button>`).join('');
});
$('#av-grid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-u]'); if (!b) return;
  setComp(avFor, { avatar: b.dataset.u, album: $('#av-album').value || null }); $('#dlg-av').close(); renderAll();
});
$('#av-set').addEventListener('click', () => { const u = $('#av-url').value.trim(); if (!/^https:\/\//.test(u)) return; setComp(avFor, { avatar: u }); $('#dlg-av').close(); renderAll(); });
$('#av-none').addEventListener('click', () => { setComp(avFor, { avatar: '', album: '' }); $('#dlg-av').close(); renderAll(); });

// ------------------------------------------------------------------ instrucciones para la IA
function nChanges() { return Object.keys(DEC.comp).length + Object.keys(DEC.rows).length + Object.keys(DEC.solo).length + toSheet().length; }
function updateBar() { const n = nChanges(); $('#nchg').textContent = n ? `${n} cambios pendientes de pasar a la hoja` : 'Sin cambios'; }
function instructions() {
  const L = [];
  L.push('Aplica estos cambios en la hoja «Mapa Rutas Packrafting.cat» (1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E) y luego lanza la sincronización.');
  L.push('Reglas: pestaña «Compañeros» (A id · B Nombre · C Variantes separadas por «; » · D Tramos · E Socio s/n · F Publicar s/n · G Avatar · H Álbum avatar · I Notas privadas). En «Rutas», la columna «Compañeros lista» lleva los nombres (columna B de «Compañeros») separados por «, ». No toques la columna de texto libre «Compañeros», salvo en el apartado «En solitario». Busca cada compañero por su id (columna A), no por el número de fila. En «Rutas», comprueba antes de escribir que la fila es el descenso indicado; si no lo es, búscalo por río, tramo y fecha.', '');
  const all = companions();
  const byId = (id) => all.find((x) => x.id === id);
  const comp = Object.entries(DEC.comp);
  const news = comp.filter(([, c]) => c.new && !c.deleted && !c.mergeInto);
  const edits = comp.filter(([, c]) => !c.new && !c.mergeInto && !c.deleted);
  const merges = comp.filter(([, c]) => c.mergeInto);
  const dels = comp.filter(([, c]) => c.deleted && !c.new);
  if (news.length) { L.push('## Compañeros nuevos (añadir filas al final de «Compañeros»)'); for (const [id, c] of news) L.push(`- id ${id} · Nombre «${c.name}» · Variantes «${(c.variants || []).join('; ')}» · Socio ${c.socio ? 's' : ''} · Publicar ${c.publish ? 's' : 'n'}${c.avatar ? ` · Avatar ${c.avatar}` : ''}`); L.push(''); }
  // Publicadas al ponerles avatar: la web ya las enseña; esto solo pone la hoja al día.
  const here = DATA.companions.filter((o) => o.panel && DEC.comp[o.id]?.publish !== false);
  if (here.length) { L.push('## Ya publicadas desde el panel (poner Publicar = s en «Compañeros»)'); for (const o of here) L.push(`- ${o.id}`); L.push(''); }
  if (edits.length) {
    L.push('## Cambios en compañeros existentes («Compañeros», fila con ese id)');
    for (const [id, c] of edits) {
      const o = DATA.companions.find((x) => x.id === id) || {};
      const parts = [];
      if (c.name != null && c.name !== o.name) parts.push(`Nombre → «${c.name}» (y cambia «${o.name}» por «${c.name}» en «Compañeros lista» de Rutas)`);
      if (c.variants) parts.push(`Variantes → «${c.variants.join('; ')}»`);
      if (c.socio != null && c.socio !== o.socio) parts.push(`Socio → ${c.socio ? 's' : '(vacío)'}`);
      if (c.publish != null && c.publish !== o.publish) parts.push(`Publicar → ${c.publish ? 's' : 'n'}`);
      if (c.avatar != null && c.avatar !== (o.avatar || '')) parts.push(c.avatar ? `Avatar → ${c.avatar}${c.album ? ` · Álbum avatar → ${c.album}` : ''}` : 'Avatar y Álbum avatar → vacíos');
      if (c.reviewed) parts.push('Notas privadas → vaciar (revisado)');
      if (parts.length) L.push(`- ${id}: ${parts.join(' · ')}`);
    }
    L.push('');
  }
  if (merges.length) {
    L.push('## Fusiones (borrar la fila del primero en «Compañeros», añadir su nombre y variantes a las Variantes del segundo y cambiarlo en «Compañeros lista» de Rutas)');
    for (const [id, c] of merges) { const a = DATA.companions.find((x) => x.id === id) || c; const b = byId(c.mergeInto); L.push(`- «${a.name}» (${id}) → «${b?.name}» (${c.mergeInto})`); }
    L.push('');
  }
  if (dels.length) { L.push('## Quitar de «Compañeros» (no son personas; quítalos también de «Compañeros lista»)'); for (const [id] of dels) L.push(`- ${id} («${DATA.companions.find((x) => x.id === id)?.name}»)`); L.push(''); }
  const rows = Object.entries(DEC.rows);
  if (rows.length) {
    L.push('## «Compañeros lista» por fila de «Rutas» (escribir el valor tal cual; vacío = celda vacía)');
    const find = finder();
    for (const [row, names] of rows.sort((a, b) => a[0] - b[0])) L.push(`- fila ${row}${DEC.refs[row] ? ` (${DEC.refs[row]})` : ''}: ${names.map((n) => find(n)?.name || n).join(', ')}`);
    L.push('');
  }
  const solo = Object.keys(DEC.solo);
  if (solo.length) {
    L.push('## En solitario (escribir el valor en la columna de texto libre «Compañeros» de «Rutas» y dejar vacía «Compañeros lista»)');
    for (const row of solo.sort((a, b) => a - b)) L.push(`- fila ${row} (${DEC.refs[row]}): ${soloText(DATA.rows.find((r) => r.row === Number(row))?.text)}`);
    L.push('');
  }
  const albums = toSheet();
  if (albums.length) {
    L.push('## Álbum del día («Rutas», columnas «photosUrl» y «photos2Url» de la fila del descenso; no toques las demás filas del tramo)');
    for (const { row, url } of albums) { const x = sheetAlbums(row, url, DATA.rows); L.push(`- fila ${row.row} (${refOf(row.row)}): photosUrl → ${x.first} · photos2Url → ${x.second || '(vacío)'}${x.lost.length ? ` · ojo, no está en ninguna otra fila: ${x.lost.join(' , ')} (pregunta antes de quitarlo)` : ''}`); }
  }
  return L.join('\n');
}
$('#ia').addEventListener('click', () => { $('#ia-text').value = instructions(); $('#dlg-ia').showModal(); });
$('#ia-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#ia-text').value); $('#ia-copy').textContent = 'Copiado ✓'; } catch { $('#ia-text').select(); } });
$('#clear').addEventListener('click', () => { if (confirm('¿Vaciar las decisiones? Hazlo solo cuando ya estén en la hoja.')) { DEC = { ...EMPTY(), more: DEC.more }; save(); renderAll(); } });

window.addEventListener('focus', async () => { if (!me.user || !DATA.companions.length) return; try { const r = await api('/api/companions/photos'); if (r.ok) { PHOTOS=await r.json(); if (!document.activeElement?.matches('input,select,textarea')) renderComp(); } } catch {} });
gate('companeros', load);

