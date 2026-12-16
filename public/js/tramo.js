// Página completa de un tramo: mapa propio (inicio, fin y trazado por el cauce), visor de fotos
// y botones de compartir. El HTML ya llega completo desde la sincronización; esto solo lo anima.
import { openGallery } from './gallery.js';

const data = JSON.parse(document.getElementById('tramo-data')?.textContent || '{}');

// ------------------------------------------------------------------ mapa
const el = document.getElementById('tr-map');
if (el && window.L && data.start) {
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
  const pts = [data.start];
  L.circleMarker(data.start, { radius: 9, color: '#fff', weight: 2, fillColor: data.color || '#19a7a0', fillOpacity: 1 })
    .bindTooltip('Inicio (embarque)').addTo(map);
  if (data.end) {
    pts.push(data.end);
    L.circleMarker(data.end, { radius: 7, color: '#fff', weight: 2, fillColor: '#c0392b', fillOpacity: 1 })
      .bindTooltip('Fin (desembarque)').addTo(map);
    L.polyline([data.start, data.end], { color: '#0b2230', weight: 4, opacity: 0.75, dashArray: '10 8' }).addTo(map);
  }
  if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 14 });
  else map.setView(data.start, 12);
  // Rueda del ratón solo cuando el mapa tiene el foco (para no atrapar el scroll de la página).
  map.on('focus click', () => map.scrollWheelZoom.enable());
  map.on('blur mouseout', () => map.scrollWheelZoom.disable());

  if (data.track) {
    fetch(`/data/tracks/${encodeURIComponent(data.id)}.json`).then((r) => (r.ok ? r.json() : null)).then((t) => {
      if (!t?.coords?.length) return;
      L.polyline(t.coords, { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(map);
      const line = L.polyline(t.coords, { color: '#1e6fd9', weight: 4.5, opacity: 0.95 })
        .bindTooltip(`Por el cauce: ${t.km.toFixed(1).replace('.', ',')} km (OpenStreetMap)`, { sticky: true }).addTo(map);
      map.fitBounds(line.getBounds(), { padding: [30, 30], maxZoom: 15 });
    }).catch(() => {});
  }
}

// ------------------------------------------------------------------ fotos
document.querySelector('[data-gallery]')?.addEventListener('click', () => {
  if (!data.image) return;
  openGallery([{ src: data.imageFull || data.image, thumb: data.image, alt: data.imageAlt, caption: data.imageCaption || data.imageAlt }], 0);
});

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
