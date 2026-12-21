// Reparto de las coordenadas de un track entre la aproximación, el río y la vuelta (rutas circulares
// y con aproximación). Lo usan el navegador (track-draw.js) y la sincronización (capa tracks-all.json).
const R = 6371, rad = Math.PI / 180;
export function km(a, b) {
  const x = Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Parte las coordenadas en { before, river, after } según los km de split (con el punto de corte interpolado). */
export function splitCoords(coords, split) {
  if (!split || !(coords?.length > 1)) return { before: [], river: coords || [], after: [] };
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + km(coords[i - 1], coords[i]));
  const total = cum.at(-1);
  const a = Math.max(0, Math.min(total, split.before || 0));
  const b = Math.max(a, Math.min(total, total - (split.after || 0)));
  const at = (d) => {
    let i = cum.findIndex((x) => x >= d);
    if (i <= 0) return { i: 0, p: coords[0] };
    const f = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
    const p = [coords[i - 1][0] + f * (coords[i][0] - coords[i - 1][0]), coords[i - 1][1] + f * (coords[i][1] - coords[i - 1][1])];
    return { i, p };
  };
  const A = at(a), B = at(b);
  const before = a > 0.02 ? [...coords.slice(0, A.i), A.p] : [];
  const river = [A.p, ...coords.slice(A.i, B.i), B.p];
  const after = total - b > 0.02 ? [B.p, ...coords.slice(B.i)] : [];
  return { before, river, after, km: { before: a, river: b - a, after: total - b } };
}

/** ¿El track tiene una parte fuera del agua que se puede ocultar? (la vuelta por un canal es agua). */
export const hasLandPart = (split) => !!split && split.mode !== 'canal' && (split.before || 0) + (split.after || 0) > 0;
