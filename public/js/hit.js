// Cuenta una apertura de ficha de tramo (estadísticas en /admin/estadisticas/).
// Sin cookies ni identificadores: solo tramo, vía, cómo se ha abierto y fuente de la visita (origen.js). Una vez por tramo y vía en cada sesión del navegador.
// Se manda cuando alguien toca, desplaza o usa el teclado en la página: un robot que solo abre enlaces no cuenta.
import { openedFrom, origin, send } from './origen.js?v=1';

const SIGNS = ['pointerdown', 'touchstart', 'wheel', 'keydown'];
const waiting = new Map();
let person = false;

function count(key, data) {
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch { /* sin sessionStorage: se cuenta igual */ }
  send('/api/stats/hit', data);
}
function sign(e) {
  if (!e.isTrusted) return;
  person = true;
  for (const t of SIGNS) removeEventListener(t, sign, true);
  for (const [key, data] of waiting) count(key, data);
  waiting.clear();
}
for (const t of SIGNS) addEventListener(t, sign, { capture: true, passive: true });

export function hit(id, via) {
  if (!id) return;
  const key = `rg-hit:${via}:${id}`, data = { id, via, from: openedFrom(id, via), src: origin };
  if (person) count(key, data); else if (!waiting.has(key)) waiting.set(key, data);
}
