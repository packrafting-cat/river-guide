import { A3 } from './lamina.mjs';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const n = (v) => +v.toFixed(3);
/** medidas: { src: [ancho, alto] }. url: de dónde sale cada imagen en la página. */
export const aSvg = (L, medidas, url = (s) => s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A3.w} ${A3.h}" font-family="'Open Sans',sans-serif">` + L.map((e) => {
  if (e.t === 'rect') return `<rect x="${n(e.x)}" y="${n(e.y)}" width="${n(e.w)}" height="${n(e.h)}" fill="${e.fill}"${e.stroke ? ` stroke="${e.stroke}" stroke-width="${e.g}" stroke-dasharray="${e.raya} ${n(e.raya * 0.7)}"` : ''}/>`;
  if (e.t === 'linea') return `<path d="M${n(e.x1)} ${n(e.y1)}L${n(e.x2)} ${n(e.y2)}" stroke="${e.stroke}" stroke-width="${e.g}"/>`;
  if (e.t === 'texto') return `<text x="${n(e.x)}" y="${n(e.y)}" font-size="${n(e.s)}" fill="${e.fill}"${e.negrita ? ' font-weight="700"' : ''}${e.ancla ? ` text-anchor="${e.ancla === 'medio' ? 'middle' : 'end'}"` : ''}>${esc(e.str)}</text>`;
  const [w, h] = medidas[e.src], k = Math.max(e.w / w, e.h / h), vw = e.w / k, vh = e.h / k;
  return `<svg x="${n(e.x)}" y="${n(e.y)}" width="${n(e.w)}" height="${n(e.h)}" viewBox="${n((w - vw) * (e.fx ?? 0.5))} ${n((h - vh) * (e.fy ?? 0.5))} ${n(vw)} ${n(vh)}"${e.opacidad ? ` opacity="${e.opacidad}"` : ''}><image href="${esc(url(e.src))}" width="${w}" height="${h}"/></svg>`;
}).join('') + '</svg>';
