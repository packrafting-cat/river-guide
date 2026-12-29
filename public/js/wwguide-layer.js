// Tramos de whitewater.guide elegidos en /admin/wwguide/: su punto en el mapa y, en la ficha de siempre, su fuente y su licencia.
import { colorFor } from './config.js?v=2';
import { esc } from './data.js';

export const searchKey = (s) => `${s.r} ${s.s} ${s.c} whitewater.guide whitewaterguide`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const link = (u, t) => (/^https?:\/\//i.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : t);
/** De quién son los datos: enlace al tramo, licencia y autor. */
export function wwNote(d) {
  const w = d.wwguide;
  if (!w) return '';
  return `<p class="rm-note"><a class="rm-tag" href="${esc(d.links.wwGuide)}" target="_blank" rel="noopener"><img class="rm-ico" src="/img/fuentes/whitewater-guide.png" alt="" width="14" height="14"> <span>Tramo de whitewater.guide</span> ↗</a> <small>${/copyright/i.test(w.lic) ? '<span>Derechos reservados</span>' : link(w.licUrl, esc(w.lic))}${w.by ? ` · ${esc(w.by)}` : ''}</small></p>`;
}
/** Punto como los de RiverMap: al tocarlo se abre la ficha. */
export function wwMarker(L, s, { open, canvas }) {
  return L.circleMarker(s.p, { ...canvas, radius: 4.75, weight: 1.5, color: '#12303d', fillColor: colorFor(s), fillOpacity: 1 })
    .bindTooltip(() => `<b>${esc(s.r)}</b><br>${esc(s.s)}${s.g ? ` · ${esc(s.g)}` : ''}<br><small>whitewater.guide</small>`, { direction: 'top', offset: [0, -4] })
    .on('click', () => open(s.id));
}
