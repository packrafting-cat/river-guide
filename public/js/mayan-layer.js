// Capa «Tramos de Mayan Whitewater» (sur de México y Centroamérica), generada por scripts/external/mayan-whitewater.mjs.
// Los puntos se cargan una vez, después del mapa: pesan poco y así salen en el buscador y en los filtros.
// Los trazados van por zonas de 2° y cada una se pide cuando entra en la vista: quien mira Europa no los descarga.
import { colorFor } from './config.js?v=2';
import { esc } from './data.js';

export const ICON = '<img class="rm-ico" src="/img/fuentes/mayan-whitewater.png" alt="Mayan Whitewater">';
const BASE = '/data/mayan';
const MIN_ZOOM = 7; // más lejos, los trazados no se distinguen y se pedirían todas las zonas a la vez
const searchKey = (s) => `${s.r} ${s.s} ${s.c} mayan whitewater`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const json = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);

export function popupHtml(s, source) {
  const facts = [s.g && `Clase ${s.g}`, s.k && `unos ${s.k} km`, s.c].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ');
  return `<div class="rm-pop"><span class="rm-tag">${ICON} <span>Tramo de Mayan Whitewater</span></span><br>
    <b>${esc(s.r)}</b>${s.s ? `<br>${esc(s.s)}` : ''}<p>${facts}</p>
    ${s.u ? `<p><a href="${esc(s.u)}" target="_blank" rel="noopener"><b>Ver en Mayan Whitewater ↗</b></a></p>` : ''}
    <p><a href="https://www.google.com/maps/search/?api=1&query=${s.p[0]},${s.p[1]}" target="_blank" rel="noopener">Abrir el punto en Google Maps</a></p>
    <small>Ubicación aproximada, sin verificar por Packrafting.cat.</small> <small>Fuente: <a href="${esc(source.url)}" target="_blank" rel="noopener">${esc(source.name)}</a></small></div>`;
}
const tip = (s) => `<b>${esc(s.r)}</b>${s.s ? `<br>${esc(s.s)}` : ''}${s.g ? ` · ${esc(s.g)}` : ''}<br><small>Mayan Whitewater</small>`;

/** Zonas de `size` grados que toca el rectángulo visible, de las que existen. */
export function zonesIn({ s, w, n, e }, size, have) {
  return have.filter((k) => { const [lat, lon] = k.split('_').map(Number); return lat < n && lat + size > s && lon < e && lon + size > w; });
}

/** Tramos con su marcador, o null si no hay ninguno publicado. */
export async function loadMayan(L, { canvas, Line, map, onTracks }) {
  const d = await json(`${BASE}/tramos.json`);
  if (!d?.sections?.length) return null;
  const pop = { maxWidth: 300, maxHeight: Math.max(220, innerHeight - 330), autoPanPaddingTopLeft: [10, 125], autoPanPaddingBottomRight: [10, 60] };
  const sections = d.sections.map((s) => ({ ...s, mw: 1, _q: searchKey(s),
    m: L.circleMarker(s.p, { ...canvas, radius: 4.75, weight: 1.5, color: '#12303d', fillColor: colorFor(s), fillOpacity: 1 })
      .bindTooltip(() => tip(s), { direction: 'top', offset: [0, -4] }).bindPopup(() => popupHtml(s, d.source), pop) }));
  const tracks = {}, asked = new Set();
  return {
    sections, tracks,
    line: (s) => new Line(tracks[s.id], { ...canvas, color: colorFor(s), weight: 3.5, opacity: 0.8 })
      .bindTooltip(() => tip(s), { sticky: true }).bindPopup(() => popupHtml(s, d.source), pop),
    /** Pide los trazados de las zonas a la vista que falten. Si una falla, se reintenta al volver a mover el mapa. */
    ensureTracks() {
      if (map.getZoom() < MIN_ZOOM) return;
      const b = map.getBounds().pad(0.1);
      for (const k of zonesIn({ s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() }, d.zone, d.zones)) {
        if (asked.has(k)) continue;
        asked.add(k);
        json(`${BASE}/t/${k}.json`).then((z) => { if (z) { Object.assign(tracks, z); onTracks(); } else asked.delete(k); });
      }
    },
  };
}
