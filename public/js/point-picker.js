// Mapa para marcar el embarque y el desembarque sin GPX: tocando el mapa, arrastrando los puntos, con la
// ubicación del móvil o pegando unas coordenadas o un enlace de Google Maps. Lo usan la ficha editable y
// el asistente de /proponer/. También pinta el track si lo hay.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const valid = (a, b) => {
  const la = Number(String(a).replace(',', '.')), lo = Number(String(b).replace(',', '.'));
  return Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [+la.toFixed(6), +lo.toFixed(6)] : null;
};

/** Grados con minutos y segundos: 40°23'13.7"N 4°53'50.9"W, 40° 23.228' N…, N 40 23 13.7 W 4 53 50.9 (O = oeste). */
function parseDms(t) {
  const NUM = '(\\d{1,3}(?:[.,]\\d+)?)', SEP = '\\s*[°ºd:\\s]\\s*', MIN = "\\s*['’′‘´:m\\s]?\\s*", SEC = `\\s*(?:"|”|″|“|''|’’|′′|s)?\\s*`;
  const one = `${NUM}(?:${SEP}${NUM}(?:${MIN}${NUM})?)?${MIN}${SEC}[°º]?\\s*`;
  const val = (d, m, s) => { const [a, b, c] = [d, m, s].map((x) => Number(String(x || 0).replace(',', '.'))); return b >= 60 || c >= 60 ? NaN : a + b / 60 + c / 3600; };
  let m = t.match(new RegExp(`^${one}([NS])[\\s,;]*${one}([EWO])$`, 'i')), la, lo;
  if (m) { la = [val(m[1], m[2], m[3]), m[4]]; lo = [val(m[5], m[6], m[7]), m[8]]; } else {
    m = t.match(new RegExp(`^([NS])\\s*${one}[\\s,;]*([EWO])\\s*${one}$`, 'i'));
    if (!m) return null;
    la = [val(m[2], m[3], m[4]), m[1]]; lo = [val(m[6], m[7], m[8]), m[5]];
  }
  return valid(/s/i.test(la[1]) ? -la[0] : la[0], /[wo]/i.test(lo[1]) ? -lo[0] : lo[0]);
}

/** Coordenadas escritas («42.1, 1.2», «42,1 1,2» o 40°23'13.7"N 4°53'50.9"W) o enlace largo de Google Maps → [lat, lon] o null. */
export function parsePoint(text) {
  let t = String(text || '').trim();
  try { t = decodeURIComponent(t); } catch { /* tal cual */ }
  const dms = parseDms(t.replace(/\+/g, ' ').replace(/\s+/g, ' '));
  if (dms) return dms;
  const place = t.match(/\/place\/([^/@]+)/); // enlace de Google Maps a unas coordenadas en grados
  if (place && !/!3d/.test(t)) { const p = parseDms(place[1].replace(/\+/g, ' ')); if (p) return p; }
  const N = '(-?\\d{1,3}\\.\\d+)';
  const m = t.match(new RegExp(`!3d${N}!4d${N}`))
    || t.match(new RegExp(`[?&/](?:q|query|ll|destination|search)[=/]${N},[\\s+]*${N}`))
    || t.match(new RegExp(`@${N},${N}`))
    || t.match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*[,;]?\s+(-?\d{1,3}(?:[.,]\d+)?)$/)
    || t.match(/^(-?\d{1,2}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)$/);
  return m ? valid(m[1], m[2]) : null;
}

export function lineKm(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const NAMES = { start: ['🟢', 'Embarque'], end: ['🔴', 'Desembarque'] };

/** Monta el mapa en el. onChange({ start, end }) al mover un punto. Devuelve { set, get, lookAt, access }. */
export function mountPicker(el, { start = null, end = null, track = [], wpts = [], center = null, onChange = () => {} } = {}) {
  const pt = { start, end };
  let mode = !start ? 'start' : !end ? 'end' : null;
  el.classList.add('pk');
  el.innerHTML = `
    <div class="pk-find"><input type="text" class="pk-q" maxlength="600" enterkeyhint="search" aria-label="Pueblo, coordenadas o enlace de Google Maps" placeholder="Pueblo, coordenadas o enlace de Google Maps"><button type="button" class="pp-btn pk-go">Buscar</button></div>
    <div class="pk-modes">${Object.entries(NAMES).map(([k, [i, l]]) => `<button type="button" data-mode="${k}" aria-pressed="false"><span aria-hidden="true">${i}</span> <span>${l}</span></button>`).join('')}<button type="button" class="pk-me"><span aria-hidden="true">📍</span> <span>Mi ubicación</span></button></div>
    <p class="pk-hint" role="status"></p>
    <div class="pk-map"></div>`;
  const $ = (s) => el.querySelector(s);
  const hint = $('.pk-hint');
  if (!window.L) { hint.textContent = 'No se ha podido cargar el mapa.'; return { set() {}, get: () => pt, lookAt() {}, access() {} }; }

  const map = L.map($('.pk-map'), { scrollWheelZoom: false });
  const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap, SRTM | OpenTopoMap' });
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: 'Tiles © Esri' });
  topo.addTo(map);
  L.control.layers({ Topográfico: topo, Satélite: sat }).addTo(map);
  if (track.length) L.polyline(track.map((p) => [p[0], p[1]]), { color: '#1565c0', weight: 4, interactive: false }).addTo(map);
  for (const w of wpts) L.circleMarker([w.lat, w.lon], { radius: 4, color: '#f9a825' }).bindTooltip(esc(w.name)).addTo(map);
  const line = L.polyline([], { color: '#5b6b76', weight: 2, dashArray: '4 6', interactive: false }).addTo(map);
  const marks = {};

  function paint() {
    for (const k of ['start', 'end']) {
      if (!pt[k]) { marks[k]?.remove(); delete marks[k]; continue; }
      if (marks[k]) { marks[k].setLatLng(pt[k]); continue; }
      marks[k] = L.marker(pt[k], { draggable: true, title: NAMES[k][1], alt: NAMES[k][1], icon: L.divIcon({ className: `pk-pin pk-${k}`, iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(map);
      marks[k].on('dragend', () => { const p = marks[k].getLatLng(); put(k, valid(p.lat, p.lng), false); });
    }
    line.setLatLngs(!track.length && pt.start && pt.end ? [pt.start, pt.end] : []);
    el.querySelectorAll('[data-mode]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); b.classList.toggle('done', !!pt[b.dataset.mode]); });
    if (mode === 'start') hint.textContent = 'Toca el mapa donde se entra al agua.';
    else if (mode === 'end') hint.textContent = 'Ahora toca donde se sale del agua.';
    else hint.textContent = track.length ? 'Arrastra los puntos si no están en su sitio.' : `En línea recta: ${lineKm(pt.start, pt.end).toFixed(1).replace('.', ',')} km. Arrastra los puntos para ajustarlos.`;
  }
  function put(k, p, next = true) {
    if (!p) return;
    pt[k] = p;
    if (next) mode = !pt.start ? 'start' : !pt.end ? 'end' : null;
    paint();
    onChange({ start: pt.start, end: pt.end });
  }
  // Accesos conocidos (tramos de la guía): se tocan para entrar o salir por ahí.
  const known = L.layerGroup().addTo(map);
  function access(list) {
    known.clearLayers();
    for (const a of list) {
      const box = document.createElement('div');
      box.className = 'pk-pop';
      box.innerHTML = `<b>${esc(a.name)}</b><small>${esc(a.of || '')}</small><div><button type="button" data-k="start">Entrar aquí</button><button type="button" data-k="end">Salir aquí</button></div>`;
      box.addEventListener('click', (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k) { map.closePopup(); put(k, a.p); } });
      L.circleMarker(a.p, { radius: 9, color: '#5c4300', weight: 2, fillColor: '#ffc83d', fillOpacity: 1, bubblingMouseEvents: false }).bindPopup(box).addTo(known);
    }
    if (list.length && !pt.start && !pt.end && !track.length) map.fitBounds(L.latLngBounds(list.map((a) => a.p)), { padding: [30, 30], maxZoom: 13 });
  }
  function view() {
    const all = [...track.map((p) => [p[0], p[1]]), pt.start, pt.end].filter(Boolean);
    if (all.length > 1) map.fitBounds(L.latLngBounds(all), { padding: [30, 30], maxZoom: 15 });
    else if (all.length) map.setView(all[0], 14);
    else if (center) map.setView(center, 11);
    else map.setView([42, 1], 5);
  }

  map.on('click', (e) => { if (mode) put(mode, valid(e.latlng.lat, e.latlng.wrap().lng)); });
  el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; paint(); if (pt[mode]) map.panTo(pt[mode]); }));

  async function find() {
    const q = $('.pk-q').value.trim();
    if (!q) return;
    const p = parsePoint(q);
    if (p) { put(mode || 'start', p); map.setView(p, 15); $('.pk-q').value = ''; return; }
    if (/^https?:/i.test(q)) { hint.textContent = 'Los enlaces cortos de Google Maps no traen las coordenadas: ábrelo y copia la dirección larga, o toca el mapa.'; return; }
    hint.textContent = 'Buscando…';
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=es&q=${encodeURIComponent(q)}`);
      const [f] = r.ok ? await r.json() : [];
      if (!f) { hint.textContent = 'No lo encontramos. Prueba con el pueblo más cercano.'; return; }
      map.setView([+f.lat, +f.lon], 14);
      paint();
    } catch { hint.textContent = 'La búsqueda no responde ahora. Mueve el mapa a mano.'; }
  }
  $('.pk-go').addEventListener('click', find);
  $('.pk-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); find(); } });
  $('.pk-q').addEventListener('input', (e) => e.stopPropagation());
  $('.pk-q').addEventListener('change', (e) => e.stopPropagation());
  $('.pk-me').addEventListener('click', () => {
    if (!navigator.geolocation) { hint.textContent = 'Este navegador no da la ubicación.'; return; }
    hint.textContent = 'Buscando tu ubicación…';
    navigator.geolocation.getCurrentPosition(
      (g) => { map.setView([g.coords.latitude, g.coords.longitude], 15); paint(); },
      () => { hint.textContent = 'No se ha podido leer tu ubicación.'; }, { enableHighAccuracy: true, timeout: 12000 });
  });

  view(); paint();
  setTimeout(() => { if (el.isConnected) { map.invalidateSize(); view(); } }, 60);
  return {
    get: () => pt,
    set(p) { pt.start = p.start || null; pt.end = p.end || null; mode = !pt.start ? 'start' : !pt.end ? 'end' : null; paint(); view(); },
    access,
    lookAt(p) { if (p && !pt.start && !pt.end) map.setView(p, 11); },
  };
}
