// «¿Quieres remar cerca de aquí?»: se toca un sitio vacío del mapa (o se pide en Filtros) y salen los tramos cercanos que ahora
// están en su rango ideal. El cálculo es el de /remar-hoy/ (remar-hoy-modelo.js): las dos cosas dicen siempre lo mismo.
import { recommend, validPoint, distance } from './remar-hoy-modelo.js';
import { searchLink } from './remar-hoy-share.js';
import { ensureLevels, flowInfo, flowOf, flowReady } from './flow-levels.js?v=11';
import { getSettings, fmtDist, fmtFlow } from './settings.js?v=3';
import { favorites, wishlist } from './comunidad.js?v=6';
import { abreCapa, cierraCapa } from './atras.js';
import { esc } from './data.js';

const RADII = [50, 100, 200, 300, 500], SHOW = 5, ASK = 200; // ASK: km; más lejos de cualquier río no se pregunta
const GRADES = [[1, 'Hasta I'], [2, 'Hasta II'], [3, 'Hasta III'], [4, 'Hasta IV'], [5, 'Hasta V']];
const KEY = 'rg-cerca'; // { radius, grade } de la última vez, en este navegador
const phone = () => window.innerWidth < 720;

/** sections(): promesa con todos los tramos · open(s): abre uno · closeFilters(): cierra el panel de filtros. */
export function initNear(L, map, { sections, open, closeFilters }) {
  const box = document.createElement('aside'), hint = document.createElement('div'), layer = L.layerGroup().addTo(map);
  box.className = 'near'; box.hidden = true; box.setAttribute('aria-label', '¿Dónde puedo remar hoy?');
  hint.className = 'near-hint'; hint.hidden = true; hint.setAttribute('role', 'status');
  hint.innerHTML = '<span>Toca el mapa donde quieras remar</span> <button type="button" aria-label="Cancelar">×</button>';
  document.querySelector('.searchbox').after(box, hint);
  const max = getSettings().maxGrade, opts = { radius: 100, grade: max >= 1 && max <= 5 ? max : 2 };
  try { const o = JSON.parse(localStorage.getItem(KEY)); if (RADII.includes(o?.radius)) opts.radius = o.radius; if (GRADES.some(([g]) => g === o?.grade)) opts.grade = o.grade; } catch { /* nada */ }
  let point = null, ask = null, picking = false, timer = 0, busy = 0, token = 0;

  // ---- la pregunta, al tocar un sitio vacío
  /** Se ha tocado un tramo, un globo o un grupo: ese toque no era para nosotros. */
  const touched = () => { busy = Date.now(); clearTimeout(timer); };
  map.on('popupopen', (e) => { if (e.popup !== ask) touched(); });
  map.on('dblclick zoomstart movestart', () => clearTimeout(timer));
  let wasOpen = false;
  map.on('preclick', () => { wasOpen = !!(ask && map.hasLayer(ask)); });
  map.on('click', (e) => {
    clearTimeout(timer);
    if (wasOpen) return; // el toque solo cierra la pregunta
    // Se espera por si es un doble toque (zoom) o el tramo tocado avisa después.
    timer = setTimeout(() => { if (Date.now() - busy > 600) at(e.latlng.wrap()); }, 280);
  });
  async function at(ll) {
    if (picking) { pick(false); show([ll.lat, ll.lng]); return; }
    if (!box.hidden) { show([ll.lat, ll.lng], false); return; } // con el panel abierto, tocar mueve el punto
    const mine = timer, all = await sections();
    if (mine !== timer || picking || !box.hidden || !all.some((s) => s.t === 'river' && validPoint(s.p) && distance([ll.lat, ll.lng], s.p) <= ASK)) return;
    const el = document.createElement('div');
    el.className = 'near-ask'; el.innerHTML = '<p>¿Quieres remar cerca de aquí?</p><button type="button" class="btn primary">Ver qué hay hoy</button>';
    el.querySelector('button').addEventListener('click', () => { map.closePopup(ask); show([ll.lat, ll.lng]); });
    ask = L.popup({ className: 'near-pop', closeButton: false, autoPanPaddingTopLeft: [12, 76], autoPanPaddingBottomRight: [12, 12], offset: [0, 2] }).setLatLng(ll).setContent(el).openOn(map);
  }
  function pick(on) { picking = on; hint.hidden = !on; map.getContainer().classList.toggle('near-picking', on); }
  hint.querySelector('button').addEventListener('click', () => pick(false));

  // ---- los tramos cercanos
  function hide() { box.hidden = true; layer.clearLayers(); point = null; document.body.classList.remove('near-open'); }
  function close() { hide(); cierraCapa('cerca'); }
  function show(p, fit = true) {
    if (!validPoint(p)) return;
    point = p; closeFilters(); box.hidden = false; document.body.classList.add('near-open');
    if (phone()) abreCapa('cerca', hide);
    render(fit);
  }
  async function render(fit) {
    const mine = ++token;
    if (!box.querySelector('.near-list')) build();
    draw([]); if (fit) frame();
    const list = box.querySelector('.near-list');
    if (!flowReady()) list.innerHTML = '<p class="near-msg" role="status">Consultando los caudales…</p>';
    const [all, ok] = await Promise.all([sections(), ensureLevels(() => { if (!box.hidden) results(); })]);
    if (mine !== token || !point) return;
    if (!ok) { list.innerHTML = '<p class="near-msg" role="status">No se han podido cargar los caudales. Inténtalo más tarde.</p>'; return; }
    known = all; results();
  }
  let known = [];
  function results() {
    if (!point) return;
    const levels = Object.fromEntries(known.map((s) => [s.id, flowOf(s)]));
    const rows = recommend(known, levels, { point, ...opts, saved: wishlist(), favorites: favorites() }), good = rows.filter((x) => x.candidate), next = RADII.find((r) => r > opts.radius);
    const list = box.querySelector('.near-list');
    list.innerHTML = (good.length
      ? `<p class="near-msg"><b>${good.length}</b> <span>${good.length === 1 ? 'tramo en su rango ideal ahora' : 'tramos en su rango ideal ahora'}</span></p><ol>${good.slice(0, SHOW).map(row).join('')}</ol>`
      : '<p class="near-msg">Ahora no hay ningún tramo cercano en su rango ideal con esta dificultad.</p>')
      + (next && good.length < 3 ? `<button type="button" class="btn near-more" data-radius="${next}"><span>Ampliar a</span> <span>${esc(fmtDist(next, 0))}</span></button>` : '');
    const url = new URL(searchLink(location.origin, { point, ...opts, mode: 'explore' }));
    box.querySelector('.near-all').href = (window.rgPath?.(url.pathname) || url.pathname) + url.search;
    draw(good.slice(0, SHOW));
  }
  const value = (f) => (f.on === 'q' ? fmtFlow(f.v) : getSettings().units.flow === 'cfs' ? `${(f.v * 3.28084).toFixed(2)} ft` : `${f.v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`);
  const row = ({ s, km, flow }) => `<li><button type="button" data-id="${esc(s.id)}"><i style="background:${flowInfo('good').color}"></i><span><b>${esc(s.r)}</b> ${esc(s.s)}<small>${[s.g, value(flow), fmtDist(km, 0)].filter(Boolean).map(esc).join(' · ')}</small></span></button></li>`;
  /** El punto, el radio y los números de la lista, en el mapa. */
  function draw(rows) {
    layer.clearLayers();
    L.circle(point, { radius: opts.radius * 1000, color: '#0f7f79', weight: 2, dashArray: '6 6', fillOpacity: 0.04, interactive: false }).addTo(layer);
    L.circleMarker(point, { radius: 7, color: '#fff', weight: 2.5, fillColor: '#ff7a2f', fillOpacity: 1, interactive: false }).addTo(layer);
    rows.forEach(({ s }, i) => L.marker(s.p, { icon: L.divIcon({ className: 'near-num', html: String(i + 1), iconSize: [24, 24] }), title: `${s.r} · ${s.s}` }).on('click', () => { touched(); open(s); }).addTo(layer));
  }
  function frame() {
    const b = L.latLng(point).toBounds(opts.radius * 2000);
    map.fitBounds(b, phone() ? { paddingTopLeft: [10, 70], paddingBottomRight: [10, window.innerHeight * 0.5] } : { paddingTopLeft: [390, 80], paddingBottomRight: [40, 40] });
  }
  function build() {
    const options = (list, now) => list.map(([v, t]) => `<option value="${v}"${v === now ? ' selected' : ''}>${esc(t)}</option>`).join('');
    box.innerHTML = `<div class="near-head"><h2>Remar cerca de aquí</h2><button type="button" class="close" aria-label="Cerrar">×</button></div>
      <div class="near-opts"><label><span>Distancia</span><select data-k="radius">${options(RADII.map((r) => [r, fmtDist(r, 0)]), opts.radius)}</select></label><label><span>Dificultad</span><select data-k="grade">${options(GRADES, opts.grade)}</select></label></div>
      <div class="near-list" aria-live="polite"></div>
      <p class="near-foot"><a class="near-all" href="/remar-hoy/">Ver todas las opciones</a><small>El caudal es orientativo. Mira la ficha y los peligros antes de ir.</small></p>`;
    const set = (k, v) => { opts[k] = v; box.querySelector(`[data-k=${k}]`).value = String(v); try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch { /* nada */ } results(); if (k === 'radius') frame(); };
    box.querySelector('.close').addEventListener('click', close);
    box.addEventListener('change', (e) => { const k = e.target.dataset.k; if (k) set(k, Number(e.target.value)); });
    box.addEventListener('click', (e) => {
      const more = e.target.closest('[data-radius]'), b = e.target.closest('[data-id]');
      if (more) set('radius', Number(more.dataset.radius)); else if (b) open(known.find((s) => s.id === b.dataset.id));
    });
  }

  // ---- entradas en Filtros
  const msg = document.querySelector('#near-msg');
  document.querySelector('#near-pick').addEventListener('click', () => { closeFilters(); pick(true); });
  document.querySelector('#near-gps').addEventListener('click', () => {
    msg.hidden = false; msg.textContent = 'Buscando tu ubicación…';
    const fail = () => { msg.textContent = 'No se ha podido saber dónde estás. Elige el punto en el mapa.'; };
    if (!navigator.geolocation) { fail(); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => { msg.hidden = true; show([coords.latitude, coords.longitude]); }, fail, { timeout: 12000, maximumAge: 60000 });
  });
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (picking) pick(false); else if (!box.hidden && document.querySelector('#detail').hidden) close(); });
  /** Se está eligiendo el punto y se ha tocado un tramo: vale como punto, no abre su ficha. */
  const takes = (s) => { if (!picking || !s) return false; touched(); pick(false); show(s.p); return true; };
  return { touched, takes };
}
