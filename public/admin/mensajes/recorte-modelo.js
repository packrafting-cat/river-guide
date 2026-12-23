// La parte de la imagen que se queda. Sin DOM: lo usan el formulario y las pruebas.
import { SHAPES } from '../../js/mensajes-modelo.js';
/** x, y: de 0 (izquierda, arriba) a 1 (derecha, abajo). z: 1 es lo más grande que cabe con esa forma. */
export function cropRect(w, h, { r, x, y, z }) {
  const ratio = SHAPES[r][0], sw = Math.min(w, h * ratio) / z, sh = sw / ratio;
  return { sx: (w - sw) * x, sy: (h - sh) * y, sw, sh };
}
