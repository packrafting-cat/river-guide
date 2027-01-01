// Errores de la hoja (tarea 123, fase 1): lista, propuestas y marcas. No escribe en la hoja: copia el valor
// y abre la celda exacta para pegarlo. Los datos los deja la sincronización en /api/hoja (privado).
import { api as request, gate } from '/admin/session.js?v=1';
import { googleDay } from '/admin/companeros/fotos/albumes.js?v=4';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228&range=';
const PAGE = 40;
const NAMES = { inicio: 'Embarque', fin: 'Desembarque' };
const SRC = { fila: 'de la fila', sitio: 'del enlace de Google Maps de la columna', gpx: 'del GPX' };

let data = null, marks = {}, type = '', shown = PAGE;
const gpxProps = {}; // propuestas leídas del GPX en esta visita: { fila: [...] }
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let msgT;
function say(t) { const m = $('#msg'); m.textContent = t; m.hidden = false; clearTimeout(msgT); msgT = setTimeout(() => { m.hidden = true; }, 5000); }
const api = (path, o = {}) => request('/api/hoja' + path, { ...o, headers: { 'content-type': 'application/json' } });

const pass = (x, skipType) => {
  const m = marks[x.key]?.mark || (x.idea ? 'idea' : '');
  if (m !== $('#mark').value) return false;
  if (!skipType && type && !x.issues.some((q) => q.k === type)) return false;
  const h = $('#has').value;
  if (h === 'n' && !x.n) return false;
  if (h === 'blog' && !x.blog) return false;
  if (h === 'prop' && !x.props) return false;
  if (h === 'up' && !x.up) return false;
  if (h === 'wl' && !x.wl && !x.gpx) return false;
  const q = norm($('#q').value.trim());
  return !q || (/^\d+$/.test(q) ? String(x.row) === q : norm(`${x.r} ${x.s} ${x.c}`).includes(q));
};
const cellOf = (what, row) => {
  const c = what === 'inicio' ? ['Latitud_inicio', 'Longitud_inicio'] : ['LatitudFin', 'LongitudFin'];
  const L = c.map((n) => data.cols[n]);
  return `${L[0]}${row}:${L[1]}${row}`;
};
const link = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
// La fecha de la hoja («28/3/2025») → 2025-03-28; null si no es un día concreto.
const iso = (d) => { const m = String(d || '').match(/^(\d{1,2})\/(\d{1,2})\/(20\d\d)$/); return m && !Number.isNaN(Date.parse(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`)) ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
const dayText = (d) => { const k = iso(d); return k ? new Date(`${k}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : String(d || ''); };
const nameOf = (x) => `${x.r || '(sin río)'}${x.s ? ` · ${x.s}` : ''}`;
const photosHtml = (f) => (f || []).map((u, i) => link(u, `📷 Álbum${f.length > 1 ? ` ${i + 1}` : ''}`)).join(' · ');
/** De un vistazo: qué trae la fila y qué le falta. */
const hasHtml = (x) => `<p class="tags">${[
  ['Embarque', x.start], ['Desembarque', x.end], [x.g === 0 ? 'GPX sin subir' : 'GPX', x.g === 1], ['Fecha', x.d], ['Km', x.km], ['Fotos', x.f], ['Artículo', x.blog], ['Ficha', x.page],
].map(([t, ok]) => `<span class="tag ${ok ? 'ok' : ''}">${ok ? '✓' : '✗'} ${t}<span class="sr">${ok ? '' : ' (falta)'}</span></span>`).join('')}</p>`;
/** Las filas de la hoja de antes y de después, con esta en medio. */
function aroundHtml(x) {
  const line = (n) => { const y = data.near?.[n]; return y ? `<li><a href="${esc(`${SHEET}A${n}`)}" target="_blank" rel="noopener">Fila ${n}</a> <span class="muted">${esc(dayText(y.d) || 'sin fecha')}</span><br>${esc(nameOf(y))}${y.page || y.f ? `<br>${[y.page && link(y.page, 'Ficha'), photosHtml(y.f)].filter(Boolean).join(' · ')}` : ''}</li>` : ''; };
  const me = `<li class="me"><b>Fila ${x.row}, esta</b> <span class="muted">${esc(dayText(x.d) || 'sin fecha')}</span><br>${esc(nameOf(x))}</li>`;
  return x.before || x.after ? `<h3>Filas de alrededor</h3><ol class="near">${(x.before || []).map(line).join('')}${me}${(x.after || []).map(line).join('')}</ol>` : '';
}
const gmaps = (p) => `https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}`;

function propHtml(x, p) {
  const from = p.src === 'fila' ? `${SRC.fila} ${p.row}` : p.src === 'sitio' ? `${SRC.sitio} «${p.what === 'inicio' ? 'Inicio' : 'Fin'}»` : SRC.gpx;
  return `<p><b>${NAMES[p.what]}:</b> ${p.p[0]}, ${p.p[1]} <span class="muted">(${esc(from)})</span> · ${link(gmaps(p.p), 'Ver en el mapa')}</p>
    <div class="acts"><button type="button" class="main" data-copy="${p.p.join('|')}" data-cell="${esc(cellOf(p.what, x.row))}">Copiar y abrir la celda</button></div>`;
}
function body(x) {
  const props = [...(x.props || []), ...(gpxProps[x.key] || [])];
  const links = [
    x.blog && link(x.blog, x.b === 1 ? 'Artículo del blog' : 'Artículo del blog (borrador)'), x.wl && link(x.wl, 'Wikiloc'), x.gpx && link(x.gpx, 'GPX'),
    x.mm && link(x.mm, 'Google My Maps'), x.start && link(gmaps(x.start), 'Embarque actual'), x.end && link(gmaps(x.end), x.start ? 'Desembarque actual' : 'Desembarque de la hoja'),
  ].filter(Boolean);
  const place = (t, name, u) => (name || u ? `<p><b>${t}:</b> ${u ? link(u, name || 'enlace') : esc(name)}</p>` : '');
  const mark = marks[x.key]?.mark, day = iso(x.d);
  const photos = [x.f ? photosHtml(x.f) : '<span class="muted">sin álbum en la hoja</span>', day && link(googleDay(day), 'Buscar ese día en Google Fotos')].filter(Boolean).join(' · ');
  return `${hasHtml(x)}<h3>Qué pasa</h3>${x.issues.map((q) => {
    const t = data.types[q.k], c = q.at || data.cols[t.cols[0]];
    return `<p><b>${esc(t.t)}.</b> ${esc(t.d)}${q.now ? ` Ahora pone: <code>${esc(q.now)}</code>.` : ''}${q.rows?.length ? ` Lo tiene${q.rows.length > 1 ? 'n' : ''} también la${q.rows.length > 1 ? 's' : ''} fila${q.rows.length > 1 ? 's' : ''} ${q.rows.map((n) => link(`${SHEET}${c}${n}`, n)).join(', ')}.` : ''} ${c ? link(`${SHEET}${c}${x.row}`, `Abrir la celda ${c}${x.row}`) : ''}</p>`;
  }).join('')}
  ${props.length ? `<h3>Propuesta</h3>${props.map((p) => propHtml(x, p)).join('')}` : ''}
  ${x.up ? `<p><b>El GPX de esta ruta de Wikiloc no está subido.</b> ${link('/admin/gpx/', 'Súbelo en GPX de Wikiloc')} y el embarque y el desembarque se pondrán solos.</p>` : ''}
  ${x.w && !x.up && !x.start && !gpxProps[x.key] ? `<div class="acts"><button type="button" data-gpx="${esc(x.key)}">Buscar embarque y desembarque en el GPX</button></div>` : ''}
  <h3>Lo que sabemos</h3>
  <p><b>Fecha:</b> ${x.d ? `${esc(dayText(x.d))}${day ? ` · ${link(`/calendario/?dia=${day}`, 'Ver ese día en el calendario')}` : ''}` : '<span class="muted">sin fecha</span>'}</p>
  ${x.who ? `<p><b>Con:</b> ${esc(x.who)}</p>` : ''}
  <p><b>Fotos:</b> ${photos}</p>
  <p><b>Ficha:</b> ${x.page ? link(x.page, 'Ver la ficha publicada') : `<span class="muted">no tiene</span> · ${link(`/admin/hoja/vista/?fila=${x.row}`, 'Ver cómo quedaría')}`}</p>
  ${x.note ? `<p><b>Descripción:</b> ${esc(x.note)}</p>` : ''}${place('Inicio', x.in, x.inUrl)}${place('Fin', x.out, x.outUrl)}
  ${x.km ? `<p><b>Distancia:</b> ${esc(String(x.km).replace('.', ','))} km</p>` : ''}
  <p>${links.join(' · ') || '<span class="muted">Sin artículo, Wikiloc ni GPX.</span>'}</p>
  ${aroundHtml(x)}
  <div class="acts">${mark
    ? `<button type="button" data-unmark="${esc(x.key)}">Volver a «Por revisar»</button>`
    : `<button type="button" data-mark="luego" data-k="${esc(x.key)}">Más tarde</button><button type="button" data-mark="no-tramo" data-k="${esc(x.key)}">No es un tramo</button>`}
    <a class="btn" href="${esc(`${SHEET}A${x.row}`)}" target="_blank" rel="noopener">Abrir la fila ${x.row}</a></div>`;
}
const item = (x) => `<details class="it" data-key="${esc(x.key)}"><summary><b>${esc(x.r || '(sin río)')} · ${esc(x.s || '(sin tramo)')}</b> <span class="muted">fila ${x.row}${x.d ? ` · ${esc(dayText(x.d))}` : ''}${x.c ? ` · ${esc(x.c)}` : ''}</span>
  <span class="tags">${x.issues.map((q) => `<span class="tag bad">${esc(data.types[q.k].t)}</span>`).join('')}${x.n ? `<span class="tag">${x.n === 1 ? '1 descenso' : `${x.n} descensos`}</span>` : ''}${x.blog ? '<span class="tag">Blog</span>' : ''}${x.wl || x.gpx ? '<span class="tag">Wikiloc / GPX</span>' : ''}${x.end && !x.start ? '<span class="tag">Con desembarque</span>' : ''}${x.f ? '<span class="tag">Fotos</span>' : ''}${x.props ? '<span class="tag ok">Con propuesta</span>' : ''}</span></summary><div class="body"></div></details>`;

function render() {
  const base = data.rows.filter((x) => pass(x, true));
  const n = (k) => base.filter((x) => x.issues.some((q) => q.k === k)).length;
  const sx = $('#types').scrollLeft;
  $('#types').innerHTML = `<button type="button" data-type="" aria-pressed="${!type}">Todos<b>${base.length}</b></button>`
    + Object.keys(data.types).filter((k) => data.counts[k]).map((k) => `<button type="button" data-type="${k}" aria-pressed="${type === k}">${esc(data.types[k].t)}<b>${n(k)}</b></button>`).join('');
  $('#types').scrollLeft = sx;
  const list = data.rows.filter((x) => pass(x));
  $('#count').textContent = list.length ? `${list.length} ${list.length === 1 ? 'fila' : 'filas'}, primero las más importantes` : 'No hay filas con estos filtros.';
  $('#list').innerHTML = list.slice(0, shown).map(item).join('');
  $('#more').hidden = list.length <= shown;
}
const fill = (d) => { if (d.id === 'auto') return; const x = data.rows.find((y) => y.key === d.dataset.key); if (x) d.querySelector('.body').innerHTML = body(x); };
$('#list').addEventListener('toggle', (e) => { if (e.target.open) fill(e.target); }, true);

async function setMark(key, mark) {
  const r = await api(`/marks/${encodeURIComponent(key)}`, mark ? { method: 'PUT', body: JSON.stringify({ mark }) } : { method: 'DELETE' }).catch(() => null);
  if (!r?.ok) { say('No se ha podido guardar. Prueba otra vez.'); return; }
  if (mark) marks[key] = { mark }; else delete marks[key];
  render();
  say(mark === 'luego' ? 'Guardada en «Más tarde».' : mark ? 'Guardada en «No son un tramo».' : 'Vuelve a estar por revisar.');
}
async function readGpx(b) {
  const x = data.rows.find((y) => y.key === b.dataset.gpx);
  b.disabled = true; b.textContent = 'Leyendo el GPX…';
  const r = await fetch(`/api/gpx/${encodeURIComponent(x.w)}.gpx`).catch(() => null);
  const pts = r?.ok ? [...new DOMParser().parseFromString(await r.text(), 'text/xml').querySelectorAll('trkpt')] : [];
  if (pts.length < 2) { b.outerHTML = `<p class="muted">El GPX de esta ruta no está subido. ${link('/admin/gpx/', 'Subirlo en GPX de Wikiloc')}</p>`; return; }
  const p = (e) => [Number(Number(e.getAttribute('lat')).toFixed(6)), Number(Number(e.getAttribute('lon')).toFixed(6))];
  gpxProps[x.key] = [{ what: 'inicio', p: p(pts[0]), src: 'gpx' }, { what: 'fin', p: p(pts.at(-1)), src: 'gpx' }];
  fill(b.closest('details'));
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if ('type' in d) { type = d.type; shown = PAGE; render(); }
  else if (d.mark) setMark(d.k, d.mark);
  else if (d.unmark) setMark(d.unmark, null);
  else if (d.gpx) readGpx(b);
  else if (d.copy) {
    // La hoja está en español: coma decimal. El tabulador reparte los dos valores en las dos celdas.
    const text = d.copy.split('|').map((v) => v.replace('.', ',')).join('\t');
    try { await navigator.clipboard.writeText(text); say(`Copiado. Pégalo en ${d.cell}.`); } catch { prompt(`Copia esto y pégalo en ${d.cell}:`, text); }
    window.open(SHEET + d.cell, '_blank', 'noopener');
  }
});
$('#more').addEventListener('click', () => { shown += PAGE; render(); });
for (const id of ['#q', '#has', '#mark']) $(id).addEventListener('input', () => { shown = PAGE; render(); });

async function load() {
  const r = await api('').catch(() => null);
  const ok = !!r?.ok;
  $('#panel').hidden = !ok; $('#err').textContent = '';
  if (!ok) { $('#err').textContent = 'No se han podido leer los datos. Recarga la página.'; return; }
  const j = await r.json();
  data = j.data; marks = j.marks || {};
  if (!data) { $('#panel').innerHTML = '<p>Todavía no hay datos. Aparecerán después de la próxima sincronización con la hoja.</p>'; return; }
  $('#info').textContent = `${data.checked} filas revisadas el ${new Date(data.updated).toLocaleString('es-ES', { dateStyle: 'long', timeStyle: 'short' })}. Lo que corrijas en la hoja desaparece de aquí en la siguiente sincronización.`;
  // Al volver de la vista previa (?fila=246) se abre esa fila.
  const back = new URLSearchParams(location.search).get('fila'), one = back && data.rows.find((x) => String(x.row) === back);
  if (one) { $('#q').value = back; $('#mark').value = marks[one.key]?.mark || (one.idea ? 'idea' : ''); }
  render();
  if (one) { const d = $('#list details'); if (d) d.open = true; }
  const did = data.auto || [];
  if (did.length) {
    const from = { gpx: 'del GPX', fila: 'de la fila', sitio: 'del sitio de Google Maps' }, what = { ...NAMES, km: 'Distancia', map: 'Sale en el mapa' };
    $('#auto').hidden = false;
    $('#auto summary').innerHTML = `<b>${did.length} filas corregidas solas en la web</b> <span class="muted">no tienes que hacer nada</span>`;
    $('#auto .body').innerHTML = did.map((x) => `<p><a href="${esc(`${SHEET}A${x.row}`)}" target="_blank" rel="noopener">${esc(x.r)} · ${esc(x.s)}</a> <span class="muted">fila ${x.row}</span><br>${x.did.map((d) => (d.what === 'map' ? what.map : d.src === 'fila' ? (d.what === 'inicio' ? `Otro descenso del tramo de la fila ${d.row}: cuenta en su ficha` : '') : `${what[d.what]} ${from[d.src] || ''}`)).filter(Boolean).map(esc).join(' · ')}</p>`).join('');
  }
}
gate('hoja', load);
