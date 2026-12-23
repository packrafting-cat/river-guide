import { filterCompanions } from './filters.js';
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
let DEC = { comp: {}, rows: {} };
let PHOTOS = {};

// ------------------------------------------------------------------ carga
async function load() {
  const [d, k, p] = await Promise.all([
    api('/api/companions/data'), api('/api/companions/decisions'), api('/api/companions/photos'),
  ]);
  if (!d.ok) { $('#err').textContent = `No se pudieron leer los datos (${d.status}).`; return; }
  DATA = await d.json();
  if (p.ok) PHOTOS = await p.json();
  if (k.ok) { const j = await k.json(); DEC = { comp: j.comp || {}, rows: j.rows || {} }; }
  if (!DATA.companions.length) $('#err').textContent = 'Todavía no hay datos: aparecen después de la siguiente sincronización de la hoja.';
  else $('#err').textContent = `Datos de la sincronización del ${new Date(DATA.updated).toLocaleString('es-ES')}.`;
  $('#app').hidden = false; $('#bar').hidden = false;
  const kept = restoreFilters(); renderAll(); backTo(new URL(location.href).searchParams.get('c'), kept);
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
  $('#names').innerHTML = list.map((c) => `<option value="${esc(c.name)}">`).join('');
  const unk = unknownNames();
  $('#kpis').innerHTML = [
    [list.length, 'compañeros en la lista'], [list.filter((c) => c.publish).length, 'públicos (Publicar = s)'],
    [list.filter((c) => c.socio).length, 'socios'], [DATA.rows.length, 'descensos con compañeros'],
    [DATA.rows.filter((r) => r.review && !DEC.rows[r.row]).length, 'descensos para revisar'], [unk.length, 'nombres sin reconocer'],
  ].map(([n, t]) => `<div class="kpi"><b>${n}</b><small>${t}</small></div>`).join('');
  renderComp(); renderRows(); renderUnknown(); updateBar();
}

function renderComp() {
  const others = active();
  const list = filterCompanions(others, { query: $('#q1').value, publication: $('#f-publication').value, avatar: $('#f-avatar').value, data: $('#f-data').value, socio: $('#f-socio').value, notes: $('#only-notes').checked, decisions: DEC.comp });
  $('#comp-count').textContent = `${list.length} de ${others.length} compañeros`;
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
  return `<span class="chips">${names.map((n) => { const c = find(n); return `<span class="chip${!c ? ' unk' : c.publish ? ' pub' : ''}" data-n="${esc(c ? c.name : n)}">${esc(c ? c.name : n)}<button type="button" data-rm aria-label="Quitar">×</button></span>`; }).join('')}<input list="names" placeholder="+ añadir" data-add></span>`;
}
function renderRows() {
  const q = norm($('#q2').value), f = $('#f2').value;
  const find = finder();
  const list = DATA.rows.filter((r) => {
    if (q && !norm([r.r, r.s, r.text, r.list].join(' ')).includes(q)) return false;
    if (f === 'review') return r.review && !DEC.rows[r.row];
    if (f === 'nolist') return !r.list && !DEC.rows[r.row];
    if (f === 'unknown') return (rowList(r) || r.unknown || []).some((n) => !find(n)) || r.unknown?.length;
    return true;
  }).slice(0, 300);
  $('#t-rows').innerHTML = `<tr><th>Fila</th><th>Descenso</th><th>Texto original («Compañeros»)</th><th>Compañeros (lista)</th><th></th></tr>${list.map((r) => {
    const names = rowList(r) || [...r.ids.map((id) => DATA.companions.find((c) => c.id === id)?.name).filter(Boolean), ...r.unknown];
    return `<tr data-row="${r.row}"${DEC.rows[r.row] ? ' class="changed"' : ''}><td class="muted">${r.row}</td>
      <td>${r.page ? `<a href="${esc(r.page)}" target="_blank" rel="noopener">${esc(r.r)} · ${esc(r.s)}</a>` : `${esc(r.r)} · ${esc(r.s)}`}<br><span class="muted">${fmtDate(r.d)}</span></td>
      <td class="orig">${esc(r.text)}</td><td>${chipsHtml(names, find)}</td>
      <td>${DEC.rows[r.row] ? '<button type="button" data-undo>Deshacer</button>' : '<button type="button" data-ok title="Dar por buena la propuesta">✓ Bien</button>'}</td></tr>`;
  }).join('')}`;
}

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
function commitRow(tr, names) { DEC.rows[tr.dataset.row] = [...new Set(names)]; save(); renderRowsKeep(); }
function renderRowsKeep() { const y = scrollY; renderRows(); renderUnknown(); scrollTo(0, y); }
$('#t-rows').addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-row]'); if (!tr) return;
  if (e.target.closest('[data-rm]')) { const n = e.target.closest('.chip').dataset.n; commitRow(tr, rowNames(tr).filter((x) => x !== n)); }
  if (e.target.closest('[data-ok]')) commitRow(tr, rowNames(tr));
  if (e.target.closest('[data-undo]')) { delete DEC.rows[tr.dataset.row]; save(); renderRowsKeep(); }
});
$('#t-rows').addEventListener('change', (e) => {
  const tr = e.target.closest('tr[data-row]'); if (!tr || !e.target.matches('[data-add]') || !e.target.value.trim()) return;
  const c = finder()(e.target.value);
  commitRow(tr, [...rowNames(tr), c ? c.name : e.target.value.trim()]);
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
  const j = await fetch(`/api/album?u=${encodeURIComponent(u)}`).then((r) => r.json()).catch(() => ({ error: 'sin conexión' }));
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
function nChanges() { return Object.keys(DEC.comp).length + Object.keys(DEC.rows).length; }
function updateBar() { const n = nChanges(); $('#nchg').textContent = n ? `${n} cambios pendientes de pasar a la hoja` : 'Sin cambios'; }
function instructions() {
  const L = [];
  L.push('Aplica estos cambios en la hoja «Mapa Rutas Packrafting.cat» (1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E) y luego lanza la sincronización.');
  L.push('Reglas: pestaña «Compañeros» (A id · B Nombre · C Variantes separadas por «; » · D Tramos · E Socio s/n · F Publicar s/n · G Avatar · H Álbum avatar · I Notas privadas). En «Rutas», la columna «Compañeros lista» lleva los nombres (columna B de «Compañeros») separados por «, ». No toques la columna de texto libre «Compañeros». Busca cada compañero por su id (columna A), no por el número de fila.', '');
  const all = companions();
  const byId = (id) => all.find((x) => x.id === id);
  const comp = Object.entries(DEC.comp);
  const news = comp.filter(([, c]) => c.new && !c.deleted && !c.mergeInto);
  const edits = comp.filter(([, c]) => !c.new && !c.mergeInto && !c.deleted);
  const merges = comp.filter(([, c]) => c.mergeInto);
  const dels = comp.filter(([, c]) => c.deleted && !c.new);
  if (news.length) { L.push('## Compañeros nuevos (añadir filas al final de «Compañeros»)'); for (const [id, c] of news) L.push(`- id ${id} · Nombre «${c.name}» · Variantes «${(c.variants || []).join('; ')}» · Socio ${c.socio ? 's' : ''} · Publicar ${c.publish ? 's' : 'n'}${c.avatar ? ` · Avatar ${c.avatar}` : ''}`); L.push(''); }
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
    for (const [row, names] of rows.sort((a, b) => a[0] - b[0])) L.push(`- fila ${row}: ${names.map((n) => find(n)?.name || n).join(', ')}`);
  }
  return L.join('\n');
}
$('#ia').addEventListener('click', () => { $('#ia-text').value = instructions(); $('#dlg-ia').showModal(); });
$('#ia-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#ia-text').value); $('#ia-copy').textContent = 'Copiado ✓'; } catch { $('#ia-text').select(); } });
$('#clear').addEventListener('click', () => { if (confirm('¿Vaciar las decisiones? Hazlo solo cuando ya estén en la hoja.')) { DEC = { comp: {}, rows: {} }; save(); renderAll(); } });

window.addEventListener('focus', async () => { if (!me.user || !DATA.companions.length) return; try { const r = await api('/api/companions/photos'); if (r.ok) { PHOTOS=await r.json(); if (!document.activeElement?.matches('input,select,textarea')) renderComp(); } } catch {} });
gate('companeros', load);

