// Capa «RiverMap»: marcador y ficha de los tramos importados (datos ODbL de RiverMap, pestaña «RiverMap» de la hoja).
import { colorFor } from './config.js?v=2';
import { esc } from './data.js';
import { riverMapUrl } from './rivermap-enlace.js';

/** Texto para el buscador, normalizado como en data.js. */
export const searchKey = (s) => `${s.r} ${s.s} ${s.c} ${(s.z || []).join(' ')} rivermap`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const TYPE = { slalom: 'Canal de eslalon', playspot: 'Punto de juego', drop: 'Salto' };
const nf = (v) => String(v).replace('.', ',');
/** «mín. 5 · medio 12 (10–20) · máx. 25 m³/s»: siempre con su unidad. */
export function flowText(f) {
  if (!f?.u) return '';
  const mid = f.mid ?? null, band = f.gmin !== null && f.gmax !== null ? `${nf(f.gmin)}–${nf(f.gmax)}` : '';
  return [f.min !== null && `mín. ${nf(f.min)}`, mid !== null ? `medio ${nf(mid)}${band ? ` (${band})` : ''}` : band && `medio ${band}`, f.max !== null && `máx. ${nf(f.max)}`].filter(Boolean).join(' · ') + ` ${f.u}`;
}
export function popupHtml(s, source) {
  const nav = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p[0]},${p[1]}`;
  const facts = [TYPE[s.ty], s.g && `Dificultad ${s.g}${s.sp ? ` (${s.sp.replace(/^\(+|\)+$/g, '')})` : ''}`, s.k && `${nf(s.k)} km`, s.c].filter(Boolean).map(esc).join(' · ');
  // El aviso de prohibición sale siempre, aunque alguien edite la descripción en la hoja.
  const desc = s.ban ? s.d.replace(/^⚠️ Posible prohibición:.*?navegarlo\.\s*/, '') : s.d;
  return `<div class="rm-pop"><span class="rm-tag"><img class="rm-ico" src="/img/fuentes/rivermap.png" alt=""> Tramo de RiverMap</span><br>
    <b>${esc(s.r)}</b>${s.s ? `<br>${esc(s.s)}` : ''}<p>${facts}</p>
    ${s.ban ? '<div class="rm-ban"><b>⛔ Posible prohibición.</b> RiverMap señala este tramo como prohibido o ilegal. Comprueba la normativa vigente antes de ir: puede no estar permitido navegarlo.</div>' : ''}
    ${flowText(s.flow) ? `<p>🌊 ${esc(flowText(s.flow))}<br><small>Valores orientativos de RiverMap. No tomes el máximo como límite seguro.</small></p>` : ''}
    ${desc ? `<p>${esc(desc)}</p>` : ''}
    ${s.va ? `<p><a href="/?t=${encodeURIComponent(s.va)}">Ver el tramo de la guía del que es variante</a></p>` : ''}
    <p><a href="${nav(s.p)}" target="_blank" rel="noopener">Ir al embarque</a>${s.e ? ` · <a href="${nav(s.e)}" target="_blank" rel="noopener">Ir al desembarque</a>` : ''}</p>
    <p><a href="${riverMapUrl(s.rm)}" target="_blank" rel="noopener"><b>Ver en RiverMap ↗</b></a></p>
    <small>Fuente: <a href="${esc(source?.url || 'https://rivermap.org/')}" target="_blank" rel="noopener">RiverMap</a>, Riverzone y Jonathan Riddell · <a href="${esc(source?.licenseUrl || 'https://opendatacommons.org/licenses/odbl/1-0/')}" target="_blank" rel="noopener">ODbL</a> · trazado © OpenStreetMap</small></div>`;
}
/** Trazados de los tramos que aún no han pasado por la hoja: se piden al abrir la primera ficha. */
let paths = null;
const trackOf = async (uuid) => { paths ||= fetch('/data/rivermap-trazados.json').then((r) => r.json()).then((j) => j.paths || {}).catch(() => ({})); return (await paths)[uuid]; };
/** Lado de la zona que responde al toque: el punto es pequeño, pero con el dedo hace falta más margen. */
const HIT = globalThis.matchMedia?.('(pointer: coarse)').matches ? 26 : 16;
/** Punto pequeño del color de la dificultad, con borde oscuro (los nuestros son mayores y con borde blanco); al abrirlo se dibuja su trazado en la capa. */
export function riverMapMarker(L, s, { source, layer, open, canvas }) {
  // Son más de 1.700: se dibujan en el lienzo del mapa. Como elementos HTML frenaban cada zoom. Los prohibidos (unos pocos) siguen en HTML, por su señal.
  const m = canvas && !s.ban ? L.circleMarker(s.p, { ...canvas, radius: 4.75, weight: 1.5, color: '#12303d', fillColor: colorFor(s), fillOpacity: 1 })
    .bindTooltip(() => `<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}<br><small>RiverMap</small>`, { direction: 'top', offset: [0, -4] }) : L.marker(s.p, { icon: L.divIcon({ className: '', html: `<div class="rm-pin${s.ban ? ' ban' : ''}"><i style="background:${colorFor(s)}"></i></div>`, iconSize: [HIT, HIT] }), title: `${s.r} · ${s.s} (RiverMap)`, alt: `RiverMap: ${s.r}` });
  if (s.f) return m.on('click', () => open(s.id)); // con ficha: la misma que las nuestras
  m.bindPopup(() => popupHtml(s, source), { maxWidth: 300, maxHeight: Math.max(220, innerHeight - 330), autoPanPaddingTopLeft: [10, 125], autoPanPaddingBottomRight: [10, 60] });
  let line = null;
  m.on('popupopen', async () => {
    if (!s.l && !line) s.l = (await trackOf(s.uuid)) || null;
    if (!m.isPopupOpen()) return;
    const pts = s.l || (s.e ? [s.p, s.e] : null);
    if (pts && !line) line = L.polyline(pts, { color: colorFor(s), weight: 5, opacity: 0.9, dashArray: s.l ? null : '4 7' });
    if (line) layer.addLayer(line);
  });
  m.on('popupclose', () => line && layer.removeLayer(line));
  return m;
}
