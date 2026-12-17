// Cuenta una apertura de ficha de tramo (estadísticas en /admin/estadisticas/).
// Sin cookies ni identificadores: solo tramo y vía. Una vez por tramo y vía en cada sesión del navegador.
export function hit(id, via) {
  if (!id) return;
  try {
    const key = `rg-hit:${via}:${id}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch { /* sin sessionStorage: se cuenta igual */ }
  try {
    const body = new Blob([JSON.stringify({ id, via })], { type: 'application/json' });
    if (!navigator.sendBeacon?.('/api/stats/hit', body)) {
      fetch('/api/stats/hit', { method: 'POST', body, keepalive: true }).catch(() => {});
    }
  } catch { /* nada */ }
}
