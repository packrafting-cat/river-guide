// Reparto de un GPX entre el río y la parte en tierra (rutas circulares y con aproximación, 93) y
// entrada de la capa ligera de trazados (tracks-all.json). Lo usan sync-sheet.mjs y rebuild-splits.mjs.
import { hasEle, profileStats, riverProfile } from '../public/js/profile-clean.js';
import { splitCoords, hasLandPart, km as haversineKm } from '../public/js/split-coords.js';
import { simplify } from './river-tracks.mjs';
import { estimateDuration } from '../public/js/tramo-info.js';

/** Rutas circulares en las que la vuelta también es en el agua (p. ej. el Dee: se baja el río y se vuelve
 * remando por el canal de Llangollen). También vale poner «canal» en la columna Transporte. */
const WATER_RETURN = new Set(['dee-horseshoe-llangollen', 'dee-repeticion-tramo-clasico-horseshoe-llangollen']);

/** Circulares en las que la detección sale al revés (GPX mal grabado): el río es la otra parte del GPX.
 * Se intercambian río y tierra: el río pasa a ser lo que se había tomado por aproximación (o vuelta).
 * rev: el GPX recorre el río aguas arriba; las flechas de la corriente se dibujan al revés. */
const SWAP_SPLIT = new Set(['bergantes-forcall-frontera-castello-teruel']);
const swap = (sp) => (sp.before >= sp.after
  ? { ...sp, river: sp.before, before: 0, after: Math.round((sp.river + sp.after) * 10) / 10, src: 'manual', rev: true }
  : { ...sp, river: sp.after, before: Math.round((sp.before + sp.river) * 10) / 10, after: 0, src: 'manual', rev: true });

/**
 * Reparte el GPX `t` (/data/tracks/<id>.json) del tramo `s` entre el río y la parte en tierra (a pie, en
 * bici…). El río va del punto del GPX más cercano al embarque de la hoja al más cercano al desembarque
 * (si están a menos de 1,5 km). Si eso no da un reparto válido (en una circular el embarque coincide con
 * el principio y con el final del GPX, o la hoja trae un desembarque mal puesto), se usa la detección
 * automática del perfil: punto más bajo en las circulares, subida inicial en las aproximaciones; en ese
 * caso el río tiene que bajar al menos 3 m (una vuelta en aguas planas, p. ej. alrededor de una isla, es
 * toda en el agua). Solo para GPX circulares o con aproximación detectada: en un GPX normal todo es río.
 * El modo en tierra sale de la columna Transporte.
 */
export function gpsSplit(s, t) {
  const sp = detectSplit(s, t);
  return sp && SWAP_SPLIT.has(s.id) ? swap(sp) : sp;
}

function detectSplit(s, t) {
  if (!s.track || s.kind !== 'river' || s.slalom) return null;
  if (!t || t.source !== 'GPX' || !(t.coords?.length >= 10)) return null;
  const c = t.coords, d = [0];
  for (let i = 1; i < c.length; i++) d.push(d[i - 1] + haversineKm(c[i - 1], c[i]));
  const total = d[d.length - 1];
  if (!(total > 1)) return null;
  // Detección automática (necesita altitudes).
  let auto = null;
  if (Array.isArray(t.ele) && t.ele.length === c.length) {
    const dd = [], ee = [];
    c.forEach((_, i) => { if (t.ele[i] != null) { dd.push(d[i]); ee.push(t.ele[i]); } });
    if (ee.length >= 10) {
      const rp = riverProfile(dd, ee, { loop: !!s.track.loop });
      if (s.track.loop || rp.approach) auto = { a: rp.d[rp.from], b: rp.d[rp.to], drop: rp.e[rp.from] - rp.e[rp.to] };
    }
  }
  if (!s.track.loop && !auto) return null;
  const near = (p) => {
    if (!p) return null;
    let k = 0, best = Infinity;
    for (let i = 0; i < c.length; i++) { const x = haversineKm(p, c[i]); if (x < best) { best = x; k = i; } }
    return best <= 1.5 ? k : null;
  };
  const r1 = (x) => Math.round(x * 10) / 10;
  const tr = s.transport || '';
  const mode = WATER_RETURN.has(s.id) || /canal/i.test(tr) ? 'canal' : /bike/i.test(tr) ? 'bike' : /patinete/i.test(tr) ? 'scooter' : /trek/i.test(tr) ? 'walk' : /coche/i.test(tr) ? 'car' : /train/i.test(tr) ? 'train' : /bus/i.test(tr) ? 'bus' : /avioneta/i.test(tr) ? 'plane' : 'walk';
  const make = (a, b, src) => {
    if (a == null || b == null || !(b > a)) return null;
    const river = b - a, before = a, after = total - b;
    if (river < 0.5 || before + after < 0.5 || before + after < 0.05 * total) return null;
    return { river: r1(river), before: r1(before), after: r1(after), mode, src };
  };
  const i = near(s.start);
  // En una circular, el desembarque se busca después del embarque (la vuelta pasa cerca del principio).
  let j = null;
  if (s.end) {
    let best = Infinity;
    for (let k = (i ?? 0) + 1; k < c.length; k++) { const x = haversineKm(s.end, c[k]); if (x < best) { best = x; j = k; } }
    if (best > 1.5) j = null;
  }
  const a = i != null ? d[i] : auto?.a ?? 0;
  const b = j != null && d[j] > a ? d[j] : auto && auto.b > a ? auto.b : null;
  const bySheet = make(a, b, i != null && j != null ? 'hoja' : 'auto');
  if (bySheet) return bySheet;
  if (auto && (mode === 'canal' || auto.drop >= 3)) return make(auto.a, auto.b, 'auto');
  return null;
}

/**
 * Entrada de tracks-all.json: { g: 1 si es GPX, c: coordenadas a dibujar por defecto (solo el río en
 * las rutas circulares), v: [aproximación, vuelta] fuera del agua (si las hay), l: 1 si es circular }.
 */
export function tracksLayerEntry(t, split, loop) {
  const round = (cs) => simplify(cs, 40).map(([la, lo]) => [+la.toFixed(4), +lo.toFixed(4)]);
  const out = { g: t.source === 'GPX' ? 1 : 0 };
  if (out.g && hasLandPart(split)) {
    const p = splitCoords(t.coords, split);
    out.c = round(p.river);
    const v = [p.before, p.after].map((x) => (x.length > 1 ? round(x) : []));
    if (v.some((x) => x.length > 1)) out.v = v;
  } else out.c = round(t.coords);
  if (loop) out.l = 1;
  return out;
}

/**
 * Parte del track que corresponde al tramo, cuando el mismo GPX sirve para varios (p. ej. el Tara entero en
 * sus tres etapas). Sin esto, la duración de cada etapa salía de los km de todo el GPX.
 *  - embarque y desembarque están en el track (a menos de 500 m): lo que hay entre los dos, con su pendiente
 *  - alguno cae fuera y el track es mucho más largo que el tramo: la distancia de la hoja, sin pendiente
 *  - si no, null: vale todo el track. Si la distancia de la hoja se parece más al track entero, también.
 */
export function sectionReach(s, t) {
  const whole = s.track?.km;
  if (!whole || s.track.loop || s.split || !(t?.coords?.length > 1)) return null;
  const near = (p) => {
    if (!p) return null;
    let best = 0, dist = Infinity;
    t.coords.forEach((c, i) => { const d = haversineKm(c, p); if (d < dist) { dist = d; best = i; } });
    return dist <= 0.5 ? best : null;
  };
  const a = near(s.start), b = near(s.end);
  if (a == null || b == null) return s.km && whole > 1.3 * s.km ? { km: s.km, grad: null } : null;
  const length = (i, j) => { let k = 0; for (let n = i + 1; n <= j; n++) k += haversineKm(t.coords[n - 1], t.coords[n]); return k; };
  const total = length(0, t.coords.length - 1), part = b > a && total ? (length(a, b) / total) * whole : 0;
  if (!(part > 0.3) || part >= 0.9 * whole || (s.km && Math.abs(part - s.km) >= Math.abs(whole - s.km))) return null;
  const e = t.ele?.length === t.coords.length ? t.ele : null, drop = e && e[a] != null && e[b] != null ? e[a] - e[b] : 0;
  return { km: Math.round(part * 10) / 10, grad: drop > 0 ? Math.round((drop / part) * 10) / 10 : null };
}

/** Desnivel y pendientes de un GPX con altitudes (solo la parte de río), o null. Lo usan sync-sheet.mjs y la vista previa de una propuesta. */
export function trackProfile(s, t) {
  if (!s.track || s.kind !== 'river' || t?.source !== 'GPX' || !Array.isArray(t.ele) || t.ele.length !== t.coords.length) return null;
  // GPX grabado aguas arriba (s.split.rev): se recorre al revés, como en el perfil de la ficha.
  const rev = !!s.split?.rev, coords = rev ? [...t.coords].reverse() : t.coords, ele = rev ? [...t.ele].reverse() : t.ele;
  const d = [], e = [];
  let acc = 0;
  coords.forEach((p, i) => { if (i) acc += haversineKm(coords[i - 1], p); if (ele[i] != null) { d.push(acc); e.push(ele[i]); } });
  if (e.length < 10 || !(acc > 0.5) || !hasEle(e)) return null;
  const st = profileStats(riverProfile(d, e, { loop: !!s.track.loop }));
  if (!st || st.km < 0.5) return null;
  const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
  return { km: r1(st.km), drop: Math.round(st.drop), grad: r1(st.grad), top: r1(st.top), src: 'gpx' };
}

/** Duración estimada de la ficha (null si la hoja ya la trae). */
export function sectionDuration(s, t) {
  if (s.duration) return null;
  const reach = sectionReach(s, t);
  if (reach) return estimateDuration({ ...s, km: reach.km }, reach.grad, null);
  return estimateDuration({ ...s, km: s.split?.river || (!s.track?.loop && s.track?.km) || s.km }, (s.split || !s.track?.loop) && s.profile?.grad > 0 ? s.profile.grad : null, s.split);
}
