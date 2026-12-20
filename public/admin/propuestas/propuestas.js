// Validación de rutas aportadas por colaboradores: revisar y editar la ficha, aprobar o descartar y
// pasar la fila a la hoja de rutas (instrucciones para Claude o fila para pegar).
import { mountFicha, LABELS } from '/js/ficha-editable.js?v=2';
import { thin } from '/js/gpx-stats.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'rg-fotos-v2';
const SHEET_ID = '1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E';
const SITE = 'https://kayak-whitewater-river-guide.packrafting.cat';
let token = (() => { try { return JSON.parse(localStorage.getItem(KEY))?.token || ''; } catch { return ''; } })();
const saveToken = (t) => { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); s.token = t; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nada */ } };
const api = (p, opts = {}) => fetch(`/api/propuestas${p}`, { ...opts, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(opts.headers || {}) } });
const ST = { pending: 'Pendiente', approved: 'Aprobada', rejected: 'Descartada', imported: 'En la hoja' };
let all = [], filter = 'pending', cur = null, ficha = null;

function setConn(ok) { const b = $('#conn'); b.className = ok ? 'on' : 'off'; b.textContent = ok ? '● Conectado' : '○ Sin conectar'; }
$('#conn').addEventListener('click', () => {
  const t = prompt('Clave de administración (la variable ADMIN_TOKEN de Cloudflare):', token || '');
  if (t == null) return;
  token = t.trim(); saveToken(token); load();
});

async function load(selectId) {
  const r = await api('').catch(() => null);
  if (!r || !r.ok) { setConn(false); return; }
  setConn(true);
  all = (await r.json()).proposals;
  renderList();
  const want = selectId || Number(location.hash.slice(1));
  if (want && all.some((p) => p.id === want)) open(want);
}

function renderList() {
  const counts = Object.fromEntries(Object.keys(ST).map((k) => [k, all.filter((p) => p.status === k).length]));
  $('#tabs').innerHTML = Object.entries(ST).map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}">${l} (${counts[k]})</button>`).join('') + `<button type="button" data-f="all" aria-pressed="${filter === 'all'}">Todas (${all.length})</button>`;
  const list = all.filter((p) => filter === 'all' || p.status === filter);
  $('#list').innerHTML = list.length ? list.map((p) => `<button type="button" class="li${cur?.id === p.id ? ' sel' : ''}" data-id="${p.id}"><b>${esc([p.fields.river, p.fields.section].filter(Boolean).join(' · ') || `Propuesta ${p.id}`)}</b>
    <small>#${p.id} · ${esc(p.fields.country || '¿país?')} · ${esc(p.name || 'anónimo')} · ${esc(p.created.slice(0, 10))}</small><span class="tag t-${p.status}">${ST[p.status]}</span>${p.ai ? '<span class="tag">✨ IA</span>' : ''}</button>`).join('') : '<p class="empty">No hay propuestas aquí.</p>';
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { filter = b.dataset.f; renderList(); } });
$('#list').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) open(Number(b.dataset.id)); });

function msg(t, err = false) { const m = $('#msg'); if (!m) return; m.hidden = !t; m.textContent = t || ''; m.classList.toggle('err', err); }

async function open(id) {
  const r = await api(`/${id}`);
  if (!r.ok) return;
  cur = await r.json();
  location.hash = String(id);
  renderList();
  const t = await fetch(`/api/gpx/${cur.gpx}.json`).then((x) => (x.ok ? x.json() : { pts: [] })).catch(() => ({ pts: [] }));
  const s = cur.stats || {};
  $('#detail').innerHTML = `
    <p class="msg" id="msg" hidden></p>
    <div class="meta"><span><b>#${cur.id}</b> <span class="tag t-${cur.status}">${ST[cur.status]}</span></span>
      <span>Autor: <b>${esc(cur.name || 'anónimo')}</b>${cur.email ? ` · <a href="mailto:${esc(cur.email)}">${esc(cur.email)}</a>` : ''}</span>
      <span>Enviada: ${esc(cur.created.slice(0, 16).replace('T', ' '))}</span>
      <span>GPX: <a href="/api/gpx/${cur.gpx}.gpx">descargar</a> · <a href="/api/gpx/${cur.gpx}.kml">KML</a> · ${s.points || t.pts?.length || 0} puntos${s.creator ? ` · ${esc(s.creator)}` : ''}</span>
      ${cur.note ? `<span>Nota: ${esc(cur.note)}</span>` : ''}</div>
    <div id="ficha"></div>
    <div class="acts">
      <span class="grow" id="meter"></span>
      <label class="chk" title="Si está marcado, la fila lleva fecha y cuenta como descenso y km de Packrafting.cat (calendario y estadísticas)"><input type="checkbox" id="ours"> Cuenta como descenso nuestro</label>
      <button type="button" id="save">💾 Guardar</button>
      <button type="button" class="ai" id="ai">✨ IA</button>
      <button type="button" class="ok" id="approve">✓ Aprobar</button>
      <button type="button" class="no" id="reject">✗ Descartar</button>
      <button type="button" id="copy">📋 Instrucciones para Claude</button>
      <button type="button" id="tsv">📋 Lista de valores</button>
      <button type="button" id="imported">✔ En la hoja</button>
      <button type="button" id="del" title="Borra la propuesta y su GPX">🗑</button>
    </div>
    <div id="out"></div>`;
  ficha = mountFicha($('#ficha'), { fields: cur.fields, stats: cur.stats, track: thin(t.pts || []), admin: true, onChange: meter });
  meter();
  $('#save').onclick = save;
  $('#ai').onclick = ai;
  $('#approve').onclick = async () => { if (await save()) { await status('approved'); showInstructions(); } };
  $('#reject').onclick = async () => { const note = prompt('Motivo (opcional, solo para ti):', ''); if (note !== null) status('rejected', note); };
  $('#imported').onclick = () => status('imported');
  $('#copy').onclick = showInstructions;
  $('#tsv').onclick = () => copy(tsv(), 'Lista «columna → valor» copiada.');
  $('#del').onclick = async () => { if (confirm('¿Borrar la propuesta y su GPX? No se puede deshacer.')) { await api(`/${cur.id}`, { method: 'DELETE' }); cur = null; $('#detail').innerHTML = '<p class="empty">Borrada.</p>'; load(); } };
}

function meter() {
  const c = ficha.completeness();
  $('#meter').textContent = c.missing.length ? `Falta: ${c.missing.map((k) => LABELS[k]).join(', ')}` : '✓ Ficha completa';
}

async function save() {
  const r = await api(`/${cur.id}`, { method: 'PUT', body: JSON.stringify({ fields: ficha.get() }) });
  if (!r.ok) { msg('No se ha podido guardar.', true); return false; }
  msg('✓ Guardado.');
  return true;
}
async function status(s, note) {
  const r = await api(`/${cur.id}/status`, { method: 'POST', body: JSON.stringify({ status: s, note }) });
  if (!r.ok) { msg('No se ha podido cambiar el estado.', true); return; }
  const id = cur.id;
  await load(id);
  msg(`Estado: ${ST[s]}.`);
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
const dmy = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? `${+iso.slice(8)}/${+iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const starsTxt = (n) => '⭐'.repeat(Math.max(0, Math.min(5, Number(n) || 0)));

/** Valores por nombre de cabecera de la pestaña «Rutas». */
function rowValues() {
  const f = ficha.get();
  const ours = $('#ours').checked;
  const id = slug(`${f.river || ''}-${f.section || ''}`);
  const water = f.water || 'river';
  const desc = [f.description, f.logistics ? `Logística: ${f.logistics}` : ''].filter(Boolean).join('\n\n');
  const notes = [`Ruta aportada por ${cur.name || 'un colaborador'} desde /proponer/ (propuesta #${cur.id}, ${cur.created.slice(0, 10)}).`, !ours && f.date ? `Fecha del descenso: ${dmy(f.date)}.` : '', f.privateNotes || ''].filter(Boolean).join(' ');
  return {
    'Río': f.river, 'Tramo': f.section, 'Dia': ours ? dmy(f.date) : '', 'País': f.country, 'Región 1': f.region, 'Región 2': f.area,
    'Cuenca Hidrográfica': f.basin, 'Inicio': f.putIn, 'Fin': f.takeOut, 'Ubicación': f.place || f.putIn, 'km': f.km, 'Duración': f.duration,
    'WW': starsTxt(f.ratingWW), 'Paisaje': starsTxt(f.ratingScenery), 'Rapidos, peligros o otros sitios de interés principal': f.highlights,
    'Categoría': f.category, 'Transporte': f.transport, 'Dificultad': f.difficulty, 'Caudal Min': f.flowMin, 'Caudal Max': f.flowMax, 'Medidor': f.gauge,
    'Persona': cur.name || '', 'Notas': notes, 'Descripción': desc, 'New': '1', '#': ours ? '1' : '0', 'Km1': ours ? f.km : '0',
    'Club o contacto local o posibles guías': f.localContact, 'Alojamiento recomendado': f.lodging, 'Donde comer?': f.food, 'Actividades complementarias': f.activities,
    'Riu': water === 'river' ? 's' : 'n', 'Lake': water === 'lake' ? 's' : 'n', 'Mar': water === 'sea' ? 's' : 'n', 'Publish': 'n',
    'Latitud_inicio': f.startLat, 'Longitud_inicio': f.startLon, 'LatitudFin': f.endLat, 'LongitudFin': f.endLon, 'Map': '1',
    'wikilocUrl': f.wikilocUrl, 'photosUrl': f.photosUrl, 'videoUrl': f.videoUrl, 'GPX': `${SITE}/api/gpx/${cur.gpx}.gpx`, 'KML': `${SITE}/api/gpx/${cur.gpx}.kml`,
    'Section': f.section, 'River': f.river, 'id': id,
  };
}

function instructions() {
  const v = rowValues();
  const lines = Object.entries(v).filter(([, x]) => x !== '' && x != null).map(([k, x]) => `- «${k}»: ${String(x).replace(/\n/g, ' ⏎ ')}`);
  return [
    `Claude: añade a la hoja de The River Guide la ruta aprobada #${cur.id} (aportada por ${cur.name || 'un colaborador'} en /proponer/).`,
    `Hoja: https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit — pestaña «Rutas».`,
    'Reglas:',
    `- Si ya hay una fila con id «${v.id}» (columna «id»), complétala: escribe solo en las celdas vacías y dime qué no coincide. Si no existe, añade una fila nueva al final.`,
    '- Escribe cada valor en la columna con esa cabecera exacta (fila 1). No toques las columnas con fórmulas ni ninguna otra.',
    '- Las coordenadas son números con punto decimal. «⏎» es un salto de línea dentro de la celda.',
    '- Map = 1 porque está validada; Publish = n (no hay artículo en el blog).',
    'Valores:',
    ...lines,
    `Cuando esté, márcala como «En la hoja» en ${SITE}/admin/propuestas/#${cur.id} y lanza la sincronización.`,
  ].join('\n');
}
function tsv() {
  // Orden de las columnas A…: solo las de la lista (el resto vacías). Útil si no se usa a Claude.
  return Object.entries(rowValues()).map(([k, v]) => `${k}\t${String(v ?? '').replace(/\s*\n\s*/g, ' ')}`).join('\n');
}
function showInstructions() {
  const t = instructions();
  $('#out').innerHTML = `<h3>Instrucciones para Claude</h3><textarea class="out" readonly>${esc(t)}</textarea>`;
  copy(t, 'Instrucciones copiadas: pégaselas a Claude para que añada la fila a la hoja.');
}
function copy(t, ok) { navigator.clipboard?.writeText(t).then(() => msg(ok), () => msg('Copia el texto de abajo a mano.')); }

load();
