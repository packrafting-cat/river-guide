// Página de un río (/rios/<río>/, backlog 99), y también de país, región y cuenca (56): mapa con todos los tramos coloreados por clase y
// estado del caudal ahora de cada tramo (se monta al llegar a la vista, las estaciones se piden una vez).
import './incrustado.js'; // mapas de Google: se cargan al pulsar
import { mountFlowStatus } from './flow-live.js?v=13';

const data = JSON.parse(document.getElementById('rio-data')?.textContent || '{}');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ------------------------------------------------------------------ mapa
const el = document.getElementById('rio-map');
const secs = (data.map || []).filter((s) => s.s);
if (el && window.L && secs.length) {
  const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17, attribution: '&copy; OpenStreetMap, SRTM | <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
  });
  const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, attribution: 'Imágenes &copy; Esri',
  });
  const map = L.map(el, { layers: [topo], scrollWheelZoom: false });
  L.control.layers({ 'Topográfico': topo, 'Callejero (OSM)': osm, 'Satélite': sat }, null, { position: 'topright' }).addTo(map);
  map.on('focus click', () => map.scrollWheelZoom.enable());
  map.on('blur mouseout', () => map.scrollWheelZoom.disable());
  const bounds = L.latLngBounds([]);
  const tip = (s) => `<b>${esc(s.n)}</b>${s.g ? ` · ${esc(s.g)}` : ''}${s.k ? ` · ${String(s.k).replace('.', ',')} km` : ''}`;
  const go = (s) => () => { location.href = s.p; };
  const lineLayer = L.layerGroup().addTo(map);
  const pinLayer = L.layerGroup().addTo(map);
  // Muchos tramos (país, región, cuenca): un solo fichero con todos los trazados en vez de uno por tramo.
  const many = secs.filter((s) => s.t).length > 12;
  const allTracks = many ? fetch('/data/tracks-all.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})) : null;
  const trackOf = (s) => (many && !/^rm-/.test(s.id) // los de RiverMap no están en ese fichero (otra licencia)
    ? allTracks.then((all) => (all[s.id]?.c ? { coords: all[s.id].c } : null))
    : fetch(`/data/${/^rm-/.test(s.id) ? 'rivermap/' : ''}tracks/${encodeURIComponent(s.id)}.json`).then((r) => (r.ok ? r.json() : null)));
  for (const s of secs) {
    bounds.extend(s.s);
    if (s.e) bounds.extend(s.e);
    // Mientras llega el trazado (o si no hay), línea discontinua de embarque a desembarque.
    const dash = s.e ? L.polyline([s.s, s.e], { color: s.c, weight: 4, opacity: 0.8, dashArray: '8 7' }).bindTooltip(tip(s), { sticky: true }).on('click', go(s)).addTo(lineLayer) : null;
    L.circleMarker(s.s, { radius: 7, color: '#fff', weight: 2, fillColor: s.c, fillOpacity: 1 })
      .bindTooltip(`${tip(s)}<br><small>Embarque · toca para abrir la ficha</small>`).on('click', go(s)).addTo(pinLayer);
    if (s.t) {
      trackOf(s).then((t) => {
        if (!t?.coords?.length) return;
        if (dash) lineLayer.removeLayer(dash);
        L.polyline(t.coords, { color: '#fff', weight: 8, opacity: 0.85, interactive: false }).addTo(lineLayer);
        L.polyline(t.coords, { color: s.c, weight: 5, opacity: 0.95 }).bindTooltip(tip(s), { sticky: true }).on('click', go(s)).addTo(lineLayer);
        pinLayer.eachLayer((m) => m.bringToFront());
      }).catch(() => {});
    }
  }
  // Encuadre sin puntos perdidos: una coordenada mal puesta en la hoja (p. ej. al otro lado del mundo)
  // no debe aplastar el resto. Con 5 o más tramos, se ignoran los embarques a más de 800 km de la mediana.
  let fit = bounds;
  if (secs.length >= 5) {
    const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
    const c = L.latLng(med(secs.map((s) => s.s[0])), med(secs.map((s) => s.s[1])));
    const near = secs.filter((s) => c.distanceTo(s.s) < 800000);
    if (near.length && near.length < secs.length) {
      fit = L.latLngBounds([]);
      for (const s of near) { fit.extend(s.s); if (s.e && c.distanceTo(s.e) < 800000) fit.extend(s.e); }
    }
  }
  if (fit.isValid()) map.fitBounds(fit, { padding: [30, 30], maxZoom: 13 });
} else if (el) {
  el.closest('section')?.remove();
  document.querySelector('.tr-jump a[href="#mapa"]')?.remove();
}

// ------------------------------------------------------------------ caudal ahora
const flow = data.flow || [];
const slots = [...document.querySelectorAll('[data-rio-flow]')];
const mount = (slot) => {
  const d = flow[Number(slot.dataset.rioFlow)];
  if (!d || slot.dataset.done) return;
  slot.dataset.done = '1';
  mountFlowStatus(slot, d);
};
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); mount(e.target); } }), { rootMargin: '300px' });
  slots.forEach((s) => io.observe(s));
} else slots.forEach(mount);
