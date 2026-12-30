// Fotos de una expedición, sin DOM (pruebas: scripts/expeditions.test.mjs).
export const size = (u, s) => `${u}=${s}`;
/** Fotos de un álbum para el visor: sin vídeos ni repetidas. */
export function viewerPhotos(albums, alt = '') {
  const seen = new Set(), out = [];
  for (const p of albums.flatMap((a) => a?.photos || [])) {
    if (p.v || seen.has(p.u)) continue;
    seen.add(p.u);
    out.push({ key: p.u, src: size(p.u, 'w2048-h2048-no-gm'), thumb: size(p.u, 'w800-h800-no-gm'), mosaic: size(p.u, 'w400-h300-c'), alt, caption: alt });
  }
  return out;
}
/** Muestra de n fotos: primero las escogidas y, para completar, repartidas por todo el álbum. → índices, en el orden del álbum. */
export function sample(list, n, chosen = []) {
  const pick = new Set(list.flatMap((p, i) => (chosen.includes(p.key) ? [i] : [])).slice(0, n));
  for (let k = 0; k < n && pick.size < Math.min(n, list.length); k++) pick.add(Math.floor((k * list.length) / n));
  for (let i = 0; i < list.length && pick.size < Math.min(n, list.length); i++) pick.add(i);
  return [...pick].sort((a, b) => a - b);
}
