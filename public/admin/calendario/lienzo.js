// Lámina → JPG A3 a 300 ppp (3508 × 4961), sin sangrado. imagenes: { src: imagen ya cargada }.
import { A3, encaje } from './lamina.js';

const PPP = 300, K = PPP / 25.4;
export async function aJpg(L, imagenes) {
  const cv = document.createElement('canvas'); cv.width = Math.round(A3.w * K); cv.height = Math.round(A3.h * K);
  const g = cv.getContext('2d'); g.scale(K, K); g.imageSmoothingQuality = 'high';
  for (const e of L) {
    g.save();
    if (e.t === 'rect') {
      g.fillStyle = e.fill; g.fillRect(e.x, e.y, e.w, e.h);
      if (e.stroke) { g.strokeStyle = e.stroke; g.lineWidth = e.g; g.setLineDash([e.raya, e.raya * 0.7]); g.strokeRect(e.x, e.y, e.w, e.h); }
    } else if (e.t === 'linea') {
      g.strokeStyle = e.stroke; g.lineWidth = e.g; g.beginPath(); g.moveTo(e.x1, e.y1); g.lineTo(e.x2, e.y2); g.stroke();
    } else if (e.t === 'texto') {
      // La letra se pide grande y se reduce: con cuerpos muy pequeños algunos navegadores redondean el tamaño.
      g.translate(e.x, e.y); g.scale(e.s / 100, e.s / 100); g.fillStyle = e.fill; g.font = `${e.negrita ? 700 : 400} 100px "Open Sans"`;
      g.textAlign = e.ancla === 'medio' ? 'center' : e.ancla === 'fin' ? 'right' : 'left'; g.fillText(e.str, 0, 0);
    } else {
      const im = imagenes[e.src], m = encaje(e, im.naturalWidth, im.naturalHeight);
      g.globalAlpha = e.opacidad ?? 1; g.beginPath(); g.rect(e.x, e.y, e.w, e.h); g.clip(); g.drawImage(im, m.x, m.y, m.w, m.h);
    }
    g.restore();
  }
  const blob = await new Promise((ok) => { cv.toBlob(ok, 'image/jpeg', 0.92); });
  if (!blob) throw new Error('Este dispositivo no puede con una imagen tan grande. Prueba en un ordenador.');
  const b = new Uint8Array(await blob.arrayBuffer());
  // El navegador no apunta la resolución: se escribe en la cabecera JFIF para que se abra a tamaño A3.
  if (b[2] === 0xff && b[3] === 0xe0) { b[13] = 1; b[14] = PPP >> 8; b[15] = PPP & 255; b[16] = PPP >> 8; b[17] = PPP & 255; }
  return new Blob([b], { type: 'image/jpeg' });
}
