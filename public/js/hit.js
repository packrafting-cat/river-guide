// Cuenta una apertura de ficha de tramo (estadísticas en /admin/estadisticas/).
// Sin cookies ni identificadores: solo tramo, vía, cómo se ha abierto y fuente de la visita (origen.js). Una vez por tramo y vía en cada sesión del navegador.
import { openedFrom, origin, send } from './origen.js?v=1';

export function hit(id, via) {
  if (!id) return;
  try {
    const key = `rg-hit:${via}:${id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch { /* sin sessionStorage: se cuenta igual */ }
  send('/api/stats/hit', { id, via, from: openedFrom(id, via), src: origin });
}
