// Tramos de whitewater.guide elegidos en /admin/wwguide/: punto y ficha emergente, con su licencia y su enlace.
import { colorFor } from './config.js?v=2';
import { esc } from './data.js';

export const searchKey = (s) => `${s.r} ${s.s} ${s.c} whitewater.guide whitewaterguide`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const nf = (v) => String(v).replace('.', ',');
const link = (u, t) => (/^https?:\/\//i.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : t);
/** «mín. 0,8 · ideal 1,4 · máx. 1,8 m». Sin unidad no se enseña ningún número: podrían leerse centímetros como m³/s. */
export function rangeText(f) {
  if (!f?.u) return '';
  const t = [['mín.', f.min], ['ideal', f.opt], ['máx.', f.max]].filter(([, v]) => v != null).map(([n, v]) => `${n} ${nf(v)}`).join(' · ');
  return t && `${t} ${f.u}`;
}
export function popupHtml(s) {
  const nav = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p[0]},${p[1]}`;
  const facts = [s.g && `Dificultad ${s.g}`, s.k && s.k >= 0.1 && `${nf(s.k)} km`, s.c].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(' · ');
  const ranges = [s.flow, s.level].map(rangeText).filter(Boolean);
  return `<div class="rm-pop"><span class="rm-tag"><img class="rm-ico" src="/img/fuentes/whitewater-guide.png" alt=""> <span>Tramo de whitewater.guide</span></span><br>
    <b>${esc(s.r)}</b>${s.s ? `<br>${esc(s.s)}` : ''}<p>${facts}</p>
    ${/x/i.test(s.g.match(/\(([^)]*)\)/)?.[1] || '') ? '<div class="rm-ban"><b>⚠️ Tiene un paso marcado con una X.</b> <span>Suele ser infranqueable y hay que portearlo.</span></div>' : ''}
    ${ranges.length ? `<p>🌊 ${ranges.map(esc).join('<br>')}${s.gauge ? `<br>${link(s.gauge.url, esc(s.gauge.n))}` : ''}<br><small>Valores orientativos de whitewater.guide. No tomes el máximo como límite seguro.</small></p>` : ''}
    <p>${link(nav(s.p), 'Ir al embarque')}${s.e ? ` · ${link(nav(s.e), 'Ir al desembarque')}` : ''}</p>
    <p>${link(s.url, '<b>Ver en whitewater.guide ↗</b>')}</p>
    <small><b>Sin comprobar por Packrafting.cat.</b><br><span>Fuente:</span> ${link('https://whitewater.guide', 'whitewater.guide')} · ${/copyright/i.test(s.lic) ? '<span>Derechos reservados</span>' : link(s.licUrl, esc(s.lic))}${s.by ? ` · ${esc(s.by)}` : ''}</small></div>`;
}
let paths = null;
const trackOf = async (id) => { paths ||= fetch('/data/wwguide-trazados.json').then((r) => r.json()).then((j) => j.paths || {}).catch(() => ({})); return (await paths)[id]; };
/** Punto del color de la dificultad con borde violeta; al abrirlo se dibuja su trazado, o la recta discontinua entre sus puntos. */
export function wwMarker(L, s, { layer, canvas }) {
  const m = L.circleMarker(s.p, { ...canvas, radius: 4.75, weight: 1.5, color: '#5b3a8c', fillColor: colorFor(s), fillOpacity: 1 })
    .bindTooltip(() => `<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}<br><small>whitewater.guide</small>`, { direction: 'top', offset: [0, -4] })
    .bindPopup(() => popupHtml(s), { maxWidth: 300, maxHeight: Math.max(220, innerHeight - 330), autoPanPaddingTopLeft: [10, 125], autoPanPaddingBottomRight: [10, 60] });
  let line = null;
  m.on('popupopen', async () => {
    const l = line ? null : await trackOf(s.ww);
    if (!m.isPopupOpen()) return;
    if (!line && (l || s.e)) line = L.polyline(l || [s.p, s.e], { color: colorFor(s), weight: 5, opacity: 0.9, dashArray: l ? null : '4 7' });
    if (line) layer.addLayer(line);
  }).on('popupclose', () => line && layer.removeLayer(line));
  return m;
}
