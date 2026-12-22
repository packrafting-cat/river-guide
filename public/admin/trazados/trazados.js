// Revisión de trazados y coordenadas: /data/auditoria.json (lista «review», generada en cada sincronización)
// + decisiones guardadas en D1 (/api/coords). No escribe en la hoja: las decisiones se exportan como lista
// de celdas para aplicarlas después (con la IA y el conector de Google Sheets, a mano o con un Apps Script).
/* global L */
import { gpxWithAlternatives } from './gpx-alternatives.js?v=1';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const SHEET_ID = '1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E';
const SHEET = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/edit#gid=198795228&range=A`;
const token = (() => { try { return JSON.parse(localStorage.getItem('rg-fotos-v2'))?.token || ''; } catch { return ''; } })();
const auth = { authorization: `Bearer ${token}` };

const KIND = {
  sinfin: 'Sin desembarque (el GPX lo propone)',
  'inicio+sinfin': 'Sin desembarque y embarque lejos del GPX',
  fin: 'Desembarque lejos del final del GPX',
  inicio: 'Embarque lejos del principio del GPX',
  ambos: 'Embarque y desembarque lejos del GPX',
  invertido: 'Embarque y desembarque invertidos',
  circular: 'Ruta circular',
  sinFin: 'Sin desembarque y sin GPX',
  sinTrazado: 'Sin trazado (otros motivos)',
  lugar: 'Sitio de Google Maps (Inicio/Fin) lejos de la coordenada',
  alternativo: 'Embarque o desembarque alternativo (en el recorrido)',
  pendiente: 'Pendiente rara para su clase o distinta de RiverApp',
};
const CAUSE = {
  latlon: 'en la hoja, LatitudFin repite la longitud (fórmula antigua): la latitud se perdió',
  copia: 'en la hoja, el desembarque es una copia del embarque',
  vacio: 'en la hoja no hay desembarque',
  lejos: 'en la hoja, el desembarque está a más de 80 km del embarque',
  cerca: 'en la hoja, el desembarque está a menos de 50 m del embarque',
  roto: 'en la hoja, el desembarque no es una coordenada válida',
};
// Columna de la hoja de la que sale cada dato. La sincronización las manda en auditoria.json (cols);
// si no vienen, se usan las letras actuales de la pestaña «Rutas».
const DEFAULT_COLS = { 'Río': 'A', 'Tramo': 'B', Inicio: 'J', Fin: 'K', km: 'O', wikiloc_id: 'CM', Latitud_inicio: 'DB', Longitud_inicio: 'DC', LatitudFin: 'DD', LongitudFin: 'DE', Map: 'DF', wikilocUrl: 'DH', GPX: 'DU', KML: 'DV', id: 'EO' };
const colOf = (name) => (audit?.cols || DEFAULT_COLS)[name] || null;
/** Etiqueta con la letra de columna (y el nombre de la cabecera al pasar el ratón). */
const col = (...names) => {
  const parts = names.map((n) => ({ n, l: colOf(n) }));
  const txt = parts.map((p) => p.l || '¿?').join('·');
  const tip = parts.map((p) => `«${p.n}»${p.l ? ` (columna ${p.l})` : ' (columna aún no creada en la hoja)'}`).join(' + ');
  return `<sup class="col" title="Sale de la hoja, pestaña Rutas: ${esc(tip)}">${esc(txt)}</sup>`;
};
/** Dato que no está en la hoja sino que se calcula o viene de otra fuente. */
const src = (txt, tip) => `<sup class="col calc" title="${esc(tip)}">${esc(txt)}</sup>`;
const gpxSrc = (x) => (x.gpxFrom === 'drive' ? col('GPX') : x.gpxFrom === 'wikiloc' ? src(`Wikiloc ${colOf('wikiloc_id') || ''}`.trim(), `GPX de Wikiloc subido en /admin/gpx/ (se busca por la columna «wikiloc_id»${colOf('wikiloc_id') ? ` ${colOf('wikiloc_id')}` : ''} o «wikilocUrl»${colOf('wikilocUrl') ? ` ${colOf('wikilocUrl')}` : ''})`) : src('GPX', 'Track GPS del tramo (columna GPX o Wikiloc)'));
const CALC = src('calc.', 'Calculado aquí, no está en la hoja');

const ACTION_TXT = { start: 'nuevo embarque', end: 'nuevo desembarque', both: 'nuevo embarque y desembarque', invert: 'intercambiar embarque y desembarque', keep: 'la hoja está bien', loop: 'marcar ruta circular', manual: 'coordenadas a mano', alts: 'puntos alternativos' };
const ALT = { putin: 'Embarque alternativo', takeout: 'Desembarque alternativo' };
const altsOn = (d) => (d?.alts || []).filter((a) => !a.off_);

let audit = null;
let fixes = {};       // decisiones guardadas (D1)
let shown = [];       // lista filtrada
let cur = null;       // tramo seleccionado
let draft = null;     // decisión en preparación { action, start, end, loop, fixKey, alts }
let placing = null;   // 'start' | 'end' al colocar a mano

// ---------------------------------------------------------------- utilidades
const R = 6371, rad = (x) => (x * Math.PI) / 180;
const dist = (a, b) => { if (!a || !b) return null; const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const km = (d) => (d == null ? '—' : d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(d < 10 ? 2 : 1).replace('.', ',')} km`);
const ll = (p) => (p ? `${p[0].toFixed(6)}, ${p[1].toFixed(6)}` : '—');
const gm = (p) => (p ? ` <a href="https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}" target="_blank" rel="noopener" title="Google Maps">↗</a>` : '');
const dcls = (d) => (d == null ? '' : d > (audit.tolKm || 1.5) ? 'far' : 'near');
const api = (path, opts = {}) => fetch(`/api/coords${path}`, { ...opts, headers: { ...auth, ...(opts.body ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) } })
  .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `error ${r.status}`); return j; });
const stateOf = (x) => fixes[x.id]?.status || 'todo';
const confOf = (x) => x.fixes[0]?.conf || 'none';

// ---------------------------------------------------------------- mapa
const map = L.map('map', { zoomControl: true });
const base = {
  'Topográfico': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap, SRTM | OpenTopoMap (CC-BY-SA)' }),
  'Calles': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
  'Satélite': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri, Maxar' }),
};
base['Topográfico'].addTo(map);
L.control.layers(base).addTo(map);
map.setView([42, 2], 5);
const layer = L.layerGroup().addTo(map);
const legend = L.control({ position: 'bottomleft' });
legend.onAdd = () => { const d = L.DomUtil.create('div', 'legend'); d.innerHTML = '<i style="background:#1e7b34"></i>Embarque hoja · <i style="background:#b3261e"></i>Desembarque hoja<br><i style="background:#fff;border:2px solid #0d6b92"></i>Inicio/fin GPX · <i style="background:#6b4bb3"></i>Punto más bajo<br><i style="background:#f2a900"></i>Propuesta (se puede arrastrar) · <i style="background:#1e7b34;border:2px solid #f2a900"></i>Alternativo<br><i style="background:#4285f4"></i>Sitio de Google Maps (Inicio/Fin)'; return d; };
legend.addTo(map);
const pin = (cls, txt) => L.divIcon({ className: '', html: `<div class="pin ${cls}">${txt}</div>`, iconSize: [22, 22], iconAnchor: [11, 11] });
const trackCache = new Map();
const loadTrack = (id) => {
  if (!trackCache.has(id)) trackCache.set(id, fetch(`/data/tracks/${encodeURIComponent(id)}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return trackCache.get(id);
};

function line(a, b, label) {
  if (!a || !b) return;
  L.polyline([a, b], { color: '#b3261e', weight: 2, dashArray: '5 6' }).addTo(layer);
  L.marker([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], { icon: L.divIcon({ className: '', html: `<span class="lbl">${esc(label)}</span>`, iconSize: null }), interactive: false }).addTo(layer);
}

async function drawMap(x, fit = true) {
  map.invalidateSize(); // el panel de abajo cambia de alto con cada tramo
  layer.clearLayers();
  const pts = [];
  const t = await loadTrack(x.id);
  if (cur !== x) return;
  if (t?.coords?.length) {
    L.polyline(t.coords, { color: t.source === 'GPX' ? '#0d6b92' : '#1e7b34', weight: 4, opacity: 0.8 }).bindTooltip(t.source === 'GPX' ? `GPX (${km(t.km)})` : `Cauce OpenStreetMap (${km(t.km)})`).addTo(layer);
    pts.push(...t.coords.filter((_, i) => i % 20 === 0));
  }
  const g = x.gps;
  if (g) {
    L.marker(g.a, { icon: pin('g', 'I'), title: 'Inicio del GPX' }).addTo(layer);
    if (!x.loop) L.marker(g.b, { icon: pin('g', 'F'), title: 'Final del GPX' }).addTo(layer);
    if (g.low) L.marker(g.low.p, { icon: pin('l', '▼'), title: `Punto más bajo del GPX (${g.low.ele} m, al ${g.low.at} % del recorrido)` }).addTo(layer);
    pts.push(g.a, g.b);
  }
  const pl = x.places;
  if (pl?.in?.p) { L.marker(pl.in.p, { icon: pin('p', 'G'), title: `Sitio de Google Maps «Inicio»: ${pl.in.name || ''}` }).bindTooltip(`Inicio (Google Maps): ${esc(pl.in.name || '')}`).addTo(layer); pts.push(pl.in.p); }
  if (pl?.out?.p && !pl.same) { L.marker(pl.out.p, { icon: pin('p', 'G'), title: `Sitio de Google Maps «Fin»: ${pl.out.name || ''}` }).bindTooltip(`Fin (Google Maps): ${esc(pl.out.name || '')}`).addTo(layer); pts.push(pl.out.p); }
  L.marker(x.start, { icon: pin('e', 'E'), title: 'Embarque de la hoja' }).addTo(layer);
  pts.push(x.start);
  if (x.end) { L.marker(x.end, { icon: pin('d', 'D'), title: 'Desembarque de la hoja' }).addTo(layer); pts.push(x.end); }
  if (g) {
    line(x.start, g.a, `embarque ↔ GPX ${km(dist(x.start, g.a))}`);
    if (x.end && !x.loop) line(x.end, g.b, `desembarque ↔ GPX ${km(dist(x.end, g.b))}`);
  }
  if (draft) {
    for (const k of ['start', 'end']) {
      if (!draft[k]) continue;
      const m = L.marker(draft[k], { icon: pin('n', k === 'start' ? 'E' : 'D'), draggable: true, title: `Propuesta: ${k === 'start' ? 'embarque' : 'desembarque'} (arrástralo para ajustar)`, zIndexOffset: 1000 }).addTo(layer);
      m.on('dragend', () => { const p = m.getLatLng(); setDraftPoint(k, [p.lat, p.lng]); });
      pts.push(draft[k]);
    }
    for (const a of altsOn(draft)) {
      L.marker(a.p, { icon: pin(`a${a.type === 'takeout' ? ' t' : ''}`, a.type === 'takeout' ? 'D' : 'E'), title: `${ALT[a.type]}: ${a.name || ''}`, zIndexOffset: 900 }).bindTooltip(`${ALT[a.type]}${a.pk != null ? ` · PK ${String(a.pk).replace('.', ',')}` : ''}${a.name ? `: ${esc(a.name)}` : ''}`).addTo(layer);
      pts.push(a.p);
    }
  }
  if (fit && pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: 15 });
}

map.on('click', (e) => {
  if (!placing || !cur) return;
  setDraftPoint(placing, [e.latlng.lat, e.latlng.lng]);
  placing = null;
  map.getContainer().style.cursor = '';
});

function setDraftPoint(k, p) {
  const r6 = (v) => Math.round(v * 1e6) / 1e6;
  draft = { ...(draft || { loop: !!cur.loop }), fixKey: 'manual' };
  draft[k] = [r6(p[0]), r6(p[1])];
  draft.action = draft.start && draft.end ? 'both' : draft.start ? 'start' : 'end';
  if (draft.alts) draft.alts = draft.alts.filter(a => ![draft.start || cur.start, draft.end || cur.end].some(q => q && dist(q, a.p) <= 0.15));
  renderPanel(false);
  drawMap(cur, false);
}

// ---------------------------------------------------------------- lista
function fillKinds() {
  const n = {};
  for (const x of audit.review) n[x.kind] = (n[x.kind] || 0) + 1;
  $('#fKind').innerHTML = `<option value="">Todos los problemas (${audit.review.length})</option>`
    + Object.keys(KIND).filter((k) => n[k]).map((k) => `<option value="${k}">${esc(KIND[k])} (${n[k]})</option>`).join('');
}

function filter() {
  const k = $('#fKind').value, st = $('#fState').value, cf = $('#fConf').value, v = $('#fV').checked;
  const words = norm($('#q').value).split(/\s+/).filter(Boolean);
  shown = audit.review.filter((x) => (!k || x.kind === k) && (!st || stateOf(x) === st) && (!cf || confOf(x) === cf) && (!v || x.v)
    && words.every((w) => norm(`${x.r} ${x.s} ${x.id}`).includes(w)));
  const all = Object.values(fixes);
  $('#cnt').innerHTML = `<b>${shown.length}</b> en la lista · <b>${all.filter((f) => f.status === 'pendiente').length}</b> por aplicar · <b>${all.filter((f) => f.status === 'aplicado').length}</b> aplicados`;
  const alta = shown.filter((x) => stateOf(x) === 'todo' && confOf(x) === 'alta').length;
  $('#bulk').textContent = `Aceptar las de confianza alta (${alta})`;
  $('#bulk').disabled = !alta;
  renderList();
}

function renderList() {
  $('#list').innerHTML = shown.map((x, i) => {
    const f = fixes[x.id];
    const c = confOf(x);
    return `<div class="it${cur === x ? ' sel' : ''}" data-i="${i}">${f ? `<span class="st ${f.status}">${esc(f.status === 'ok' ? 'hoja correcta' : f.status)}</span>` : ''}<b>${esc(x.r)}</b> · ${esc(x.s)}${x.v ? '' : '<span class="nv">sin verificar</span>'}<small>${esc(KIND[x.kind] || x.kind)}${c !== 'none' ? `<span class="cf ${c}">${c}</span>` : ''}${x.loop ? ' · ↻' : ''}</small></div>`;
  }).join('') || '<p class="msg" style="padding:12px">Nada con estos filtros.</p>';
}

$('#list').addEventListener('click', (e) => { const it = e.target.closest('.it'); if (it) select(shown[Number(it.dataset.i)]); });

function select(x) {
  cur = x;
  placing = null;
  const f = fixes[x.id];
  draft = f ? { action: f.action, start: f.start, end: f.end, loop: f.loop ?? !!x.loop, fixKey: 'saved', note: f.note, alts: f.alts || null } : null;
  renderList();
  const el = $('#list .it.sel');
  if (el) el.scrollIntoView({ block: 'nearest' });
  renderPanel(true);
  drawMap(x, true);
}

// ---------------------------------------------------------------- ficha
function renderPanel() {
  const x = cur;
  const g = x.gps;
  const f = fixes[x.id];
  const dS = g ? dist(x.start, g.a) : null;
  const dE = g && x.end && !x.loop ? dist(x.end, g.b) : null;
  const raw = x.endRaw && (x.endRaw[0] != null || x.endRaw[1] != null) ? `<span class="ll">${esc(x.endRaw.map((v) => v ?? '–').join(', '))}</span>` : '<i>vacío</i>';
  const rows = [
    `<tr><th></th><th>Hoja</th><th>GPX ${g ? gpxSrc(x) : ''}</th><th>Distancia ${CALC}</th></tr>`,
    `<tr><th>Embarque ${col('Latitud_inicio', 'Longitud_inicio')}</th><td class="ll">${ll(x.start)}${gm(x.start)}</td><td class="ll">${g ? ll(g.a) + gm(g.a) : '—'}</td><td class="${dcls(dS)}">${km(dS)}</td></tr>`,
    `<tr><th>Desembarque ${col('LatitudFin', 'LongitudFin')}</th><td>${x.end ? `<span class="ll">${ll(x.end)}</span>${gm(x.end)}` : `${raw} <small class="msg">(descartado)</small>`}</td><td class="ll">${g && !x.loop ? ll(g.b) + gm(g.b) : g ? '<small>ruta circular</small>' : '—'}</td><td class="${dcls(dE)}">${km(dE)}</td></tr>`,
  ];
  if (g?.low) rows.push(`<tr><th>Punto más bajo ${src('GPX', 'Calculado a partir de las altitudes del GPX')}</th><td></td><td class="ll">${ll(g.low.p)}${gm(g.low.p)}</td><td><small>${g.low.ele} m · al ${g.low.at} % del GPX</small></td></tr>`);
  const pl = x.places;
  const plc = (o, ref) => (o ? `${o.link ? `<a href="${esc(o.link)}" target="_blank" rel="noopener">${esc(o.name || 'enlace')}</a>` : esc(o.name || '')}${o.p ? ` <span class="ll">${ll(o.p)}</span>` : o.link ? ' <small class="msg">(sin coordenadas todavía)</small>' : ''}` : '—');
  if (pl) {
    rows.push(`<tr><th>Inicio (Google Maps) ${col('Inicio')}</th><td colspan="2">${plc(pl.in)}</td><td class="${pl.in?.d > 3 ? 'far' : 'near'}">${pl.in?.d != null ? `${km(pl.in.d)} del embarque` : ''}</td></tr>`);
    rows.push(`<tr><th>Fin (Google Maps) ${col('Fin')}</th><td colspan="2">${pl.same ? '<small class="msg">mismo enlace que Inicio</small>' : plc(pl.out)}</td><td class="${pl.out?.d > 3 ? 'far' : 'near'}">${!pl.same && pl.out?.d != null ? `${km(pl.out.d)} del desembarque` : !pl.same && pl.out?.p && g && !x.loop ? `${km(dist(pl.out.p, g.b))} del final del GPX` : ''}</td></tr>`);
  }
  if (x.split) { const sp = x.split, M = { walk: '🥾 a pie', bike: '🚲 en bici', scooter: '🛴 en patinete', canal: '🛶 por el canal', car: '🚗 en coche', train: '🚆 en tren', bus: '🚌 en autobús', plane: '🛩️ en avioneta' }; rows.push(`<tr><th>Río / tierra ${src('GPX', 'Reparto del GPX: el río va del embarque al desembarque (o se detecta por el perfil); el modo sale de la columna Transporte')}</th><td colspan="2">🚣 ${km(sp.river)} en el río · ${M[sp.mode] || sp.mode} ${km(sp.before + sp.after)}${sp.before >= 0.3 ? ` (aproximación ${km(sp.before)})` : ''}${sp.after >= 0.3 ? ` (vuelta ${km(sp.after)})` : ''}</td><td><small class="msg">${sp.src === 'hoja' ? 'cortado por embarque y desembarque' : 'detectado por el perfil'}</small></td></tr>`); }
  rows.push(`<tr><th>Longitud</th><td>${x.km ? km(x.km) : '—'} ${col('km')}${x.start && x.end ? ` <small class="msg">(${km(dist(x.start, x.end))} en línea recta)</small>` : ''}</td><td>${g?.km ? `${km(g.km)} ${CALC}` : '—'}</td><td></td></tr>`);

  const altGpx = gpxWithAlternatives(x, gpxDraft(x, draft?.loop ?? !!x.loop), dist);
  const fixBtns = x.fixes.map((fx, i) => `<div class="fix"><button data-fix="${i}" class="${draft?.fixKey === fx.k ? 'on' : ''}">${i + 1}. ${esc(fx.l)}</button><span class="cf ${fx.conf}">${fx.conf}</span>${fx.why ? `<small>${esc(fx.why)}</small>` : ''}</div>`).join('');
  const preview = draft && draft.action !== 'keep' ? `<div class="prev"><b>Se escribirá en la fila ${x.row}:</b> ${[
    draft.start && `Latitud_inicio / Longitud_inicio ${col('Latitud_inicio', 'Longitud_inicio')} = <span class="ll">${ll(draft.start)}</span> (a ${km(dist(x.start, draft.start))} del actual)`,
    draft.end && `LatitudFin / LongitudFin ${col('LatitudFin', 'LongitudFin')} = <span class="ll">${ll(draft.end)}</span>${x.end ? ` (a ${km(dist(x.end, draft.end))} del actual)` : ''}`,
    (draft.loop || x.loop) && `Circular ${col('Circular')} = ${draft.loop ? 's' : 'n'}`,
  ].filter(Boolean).join(' · ') || 'nada'}${draft.alts?.length ? `<br><b>Y en la pestaña «Puntos»</b> (desmarca los que no quieras):<ul class="alts">${draft.alts.map((a, i) => `<li><label><input type="checkbox" data-alt="${i}" ${a.off_ ? '' : 'checked'}> ${a.type === 'takeout' ? '🔴' : '🟢'} ${ALT[a.type]}${a.name ? `: <b>${esc(a.name)}</b>` : ''}</label> <small class="msg">${[a.pk != null && `PK ${String(a.pk).replace('.', ',')}`, a.off != null && `a ${a.off} m del recorrido`, a.from && (a.from === 'maps' ? 'sitio de Google Maps' : 'coordenada de la hoja')].filter(Boolean).join(' · ')}</small> <span class="ll">${ll(a.p)}</span></li>`).join('')}</ul>` : ''}</div>` : draft?.action === 'keep' ? `<div class="prev">La hoja está bien: no se cambian las coordenadas${draft.loop || x.loop ? ` (sí Circular = ${draft.loop ? 's' : 'n'})` : ''}.</div>` : '';

  $('#panel').innerHTML = `
    <h2>${esc(x.r)} ${col('Río')} · ${esc(x.s)} ${col('Tramo')}${x.v ? '' : `<span class="nv">sin verificar ${col('Map')}</span>`}${f ? ` <span class="st ${f.status}">${esc(f.status === 'ok' ? 'hoja correcta' : f.status)}</span>` : ''}</h2>
    <div class="links"><a href="/?t=${encodeURIComponent(x.id)}" target="_blank">mapa</a>${x.page ? `<a href="${esc(x.page)}" target="_blank">ficha</a>` : ''}${x.row ? `<a href="${SHEET}${x.row}" target="_blank">fila ${x.row} de la hoja</a>` : ''}<span class="msg" style="margin-right:10px" title="Columna «id» de la hoja">id ${col('id')} <code>${esc(x.id)}</code></span>${x.w ? `<a href="https://es.wikiloc.com/wikiloc/view.do?id=${x.w}" target="_blank">Wikiloc</a>` : ''}</div>
    <p class="msg">${esc(KIND[x.kind] || x.kind)}${x.msg ? ` · ${esc(x.msg)}` : ''}${x.cause ? ` · ${esc(CAUSE[x.cause] || x.cause)}` : ''}${x.why && !x.gps ? ` · ${esc(x.why)}` : ''}</p>
    <table class="c">${rows.join('')}</table>
    ${x.shared ? `<div class="warn">⚠️ ${x.shared} fichas usan este mismo GPX: es más largo que el tramo. Sus extremos no son el embarque ni el desembarque; no uses «manda» sin mirarlo.</div>` : ''}
    ${g ? `<div class="fix"><button data-gpx class="gpxbtn${draft?.fixKey === 'gpx' ? ' on' : ''}" title="Tecla W">★ ${x.gpxFrom === 'wikiloc' ? 'Wikiloc' : 'El GPX'} manda: ${(() => { const d = gpxDraft(x); return d.action === 'keep' ? 'la hoja ya coincide con el GPX' : [d.start && 'embarque = principio del GPX', d.end && (x.loop ? 'desembarque = punto más bajo del GPX' : 'desembarque = final del GPX')].filter(Boolean).join(' y '); })()}</button><small>solo cambia lo que falta o no cuadra; lo validas tú</small></div>` : ''}
    ${altGpx ? `<div class="fix"><button data-gpx-alts class="gpxbtn${draft?.fixKey === 'gpx-alts' ? ' on' : ''}">★ El GPX manda y conservar los accesos anteriores como alternativos</button><small>Revisa en el mapa que sean accesos válidos al río; puedes desmarcarlos. Los que queden fuera del trazado pueden no tener PK.</small></div>` : ''}
    ${x.fixes.length ? `<div class="fixes">${fixBtns}</div>` : '<p class="msg">Sin propuesta automática: coloca los puntos a mano en el mapa o marca que la hoja está bien.</p>'}
    <div class="row2">
      <button data-place="start">Colocar embarque en el mapa</button>
      <button data-place="end">Colocar desembarque en el mapa</button>
      <label title="Ruta circular: el GPX incluye la vuelta a pie o en bici. Se guardará en la columna «Circular» (hay que crearla en la hoja)"><input type="checkbox" id="loop" ${(draft ? draft.loop : !!x.loop) ? 'checked' : ''}> Ruta circular</label>
      <button data-keep>La hoja está bien</button>
    </div>
    ${preview}
    <div class="row2">
      <input type="text" id="note" placeholder="Nota (opcional)" value="${esc(draft?.note || f?.note || '')}">
      <button id="save" class="pri" ${draft ? '' : 'disabled'}>Guardar y siguiente ⏎</button>
      ${f ? '<button id="del">Borrar decisión</button>' : ''}
    </div>
    <p class="help">Las etiquetas grises (DD, K…) son la columna de la hoja de la que sale cada dato; pasa el ratón por encima para ver el nombre de la cabecera. «calc.» = calculado aquí.</p>
    <p class="help">Teclas: ↑/↓ cambiar de tramo · W el GPX manda · 1–9 elegir propuesta · Enter guardar. Los puntos amarillos se pueden arrastrar; los de borde amarillo son los alternativos. Nada se escribe en la hoja hasta aplicar los «Cambios para la hoja».</p>`;
}

$('#panel').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !cur) return;
  if (b.dataset.fix != null) return chooseFix(Number(b.dataset.fix));
  if (b.dataset.gpx != null) return chooseGpx();
  if (b.dataset.gpxAlts != null) return chooseGpx(true);
  if (b.dataset.place) { placing = b.dataset.place; map.getContainer().style.cursor = 'crosshair'; b.textContent = 'Haz clic en el mapa…'; return; }
  if (b.dataset.keep != null) { draft = { action: 'keep', loop: $('#loop').checked, fixKey: 'keep' }; renderPanel(); drawMap(cur, false); return; }
  if (b.id === 'save') return save();
  if (b.id === 'del') return del();
});
$('#panel').addEventListener('change', (e) => {
  if (e.target.dataset.alt != null && draft?.alts) {
    const i = Number(e.target.dataset.alt);
    draft.alts = draft.alts.map((a, j) => (j === i ? { ...a, off_: !e.target.checked } : a));
    drawMap(cur, false);
    $('#save').disabled = !draft.start && !draft.end && !altsOn(draft).length;
    return;
  }
  if (e.target.id !== 'loop' || !cur) return;
  draft = { ...(draft || { action: 'loop' }), loop: e.target.checked };
  if (draft.loop && draft.fixKey === 'gpx-alts') draft = { action: 'loop', loop: true, fixKey: 'manual' };
  if (!draft.start && !draft.end && draft.action !== 'keep' && draft.action !== 'invert') draft.action = 'loop';
  renderPanel();
});

/**
 * «El GPX manda»: embarque = principio del GPX y desembarque = final (o el punto más bajo si es circular),
 * solo en los valores que faltan o que están a más de la tolerancia; los que ya cuadran no se tocan.
 */
function gpxDraft(x, loop = $('#loop') ? $('#loop').checked : !!x.loop) {
  const g = x.gps;
  if (!g) return null;
  const tol = audit.tolKm || 1.5;
  const start = !x.start || dist(x.start, g.a) > tol ? g.a : null;
  let end = null;
  if (!x.loop) end = !x.end || dist(x.end, g.b) > tol ? g.b : null;
  else if (!x.end && g.low) end = g.low.p;
  const action = start && end ? 'both' : start ? 'start' : end ? 'end' : 'keep';
  return { action, start, end, loop, fixKey: 'gpx', note: `${x.gpxFrom === 'wikiloc' ? 'Wikiloc' : 'GPX'} manda` };
}
function chooseGpx(withAlternatives = false) {
  const normal = cur && gpxDraft(cur);
  const d = withAlternatives && cur ? gpxWithAlternatives(cur, normal, dist) : normal;
  if (!d) return;
  draft = d;
  renderPanel();
  drawMap(cur, false);
}

function chooseFix(i) {
  const fx = cur.fixes[i];
  if (!fx) return;
  const action = fx.k === 'invert' ? 'invert' : fx.start && fx.end ? 'both' : fx.start ? 'start' : fx.end ? 'end' : 'alts';
  draft = { action, start: fx.start || null, end: fx.end || null, loop: $('#loop') ? $('#loop').checked : !!cur.loop, fixKey: fx.k, alts: fx.alts || null };
  renderPanel();
  drawMap(cur, false);
}

async function save() {
  if (!draft || !cur) return;
  const x = cur;
  // La columna «Circular» se escribe siempre que el tramo sea circular (detectado o marcado) o se desmarque.
  const loopVal = draft.loop || x.loop ? !!draft.loop : null;
  const body = {
    row: x.row, action: draft.action,
    start: draft.start || null, end: draft.end || null,
    loop: loopVal,
    alts: altsOn(draft).map(({ off_, ...a }) => a),
    before: { start: x.start, end: x.end },
    note: $('#note')?.value || '',
  };
  try {
    const r = await api(`/${encodeURIComponent(x.id)}`, { method: 'PUT', body: JSON.stringify(body) });
    fixes[x.id] = { ...body, loop: body.loop, status: r.status, updated: new Date().toISOString() };
  } catch (err) { alert(`No se ha podido guardar: ${err.message}`); return; }
  next(1, true);
}

async function del() {
  try { await api(`/${encodeURIComponent(cur.id)}`, { method: 'DELETE' }); } catch (err) { alert(err.message); return; }
  delete fixes[cur.id];
  draft = null;
  filter();
  renderPanel();
  drawMap(cur, false);
}

function next(step, afterSave = false) {
  const prev = cur;
  filter();
  let i = shown.indexOf(prev);
  if (i < 0) {
    // El tramo guardado ha salido de la lista (filtro «sin decidir»): el siguiente es el que ocupa su sitio.
    const all = audit.review.filter((x) => shown.includes(x) || x === prev);
    i = all.indexOf(prev);
    const nxt = all.slice(i + 1).find((x) => shown.includes(x)) || shown[shown.length - 1];
    if (nxt) select(nxt); else { cur = null; $('#panel').innerHTML = '<p class="msg">No queda nada en esta lista. 🎉</p>'; layer.clearLayers(); }
    return;
  }
  const n = shown[Math.max(0, Math.min(shown.length - 1, i + step))];
  if (n && (n !== prev || afterSave)) select(n);
}

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea') || $('#dlg').open) return;
  if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); next(1); }
  else if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); next(-1); }
  else if (/^[1-9]$/.test(e.key) && cur) chooseFix(Number(e.key) - 1);
  else if ((e.key === 'w' || e.key === 'W') && cur) chooseGpx();
  else if (e.key === 'Enter' && draft) { e.preventDefault(); save(); }
});

// ---------------------------------------------------------------- aceptar en bloque
$('#bulk').addEventListener('click', async () => {
  const todo = shown.filter((x) => stateOf(x) === 'todo' && confOf(x) === 'alta');
  if (!todo.length || !confirm(`Se aceptará la propuesta de confianza alta de ${todo.length} tramos (solo se guarda aquí; la hoja no se toca hasta aplicar los cambios). ¿Seguir?`)) return;
  const b = $('#bulk');
  b.disabled = true;
  let n = 0;
  for (const x of todo) {
    const fx = x.fixes[0];
    const body = { row: x.row, action: fx.k === 'invert' ? 'invert' : fx.start && fx.end ? 'both' : fx.start ? 'start' : fx.end ? 'end' : 'alts', alts: fx.alts || null, start: fx.start || null, end: fx.end || null, loop: null, before: { start: x.start, end: x.end }, note: `aceptada en bloque: ${fx.l}` };
    try {
      const r = await api(`/${encodeURIComponent(x.id)}`, { method: 'PUT', body: JSON.stringify(body) });
      fixes[x.id] = { ...body, status: r.status };
      b.textContent = `Guardando… ${++n}/${todo.length}`;
    } catch (err) { alert(`Error en ${x.id}: ${err.message}`); break; }
  }
  filter();
});

// ---------------------------------------------------------------- exportar
let exp = null;
const csvCell = (v) => (v == null ? '' : /[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const PT_HEAD = ['Tramo (id)', 'Tipo', 'Nombre', 'Lat', 'Lon', 'Publicar'];
const ptLine = (p) => [p.id, p.tipo, p.nombre, p.lat, p.lon, p.publicar].map(csvCell).join(',');
const download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };

$('#export').addEventListener('click', async () => {
  try { exp = await api('/export'); } catch (err) { alert(err.message); return; }
  const n = exp.fixes.length;
  $('#dlgInfo').textContent = n
    ? `${n} tramos · ${exp.cells.length} celdas de la pestaña «Rutas»${exp.points?.length ? ` · ${exp.points.length} filas nuevas en «Puntos»` : ''}. Descarga el fichero o copia las instrucciones y pásaselas a Claude (con el conector de Google Sheets) para que las escriba. Cuando estén en la hoja, pulsa «Marcar todos como aplicados».`
    : 'No hay cambios pendientes.';
  $('#dlgTxt').textContent = exp.cells.slice(0, 400).map((c) => `fila ${c.row} · ${c.column}${colOf(c.column) ? ` (${colOf(c.column)})` : ''} = ${c.value}${c.before != null ? `   (antes ${c.before})` : ''}   [${c.id}]`).join('\n') + (exp.cells.length > 400 ? `\n… y ${exp.cells.length - 400} más` : '')
    + (exp.points?.length ? `\n\nPestaña «Puntos» (filas nuevas):\n${exp.points.map((p) => `${p.tipo} · ${p.nombre || '(sin nombre)'} · ${p.lat}, ${p.lon}   [${p.id}]`).join('\n')}` : '');
  $('#markApplied').disabled = !n;
  $('#dlg').showModal();
});
$('#dlgClose').addEventListener('click', () => $('#dlg').close());
$('#dlCsv').addEventListener('click', () => {
  if (!exp) return;
  const lines = [['id', 'fila', 'columna', 'valor', 'antes'].join(',')].concat(exp.cells.map((c) => [c.id, c.row, c.column, c.value, c.before].map(csvCell).join(',')));
  download(`river-guide-coordenadas-${exp.generated.slice(0, 10)}.csv`, lines.join('\n') + '\n', 'text/csv');
  if (exp.points?.length) setTimeout(() => download(`river-guide-puntos-${exp.generated.slice(0, 10)}.csv`, [PT_HEAD.join(',')].concat(exp.points.map(ptLine)).join('\n') + '\n', 'text/csv'), 400);
});
$('#dlJson').addEventListener('click', () => { if (exp) download(`river-guide-coordenadas-${exp.generated.slice(0, 10)}.json`, JSON.stringify(exp, null, 1), 'application/json'); });
$('#cpAi').addEventListener('click', () => {
  if (!exp) return;
  const txt = `Aplica estas correcciones de coordenadas en la hoja de Google «Mapa Rutas Packrafting.cat» (id ${SHEET_ID}), pestaña «Rutas».
Para cada celda: comprueba primero que en esa fila la columna «id» es el id indicado (si no coincide, busca la fila por id y avísame); luego escribe el valor como número en la columna indicada. No toques ninguna otra celda.
La columna «Circular» puede no existir todavía: si no existe, no la crees y dime qué filas la necesitaban.
Al terminar, dime cuántas celdas has escrito y si alguna fila no cuadraba. Cuando esté todo, márcalo como aplicado en /admin/trazados/.

id,fila,columna,valor,antes
${exp.cells.map((c) => [c.id, c.row, c.column, c.value, c.before].map(csvCell).join(',')).join('\n')}${exp.points?.length ? `

Además, añade estas filas al final de los datos de la pestaña «Puntos» (primera fila con «Tramo (id)» vacío). Escribe solo las columnas indicadas, con Lat y Lon como números; no toques «Río · Tramo» (es una fórmula) y deja PK vacío, porque lo calcula la sincronización. Si ya hay un punto del mismo tramo y tipo a menos de 150 m, no lo repitas y dímelo.

${PT_HEAD.join(',')}
${exp.points.map(ptLine).join('\n')}` : ''}`;
  navigator.clipboard.writeText(txt).then(() => { $('#cpAi').textContent = '✓ Copiado'; setTimeout(() => { $('#cpAi').textContent = 'Copiar instrucciones para la IA'; }, 1500); });
});
$('#markApplied').addEventListener('click', async () => {
  if (!exp?.fixes.length || !confirm(`¿Los ${exp.fixes.length} cambios ya están escritos en «Rutas»${exp.points?.length ? ` y las ${exp.points.length} filas de accesos alternativos en «Puntos»` : ''}?`)) return;
  try { await api('/applied', { method: 'POST', body: JSON.stringify({ ids: exp.fixes.map((f) => f.id) }) }); } catch (err) { alert(err.message); return; }
  for (const f of exp.fixes) if (fixes[f.id]) fixes[f.id].status = 'aplicado';
  $('#dlg').close();
  filter();
  if (cur) renderPanel();
});

// ---------------------------------------------------------------- arranque
(async () => {
  const ok = token && (await fetch('/api/picks/auth', { headers: auth }).then((r) => r.ok).catch(() => false));
  if (!ok) { $('#lock').hidden = false; return; }
  const [a, f] = await Promise.all([
    fetch('/data/auditoria.json', { cache: 'no-store' }).then((r) => r.json()),
    api('').catch((err) => { alert(`No se pueden leer las decisiones guardadas: ${err.message}`); return { fixes: {} }; }),
  ]);
  audit = a;
  if (!Array.isArray(audit.review)) {
    $('#lock').hidden = false;
    $('#lock').innerHTML = 'La auditoría todavía es la versión antigua. Lanza la sincronización (GitHub → Actions → «Sincronizar datos de la hoja» con <i>force</i>) y vuelve a cargar.';
    return;
  }
  fixes = f.fixes || {};
  $('#app').hidden = false;
  map.invalidateSize();
  fillKinds();
  for (const id of ['#fKind', '#fState', '#fConf', '#fV']) $(id).addEventListener('change', filter);
  $('#q').addEventListener('input', filter);
  filter();
  if (shown[0]) select(shown[0]);
})();
