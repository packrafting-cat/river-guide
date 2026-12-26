// Parte de la foto que se queda en el avatar. Sin DOM: lo usan el recortador y las pruebas.
export const MAX_ZOOM = 5;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
/** x, y: de 0 (izquierda, arriba) a 1 (derecha, abajo). z: 1 es el cuadrado más grande que cabe. */
export function square(w, h, { x, y, z }) {
  const side = Math.min(w, h) / z;
  return { sx: (w - side) * x, sy: (h - side) * y, side };
}
/** Arrastrar dx, dy píxeles en un visor de «view» píxeles de lado. */
export function drag(w, h, from, dx, dy, view) {
  const { side } = square(w, h, from), k = side / view, go = (at, d, room) => (room < 1 ? at : clamp(at - (d * k) / room, 0, 1));
  return { ...from, x: go(from.x, dx, w - side), y: go(from.y, dy, h - side) };
}
/** Cambia el zoom sin mover el centro de lo que se ve. */
export function zoomTo(w, h, from, z) {
  const a = square(w, h, from), next = clamp(z, 1, MAX_ZOOM), side = Math.min(w, h) / next;
  const at = (start, room) => (room < 1 ? 0.5 : clamp((start + (a.side - side) / 2) / room, 0, 1));
  return { x: at(a.sx, w - side), y: at(a.sy, h - side), z: next };
}
