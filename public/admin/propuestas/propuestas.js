// Validación de rutas aportadas por colaboradores: revisar y editar la ficha, aprobar o descartar y
// pasar la fila a la hoja de rutas (instrucciones para Claude o fila para pegar).
import { mountFicha, LABELS, sectionToFields, diffFields, FIELD_HEADERS, sheetValue, otherRanges } from '/js/ficha-editable.js?v=16';
import { thin } from '/js/gpx-stats.js?v=2';
import { sourceList } from '/js/puntos-fuentes.js?v=4';
import { existingHtml, newHtml, rmOf } from '/js/ruta-asistente.js?v=12';
import { riverMapUrl } from '/js/rivermap-enlace.js';
import { ownRange, rangeText, touchesRange } from '/js/rango.js?v=1';
import { findInSheet, markQuestion } from '/js/propuesta-en-hoja.js?v=3';
import { ORIGIN, alertsOf, isLoop, originOf, originView, shown } from '/js/origen-campos.js?v=2';
import { initials, photoOf } from '/js/cabecera-modelo.js';
import { WAIT, askRefs, inviteHome, mountAsk } from './preguntas.js?v=3';
import { api as request, can, gate } from '/admin/session.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SHEET_ID = '1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E';
const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
const SYNC_WORKFLOW = 'https://github.com/packrafting-cat/river-guide/actions/workflows/sync-data.yml';
const api = (p, opts = {}) => request(`/api/propuestas${p}`, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
// El GPX de una propuesta sin aprobar solo se sirve al equipo.
const getGpx = (file) => request(`/api/gpx/${file}`);
$('#detail').addEventListener('click', async (e) => {
  const a = e.target.closest('[data-dl]');
  if (!a) return;
  e.preventDefault();
  const r = await getGpx(a.dataset.dl).catch(() => null);
  if (!r?.ok) { msg('No se ha podido descargar el archivo.', true); return; }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await r.blob()); link.download = `river-guide-${a.dataset.dl}`;
  link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 60e3);
});
const ST = { pending: 'Pendiente', approved: 'Aprobada', rejected: 'Descartada', imported: 'En la hoja' };
let refs = {}; // propuestas con preguntas: 'sent' o 'answered'
/** Fotos públicas de los compañeros; quien no tiene sale con sus iniciales. */
const faces = Promise.all(['/data/companeros.json', '/api/companions/public-photos'].map((u) => fetch(u).then((x) => (x.ok ? x.json() : null)).catch(() => null)));
async function paintFaces(root) {
  const [roster, photos] = await faces;
  for (const el of root.querySelectorAll('[data-face]:not(:empty)')) {
    const url = el.dataset.face && photoOf(el.dataset.face, roster || [], photos || {});
    if (!url || el.querySelector('img')) continue;
    const i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.onload = () => el.replaceChildren(i); i.src = url;
  }
}
const faceHtml = (p) => `<span class="face" data-face="${esc(p.ficha || '')}" aria-hidden="true">${esc(initials(authorOf(p) || '?'))}</span>`;
/** Quién la envió: a quien se le ha asignado o, si no, el nombre que puso. */
const authorOf = (p) => p.by?.name || p.name || '';
let all = [], filter = 'pending', cur = null, ficha = null, base = null, sec = null;


async function load(selectId) {
  const r = await api('').catch(() => null);
  if (!r || !r.ok) { $('#list').innerHTML = '<p class="empty">No se han podido leer las propuestas. Recarga la página.</p>'; return; }
  all = (await r.json()).proposals;
  refs = await askRefs();
  renderList(); renderUse();
  const want = selectId || Number(location.hash.slice(1));
  if (!want || !all.some((p) => p.id === want)) return;
  await open(want);
  // En una columna la ficha queda debajo de la lista: al llegar con un enlace (#10), baja hasta ella.
  if (!selectId && matchMedia('(max-width: 900px)').matches) $('#detail').scrollIntoView();
}

/** Qué opciones de /proponer/ se usan (últimos 30 días). */
async function renderUse() {
  const box = $('#use');
  const d = box && await api('/uso').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!d) return;
  const n = (k) => d.use[k] || 0;
  box.textContent = `Últimos 30 días en /proponer/: ${n('abrir')} visitas · eligen GPX ${n('gpx')}, paso a paso ${n('guiado')}, con sus palabras ${n('texto')} (${n('audio')} audios), en blanco ${n('blanco')} · enviadas ${n('enviada-gpx')} con GPX y ${n('enviada-sin-gpx')} sin GPX`;
}

function renderList() {
  const counts = Object.fromEntries(Object.keys(ST).map((k) => [k, all.filter((p) => p.status === k).length]));
  $('#tabs').innerHTML = Object.entries(ST).map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}">${l} (${counts[k]})</button>`).join('') + `<button type="button" data-f="all" aria-pressed="${filter === 'all'}">Todas (${all.length})</button>`;
  const list = all.filter((p) => filter === 'all' || p.status === filter);
  $('#list').innerHTML = list.length ? list.map((p) => `<button type="button" class="li${cur?.id === p.id ? ' sel' : ''}" data-id="${p.id}">${faceHtml(p)}<b>${p.kind === 'edit' ? `✏️ Mejora: ${esc(p.sid)}` : esc([p.fields.river, p.fields.section].filter(Boolean).join(' · ') || `Propuesta ${p.id}`)}</b>
    <small>#${p.id} · ${p.kind === 'edit' ? `${Object.keys(p.fields).filter((k) => k !== 'story' && k !== 'flowSource').length} cambios` : `${esc(p.fields.country || '¿país?')}${p.gpx ? '' : ' · sin GPX'}`} · ${esc(authorOf(p) || 'anónimo')} · ${esc(p.created.slice(0, 10))}</small><span class="tag t-${p.status}">${ST[p.status]}</span>${p.ai ? '<span class="tag">✨ IA</span>' : ''}${refs[p.id] ? `<span class="tag ${WAIT[refs[p.id]][1]}">${WAIT[refs[p.id]][0]}</span>` : ''}</button>`).join('') : '<p class="empty">No hay propuestas aquí.</p>';
  paintFaces($('#list'));
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; renderList(); } });
$('#list').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) open(Number(b.dataset.id)); });

function msg(t, err = false) { const m = $('#msg'); if (!m) return; m.hidden = !t; m.textContent = t || ''; m.classList.toggle('err', err); }

// No damos por publicada una propuesta solo porque se haya aprobado. Se verifica la ficha real.
async function publishedRoute(p) {
  const matchText = (a, b) => slug(a || '') === slug(b || '');
  const candidate = p.kind === 'edit' ? p.sid : slug(`${p.fields.river || ''}-${p.fields.section || ''}`);
  const fetchSection = async id => id && /^[a-z0-9-]+$/.test(id) ? fetch(`/data/sections/${id}.json`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null) : null;
  let found = await fetchSection(candidate);
  const matches = s => s && s.verified && (p.kind === 'edit' ? s.id === p.sid : matchText(s.river, p.fields.river) && matchText(s.section, p.fields.section) && (!p.fields.country || matchText(s.country, p.fields.country)));
  if (!matches(found) && p.kind !== 'edit') {
    const index = await fetch('/data/index.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : []).catch(() => []);
    const candidates = index.filter(s => s.ok && matchText(s.r, p.fields.river) && matchText(s.s, p.fields.section) && (!p.fields.country || matchText(s.c, p.fields.country)));
    if (candidates.length === 1) found = await fetchSection(candidates[0].id);
  }
  if (!matches(found)) return null;
  const page = found.page;
  return typeof page === 'string' && /^\/rios\/[a-z0-9-]+\/[a-z0-9-]+\/$/.test(page) ? page : `/t/${encodeURIComponent(found.id)}/`;
}
async function renderPublicLink(p) {
  const box = $('#public-route');
  if (!box) return;
  const href = await publishedRoute(p).catch(() => null);
  if (cur?.id !== p.id || !box.isConnected) return;
  if (href) box.innerHTML = `<a class="route-open" href="${esc(href)}" target="_blank" rel="noopener noreferrer">↗ Abrir ficha completa de la ruta</a>`;
  else {
    box.innerHTML = `<div><small>La ficha pública todavía no está disponible. ${p.status === 'imported' ? 'Puedes lanzar la sincronización de la guía.' : 'Primero incorpora la ruta a la hoja «Rutas»; sincronizar por sí solo no añade una propuesta.'}</small>
      <div class="sync-actions"><button type="button" class="sync-force" data-sync>⟳ Forzar sincronización</button>
      <button type="button" data-check>Comprobar publicación</button>
      <a href="${SYNC_WORKFLOW}" target="_blank" rel="noopener noreferrer">GitHub Actions (manual) ↗</a></div>
      <small data-sync-msg role="status"></small></div>`;
    const btn = box.querySelector('[data-sync]'), feedback = box.querySelector('[data-sync-msg]');
    box.querySelector('[data-check]').onclick = () => renderPublicLink(p);
    let configured = null;
    if (can('sincronizar')) api('/sync').then(r => r.ok ? r.json() : null).then(d => {
      if (!d || !box.isConnected) return;
      configured = d.configured;
      if (!configured) {
        btn.textContent = '⟳ Forzar sincronización en GitHub ↗';
        feedback.textContent = 'En GitHub Actions, pulsa «Run workflow», marca force y ejecútala en main.';
        box.querySelector('.sync-actions a').hidden = true;
      }
    }).catch(() => {});
    if (!can('sincronizar')) { btn.hidden = true; box.querySelector('.sync-actions a').hidden = true; feedback.textContent = 'La sincronización se hace sola cada hora; si corre prisa, la lanza un editor.'; }
    btn.onclick = async () => {
      if (configured === false) { window.open(SYNC_WORKFLOW, '_blank', 'noopener,noreferrer'); return; }
      btn.disabled = true; feedback.textContent = 'Solicitando sincronización…';
      try {
        const r = await api('/sync', { method: 'POST' });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.queued) feedback.textContent = 'Sincronización solicitada. Consulta GitHub Actions y, después del despliegue, pulsa «Comprobar publicación».';
        else if (d.code === 'not-configured') feedback.textContent = 'Para forzarla manualmente, abre GitHub Actions, pulsa «Run workflow», marca force y ejecútala en main. El botón directo necesita el secreto GITHUB_SYNC_TOKEN en Cloudflare.';
        else feedback.textContent = d.error || 'No se ha podido solicitar la sincronización. Usa GitHub Actions.';
      } catch { feedback.textContent = 'No se ha podido solicitar la sincronización. Usa GitHub Actions.'; }
      finally { btn.disabled = false; }
    };
  }
}
async function open(id) {
  const r = await api(`/${id}`);
  if (!r.ok) return;
  cur = await r.json();
  location.hash = String(id);
  renderList();
  const edit = cur.kind === 'edit';
  sec = edit ? await fetch(`/data/sections/${cur.sid}.json`, { cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).catch(() => null) : null;
  base = !edit ? {} : sec ? sectionToFields(sec) : { water: 'river', ...cur.orig }; // sin ficha: ya en la hoja, pero aún sin sincronizar
  let t = cur.gpx ? await getGpx(`${cur.gpx}.json`).then((x) => (x.ok ? x.json() : { pts: [] })).catch(() => ({ pts: [] })) : { pts: [] };
  if (edit && !t.pts?.length) {
    const tr = await fetch(`/data/tracks/${cur.sid}.json`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    t = { pts: tr?.coords ? tr.coords.map((c, i) => [c[0], c[1], tr.ele?.[i] ?? null]) : [] };
  }
  const s = cur.stats || {};
  $('#detail').innerHTML = `
    <p class="msg" id="msg" hidden></p>
    <div class="meta"><span><b>#${cur.id}</b> <span class="tag t-${cur.status}">${ST[cur.status]}</span></span>
      <span class="who">${faceHtml(cur)}<span>Autor: ${cur.ficha ? `<a href="/companeros/${encodeURIComponent(cur.ficha)}/" target="_blank" rel="noopener"><b data-author>${esc(authorOf(cur) || 'anónimo')}</b></a>` : `<b data-author>${esc(authorOf(cur) || 'anónimo')}</b>`}${cur.email ? ` · <a href="mailto:${esc(cur.email)}">${esc(cur.email)}</a>` : ''}</span></span>
      <span>Enviada: ${esc(new Date(cur.created).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }))}</span>
      ${!edit && isLoop(cur.fields, s) ? '<span class="tag loop">↻ Ruta circular</span>' : ''}
      ${cur.gpx ? `<span>GPX${edit ? ' nuevo' : ''}: <a href="#" data-dl="${cur.gpx}.gpx">descargar</a> · <a href="#" data-dl="${cur.gpx}.kml">KML</a> · ${s.points || t.pts?.length || 0} puntos${s.creator ? ` · ${esc(s.creator)}` : ''}</span>` : edit ? '' : '<span><b class="no-gpx">Sin GPX</b>: comprueba el embarque y el desembarque en el mapa. El trazado se dibujará por el cauce.</span>'}
      ${edit ? `<span>Mejora de <a href="${esc(sec?.page || `/?t=${cur.sid}`)}" target="_blank" rel="noopener"><b>${esc(sec ? `${sec.river} · ${sec.section}` : cur.sid)}</b> ↗</a>${sec?.source?.row ? ` · fila ${sec.source.row} de «Rutas»` : ''}</span>` : ''}
      ${cur.fields.pointsFrom ? `<span>Puntos tomados de: ${esc(cur.fields.pointsFrom)}</span>` : ''}
      ${reachHtml(cur)}
      ${cur.note ? `<span>Nota: ${esc(cur.note)}</span>` : ''}</div>
    ${['approved','imported'].includes(cur.status) ? '<div id="public-route" class="public-route"><small>Buscando la ficha pública…</small></div>' : ''}
    ${edit ? `<h3>Cambios propuestos</h3><div id="range"></div><div id="diff"></div>` : ''}
    ${edit ? '' : authorChanges(cur)}
    ${edit ? '' : '<div id="dup"></div><details class="org" id="org" open></details>'}
    <div id="ficha"></div>
    ${descentInfo(cur)}
    <div id="asks"></div>
    <div class="acts">
      <span class="grow" id="meter"></span>
      <label class="chk" title="Si está marcado, la fila lleva fecha y cuenta como descenso y km de Packrafting.cat (calendario y estadísticas)"><input type="checkbox" id="ours"> Cuenta como descenso nuestro</label>
      <a class="see" id="see" href="/admin/propuestas/vista/?id=${cur.id}" target="_blank">👁 Ver cómo quedaría ↗</a>
      <button type="button" id="save">💾 Guardar</button>
      <button type="button" class="ai" id="ai">✨ IA</button>
      <button type="button" class="ok" id="approve">✓ Aprobar</button>
      <button type="button" class="no" id="reject">✗ Descartar</button>
      <button type="button" id="copy">📋 Instrucciones para Claude</button>
      <button type="button" id="tsv">📋 Lista de valores</button>
      <button type="button" id="imported" title="Solo cambia la etiqueta de la propuesta: no escribe en la hoja">🏷 Marcar como ya añadida</button>
      ${cur.status !== 'pending' ? '<button type="button" id="reopen" title="El autor podrá volver a editarla">↩ Volver a pendiente</button>' : ''}
      <button type="button" id="del" title="Borra la propuesta y su GPX">🗑</button>
    </div>
    <div id="out"></div>`;
  const startFields = edit ? { ...base, ...cur.fields } : cur.fields;
  for (const [k, v] of Object.entries(startFields)) if (v === '(vacío)') delete startFields[k];
  ficha = mountFicha($('#ficha'), { fields: startFields, stats: cur.stats, track: thin(t.pts || []), admin: true, pick: !edit, onChange: () => { if (ficha) meter(); },
    ...(edit ? { ranges: otherRanges(sec), storyTitle: '📝 Comentario de quien propone la mejora', storyPh: '', changed: (k, f) => k in diffFields({ [k]: base[k] }, { [k]: f[k] }, [k]) } : {}) });
  if (edit) $('#ours').closest('label').style.display = 'none';
  meter();
  if (!edit) Promise.all([newHtml(cur.fields), existingHtml(cur.fields, { admin: true })]).then((h) => {
    const d = $('#dup');
    if (!d || cur?.id !== id) return;
    d.innerHTML = h.join('');
    d.querySelectorAll('[data-river]').forEach((b) => { b.onclick = () => ficha.set({ river: b.dataset.river, country: b.dataset.country }); });
  });
  mountAsk($('#asks'), { p: cur, ficha, say: msg, changed: async () => { refs = await askRefs(); renderList(); },
    assigned: (d) => { Object.assign(cur, d); Object.assign(all.find((p) => p.id === cur.id) || {}, d); $('[data-author]').textContent = authorOf(cur) || 'anónimo'; } });
  paintFaces($('#detail'));
  // Lo que haya sin guardar también se ve en la vista previa: se deja en este navegador y lo lee la pestaña nueva.
  $('#see').onclick = () => { try { localStorage.setItem(`rg-vista-${cur.id}`, JSON.stringify({ at: Date.now(), ours: $('#ours').checked, fields: ficha.get() })); } catch { /* se verá lo guardado */ } };
  if (['approved','imported'].includes(cur.status)) renderPublicLink(cur);
  $('#save').onclick = save;
  $('#ai').onclick = ai;
  $('#approve').onclick = async () => { const w = rangeWarning(); if (w && !confirm(`${w}\n\n¿Aprobar de todos modos?`)) return; if (await save()) { const done = await status('approved'); if (done) showInstructions(done); } };
  $('#reject').onclick = async () => { const note = prompt('Motivo (opcional, solo para ti):', ''); if (note !== null) status('rejected', note); };
  $('#imported').onclick = markImported;
  if ($('#reopen')) $('#reopen').onclick = () => status('pending');
  $('#copy').onclick = () => showInstructions();
  $('#tsv').onclick = () => copy(tsv(), 'Lista «columna → valor» copiada.');
  $('#del').onclick = async () => { if (confirm('¿Borrar la propuesta y su GPX? No se puede deshacer.')) { await api(`/${cur.id}`, { method: 'DELETE' }); cur = null; $('#detail').innerHTML = '<p class="empty">Borrada.</p>'; load(); } };
}

/** Estaba aprobada y su autor la ha cambiado: qué había y qué hay ahora. */
function authorChanges(p) {
  if (!Object.keys(p.orig || {}).length) return '';
  const d = diffFields(p.orig, p.fields, [...Object.keys(FIELD_HEADERS), 'water', 'logistics', 'story', 'date', 'descent']);
  const cell = (k, v) => (k === 'descent' && v ? 'Ver «Descenso de quien aporta el tramo»' : shown(k, v));
  return `<h3>Cambios del autor después de aprobarla</h3>${Object.keys(d).length ? diffTable(d, p.orig, 'Aprobado', cell) : '<p class="empty">Los datos son los mismos: ha cambiado el GPX.</p>'}`;
}
const diffTable = (d, before, title, cell = shown) => `<table class="pf-diff"><thead><tr><th>Apartado</th><th>${title}</th><th>Propuesto</th></tr></thead><tbody>${Object.keys(d).map((k) => `<tr><td>${esc(LABELS[k] || k)}</td><td class="old">${esc(cell(k, before[k]) || '—')}</td><td class="new">${esc(cell(k, d[k]) || '(vacío)')}</td></tr>`).join('')}</tbody></table>`;
/** El descenso de quien aporta el tramo (aparte de la ficha). */
function descentInfo(p) {
  let d = null;
  try { d = JSON.parse(p.fields.descent || 'null'); } catch { /* nada */ }
  if (!d) return '';
  const feel = { low: 'poca agua', ok: 'en su punto', high: 'mucha agua' }[d.feel];
  const rows = [['Fecha', dmy(p.fields.date) || 'sin indicar'], ['Compañeros', (d.companions || []).join(', ')], ['Caudal', d.flow ? `${d.flow.v} ${d.flow.on === 'h' ? 'm' : 'm³/s'}` : ''], ['Sensación', feel], ...[['Porteos', d.portage === 'no' ? 'no hubo' : d.portage ? String(d.portages || 'sí') : ''], ['Obstáculos', d.hazards], ['Duración', d.minutes ? `${Math.floor(d.minutes / 60)} h ${d.minutes % 60} min` : ''], ['Embarcación', (d.craft || []).join(', ')]], ['Notas', d.notes], ['Fotos y vídeos', d.albums]].filter(([, v]) => v);
  return `<section class="pf-block"><h3>🛶 Descenso de quien aporta el tramo</h3><p>${rows.map(([k, v]) => `<b>${k}:</b> ${esc(v)}`).join('<br>')}</p><p><small>Al pulsar «Marcar como ya añadida» pasa a /admin/comunidad/ para publicarlo, salvo que marques «Cuenta como descenso nuestro».</small></p></section>`;
}
/** Cómo se enterará de que se ha aprobado (_lib/propuesta-avisos.js). */
function reachHtml(p) {
  const x = p.reach;
  if (!x) return '';
  if (!x.bell && x.mail === 'no') return '<span class="reach">⚠️ No se le puede avisar: la envió sin cuenta, sin pedir avisos ni email.</span>';
  const mail = { yes: 'email al aprobarla', sent: 'email ya enviado', no: 'sin email (no lo pidió)' }[x.mail];
  return `<span class="reach">Le avisa: ${[x.bell && '🔔 campana', x.push ? `push en ${x.push} ${x.push === 1 ? 'dispositivo' : 'dispositivos'}` : 'sin push (no lo tiene activado)', mail].filter(Boolean).join(' · ')}</span>`;
}
/** Qué hay que mirar y de dónde sale cada dato (solo rutas nuevas). Lo que se cambia aquí pasa a ser del equipo. */
function renderOrigin() {
  const box = $('#org');
  if (!box || !ficha) return;
  const now = Object.fromEntries(Object.entries(ficha.get()).filter(([k]) => !k.startsWith('_')));
  const known = originView(cur), was = cur.fields, map = {}, same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
  for (const k of Object.keys(originOf(now))) map[k] = same(was[k], now[k]) ? known[k] || 'duda' : was[k] == null && k === 'loop' && cur.stats?.loop ? 'gpx' : was[k] == null && k === 'water' ? 'defecto' : 'equipo';
  // Latitud y longitud van juntas.
  const label = (k) => ({ startLat: 'punto de embarque', endLat: 'punto de desembarque', putIn: 'nombre del embarque', takeOut: 'nombre del desembarque' }[k] || LABELS[k] || (k === 'date' ? 'fecha' : k));
  const groups = Object.entries(ORIGIN).map(([id, [icon, what]]) => [icon, what, Object.keys(map).filter((k) => map[k] === id && !/Lon$/.test(k)).map(label)]).filter(([, , l]) => l.length);
  const alerts = alertsOf({ fields: now, stats: cur.stats, gpx: cur.gpx }), warn = alerts.filter((a) => a.level === 'warn').length;
  box.innerHTML = `<summary>Qué mirar y de dónde sale cada dato${warn ? ` <span class="tag t-pending">${warn} por revisar</span>` : ''}</summary>
    ${alerts.length ? `<ul class="org-al">${alerts.map((a) => `<li class="${a.level}"><span aria-hidden="true">${a.level === 'warn' ? '⚠️' : 'ℹ️'}</span> ${esc(a.text)}</li>`).join('')}</ul>` : ''}
    <dl>${groups.map(([icon, what, list]) => `<div><dt><span aria-hidden="true">${icon}</span> ${esc(what)}</dt><dd>${esc(list.join(', '))}</dd></div>`).join('')}</dl>
    ${cur.origin ? '' : '<p>Se envió antes de que la guía apuntara el origen: se deduce comparando con el GPX.</p>'}`;
  // El mismo icono, junto a cada apartado de la ficha.
  $('#ficha').querySelectorAll('.org-i').forEach((e) => e.remove());
  for (const el of $('#ficha').querySelectorAll('[data-f], [data-stars]')) {
    const o = ORIGIN[map[el.dataset.f || el.dataset.stars]];
    if (!o) continue;
    const host = el.closest('label:not(.pf-loop), .pf-fact, .pf-block, .pf-points > div'), i = document.createElement('span');
    i.className = 'org-i'; i.textContent = o[0]; i.title = o[1]; i.setAttribute('role', 'img'); i.setAttribute('aria-label', o[1]);
    const head = host?.querySelector(':scope > span, :scope > h3, :scope > b');
    if (head) { if (!head.querySelector('.org-i')) head.append(i); } else el.after(i);
  }
}
function renderDiff() {
  const el = $('#diff');
  if (!el) return;
  const d = diffFields(base, ficha.get());
  el.innerHTML = Object.keys(d).length ? diffTable(d, base, 'Ahora en la guía') : '<p class="empty">Sin diferencias con la ficha publicada.</p>';
}
/** Solo cabe un rango de Packrafting.cat por tramo: avisa si ya lo hay o si alguien más ha propuesto otro. */
function rangeWarning() {
  if (cur?.kind !== 'edit' || !touchesRange(diffFields(base, ficha.get()))) return '';
  const own = ownRange(sec?.flow), out = [];
  if (own) out.push(`Este tramo ya tiene un rango de Packrafting.cat (${rangeText(own)}). Si aplicas este en la hoja, lo sustituye.`);
  const others = all.filter((p) => p.id !== cur.id && p.sid === cur.sid && ['pending', 'approved'].includes(p.status) && touchesRange(p.fields));
  if (others.length) out.push(`Hay más propuestas de rango para este tramo: ${others.map((p) => `#${p.id} (${authorOf(p) || 'anónimo'})`).join(', ')}. Solo puede quedar uno.`);
  return out.join('\n');
}
function meter() {
  renderDiff();
  renderOrigin();
  const w = rangeWarning();
  if ($('#range')) $('#range').innerHTML = w ? `<p class="msg err">⚠️ ${esc(w).replace(/\n/g, '<br>')}</p>` : '';
  if (cur?.kind === 'edit') { const n = Object.keys(diffFields(base, ficha.get())).length + (cur.gpx ? 1 : 0); $('#meter').textContent = `${n} cambio${n === 1 ? '' : 's'} respecto a la ficha publicada`; return; }
  const c = ficha.completeness();
  const f = ficha.get();
  const missing = [...(f.startLat && f.endLat ? [] : ['puntos en el mapa']), ...c.missing.map((k) => LABELS[k])];
  $('#meter').textContent = missing.length ? `Falta: ${missing.join(', ')}` : '✓ Ficha completa';
}

async function save() {
  let fields = ficha.get();
  if (cur.kind === 'edit') {
    const d = diffFields(base, fields);
    // Para el servidor, un campo borrado se guarda como «(vacío)» para no confundirlo con «sin cambios».
    for (const k of Object.keys(d)) if (!d[k]) d[k] = '(vacío)';
    fields = { ...d, ...(fields.story ? { story: fields.story } : {}), ...(fields.flowSource ? { flowSource: fields.flowSource } : {}), ...(fields.privateNotes ? { privateNotes: fields.privateNotes } : {}) };
  }
  const r = await api(`/${cur.id}`, { method: 'PUT', body: JSON.stringify({ fields, replace: cur.kind === 'edit', updated: cur.updated }) });
  if (!r.ok) { msg(r.status === 409 ? (await r.json()).error : 'No se ha podido guardar.', true); return false; }
  const now = await api(`/${cur.id}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (now) { cur.fields = now.fields; cur.origin = now.origin; cur.updated = now.updated; renderOrigin(); }
  msg('✓ Guardado.');
  return true;
}
/** Marca la propuesta como añadida, avisando antes si el tramo no aparece en la hoja. No escribe en ella. */
async function markImported() {
  const b = $('#imported'), id = cur.id;
  b.disabled = true;
  let q;
  if (cur.kind === 'edit') q = 'Este botón NO escribe en la hoja: solo cambia la etiqueta de la propuesta.\n\n¿Ya están los cambios en la hoja?';
  else {
    const get = (url, opts) => fetch(url, { cache: 'no-store', ...opts }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [index, sheet] = await Promise.all([get('/data/index.json'), can('hoja') ? get('/api/hoja') : null]);
    if (cur?.id !== id) return;
    const rows = sheet?.data?.rows;
    const found = findInSheet(ficha.get(), index || [], rows || []);
    q = markQuestion(found, !!found || !!(index && rows));
  }
  b.disabled = false;
  if (confirm(q)) await status('imported');
}
/** Qué le ha llegado al autor. */
function toldText(n) {
  if (!n) return '';
  if (n.error) return ' No se ha podido avisar al autor.';
  const mail = { sent: 'Email enviado.', failed: 'El email ha fallado.', full: 'Sin email: hoy se ha llegado al tope de envíos.', address: 'Sin email: ya ha recibido varios hoy.' }[n.mail];
  return ` ${n.bell ? 'Aviso dejado en la campana del autor' : 'El autor no tiene cuenta ni avisos'}${n.sent ? ` y push en ${n.sent} dispositivo(s)` : n.failed || n.gone ? '; el push no ha llegado' : ''}.${mail ? ` ${mail}` : ''}`;
}
async function status(s, note) {
  const invite = s === 'imported' && !!$('#ask-home')?.checked;
  const r = await api(`/${cur.id}/status`, { method: 'POST', body: JSON.stringify({ status: s, note, updated: cur.updated, ...(s === 'imported' && cur.kind !== 'edit' ? { sid: rowValues().id, ours: $('#ours').checked } : {}) }) });
  if (!r.ok) { msg(r.status === 409 ? (await r.json()).error : 'No se ha podido cambiar el estado.', true); return; }
  const data = await r.json().catch(() => ({}));
  const id = cur.id, asked = invite ? await inviteHome(id) : null;
  await load(id);
  const n = data.notification;
  const said = `Estado: ${ST[s]}.${data.descent ? ' El descenso del autor queda por revisar en /admin/comunidad/.' : ''}${toldText(n)}${asked ? asked.error ? ` No se ha enviado la invitación: ${asked.error}` : ' Invitación a «Juega en casa» enviada.' : ''}`;
  msg(said);
  return said;
}
async function ai() {
  const b = $('#ai'); b.disabled = true; b.textContent = '✨ Pensando…';
  try {
    const f = ficha.get();
    const r = await api('/ai', { method: 'POST', body: JSON.stringify({ text: f.story || '', stats: cur.stats, fields: f }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { msg(d.error || 'La IA no ha respondido.', true); return; }
    const add = Object.fromEntries(Object.entries(d.fields || {}).filter(([k, v]) => v && !f[k] && k !== 'story'));
    ficha.set(add);
    msg(Object.keys(add).length ? `La IA ha rellenado: ${Object.keys(add).join(', ')}. Revisa y guarda.` : 'La IA no ha añadido nada nuevo.');
  } finally { b.disabled = false; b.textContent = '✨ IA'; }
}

// ---------- Paso a la hoja ----------
const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);
const dmy = (iso) => (/^\d{4}(-\d{2})?$/.test(iso || '') ? iso.split('-').reverse().join('/') : /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? `${+iso.slice(8)}/${+iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const starsTxt = (n) => '⭐'.repeat(Math.max(0, Math.min(5, Number(n) || 0)));

/** Enlace de una fuente de la propuesta (en la ficha publicada sale como botón de esa guía). */
const srcUrl = (f, host) => sourceList(f).find((x) => new URL(x.url).hostname.endsWith(host))?.url || '';

/** Valores por nombre de cabecera de la pestaña «Rutas». */
function rowValues() {
  const f = ficha.get();
  const ours = $('#ours').checked;
  const id = slug(`${f.river || ''}-${f.section || ''}`);
  const water = f.water || 'river';
  const desc = [f.description, f.logistics ? `Logística: ${f.logistics}` : ''].filter(Boolean).join('\n\n');
  const notes = [`Ruta aportada por ${authorOf(cur) || 'un colaborador'} desde /proponer/ (propuesta #${cur.id}, ${cur.created.slice(0, 10)}).`, f.pointsFrom ? `Embarque y desembarque tomados de ${f.pointsFrom}.` : '', !ours && f.date ? `Fecha del descenso: ${dmy(f.date)}.` : '', f.privateNotes || ''].filter(Boolean).join(' ');
  return {
    'Río': f.river, 'Tramo': f.section, 'Dia': ours && f.date?.length === 10 ? dmy(f.date) : '', 'País': f.country, 'Región 1': f.region, 'Región 2': f.area,
    'Cuenca Hidrográfica': f.basin, 'Inicio': f.putIn, 'Fin': f.takeOut, 'Ubicación': f.place || f.putIn, 'km': f.km, 'Duración': f.duration,
    'WW': starsTxt(f.ratingWW), 'Paisaje': starsTxt(f.ratingScenery), 'Rapidos, peligros o otros sitios de interés principal': f.highlights,
    'Transporte': f.transport, 'Tipo de río': f.riverType, 'Tipo de kayak': f.boatType, 'Suministro del río': f.supply, 'Dificultad': f.difficulty, 'river_class': f.difficulty, 'Caudal Min': f.flowMin, 'Caudal Ideal Min': f.flowGoodMin, 'Caudal Ideal Max': f.flowGoodMax, 'Caudal Max': f.flowMax, 'Medidor': f.gauge,
    'Persona': authorOf(cur), 'Notas': notes, 'Descripción': desc, 'New': '1', '#': ours ? '1' : '0', 'Km1': ours ? f.km : '0',
    'Club o contacto local o posibles guías': f.localContact, 'Alojamiento recomendado': f.lodging, 'Donde comer?': f.food, 'Actividades complementarias': f.activities,
    'Riu': water === 'river' ? 's' : 'n', 'Lake': water === 'lake' ? 's' : 'n', 'Mar': water === 'sea' ? 's' : 'n', 'Publish': 'n',
    'Latitud_inicio': f.startLat, 'Longitud_inicio': f.startLon, 'LatitudFin': f.endLat, 'LongitudFin': f.endLon, 'Map': f.startLat && f.startLon ? '1' : '',
    'wwGuideUrl': srcUrl(f, 'whitewater.guide'), 'eauxVivesUrl': srcUrl(f, 'eauxvives.org'), 'trailCodeUrl': srcUrl(f, 'thetrailcode.com'), 'wikilocUrl': f.wikilocUrl, 'photosUrl': f.photosUrl, 'videoUrl': f.videoUrl, 'Circular': f.loop === 's' || (f.loop === 'n' && cur.stats?.loop) ? f.loop : '', 'GPX': cur.gpx ? `${SITE}/api/gpx/${cur.gpx}.gpx` : '', 'KML': cur.gpx ? `${SITE}/api/gpx/${cur.gpx}.kml` : '',
    'Section': f.section, 'River': f.river, 'id': id,
  };
}

function editInstructions() {
  const d = diffFields(base, ficha.get());
  const lines = Object.entries(d).map(([k, v]) => {
    if (k === 'water') return `- «Riu» / «Lake» / «Mar»: ${v === 'lake' ? 'n / s / n' : v === 'sea' ? 'n / n / s' : 's / n / n'}`;
    // La web toma la descripción de «custom_excerpt» si tiene texto, y la dificultad de «river_class».
    const h = k === 'description' ? 'Descripción» (o «custom_excerpt», si esa celda tiene texto: la web usa esa primero' : k === 'difficulty' ? 'river_class» (y también «Dificultad»' : FIELD_HEADERS[k] || k;
    const nv = v === '(vacío)' ? '' : v;
    return `- «${h}»: «${String(sheetValue(k, base[k]) || '').replace(/\n/g, ' ⏎ ')}» → «${String(sheetValue(k, nv) || '(dejar vacía)').replace(/\n/g, ' ⏎ ')}»`;
  });
  if (touchesRange(d) && ownRange(sec?.flow)) lines.push('- Ojo: este rango sustituye al que ya había de Packrafting.cat.');
  if (cur.gpx) lines.push(`- «GPX»: ${SITE}/api/gpx/${cur.gpx}.gpx y «KML»: ${SITE}/api/gpx/${cur.gpx}.kml (GPX nuevo aportado)`);
  return [
    `Claude: aplica en la hoja de The River Guide la mejora aprobada #${cur.id} de la ficha «${sec ? `${sec.river} · ${sec.section}` : cur.sid}» (propuesta por ${authorOf(cur) || 'un colaborador'}).`,
    `Hoja: https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit — pestaña «Rutas», fila con id «${cur.sid}» (columna «id»)${sec?.source?.row ? `, ahora la fila ${sec.source.row}` : ''}.`,
    'Reglas:',
    '- Cambia solo estas celdas, buscando la columna por su cabecera exacta (fila 1). Antes de escribir, comprueba que el valor actual coincide con el de la izquierda; si no coincide, no lo cambies y dímelo.',
    '- No toques columnas con fórmulas ni ninguna otra celda. Las coordenadas son números con punto decimal. «⏎» es un salto de línea dentro de la celda.',
    '- Si faltan las columnas «Caudal Ideal Min» o «Caudal Ideal Max» y hay que escribirlas, créalas al final de la fila 1.',
    'Cambios:',
    ...lines,
    `Cuando esté, pulsa «Marcar como ya añadida» en ${SITE}/admin/propuestas/#${cur.id} y lanza la sincronización.`,
  ].join('\n');
}

function instructions() {
  if (cur.kind === 'edit') return editInstructions();
  const v = rowValues();
  const lines = Object.entries(v).filter(([, x]) => x !== '' && x != null).map(([k, x]) => `- «${k}»: ${String(x).replace(/\n/g, ' ⏎ ')}`);
  return [
    `Claude: añade a la hoja de The River Guide la ruta aprobada #${cur.id} (aportada por ${authorOf(cur) || 'un colaborador'} en /proponer/).`,
    `Hoja: https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit — pestaña «Rutas».`,
    'Reglas:',
    `- Si ya hay una fila con id «${v.id}» (columna «id»), complétala: escribe solo en las celdas vacías y dime qué no coincide. Si no existe, añade una fila nueva al final.`,
    '- Escribe cada valor en la columna con esa cabecera exacta (fila 1). No toques las columnas con fórmulas ni ninguna otra.',
    '- Las coordenadas son números con punto decimal. «⏎» es un salto de línea dentro de la celda.',
    v.Map ? '- Map = 1 porque está validada; Publish = n (no hay artículo en el blog).' : '- Deja Map vacío: la ruta no tiene embarque y no puede salir en el mapa todavía. Publish = n (no hay artículo en el blog).',
    ...(rmOf(cur.fields) ? [`- Completa un tramo importado de RiverMap (${riverMapUrl(rmOf(cur.fields))}). Cuando la fila esté en «Rutas», hay que marcarlo como «Es el mismo» en ${SITE}/admin/rivermap/ para que no salga dos veces.`] : []),
    ...(cur.gpx ? [] : ['- No hay GPX: deja vacías las columnas «GPX» y «KML».']),
    '- Si faltan las columnas «Caudal Ideal Min», «Caudal Ideal Max», «wwGuideUrl» o «trailCodeUrl» y traen valor, créalas al final de la fila 1.',
    'Valores:',
    ...lines,
    `Cuando esté, pulsa «Marcar como ya añadida» en ${SITE}/admin/propuestas/#${cur.id} y lanza la sincronización.`,
  ].join('\n');
}
function tsv() {
  // Orden de las columnas A…: solo las de la lista (el resto vacías). Útil si no se usa a Claude.
  return Object.entries(rowValues()).map(([k, v]) => `${k}\t${String(v ?? '').replace(/\s*\n\s*/g, ' ')}`).join('\n');
}
function showInstructions(before = '') {
  const t = instructions();
  $('#out').innerHTML = `<h3>Instrucciones para Claude</h3><textarea class="out" readonly>${esc(t)}</textarea>`;
  copy(t, 'Instrucciones copiadas: pégaselas a Claude para que añada la fila a la hoja.', before);
}
function copy(t, ok, before = '') { const say = (x) => msg(`${before} ${x}`.trim()); navigator.clipboard?.writeText(t).then(() => say(ok), () => say('Copia el texto de abajo a mano.')); }

gate('propuestas', () => load());
