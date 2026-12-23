// Rango de caudal que propone la gente: el de Packrafting.cat, aparte de los de RiverMap, whitewater.guide y RiverApp.
export const FLOW_KEYS = ['flowMin', 'flowGoodMin', 'flowGoodMax', 'flowMax'];
const EMPTY = '(vacío)';
const val = (f, k) => { const v = String(f?.[k] ?? '').trim(); return v === EMPTY ? '' : v; };
const num = (v) => String(v).replace('.', ',');

/** El rango de Packrafting.cat ya publicado, o null. */
export const ownRange = (flow) => (flow?.ranges || []).find((r) => r.src === 'Packrafting.cat') || null;
/** Ese rango como campos del formulario. Los de otras fuentes no se copian: no son nuestros. */
export function ownFields(flow) {
  const r = ownRange(flow);
  if (!r) return {};
  const one = (v) => (v == null ? '' : `${num(v)}${r.on === 'h' ? ' m' : ''}`);
  return { flowMin: one(r.min), flowGoodMin: one(r.gmin), flowGoodMax: one(r.gmax), flowMax: one(r.max) };
}
export function rangeText(r) {
  const u = r.on === 'h' ? 'm' : 'm³/s';
  return [r.min != null && `mín. ${num(r.min)} ${u}`, r.gmin != null && `ideal ${r.gmin === r.gmax ? num(r.gmin) : `${num(r.gmin)}–${num(r.gmax)}`} ${u}`, r.max != null && `máx. ${num(r.max)} ${u}`].filter(Boolean).join(' · ');
}
/** ¿Trae la propuesta algún dato del rango? */
export const touchesRange = (fields) => FLOW_KEYS.some((k) => fields?.[k]);

/** Qué le falta al rango para poder enviarlo: { key, text } o null. Vacío del todo vale: es quitarlo. */
export function rangeError(f) {
  const v = FLOW_KEYS.map((k) => val(f, k));
  if (!v.some(Boolean)) return null;
  const miss = FLOW_KEYS.find((k, i) => !v[i]);
  if (miss) return { key: miss, text: 'Completa el rango: mínimo, ideal desde, ideal hasta y máximo.' };
  const p = v.map((x) => x.match(/^(-?\d+(?:[.,]\d+)?)\s*(m³\/s|m3\/s|cm|m)?$/i));
  const bad = p.findIndex((x) => !x);
  if (bad >= 0) return { key: FLOW_KEYS[bad], text: 'Escribe solo el número en m³/s o, si el medidor da el nivel, el número con «m» o «cm».' };
  if (new Set(p.map((x) => (x[2] || 'm³/s').toLowerCase().replace('m3', 'm³'))).size > 1) return { key: 'flowMin', text: 'Usa la misma unidad en los cuatro valores.' };
  const n = p.map((x) => Number(x[1].replace(',', '.')));
  if (n.some((x, i) => i && x < n[i - 1])) return { key: 'flowMin', text: 'Revisa el caudal: tiene que ir de menos a más (mínimo, ideal y máximo).' };
  if (!val(f, 'flowSource')) return { key: 'flowSource', text: 'Di de dónde sale el rango: sin fuente no lo podemos aprobar.' };
  return null;
}
