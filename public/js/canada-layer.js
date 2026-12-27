// Capa «Canada Rivers Guidebook»: guía externa con licencia CC BY-NC-SA 4.0. Va aparte de nuestros tramos y de los de RiverMap (ODbL),
// en su propio fichero, para no mezclar licencias y poder quitarla si la guía llega a tener uso comercial.
import { colorFor } from './config.js?v=2';
import { esc } from './data.js';

const nf = (v) => String(v).replace('.', ',');
const link = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`;
export function popupHtml(s, source) {
  const nav = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p[0]},${p[1]}`;
  const facts = [`Dificultad ${s.grade}`, `${nf(s.km)} km`, s.time, `${s.region}, ${s.country}`].filter(Boolean).map(esc).join(' · ');
  return `<div class="rm-pop"><span class="rm-tag">🍁 ${esc(source.name)}</span><br>
    <b>${esc(s.river)}</b><br>${esc(s.section)}<p>${facts}</p>
    <p>🌊 ${esc(s.flow)}<br><small>Valor de su guía, no un límite seguro. ${link(s.gauge, 'Ver el medidor ↗')}</small></p>
    <p>⚠️ ${esc(s.warn)}</p>
    <p><small><b>Embarque:</b> ${esc(s.from)}<br><b>Desembarque:</b> ${esc(s.to)}<br><b>Transporte:</b> ${esc(s.shuttle)}${s.season ? `<br><b>Temporada:</b> ${esc(s.season)}` : ''}</small></p>
    <p>${link(nav(s.start), 'Ir al embarque')}${s.end ? ` · ${link(nav(s.end), 'Ir al desembarque')}` : ''}</p>
    <p>${link(s.url, '<b>Ver la ficha original ↗</b>')}</p>
    <small><b>Sin validar por Packrafting.cat: puntos aproximados.</b> ${esc(s.points)}<br>
    Resumen y traducción de ${link(source.url, esc(source.name))}, de ${esc(source.author)} · ${link(source.licenseUrl, esc(source.license))}</small></div>`;
}
/** Marcadores en `layer`; al abrir uno se dibuja la recta entre sus puntos (discontinua: no es el cauce). */
export async function loadCanada(L, layer) {
  const d = await fetch('/data/canada-rivers-guidebook.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  for (const s of d?.sections || []) {
    const color = colorFor({ ...s, g: s.grade });
    const m = L.circleMarker(s.start, { radius: 8, color: '#b91c1c', weight: 2.5, fillColor: color, fillOpacity: 0.95 })
      .bindTooltip(`<b>${esc(s.river)}</b><br>${esc(s.section)} · ${esc(s.grade)}<br><small>${esc(d.source.name)}</small>`, { direction: 'top', offset: [0, -6] })
      .bindPopup(() => popupHtml(s, d.source), { maxWidth: 300, maxHeight: Math.max(220, innerHeight - 330), autoPanPaddingTopLeft: [10, 125], autoPanPaddingBottomRight: [10, 60] });
    const line = s.end && L.polyline([s.start, s.end], { color, weight: 4, opacity: 0.8, dashArray: '4 7', interactive: false });
    if (line) m.on('popupopen', () => layer.addLayer(line)).on('popupclose', () => layer.removeLayer(line));
    layer.addLayer(m);
  }
}
