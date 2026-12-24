// Láminas → PDF de imprenta, con 3 mm de sangrado y el texto como texto. Las imágenes son JPEG o PNG: { src: bytes }.
import { PDFDocument, clip, closePath, endPath, fontkit, lineTo, moveTo, popGraphicsState, pushGraphicsState, rgb } from '../../vendor/pdf-lib/pdf-lib-1.17.1.js';
import { A3, encaje } from './lamina.js';
const K = 72 / 25.4, col = (c) => rgb(...[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255));
export async function aPdf(laminas, { regular, negrita, imagenes, titulo }) {
  const doc = await PDFDocument.create(); doc.registerFontkit(fontkit); doc.setTitle(titulo);
  const R = await doc.embedFont(regular, { subset: true }), N = await doc.embedFont(negrita, { subset: true }), I = {};
  for (const [k, b] of Object.entries(imagenes)) I[k] = b[0] === 0x89 ? await doc.embedPng(b) : await doc.embedJpg(b);
  const s = A3.sangrado, W = (A3.w + 2 * s) * K, H = (A3.h + 2 * s) * K, X = (x) => (x + s) * K, Y = (y) => H - (y + s) * K;
  for (const L of laminas) {
    const p = doc.addPage([W, H]); p.setTrimBox(s * K, s * K, A3.w * K, A3.h * K); p.setBleedBox(0, 0, W, H);
    for (const e of L) {
      if (e.t === 'rect') p.drawRectangle({ x: X(e.x), y: Y(e.y + e.h), width: e.w * K, height: e.h * K, color: col(e.fill), ...(e.stroke ? { borderColor: col(e.stroke), borderWidth: e.g * K, borderDashArray: [e.raya * K, e.raya * K * 0.7] } : {}) });
      else if (e.t === 'linea') p.drawLine({ start: { x: X(e.x1), y: Y(e.y1) }, end: { x: X(e.x2), y: Y(e.y2) }, thickness: e.g * K, color: col(e.stroke) });
      else if (e.t === 'texto') {
        const f = e.negrita ? N : R, z = e.s * K, w = f.widthOfTextAtSize(e.str, z);
        p.drawText(e.str, { x: X(e.x) - (e.ancla === 'medio' ? w / 2 : e.ancla === 'fin' ? w : 0), y: Y(e.y), size: z, font: f, color: col(e.fill) });
      } else {
        const im = I[e.src], { x, y, w, h } = encaje(e, im.width, im.height);
        p.pushOperators(pushGraphicsState(), moveTo(X(e.x), Y(e.y)), lineTo(X(e.x + e.w), Y(e.y)), lineTo(X(e.x + e.w), Y(e.y + e.h)), lineTo(X(e.x), Y(e.y + e.h)), closePath(), clip(), endPath());
        p.drawImage(im, { x: X(x), y: Y(y + h), width: w * K, height: h * K, opacity: e.opacidad ?? 1 });
        p.pushOperators(popGraphicsState());
      }
    }
  }
  return doc.save();
}
