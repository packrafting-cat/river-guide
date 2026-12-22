/**
 * 124 · Embarques y desembarques alternativos para /admin/trazados/.
 *
 * Si el embarque o el desembarque de la hoja (columnas DB–DE) o los sitios de Google Maps de «Inicio» y «Fin»
 * (J/K) no coinciden con los extremos del GPX pero están en el recorrido, no son un error: son otro sitio por
 * el que entrar o salir. Se propone dejar los extremos del GPX como principales y guardar esos puntos en la
 * pestaña «Puntos» como «Embarque alternativo» o «Desembarque alternativo».
 *
 * Confianza alta solo si nada lo contradice (ver «doubts»). Si varias fichas comparten el mismo GPX no se
 * propone nada: ese track es más largo que el tramo y sus extremos no son los del tramo.
 */
import { project, distKm } from './points.mjs';

export const ON_RIVER = 0.4; // km al recorrido: igual que los waypoints de points.mjs
export const AT_END = 0.3;   // km: más cerca de un extremo del GPX, es el mismo punto
export const SAME = 0.15;    // km: dos puntos alternativos más cerca que esto son el mismo
const r6 = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6];
const r2 = (n) => Math.round(n * 100) / 100;
const f1 = (n) => String(Math.round(n * 10) / 10).replace('.', ',');

/** Clave del GPX de un tramo: dos fichas con la misma clave usan el mismo track. */
export const gpxKey = (s) => s.publicGpx || s.gpxId || s.links?.gpx || null;

/**
 * @param s      tramo (start, end, km, putIn, takeOut, points…)
 * @param coords track GPS
 * @param raw    { inPt, inName, inLink, outPt, outName, outLink } de la sincronización
 * @returns propuesta { k, l, conf, why, start?, end?, alts } o null
 */
export function altFix(s, coords, raw = null, { shared = 1, loop = false } = {}) {
  if (loop || shared > 1 || s.slalom || s.kind !== 'river' || !(coords?.length > 1)) return null;
  const A = coords[0], B = coords[coords.length - 1];
  if (distKm(A, B) < AT_END) return null;
  const sameLink = !!raw?.inLink && raw.inLink === raw.outLink;
  const J = raw?.inPt || null, K = sameLink ? null : raw?.outPt || null;
  const at = (p) => {
    const pr = project(coords, p);
    const end = distKm(p, A) <= AT_END ? 'a' : distKm(p, B) <= AT_END ? 'b' : null;
    return { pk: pr.pk, off: pr.d, end, river: !end && pr.d <= ON_RIVER && pr.pk > AT_END && pr.len - pr.pk > AT_END, len: pr.len };
  };
  const near = (p, q, km = SAME) => p && q && distKm(p, q) <= km;
  const doubts = [];
  const alts = [];
  const saved = (s.points || []).filter((p) => (p.src === 'hoja' || p.src === 'auto') && p.lat != null);
  const add = (type, p, name, from) => {
    const w = at(p);
    if (!w.river) return w;
    if (saved.some((q) => q.type === type && near([q.lat, q.lon], p))) return { ...w, saved: true };
    if (!alts.some((q) => q.type === type && near(q.p, p))) alts.push({ type, name: name || null, p: r6(p), pk: r2(w.pk), off: Math.round(w.off * 1000), from });
    return w;
  };
  // El nombre de la columna Inicio/Fin es el de su enlace: solo vale para la coordenada de la hoja si coinciden.
  const inName = raw?.inName || s.putIn || null, outName = raw?.outName || s.takeOut || null;
  const E = add('putin', s.start, !J || near(J, s.start) ? inName : null, 'hoja');
  const D = s.end ? add('takeout', s.end, !K || near(K, s.end) ? outName : null, 'hoja') : null;
  const GJ = J ? add('putin', J, inName, 'maps') : null;
  const GK = K ? add('takeout', K, outName, 'maps') : null;
  if (!alts.length) return null;

  const lost = (w, txt) => { if (w && !w.end && !w.river) doubts.push(txt); };
  lost(E, `el embarque de la hoja está fuera del recorrido (a ${f1(E.off)} km)`);
  lost(D, D && `el desembarque de la hoja está fuera del recorrido (a ${f1(D.off)} km)`);
  lost(GJ, 'el sitio de «Inicio» está fuera del recorrido');
  lost(GK, 'el sitio de «Fin» está fuera del recorrido');
  // La hoja dice una cosa en la coordenada y otra en el sitio: puede ser una coordenada copiada de otra fila.
  if (J && !near(J, s.start, AT_END)) doubts.push('el embarque de la hoja y el sitio de «Inicio» no son el mismo punto');
  if (K && s.end && !near(K, s.end, AT_END)) doubts.push('el desembarque de la hoja y el sitio de «Fin» no son el mismo punto');
  if (E.end === 'b' || D?.end === 'a' || GJ?.end === 'b' || GK?.end === 'a' || (D && E.pk > D.pk)) doubts.push('el embarque queda aguas abajo del desembarque');
  // Un desembarque casi al principio (o un embarque casi al final) suele ser una coordenada equivocada.
  for (const x of alts) {
    const u = x.pk / at(x.p).len;
    if (x.type === 'takeout' && u < 0.3) doubts.push(`el desembarque queda casi al principio (km ${f1(x.pk)})`);
    if (x.type === 'putin' && u > 0.7) doubts.push(`el embarque queda casi al final (km ${f1(x.pk)})`);
  }
  // Si los km de la hoja son los que hay entre sus propios puntos, el GPX es más largo que el tramo.
  const out = D || GK;
  if (s.km && out) {
    const span = Math.abs(out.pk - E.pk), len = out.len;
    if (Math.abs(span - s.km) / s.km < 0.15 && Math.abs(span - s.km) < Math.abs(len - s.km)) doubts.push(`los km de la hoja (${f1(s.km)}) son los que hay entre sus puntos: el GPX (${f1(len)} km) parece más largo que el tramo`);
  }
  alts.sort((x, y) => x.pk - y.pk);
  const start = distKm(s.start, A) > AT_END ? r6(A) : null;
  const end = !s.end || distKm(s.end, B) > AT_END ? r6(B) : null;
  const what = [start && 'embarque', end && 'desembarque'].filter(Boolean).join(' y ');
  const n = alts.length === 1 ? 'un punto alternativo' : `${alts.length} puntos alternativos`;
  return {
    k: 'altGpx', l: what ? `${what[0].toUpperCase()}${what.slice(1)} = ${start && end ? 'extremos' : start ? 'principio' : 'final'} del GPX, y ${n}` : `Guardar ${n} (el embarque y el desembarque no cambian)`,
    conf: doubts.length ? 'media' : 'alta', why: doubts.length ? doubts.join('; ') : 'los puntos de la hoja están en el recorrido',
    ...(start ? { start } : {}), ...(end ? { end } : {}), alts,
  };
}

/**
 * Cuando el sitio de Inicio o Fin ya está guardado como punto alternativo, su nombre no es el del embarque o
 * desembarque principal (que ahora es el extremo del GPX): se cambia por un texto neutro.
 */
export function fixEndNames(sections) {
  const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  let n = 0;
  for (const s of sections) {
    for (const [type, key, ref, txt] of [['putin', 'putIn', s.start, 'Inicio del track GPS'], ['takeout', 'takeOut', s.end, 'Final del track GPS']]) {
      if (!s[key] || !ref) continue;
      if ((s.points || []).some((p) => (p.src === 'hoja' || p.src === 'auto') && p.type === type && p.lat != null && norm(p.name) === norm(s[key]) && distKm([p.lat, p.lon], ref) > AT_END)) { s[key] = txt; n++; }
    }
  }
  return n;
}
