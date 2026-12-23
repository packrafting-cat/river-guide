// Tramos de RiverMap ↔ estaciones oficiales que la guía ya lee. El extracto abierto solo trae el UUID de la estación de RiverMap (sin nombre
// ni código), así que no se puede saber cuál es la oficial equivalente: lo que sale de aquí es SIEMPRE orientativo (sin rangos, colores ni avisos).
import { km } from './rivermap-match.mjs';

const STOP = /\b(le|la|les|l|du|de|des|d|der|die|das|am|an|im|bei|rio|river|riviere|ruisseau|torrent|torrente|fiume|fluss|bach|reka|potok|the|water)\b/g;
export const riverKey = (s) => String(s || '').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/['’`]/g, ' ')
  .replace(STOP, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
/** «L'Aude à Puichéric» → «L'Aude» (cuando la estación no dice su río). */
export const riverFromLabel = (s) => String(s || '').split(/\s+(?:à|au|aux|en|\[)\s*/i)[0];

/** Distancia (km) de un punto a una línea [[lat, lon], …] y si el punto queda antes del inicio, después del final o al lado del tramo. */
export function nearLine(p, line) {
  const kx = 111.32 * Math.cos((p[0] * Math.PI) / 180), ky = 110.57;
  let best = { d: Infinity, at: 0 }, len = 0;
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[Math.min(i + 1, line.length - 1)];
    const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky;
    const l2 = dx * dx + dy * dy, t = l2 ? Math.min(Math.max(-(ax * dx + ay * dy) / l2, 0), 1) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy), l = Math.sqrt(l2);
    if (d < best.d) best = { d, at: len + t * l };
    len += l;
  }
  return { km: best.d, where: best.at <= 0.001 ? 'up' : best.at >= len - 0.001 ? 'down' : 'on' };
}

export const ON_KM = 0.3, NEAR_KM = 10;
/** Estación del mismo río (nombre idéntico) en el tramo o a menos de 10 km de él. Sin nombre idéntico no se propone nada. */
export function matchGauge(section, stations) {
  const key = riverKey(section.river), line = section.line?.length > 1 ? section.line : [section.start, section.end].filter(Boolean);
  if (!key || !line.length) return null;
  const out = [];
  for (const st of stations) {
    if (riverKey(st.river) !== key || km(st.p, line[0]) > 80) continue;
    const n = nearLine(st.p, line);
    if (n.km > NEAR_KM) continue;
    out.push({ ...st, km: Math.round(n.km * 10) / 10, where: n.km <= ON_KM ? 'on' : n.where === 'on' ? 'near' : n.where });
  }
  return out.sort((a, b) => (b.where === 'on') - (a.where === 'on') || a.km - b.km);
}

// Estación en el propio tramo que, aun así, puede no representarlo: embalses, canales, derivaciones o centrales.
const REGULATED = /barrage|retenue|usine|plan d['’]eau|canal|d[ée]riv|restitution|d[ée]versoir|centrale|\bEDF\b|\bQNR\b|\bCNR\b|kraftwerk|speicher|stausee/i;
export const DIRECT_MAX_KM = 20;
/**
 * ¿Se puede decir que la estación mide el tramo? Solo si está junto a su cauce, el tramo no es muy largo, no hay señales de regulación y
 * RiverMap no marca su medidor como indirecto. En otro caso queda como orientativa. Nunca implica que valgan los rangos de RiverMap.
 */
export const isDirect = (section, m) => m.where === 'on' && section.line?.length > 1 && section.km > 0 && section.km <= DIRECT_MAX_KM && !section.indirect && !REGULATED.test(`${m.name || ''}`);
export const DIRECT_NOTE = 'Estación oficial situada en este tramo. No valoramos el nivel porque los rangos de RiverMap podrían ser de otra estación.';

const PLACE = { on: 'está en este mismo tramo', near: 'está cerca del tramo', up: 'parece estar aguas arriba', down: 'parece estar aguas abajo' };
export function gaugeNote(m) {
  const n = String(m.km).replace('.', ',');
  return `Estación oficial del mismo río que ${PLACE[m.where]}${m.where === 'on' ? '' : ` (a unos ${n} km en línea recta)`}. No se ha confirmado que sea la que usa RiverMap: puede haber presas, centrales o afluentes entre medias.`;
}
