// Flechas con el sentido de la corriente a lo largo de una línea (el track va de embarque a desembarque).
// Se reparten a distancias iguales (unas 6 por tramo, entre 2 y 10 según la longitud) y apuntan según el rumbo local.
const R = 6371, rad = Math.PI / 180;
function km(a, b) {
  const x = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
// Rumbo en pantalla (grados desde el norte, sentido horario) entre dos puntos cercanos.
function bearing(a, b) {
  const dx = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * rad);
  const dy = b[0] - a[0];
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}
/** Punto a d km del principio de la línea (interpolado). */
function pointAt(pts, cum, d) {
  let i = 1;
  while (i < pts.length - 1 && cum[i] < d) i++;
  const a = pts[i - 1], b = pts[i];
  const f = cum[i] > cum[i - 1] ? Math.min(1, Math.max(0, (d - cum[i - 1]) / (cum[i] - cum[i - 1]))) : 0;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
const toLL = (p) => (Array.isArray(p) ? [p[0], p[1]] : [p.lat, p.lng]);

export function flowArrows(L, coords, { color = '#1e6fd9', count } = {}) {
  const pts = (coords || []).map(toLL);
  const group = L.layerGroup();
  if (pts.length < 2) return group;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + km(pts[i - 1], pts[i]));
  const total = cum.at(-1);
  if (!total) return group;
  const n = count || Math.max(2, Math.min(10, Math.round(total / 1.5)));
  let j = 1;
  for (let k = 1; k <= n; k++) {
    const d = (total * k) / (n + 1);
    while (j < pts.length - 1 && cum[j] < d) j++;
    const a = pts[j - 1], b = pts[j];
    const f = cum[j] > cum[j - 1] ? (d - cum[j - 1]) / (cum[j] - cum[j - 1]) : 0;
    const at = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    // Rumbo con un poco de margen a cada lado (por distancia, no por puntos) para que no lo tuerzan las
    // curvas pequeñas del GPS. Contar puntos fallaba en los tracks con pocos puntos (p. ej. el Bergantes):
    // cinco puntos abarcaban kilómetros y la flecha seguía la línea recta, no el cauce.
    const w = Math.min(0.12, total / 40);
    const deg = bearing(pointAt(pts, cum, Math.max(0, d - w)), pointAt(pts, cum, Math.min(total, d + w)));
    const html = `<svg viewBox="0 0 16 16" width="16" height="16" style="transform:rotate(${deg.toFixed(0)}deg)"><path d="M8 1.5 L14 13 L8 10 L2 13 Z" fill="${color}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    L.marker(at, { icon: L.divIcon({ className: 'flow-arrow', html, iconSize: [16, 16], iconAnchor: [8, 8] }), interactive: false, keyboard: false }).addTo(group);
  }
  return group;
}
