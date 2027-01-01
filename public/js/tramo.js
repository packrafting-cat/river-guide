// Página completa de un tramo: mapa propio (inicio, fin y trazado por el cauce), visor de fotos
// y botones de compartir. El HTML ya llega completo desde la sincronización; esto solo lo anima.
import './incrustado.js'; // Google y Wikiloc: se cargan al pulsar
import { openGallery, tramoPhotos } from './gallery.js?v=2';
import { flowArrows } from './flow-arrows.js?v=2';
import { drawTrack, hasLandPart, loopToggleHtml, setLoopToggle } from './track-draw.js?v=3';
import { CONFIG, colorFor } from './config.js';
import { baseLayer, mainLayers } from './fondos.js';
import { getSettings, toTemp, fmtDist } from './settings.js?v=3';
import { mountDescents } from './descensos.js?v=8';
import { communityBar, communityBlock, supportBlock, bindCommunity } from './comunidad.js?v=7';
import { riverProfile, gradeBucket, hasEle } from './profile-clean.js?v=3';
import { perfilWait, tiempoWait } from './silueta.js?v=1';
import './grades.js?v=1'; // elegir la dificultad según la fuente
import { hit } from './hit.js?v=3';
import { mountTramoPhotos } from './tramo-fotos.js?v=3';
import { mountTramoDays } from './tramo-dias.js';
import { mountFlow, mountFlowStatus } from './flow-live.js?v=23';

const data = JSON.parse(document.getElementById('tramo-data')?.textContent || '{}');
hit(data.id, 'ficha');
const $ = (q) => document.querySelector(q);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n, d = 0) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
// Trazado por el cauce (si existe); lo usan el mapa, el perfil y el GPX.
const trackPromise = data.track
  ? fetch(`/data/${/^rm-/.test(data.id) ? 'rivermap/' : ''}tracks/${encodeURIComponent(data.id)}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
  : Promise.resolve(null);

// Variantes del tramo (otros embarques y desembarques): su trazado se pide al usarlo.
const vTracks = new Map();
const variantTrack = (id) => {
  if (!vTracks.has(id)) vTracks.set(id, fetch(`/data/tracks/${encodeURIComponent(id)}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return vTracks.get(id);
};
let showVariantOnMap = null;

// ------------------------------------------------------------------ mapa
// Mismas capas que el mapa general: fondo (topográfico, callejero, satélite; por defecto el de /ajustes/),
// «Este tramo» y, opcionales, los puntos de inicio y los trazados de los demás tramos.
const el = document.getElementById('tr-map');
if (el && window.L && data.start) {
  const mains = mainLayers(L), baseId = getSettings().base;
  const base = mains.byId[baseId] || baseLayer(L, baseId);
  const map = L.map(el, { layers: [base], scrollWheelZoom: false, preferCanvas: true });
  L.control.scale({ imperial: getSettings().units?.dist === 'mi', metric: getSettings().units?.dist !== 'mi', position: 'bottomleft' }).addTo(map);
  const own = L.layerGroup().addTo(map);
  const others = L.layerGroup();
  const otherTracks = L.layerGroup();
  L.control.layers(mains.named,
    { 'Este tramo': own, 'Puntos de inicio (otros tramos)': others, 'Trazados (otros tramos)': otherTracks }, { position: 'topright' }).addTo(map);
  if (!mains.byId[baseId]) map.on('baselayerchange', () => map.removeLayer(base)); // venía de un mapa del desplegable del mapa general

  const pts = [data.start];
  let straightArrow = null;
  if (data.end) {
    pts.push(data.end);
    const straight = L.polyline([data.start, data.end], { color: '#0b2230', weight: 4, opacity: 0.75, dashArray: '10 8' }).addTo(own);
    // Sin track, una flecha a mitad de la línea recta; con track, se quita al dibujar las del track.
    straightArrow = flowArrows(L, [data.start, data.end], { color: '#0b2230', count: 1 }).addTo(own);
    straight.bindTooltip('Línea recta de embarque a desembarque (no es el recorrido)', { sticky: true });
  }
  const startMk = L.circleMarker(data.start, { radius: 9, color: '#fff', weight: 2, fillColor: data.color || '#19a7a0', fillOpacity: 1 })
    .bindTooltip('Inicio (embarque)').addTo(own);
  const endMk = data.end && L.circleMarker(data.end, { radius: 7, color: '#fff', weight: 2, fillColor: '#c0392b', fillOpacity: 1 })
    .bindTooltip('Fin (desembarque)').addTo(own);
  // 52 · Rápidos, peligros, presas y porteos con su PK.
  const PT = { hazard: '⚠️', rapid: '🌊', weir: '🧱', portage: '🚶', putin: '🟢', takeout: '🔴', escape: '🚪', bridge: '🌉', water: '🚰', camp: '⛺', info: '📍' };
  const pkTxt = (k) => (k == null ? '' : `PK ${String(Math.round(k * 10) / 10).replace('.', ',')} · `);
  const hx = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  for (const p of data.points || []) {
    L.marker([p.la, p.lo], { icon: L.divIcon({ className: `pt-marker pt-${p.t}`, html: PT[p.t] || '📍', iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: false })
      .bindTooltip(`${pkTxt(p.pk)}${hx(p.n || '')}${p.g ? ` (${hx(p.g)})` : ''}`).addTo(own);
  }
  // Pulsar una fila de la tabla de puntos centra el mapa en ese punto (como en Trailcode).
  let ptMk = null;
  for (const tr of document.querySelectorAll('#puntos tr[data-ll]')) {
    const go = (e) => {
      if (e.target.closest('a')) return;
      const ll = tr.dataset.ll.split(',').map(Number);
      ptMk?.remove();
      ptMk = L.circleMarker(ll, { radius: 16, color: '#ffd400', weight: 3, fill: false, interactive: false }).addTo(map);
      map.setView(ll, Math.max(map.getZoom(), 15));
      document.getElementById('mapa')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.querySelectorAll('#puntos tr.on').forEach((x) => x.classList.remove('on'));
      tr.classList.add('on');
    };
    tr.addEventListener('click', go);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
  }
  // El tramo siempre por encima de los demás; los puntos de embarque y desembarque, arriba del todo.
  const ownToFront = () => {
    own.eachLayer((l) => { if (l instanceof L.Path && !(l instanceof L.CircleMarker)) l.bringToFront(); });
    startMk.bringToFront(); endMk?.bringToFront();
  };
  if (pts.length > 1) map.fitBounds(pts, { paddingTopLeft: [50, 56], paddingBottomRight: [50, 40], maxZoom: 14 });
  else map.setView(data.start, 12);
  // Rueda del ratón solo cuando el mapa tiene el foco (para no atrapar el scroll de la página).
  map.on('focus click', () => map.scrollWheelZoom.enable());
  map.on('blur mouseout', () => map.scrollWheelZoom.disable());

  if (data.track) {
    // En las circulares sin reparto en la página (generada antes que la ficha), se mira la ficha actual.
    const splitP = data.split || (data.split !== undefined && !data.loop) ? Promise.resolve(data.split)
      : fetch(CONFIG.sectionUrl(data.id)).then((r) => (r.ok ? r.json() : null)).then((d) => d?.split || null).catch(() => null);
    Promise.all([trackPromise, splitP]).then(([t, split]) => {
      if (!t?.coords?.length) return;
      if (straightArrow) own.removeLayer(straightArrow);
      // En las rutas circulares se dibuja solo el río; el botón junto a «↻ Ruta circular» añade la vuelta.
      const trackGroup = L.layerGroup().addTo(own);
      const paint = (full) => {
        trackGroup.clearLayers();
        const r = drawTrack(L, trackGroup, t, split, { full });
        ownToFront();
        legendLand(r.split && !r.landHidden, r.canal, r.how);
        // La leyenda sale de la sincronización, que no siempre sabe si el track es un GPX (los de Wikiloc): se corrige aquí.
        if (lgTrack) lgTrack.parentElement.lastChild.textContent = t.source === 'GPX' ? (r.landHidden ? 'Track GPS: tramo por el río' : 'Track GPS del descenso') : 'Cauce (OpenStreetMap, orientativo)';
        return r;
      };
      const lgTrack = [...document.querySelectorAll('.tr-legend .lg-line')].find((i) => !i.classList.length || i.className === 'lg-line');
      const { landHidden, line } = paint(false);
      const fit = (full) => map.fitBounds(L.latLngBounds(full ? t.coords : line.getLatLngs()).extend(pts), { paddingTopLeft: [50, 56], paddingBottomRight: [50, 40], maxZoom: 15 });
      map.invalidateSize();
      fit(!landHidden);
      if (hasLandPart(split)) {
        // Las fichas generadas antes de este botón no lo traen: se añade junto a la etiqueta.
        let btn = document.querySelector('[data-loop-full]');
        const badge = document.querySelector('.loop-badge');
        if (!btn && badge) {
          badge.insertAdjacentHTML('afterend', loopToggleHtml(split));
          btn = document.querySelector('[data-loop-full]');
        }
        btn?.addEventListener('click', () => {
          const full = btn.getAttribute('aria-pressed') !== 'true';
          setLoopToggle(btn, split, full);
          paint(full);
          fit(full);
          document.getElementById('mapa')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
    }).catch(() => {});
  }

  // Variantes: «Ver en el mapa» dibuja su recorrido (morado, discontinuo) con su embarque y desembarque.
  if (data.variants?.length) {
    const vLayer = L.layerGroup().addTo(map);
    showVariantOnMap = async (id) => {
      const v = data.variants.find((x) => x.id === id);
      if (!v) return;
      vLayer.clearLayers();
      const t = v.track ? await variantTrack(id) : null;
      const line = t?.coords?.length > 1 ? t.coords : [v.start, v.end].filter(Boolean);
      const name = `<b>Variante</b><br>${esc(v.n)}${v.km ? ` · ${fmt(v.km, 1)} km` : ''}`;
      if (line.length > 1) L.polyline(line, { color: '#7b3fa0', weight: 5, opacity: 0.85, dashArray: '9 7' }).bindTooltip(name, { sticky: true }).addTo(vLayer);
      if (v.start) L.circleMarker(v.start, { radius: 8, color: '#fff', weight: 2, fillColor: '#7b3fa0', fillOpacity: 1 }).bindTooltip(`${name}<br>Embarque alternativo`).addTo(vLayer);
      if (v.end) L.circleMarker(v.end, { radius: 7, color: '#7b3fa0', weight: 3, fillColor: '#fff', fillOpacity: 1 }).bindTooltip(`${name}<br>Desembarque alternativo`).addTo(vLayer);
      map.fitBounds(L.latLngBounds(line).extend(pts), { paddingTopLeft: [50, 56], paddingBottomRight: [50, 40], maxZoom: 15 });
      document.getElementById('mapa')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.querySelectorAll('.tr-variants li.on').forEach((x) => x.classList.remove('on'));
      document.querySelector(`.tr-variants li[data-v="${CSS.escape(id)}"]`)?.classList.add('on');
    };
  }

  // Capas de los demás tramos: se cargan la primera vez que se activan; la elección se recuerda.
  const KEY = 'rg-capa-ficha';
  let index = null, tracksAll = null;
  const goTo = async (id) => {
    const d = await fetch(CONFIG.sectionUrl(id)).then((r) => r.json()).catch(() => null);
    if (d?.page) location.href = window.rgPath ? window.rgPath(d.page) : d.page;
  };
  async function fillOthers() {
    if (others.getLayers().length) return;
    index ||= await fetch(CONFIG.dataUrl).then((r) => r.json()).catch(() => []);
    for (const s of index) {
      if (s.id === data.id || !s.p) continue;
      L.circleMarker(s.p, { radius: 6, weight: 1.5, color: '#fff', fillColor: colorFor(s), fillOpacity: s.ok ? 0.9 : 0.5 })
        .bindTooltip(`<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}`, { direction: 'top', offset: [0, -4] })
        .on('click', () => goTo(s.id)).addTo(others);
    }
  }
  async function fillTracks() {
    if (otherTracks.getLayers().length) return;
    index ||= await fetch(CONFIG.dataUrl).then((r) => r.json()).catch(() => []);
    tracksAll ||= await fetch('/data/tracks-all.json').then((r) => r.json()).catch(() => ({}));
    for (const s of index) {
      const t = tracksAll[s.id];
      if (!t || s.id === data.id) continue;
      L.polyline(t.c, { color: colorFor(s), weight: 3.5, opacity: s.ok ? 0.85 : 0.5, dashArray: t.g ? null : '7 6' })
        .bindTooltip(`<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}<br><small>${t.g ? 'Track GPS' : 'Por el cauce (OpenStreetMap)'}</small>`, { sticky: true })
        .on('click', () => goTo(s.id)).addTo(otherTracks);
    }
  }
  const saved = (() => { try { return (localStorage.getItem(KEY) || '').split(',').filter(Boolean); } catch { return []; } })();
  const on = new Set(saved);
  const save = () => { try { localStorage.setItem(KEY, [...on].join(',')); } catch { /* sin almacenamiento */ } };
  map.on('overlayadd overlayremove', async (e) => {
    const k = e.layer === others ? 'puntos' : e.layer === otherTracks ? 'trazados' : null;
    if (!k) return;
    if (e.type === 'overlayadd') { on.add(k); if (k === 'puntos') await fillOthers(); else await fillTracks(); ownToFront(); }
    else on.delete(k);
    save();
  });
  if (on.has('trazados')) map.addLayer(otherTracks);
  if (on.has('puntos')) map.addLayer(others);
}

/** Añade a la leyenda la línea de la parte en tierra (o por el canal), o la quita si no se dibuja. */
function legendLand(show, canal, how) {
  const ul = document.querySelector('.tr-legend');
  if (!ul) return;
  ul.querySelector('.lg-land, .lg-canal')?.closest('li')?.remove();
  if (!show) return;
  const li = document.createElement('li');
  li.innerHTML = canal
    ? '<i class="lg-line lg-canal"></i>Vuelta por el canal (en el agua)'
    : `<i class="lg-line lg-land"></i>Aproximación o vuelta ${how} (fuera del río)`;
  const arrow = ul.querySelector('.lg-arrow')?.closest('li');
  ul.insertBefore(li, arrow || null);
}

// ------------------------------------------------------------------ fotos
const photos = tramoPhotos({ ...data, river: data.title, section: '' });
const albums = data.albums || [];
document.querySelector('[data-gallery]')?.addEventListener('click', () => openGallery(photos, 0, { albums }));
document.querySelector('.tr-gal')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-i]');
  if (b) openGallery(photos, Number(b.dataset.i), { albums });
});
// Galería: 3 fotos y el resto con «Ver más».
document.querySelector('[data-gal-more]')?.addEventListener('click', (e) => {
  const b = e.currentTarget;
  const open = b.getAttribute('aria-expanded') !== 'true';
  document.querySelectorAll('.tr-gal .gal-more').forEach((x) => { x.hidden = !open; });
  b.setAttribute('aria-expanded', String(open));
  b.textContent = open ? 'Ver menos fotos' : `Ver más fotos (${document.querySelectorAll('.tr-gal .gal-more').length})`;
});
// «¿Tienes información?»: abre el formulario de corrección de la comunidad si está; si no, el correo.
document.querySelector('[data-share-info]')?.addEventListener('click', (e) => {
  const fix = document.querySelector('[data-fix]');
  if (fix) { e.preventDefault(); fix.click(); }
});
document.querySelectorAll('[data-mosaic]').forEach((b) => b.addEventListener('click', () => openGallery(photos, 0, { mosaic: true, albums })));

// ------------------------------------------------------------------ compartir
document.querySelector('[data-copy]')?.addEventListener('click', async (e) => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = '¡Copiado!'; }
  catch { b.textContent = b.dataset.copy; return; }
  setTimeout(() => { b.textContent = 'Copiar enlace'; }, 2000);
});
const native = document.querySelector('[data-native]');
if (native && navigator.share) {
  native.hidden = false;
  native.addEventListener('click', () => navigator.share({ title: data.title, url: data.url }).catch(() => {}));
}

// ------------------------------------------------------------------ perfil altimétrico
const R = 6371;
function dist(a, b) {
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]), dLon = toRad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Reparte n puntos a distancias iguales a lo largo de una línea. */
function resample(coords, n) {
  const acc = [0];
  for (let i = 1; i < coords.length; i++) acc.push(acc[i - 1] + dist(coords[i - 1], coords[i]));
  const total = acc[acc.length - 1];
  const out = [];
  for (let k = 0; k < n; k++) {
    const d = (total * k) / (n - 1);
    let i = acc.findIndex((x) => x >= d);
    if (i <= 0) { out.push({ p: coords[0], d: 0 }); continue; }
    const f = (d - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1);
    out.push({ p: [coords[i - 1][0] + f * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + f * (coords[i][1] - coords[i - 1][1])], d });
  }
  return out;
}

/**
 * Pendiente máxima (m/km) en una ventana deslizante de 1 km (o un cuarto del tramo si es corto).
 * Las altitudes se suavizan antes (mediana de 9) para que el ruido del GPS no invente desniveles.
 */
function topGradient(d, ele, km) {
  if (!km || ele.length < 5) return null;
  const sm = ele.map((e, i) => { const w = ele.slice(Math.max(0, i - 4), i + 5).sort((a, b) => a - b); return w[w.length >> 1]; });
  const win = Math.min(1, km / 4);
  let best = null;
  for (let i = 0, j = 0; i < d.length; i++) {
    while (j < d.length && d[j] - d[i] < win) j++;
    if (j >= d.length) break;
    const g = (sm[i] - sm[j]) / (d[j] - d[i]);
    if (!best || g > best.g) best = { g, from: d[i], win: d[j] - d[i] };
  }
  return best && best.g > 0 ? best : null;
}

// ------------------------------------------------------------------ ¿mucha o poca pendiente?
// Compara la pendiente del tramo con las de la guía (/data/pendientes.json, de los GPX de todos los
// tramos de río) y con las de su misma clase de dificultad.
const gradStatsPromise = fetch('/data/pendientes.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
async function gradientContext(box, grad, top) {
  const st = await gradStatsPromise;
  if (!st?.sorted?.length || !(grad > 0) || data.flatwater || (data.kind && data.kind !== 'river')) return;
  const below = st.sorted.filter((g) => g < grad).length;
  const pct = Math.round((below / st.sorted.length) * 100);
  const b = gradeBucket(data.gmin, data.gmax);
  const c = b ? st.classes?.[b] : null;
  const cg = c && c.grad.n >= 8 ? c.grad : null;
  const verdict = !cg ? '' : grad > cg.p75 ? 'Más pendiente de lo habitual para su clase.' : grad < cg.p25 ? 'Menos pendiente de lo habitual para su clase.' : 'Dentro de lo habitual para su clase.';
  // Escala: caja = la mitad central de su clase (p25–p75), bigotes = p10–p90, punto = este tramo.
  const max = Math.max(cg ? cg.p90 * 1.25 : 0, grad * 1.1, st.all.grad.p90);
  const W = 600, H = 46, L = 8, Rr = 8;
  const X = (v) => L + (Math.min(v, max) / max) * (W - L - Rr);
  const ticks = [0, 5, 10, 20, 30, 50, 80].filter((t) => t <= max);
  const svg = `<svg class="tr-gscale" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pendiente media del tramo comparada con su clase">
    ${ticks.map((t) => `<line x1="${X(t)}" x2="${X(t)}" y1="8" y2="30" stroke="#dde5ea"/><text x="${X(t)}" y="${H - 2}" text-anchor="middle" font-size="11" fill="#6b7a84">${t}</text>`).join('')}
    ${cg ? `<line x1="${X(cg.p10)}" x2="${X(cg.p90)}" y1="19" y2="19" stroke="#9fb6c3" stroke-width="2"/><rect x="${X(cg.p25)}" y="12" width="${Math.max(2, X(cg.p75) - X(cg.p25))}" height="14" rx="3" fill="#cfe2ec" stroke="#7fa3b6"/><line x1="${X(cg.p50)}" x2="${X(cg.p50)}" y1="12" y2="26" stroke="#4f7d94" stroke-width="2"/>` : ''}
    <circle cx="${X(grad)}" cy="19" r="7" fill="#e0671f" stroke="#fff" stroke-width="2"/>
  </svg>`;
  const ref = data.profileRef;
  const div = document.createElement('div');
  div.className = 'tr-gctx';
  div.innerHTML = `<h4>¿Mucha o poca pendiente?</h4>
    <p><span>Más pendiente que el ${pct} % de los tramos de la guía.</span>${cg ? ` <span>Lo habitual en clase ${c.label}: de ${fmt(cg.p25, 1)} a ${fmt(cg.p75, 1)} m/km.</span> <b>${verdict}</b>` : ''}</p>
    ${svg}
    <p class="note">${cg ? '<span>Punto naranja: este tramo. Caja: la mitad central de los tramos de su clase en la guía; línea: del 10 % al 90 %. Pendiente media en m/km.</span>' : '<span>Pendiente media en m/km.</span>'}
    ${ref?.grad ? ` <span>RiverApp: ${fmt(ref.grad, 1)} m/km de media${ref.top ? ` y ${fmt(ref.top, 1)} m/km de máxima` : ''}.</span>` : ''}
    <span>La pendiente orienta pero no lo decide todo: con mucho caudal (como el Colorado en el Grand Canyon) hay rápidos de clase III-IV con menos de 2 m/km, y un río suave puede tener un solo paso difícil.</span>
    <a href="${(location.pathname.match(/^\/(en|ca|fr|it|pl)\//)?.[0] || '/')}fuentes/#pendiente-y-dificultad">Cómo lo calculamos y fuentes →</a></p>`;
  box.appendChild(div);
}

// 52 · Rápidos, peligros, presas y porteos marcados en el perfil.
const PMARK = { rapid: ['🌊', 'Rápido', 'rápidos'], hazard: ['⚠️', 'Peligro', 'peligros'], weir: ['🧱', 'Presa / azud', 'presas'], portage: ['🚶', 'Porteo', 'porteos'], putin: ['🟢', 'Embarque alternativo', 'embarques alternativos'], takeout: ['🔴', 'Desembarque alternativo', 'desembarques alternativos'] };
/** Km a lo largo de la línea (misma medida que el eje del perfil) y distancia del punto a ella. */
function along(coords, p) {
  const kx = Math.cos((p[0] * Math.PI) / 180) * 111.32, ky = 110.574;
  let acc = 0, best = { k: 0, off: Infinity };
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i], seg = dist(a, b);
    const vx = (b[1] - a[1]) * kx, vy = (b[0] - a[0]) * ky, px = (p[1] - a[1]) * kx, py = (p[0] - a[0]) * ky, L2 = vx * vx + vy * vy;
    const u = L2 ? Math.max(0, Math.min(1, (px * vx + py * vy) / L2)) : 0;
    const off = Math.hypot(u * vx - px, u * vy - py);
    if (off < best.off) best = { k: acc + u * seg, off };
    acc += seg;
  }
  return best;
}
/** Puntos clave del tramo situados sobre la línea del perfil, con su fila (nivel) para no taparse. */
function profileMarks(line, kmAll, xOf) {
  if (!line || !data.points?.length) return { marks: [], levels: 0 };
  const marks = [];
  for (const p of data.points) {
    if (!PMARK[p.t] || p.la == null) continue;
    const a = along(line, [p.la, p.lo]);
    if (a.off > 0.4) continue;
    marks.push({ p, d: Math.max(0, Math.min(kmAll, a.k)) });
  }
  marks.sort((a, b) => a.d - b.d);
  // Hasta 3 filas; si no cabe en ninguna, se suma al icono más cercano (que muestra un contador).
  const last = [], heads = [];
  const RANK = { hazard: 0, weir: 1, portage: 2, rapid: 3, takeout: 4, putin: 5 };
  for (const m of marks) {
    m.x = xOf(m.d);
    const lv = last.findIndex((h) => m.x - h.x >= 19);
    if (lv >= 0 || last.length < 3) {
      const l = lv >= 0 ? lv : last.length;
      m.lv = l; m.group = [m]; last[l] = m; heads.push(m);
    } else {
      const h = last.reduce((a, b) => (Math.abs(m.x - a.x) <= Math.abs(m.x - b.x) ? a : b));
      h.group.push(m);
      if (RANK[m.p.t] < RANK[h.p.t]) h.icon = m.p.t; // el icono del grupo, el del punto más serio
    }
  }
  return { marks: heads, all: marks, levels: heads.length ? last.length : 0 };
}

function drawProfile(box, pts, ele, km, kind, from = 0, to = ele.length - 1, line = null) {
  const straight = kind === 'straight';
    // El río va de «from» a «to»; antes puede haber una aproximación y después una vuelta (rutas
    // circulares): se dibujan en discontinuo y no cuentan para el desnivel ni la pendiente.
    const partial = from > 0 || to < ele.length - 1;
    const kmAll = km;
    const eleR = ele.slice(from, to + 1);
    const d0 = pts[from].d;
    km = pts[to].d - d0;
    const max = Math.max(...ele), min = Math.min(...ele);
    const drop = eleR[0] - eleR[eleR.length - 1];
    const W = 600, P = { l: 44, r: 10, t: 12, b: 26 };
    const x = (d) => P.l + (d / (kmAll || 1)) * (W - P.l - P.r);
    // Con puntos, una franja arriba (una fila por nivel) y una línea discontinua hasta el perfil.
    const { marks, all, levels } = straight ? { marks: [], all: [], levels: 0 } : profileMarks(line, kmAll, x);
    const band = levels ? levels * 19 + 6 : 0;
    P.t += band;
    const H = 190 + band;
    const span = Math.max(20, max - min);
    const lo = min - span * 0.1, hi = max + span * 0.1;
    const y = (e) => P.t + (1 - (e - lo) / (hi - lo)) * (H - P.t - P.b);
    const seg = (a, b) => ele.slice(a, b + 1).map((e, i) => `${i ? 'L' : 'M'}${x(pts[a + i].d).toFixed(1)},${y(e).toFixed(1)}`).join('');
    const path = seg(from, to);
    const other = [from > 0 ? seg(0, from) : '', to < ele.length - 1 ? seg(to, ele.length - 1) : ''].join('');
    const area = `${path}L${x(pts[to].d).toFixed(1)},${H - P.b}L${x(d0).toFixed(1)},${H - P.b}Z`;
    const ticks = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15];
    const top = straight ? null : topGradient(pts.slice(from, to + 1).map((p) => p.d - d0), eleR, km);
    const pct = (mkm) => fmt(mkm / 10, 1);
    const stats = `
      <dl class="tr-pstats">
        <div><dt>Embarque</dt><dd>${fmt(eleR[0])} m</dd></div>
        <div><dt>Desembarque</dt><dd>${fmt(eleR[eleR.length - 1])} m</dd></div>
        <div><dt>Desnivel <small>(drop)</small></dt><dd>${fmt(drop)} m</dd></div>
        <div><dt>Pendiente media <small>(gradient)</small></dt><dd>${fmt(drop / (km || 1), 1)} m/km · ${pct(drop / (km || 1))} %</dd></div>
        ${top ? `<div title="Tramo de ${fmt(top.win, top.win < 1 ? 1 : 0)} km con más pendiente"><dt>Pendiente máx. <small>(top gradient)</small></dt><dd>${fmt(top.g, 1)} m/km · ${pct(top.g)} % <small>km ${fmt(top.from, 1)}–${fmt(top.from + top.win, 1)}</small></dd></div>` : ''}
      </dl>`;
    if (straight) {
      box.innerHTML = `${stats}<p class="note">El perfil completo aparecerá cuando el tramo tenga trazado por el cauce. Pendiente calculada con ${fmt(km, 1)} km de recorrido. Altitudes vía <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>.</p>`;
      gradientContext(box, drop / (km || 1), null);
      return;
    }
    box.innerHTML = `${stats}
      <svg class="tr-psvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Perfil altimétrico: de ${fmt(ele[0])} m a ${fmt(ele[ele.length - 1])} m en ${fmt(km, 1)} km">
        ${ticks.map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)} m</text>`).join('')}
        <path d="${area}" class="area"/><path d="${path}" class="line"/>${other ? `<path d="${other}" class="line" style="stroke:#8a97a0;stroke-dasharray:4 4;stroke-width:1.5;fill:none"/>` : ''}
        <circle cx="${x(d0)}" cy="${y(eleR[0])}" r="5" class="pin"/><circle cx="${x(pts[to].d)}" cy="${y(eleR[eleR.length - 1])}" r="5" class="pout"/>
        <text x="${P.l}" y="${H - 6}">0 km</text><text x="${W - P.r}" y="${H - 6}" text-anchor="end">${fmt(kmAll, 1)} km</text>
        ${marks.map((m) => {
          const eAt = (d) => {
            let i = pts.findIndex((q) => q.d >= d);
            if (i < 0) i = pts.length - 1;
            return i > 0 ? ele[i - 1] + ((d - pts[i - 1].d) / ((pts[i].d - pts[i - 1].d) || 1)) * (ele[i] - ele[i - 1]) : ele[0];
          };
          const desc = (q) => `${q.p.pk != null ? `PK ${fmt(q.p.pk, 2)} · ` : ''}${PMARK[q.p.t][1]}${q.p.n ? `: ${q.p.n}` : ''}${q.p.g ? ` (${q.p.g})` : ''}`;
          const txt = m.group.map(desc).join('\n');
          const ico = PMARK[m.icon || m.p.t][0], t = m.icon || m.p.t;
          const cy = 12 + 9 + m.lv * 19, cx = m.x.toFixed(1);
          // Una línea discontinua por punto del grupo hasta su sitio en el perfil.
          const legs = m.group.map((q) => `<line x1="${cx}" x2="${q.x.toFixed(1)}" y1="${cy + 9}" y2="${y(eAt(q.d)).toFixed(1)}" class="pmk-l"/><circle cx="${q.x.toFixed(1)}" cy="${y(eAt(q.d)).toFixed(1)}" r="3" class="pmk-d"/>`).join('');
          const n = m.group.length;
          return `<g class="pmk pmk-${t}" data-ll="${m.p.la},${m.p.lo}" tabindex="0" role="button" aria-label="${esc(txt.replace(/\n/g, ' · '))}"><title>${esc(txt)}</title>${legs}
            <circle cx="${cx}" cy="${cy}" r="9" class="pmk-c"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" class="pmk-i">${ico}</text>${n > 1 ? `<circle cx="${(m.x + 8).toFixed(1)}" cy="${cy - 7}" r="6" class="pmk-n"/><text x="${(m.x + 8).toFixed(1)}" y="${cy - 4}" text-anchor="middle" class="pmk-nt">${n}</text>` : ''}</g>`;
        }).join('')}
      </svg>
      ${marks.length ? `<p class="tr-plegend">${Object.entries(PMARK).map(([t, [ico, lab, pl]]) => {
        const n = all.filter((m) => m.p.t === t).length;
        return n ? `<span>${ico} ${n} ${n === 1 ? lab.split(' /')[0].toLowerCase() : pl}</span>` : '';
      }).filter(Boolean).join(' · ')} <small>· Pulsa un icono para verlo en la tabla y en el mapa.</small></p>` : ''}
      <p class="note">${kind === 'gps' ? `Altitudes del track GPS grabado durante el descenso, filtradas para que el río siempre baje (se quitan los picos del GPS en los cañones).${partial ? ` El GPX incluye ${from > 0 && to < ele.length - 1 ? 'aproximación y vuelta' : from > 0 ? 'una aproximación o subida a pie' : 'la vuelta'} fuera del río (línea discontinua): el río son ${fmt(km, 1)} km, del km ${fmt(d0, 1)} al ${fmt(pts[to].d, 1)}, y solo eso cuenta para el desnivel y la pendiente.` : ''}` : `Calculado sobre el trazado por el cauce (OpenStreetMap). Altitudes orientativas del modelo digital del terreno vía <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>, filtradas para que el río siempre baje.`}</p>`;
    gradientContext(box, drop / (km || 1), top?.g);
    bindProfileMarks(box);
}

/** Icono del perfil ↔ fila de la tabla de puntos (y, a través de la fila, el mapa). */
function bindProfileMarks(box) {
  const rowOf = (ll) => document.querySelector(`#puntos tr[data-ll="${ll}"]`);
  const markOf = (ll) => box.querySelector(`.pmk[data-ll="${ll}"]`);
  for (const g of box.querySelectorAll('.pmk')) {
    const go = () => {
      box.querySelectorAll('.pmk.on').forEach((x) => x.classList.remove('on'));
      g.classList.add('on');
      const row = rowOf(g.dataset.ll);
      if (!row) return;
      row.click(); // centra el mapa en el punto y marca la fila
      row.classList.add('on');
    };
    g.addEventListener('click', go);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  }
  for (const tr of document.querySelectorAll('#puntos tr[data-ll]')) {
    tr.addEventListener('mouseenter', () => markOf(tr.dataset.ll)?.classList.add('hl'));
    tr.addEventListener('mouseleave', () => markOf(tr.dataset.ll)?.classList.remove('hl'));
  }
}

// La página trae «Calculando…» y «Cargando…» escritos: aquí pasan a silueta, con el alto de lo que va a llegar.
for (const [id, html] of [['#tr-profile', perfilWait], ['#tr-weather', tiempoWait]]) { const box = $(id); if (box) box.innerHTML = html(); }

async function profile(trackP = trackPromise, ctx = data) {
  const box = $('#tr-profile');
  if (!box) return;
  const t = await trackP;
  let line = t?.coords?.length > 1 ? t.coords : null;
  const straight = !line;
  if (!line && ctx.start && ctx.end) line = [ctx.start, ctx.end];
  if (!line) { box.innerHTML = '<p class="note">Sin coordenadas de desembarque: no se puede calcular el perfil.</p>'; return; }
  // Sin trazado por el cauce, una línea recta cruzaría montañas: solo se dan la altitud de
  // embarque y desembarque y la pendiente media con los km de la hoja.
  // Track GPS con altitud: perfil directo, sin pedir altitudes a nadie.
  if (t?.ele && t.ele.length === t.coords?.length && (hasEle(t.ele) || (ctx.kind && ctx.kind !== 'river'))) {
    // GPX grabado aguas arriba (split.rev, ajuste manual en track-split.mjs): se recorre al revés para que
    // el perfil vaya del embarque al desembarque y el río sea la parte que baja.
    const rev = !!ctx.split?.rev;
    const coords = rev ? [...t.coords].reverse() : t.coords, ele = rev ? [...t.ele].reverse() : t.ele;
    if (rev) line = coords;
    let acc = 0;
    const raw = coords.map((p, i) => { if (i) acc += dist(coords[i - 1], p); return { d: acc, e: ele[i] }; }).filter((x) => x.e != null);
    const pr = riverProfile(raw.map((x) => x.d), raw.map((x) => x.e), { loop: !!ctx.loop, river: !ctx.kind || ctx.kind === 'river' });
    drawProfile(box, pr.d.map((d) => ({ d })), pr.e, pr.d[pr.d.length - 1], 'gps', pr.from, pr.to, line);
    return;
  }
  const pts = straight ? [{ p: ctx.start, d: 0 }, { p: ctx.end, d: ctx.km || dist(ctx.start, ctx.end) }] : resample(line, 80);
  try {
    const q = new URLSearchParams({ latitude: pts.map((x) => x.p[0].toFixed(5)).join(','), longitude: pts.map((x) => x.p[1].toFixed(5)).join(',') });
    const res = await fetch(`https://api.open-meteo.com/v1/elevation?${q}`);
    const { elevation } = await res.json();
    if (!elevation?.length) throw new Error('sin datos');
    // Suaviza el ruido del modelo digital del terreno (el río siempre baja).
    // El modelo del terreno (~90 m) mezcla el cauce con las laderas: mediana móvil y, como el
    // agua siempre baja, cada punto no puede estar más alto que los anteriores.
    if (straight) { drawProfile(box, pts, elevation, pts[pts.length - 1].d, 'straight'); return; }
    const pr = riverProfile(pts.map((x) => x.d), elevation);
    drawProfile(box, pr.d.map((d) => ({ d })), pr.e, pr.d[pr.d.length - 1], 'osm', 0, pr.e.length - 1, line);
  } catch {
    box.innerHTML = '<p class="note">No se ha podido calcular el perfil ahora mismo.</p>';
  }
}

// ------------------------------------------------------------------ previsión meteorológica
const WMO = [[0, '☀️', 'Despejado'], [1, '🌤️', 'Poco nuboso'], [2, '⛅', 'Nubes y claros'], [3, '☁️', 'Cubierto'], [45, '🌫️', 'Niebla'], [48, '🌫️', 'Niebla'],
  [51, '🌦️', 'Llovizna'], [53, '🌦️', 'Llovizna'], [55, '🌦️', 'Llovizna'], [56, '🌧️', 'Llovizna helada'], [57, '🌧️', 'Llovizna helada'],
  [61, '🌧️', 'Lluvia débil'], [63, '🌧️', 'Lluvia'], [65, '🌧️', 'Lluvia fuerte'], [66, '🌧️', 'Lluvia helada'], [67, '🌧️', 'Lluvia helada'],
  [71, '🌨️', 'Nieve débil'], [73, '🌨️', 'Nieve'], [75, '❄️', 'Nieve fuerte'], [77, '🌨️', 'Granos de nieve'], [80, '🌦️', 'Chubascos'], [81, '🌧️', 'Chubascos'],
  [82, '⛈️', 'Chubascos fuertes'], [85, '🌨️', 'Chubascos de nieve'], [86, '🌨️', 'Chubascos de nieve'], [95, '⛈️', 'Tormenta'], [96, '⛈️', 'Tormenta con granizo'], [99, '⛈️', 'Tormenta con granizo']];
const wmo = (c) => WMO.find((w) => w[0] === c) || [c, '🌡️', ''];

async function weather() {
  const box = $('#tr-weather');
  if (!box || !data.start) { if (box) box.innerHTML = '<p class="note">Sin coordenadas.</p>'; return; }
  try {
    const q = new URLSearchParams({ latitude: data.start[0], longitude: data.start[1], timezone: 'auto', forecast_days: 7,
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max' });
    const d = (await (await fetch(`https://api.open-meteo.com/v1/forecast?${q}`)).json()).daily;
    box.innerHTML = `<ol class="tr-days">${d.time.map((t, i) => {
      const [, icon, label] = wmo(d.weather_code[i]);
      const day = new Date(`${t}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' });
      return `<li title="${esc(label)}"><b>${esc(i === 0 ? 'Hoy' : day)}</b><span class="wi" aria-hidden="true">${icon}</span><span class="wl">${esc(label)}</span>
        <span class="tt">${fmt(toTemp(d.temperature_2m_max[i]))}° <small>${fmt(toTemp(d.temperature_2m_min[i]))}°</small></span>
        <span class="pp">💧 ${fmt(d.precipitation_sum[i], 1)} mm${d.precipitation_probability_max?.[i] != null ? ` · ${d.precipitation_probability_max[i]}%` : ''}</span>
        <span class="ww">💨 ${getSettings().units.dist === 'mi' ? `${fmt(d.wind_speed_10m_max[i] * 0.621371)} mph` : `${fmt(d.wind_speed_10m_max[i])} km/h`}</span></li>`;
    }).join('')}</ol>`;
  } catch {
    box.innerHTML = '<p class="note">No se ha podido cargar la previsión ahora mismo.</p>';
  }
}

// ------------------------------------------------------------------ descargas GPX y KML
function download(name, text, type = 'application/gpx+xml') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const xml = (v) => esc(v).replace(/&#39;/g, '&apos;');
const wpt = (p, name) => `  <wpt lat="${p[0]}" lon="${p[1]}"><name>${xml(name)}</name></wpt>\n`;
function gpx(points, trk) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="The River Guide by Packrafting.cat" xmlns="http://www.topografix.com/GPX/1/1">\n  <metadata><name>${xml(data.title)}</name><link href="${xml(data.url)}"/></metadata>\n`
    + points + (trk ? `  <trk><name>${xml(data.title)}</name><trkseg>\n${trk.map((p) => `    <trkpt lat="${p[0]}" lon="${p[1]}"/>`).join('\n')}\n  </trkseg></trk>\n` : '') + '</gpx>\n';
}
/** El trazado por el cauce como KML (Google Earth): línea, embarque y desembarque. */
function kml(trk) {
  const pm = (p, name) => (p ? `<Placemark><name>${name}</name><Point><coordinates>${p[1]},${p[0]},0</coordinates></Point></Placemark>\n` : '');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(data.title)}</name>\n<description>The River Guide by Packrafting.cat · ${xml(data.url)}</description>\n<Style id="track"><LineStyle><color>ffd9a71e</color><width>4</width></LineStyle></Style>\n`
    + (trk ? `<Placemark><name>${xml(data.title)}</name><styleUrl>#track</styleUrl><LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><coordinates>${trk.map((p) => `${p[1]},${p[0]},0`).join(' ')}</coordinates></LineString></Placemark>\n` : '')
    + pm(data.start, 'Embarque') + pm(data.end, 'Desembarque') + '</Document></kml>\n';
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-gpx]');
  if (!b) return;
  const pts = (data.start ? wpt(data.start, 'Embarque') : '') + (data.end ? wpt(data.end, 'Desembarque') : '');
  if (b.dataset.gpx === 'track') {
    const t = await trackPromise;
    download(`${data.id}-cauce.gpx`, gpx(pts, t?.coords));
  } else if (b.dataset.gpx === 'track-kml') {
    const t = await trackPromise;
    download(`${data.id}-cauce.kml`, kml(t?.coords), 'application/vnd.google-earth.kml+xml');
  } else {
    download(`${data.id}-puntos.gpx`, gpx(pts));
  }
});

profile();
// Perfil de cada variante: los botones del bloque «Variantes y GPX» y los del propio perfil.
document.addEventListener('click', (e) => {
  const m = e.target.closest('[data-vmap]');
  if (m) { showVariantOnMap?.(m.dataset.vmap); return; }
  const b = e.target.closest('[data-vprof]');
  if (!b) return;
  const id = b.dataset.vprof;
  const v = id ? data.variants?.find((x) => x.id === id) : null;
  if (id && !v) return;
  document.querySelectorAll('.tr-pvar [data-vprof]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.vprof === id)));
  const box = $('#tr-profile');
  if (box) box.innerHTML = perfilWait();
  profile(v ? variantTrack(id) : trackPromise, v || data);
  if (!b.closest('.tr-pvar')) document.getElementById('perfil')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// Selector de la previsión: Open-Meteo (tabla de 7 días) o Windy (mapa incrustado).
// La fuente por defecto se elige en /ajustes/; el cambio en la ficha solo vale para esta visita.
function windy() {
  const box = $('#tr-windy');
  if (!box || box.dataset.ready || !data.start) return;
  box.dataset.ready = '1';
  const [lat, lon] = data.start.map((n) => n.toFixed(3));
  const S = getSettings();
  const q = new URLSearchParams({ lat, lon, detailLat: lat, detailLon: lon, width: 650, height: 450, zoom: 10, level: 'surface', overlay: 'rain', product: 'ecmwf', menu: '', message: 'true', marker: 'true', calendar: 'now', pressure: '', type: 'map', location: 'coordinates', detail: 'true',
    metricWind: S.units.dist === 'mi' ? 'mph' : 'km/h', metricTemp: S.units.temp === 'f' ? '°F' : '°C', radarRange: '-1' });
  box.innerHTML = `<iframe title="Previsión de Windy en el embarque" src="https://embed.windy.com/embed2.html?${q}" loading="lazy" allowfullscreen></iframe>`;
}
function showWeather(src) {
  document.querySelectorAll('[data-wx]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.wx === src)));
  document.querySelectorAll('[data-wx-pane]').forEach((p) => { p.hidden = p.dataset.wxPane !== src; });
  const label = $('[data-wx-src]');
  if (label) label.innerHTML = src === 'windy' ? '<a href="https://www.windy.com/" target="_blank" rel="noopener">Windy</a> (modelo ECMWF)' : '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>';
  if (src === 'windy') windy();
  else if (!showWeather.om) { showWeather.om = true; weather(); }
}
document.querySelectorAll('[data-wx]').forEach((b) => b.addEventListener('click', () => showWeather(b.dataset.wx)));
if ($('#meteo')) showWeather(data.start && getSettings().weather === 'windy' ? 'windy' : 'openmeteo');


// Trasladar el tipo al título en las fichas HTML generadas con la plantilla anterior.
{
  const title = $('.tr-head h1');
  const label = [...document.querySelectorAll('.tr-facts dt')].find((dt) => /^(tipo|type|tipus)$/i.test(dt.textContent.trim()));
  const fact = label?.parentElement;
  const kind = fact?.querySelector('dd')?.textContent.trim();
  if (title && fact && kind) {
    if (!title.querySelector('.route-kind')) {
      const small = document.createElement('small');
      small.className = 'route-kind';
      small.textContent = kind;
      title.append(' ', small);
    }
    fact.remove();
  }
}

// Mantener el nuevo orden también en las fichas HTML generadas antes del cambio.
{
  const credits = $('#creditos');
  const music = $('#musica');
  const community = $('.tr-community');
  if (credits) {
    if (music && music.nextElementSibling !== credits) credits.before(music);
    const anchor = music || credits;
    if (community && community.nextElementSibling !== anchor) anchor.before(community);
  }
  const navCommunity = $('.tr-jump a[href="#comunidad"]');
  const navMusic = $('.tr-jump a[href="#musica"]');
  const navCredits = $('.tr-jump a[href="#creditos"]');
  if (navCommunity && navCredits) {
    if (navMusic) {
      if (navCommunity.nextElementSibling !== navMusic) navCommunity.after(navMusic);
      if (navMusic.nextElementSibling !== navCredits) navMusic.after(navCredits);
    } else if (navCommunity.nextElementSibling !== navCredits) navCommunity.after(navCredits);
  }
}

// Ajustes del usuario: bloques ocultos y unidades de distancia en los datos del tramo.
{
  const SET = getSettings();
  const hide = { meteo: '#meteo', perfil: '#perfil', galeria: '#galeria' };
  for (const [k, sel] of Object.entries(hide)) if (SET.hide[k]) { document.querySelector(sel)?.remove(); document.querySelector(`.tr-jump a[href="${sel}"]`)?.remove(); }
  if (SET.hide.comunidad) { document.getElementById('cm-slot')?.remove(); document.querySelector('.tr-jump a[href="#comunidad"]')?.remove(); }
  if (SET.hide.apoyo) document.getElementById('cm-support-slot')?.remove();
  if (SET.units.dist === 'mi') document.querySelectorAll('[data-km]').forEach((el) => { el.textContent = fmtDist(Number(el.dataset.km)); });
}

// Parte visible (24/12/2026): nombre, caudal, dificultad, km y duración, un botón principal y «Más». Las fichas HTML
// generadas con la plantilla anterior se ordenan aquí; las nuevas ya llegan así (scripts/section-pages.mjs).
const head = $('.tr-head');
if (head) {
  const h1 = head.querySelector('h1'), old = h1?.querySelector(':scope > span:not(.tr-name)');
  if (old) {
    const river = document.createElement('a');
    river.className = 'tr-river'; river.textContent = h1.firstChild.textContent.trim();
    river.href = document.querySelector('.tr-crumbs a:last-of-type')?.getAttribute('href') || '/rios/';
    h1.firstChild.replaceWith(river, ' ');
    old.className = 'tr-name'; old.textContent = old.textContent.replace(/^\s*·\s*/, '');
  }
  if (!head.querySelector('.tr-key')) {
    const rows = [...document.querySelectorAll('#informacion .tr-facts > div')];
    const key = [/^dif/i, /^dist/i, /^dur/i].map((re) => rows.find((x) => re.test(x.querySelector('dt')?.textContent.trim()))).filter(Boolean);
    if (key.length) { const dl = document.createElement('dl'); dl.className = 'tr-key'; dl.append(...key); head.append(dl); }
  }
  const slot = document.getElementById('cm-bar-slot');
  if (slot && !head.contains(slot)) head.append(slot);
}
// Índice de apartados: los cuatro que más se usan y el resto en «Más».
{
  const nav = $('.tr-jump');
  const a = (h) => nav?.querySelector(`a[href="${h}"]`);
  const first = nav ? [a('#informacion'), a('#peligros') || a('#puntos'), a('#caudal') || a('#perfil'), a('#galeria') || a('#descensos')].filter(Boolean) : [];
  const rest = nav ? [...nav.querySelectorAll('a')].filter((x) => !first.includes(x)) : [];
  if (rest.length > 1) {
    const points = first.find((x) => x.hash === '#puntos' && /\(\d+\)/.test(x.textContent));
    if (points) points.textContent = 'Rápidos';
    const more = document.createElement('details'), box = document.createElement('div');
    more.className = 'tr-more'; more.innerHTML = '<summary>Más</summary>';
    box.append(...rest); more.append(box); nav.replaceChildren(...first, more); nav.classList.add('is-short');
    // Pantalla estrecha o nombres largos: los que no caben pasan a «Más».
    while (first.length > 1 && nav.scrollWidth > nav.clientWidth) box.prepend(first.pop());
    const close = (e) => { if (!more.contains(e.target) || e.target.closest('a')) more.open = false; };
    document.addEventListener('click', close);
    more.addEventListener('keydown', (e) => { if (e.key === 'Escape' && more.open) { more.open = false; more.firstChild.focus(); } });
  }
}

// Comunidad: favoritos, seguir, corrección, votos, valoraciones y apoyo.
{
  const bar = document.getElementById('cm-bar-slot');
  const slot = document.getElementById('cm-slot');
  const sup = document.getElementById('cm-support-slot');
  if (data.id && (bar || slot)) {
    const d = { ...data, river: data.river || '', section: data.section || '' };
    if (bar) {
      bar.outerHTML = communityBar(d, { compact: true });
      const row = $('.cm-bar'), more = row.querySelector('.cm-more'), acts = $('.tr-actions');
      const panel = more.querySelector('div'), danger = row.querySelector('[data-danger]');
      row.classList.add('tr-bar');
      panel.prepend(row.querySelector('[data-go]'), row.querySelector('[data-follow]'));
      if (acts) {
        const map = acts.querySelector('[data-to-map]'), share = acts.querySelector('a[href="#compartir"]');
        if (map) row.prepend(map);
        if (share) { share.className = 'cm-btn'; panel.append(share); }
        danger.before(...acts.children); // galería y artículo
        acts.remove();
      }
    }
    if (slot) slot.outerHTML = communityBlock(d, { heading: 'h2' }).replace('class="block cm-block"', 'class="tr-block cm-block"');
    if (sup) sup.outerHTML = supportBlock({ heading: 'h2' }).replace('class="block cm-support"', 'class="tr-block cm-support"');
    bindCommunity(document, d);
    import('./quedadas-aviso.js?v=1').then((m) => m.sectionMeet(document, d)).catch(() => {});
  }
}

// Descensos de la comunidad y formulario «Añadir un descenso».
mountDescents(data);
// Fotos subidas por los socios.
mountTramoPhotos(data);
mountTramoDays(data);

// Caudal en tiempo real (backlog 72).
if (data.flow) mountFlow(document.querySelector('[data-flow-live]'), data);
mountFlowStatus(document.querySelector('[data-flow-status]'), data);
// Páginas aún sin regenerar: su botón de peligros lleva al texto, que está más abajo.
document.querySelector('[data-hazard]')?.addEventListener('click', () => { location.hash = 'peligros'; });
