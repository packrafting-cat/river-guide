import { thatDay } from './el-rio-caudal.js';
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

/**
 * Caudal de un día (o de ahora) en el medidor del tramo → { key, name, credit, note, x: { v, on, l }, min, max } o null.
 * Un medidor orientativo no se compara con el rango, salvo que mida en el propio tramo («direct» en gauge-references.json).
 */
export function dayLevel(readings, flow) {
  const r = (readings || []).find((y) => !y.reference && (y.q || y.h)) || (readings || []).find((y) => y.q || y.h);
  if (!r) return null;
  const ref = r.reference ? (flow?.references || []).find((y) => `${y.src}:${y.id}` === r.key) || {} : null;
  const x = thatDay([{ ...r, reference: false }], ref && !ref.direct ? { ...flow, ranges: [] } : flow);
  return x && { key: r.key, name: r.name, credit: r.credit || '', note: ref?.note || '', x, min: r[x.on].min, max: r[x.on].max };
}
/** Última lectura de ese mismo medidor, con el mismo criterio. null si tiene más de 12 horas. */
export function nowLevel(last, day, flow, now = Date.now()) {
  const v = last?.[day.x.on], t = last?.[day.x.on === 'q' ? 'tq' : 'th'] ?? last?.t;
  if (v == null || now - t > 12 * 36e5) return null;
  const isRef = (flow?.references || []).some((y) => `${y.src}:${y.id}` === day.key);
  return dayLevel([{ key: day.key, reference: isRef, [day.x.on]: { v } }], flow)?.x || null;
}
/** Entre qué valores se movió ese día, si cambió de verdad (más de un 15 %). */
export const swing = (d) => (d.min != null && d.max != null && d.max - d.min > 0.15 * Math.abs(d.x.v) ? [d.min, d.max] : null);

/** log: [{ d, id }] de la expedición → sus salidas del Remanso, por fecha y sin repetir. */
export function tripPosts(posts, log) {
  return [...new Set([...log].sort((a, b) => a.d.localeCompare(b.d)).map((x) => posts.find((o) => o.d === x.d && o.sections.some((s) => s.id === x.id))).filter(Boolean))];
}
/** Los demás días, uno a uno. Se para en el primer fallo de verdad; «ya sales» no lo es. → { sent, failed } */
export async function joinRest(list, who, send, onDone = () => {}) {
  let sent = 0;
  for (const [i, o] of list.entries()) {
    const r = await send(o, who);
    if (r.ok) { sent++; onDone(o); } else if (r.code !== 'ya') return { sent, failed: list.slice(i) };
  }
  return { sent, failed: [] };
}
