// El caudal de una salida, con los colores del mapa: el de aquel día (histórico del medidor) y el de ahora. Solo cuentas y HTML; lo prueba scripts/el-rio.test.mjs.
import { OWN, levelOf } from './rango-modelo.js?v=2';
import { condition } from './remar-hoy-modelo.js';
import { LOCALE } from './idioma.js';

/** Los mismos colores que flow-levels.js (lo vigila la prueba). */
export const COLORS = [['vlow', '#4d4d4d', 'Bajo mínimos'], ['low', '#1040ff', 'En mínimos'], ['good', '#00ff4c', 'Ideal'], ['high', '#ffe600', 'Alto'], ['vhigh', '#ff0000', 'Pasado']];
const text = (on, v) => `${v.toLocaleString(LOCALE, { maximumFractionDigits: v < 10 ? 2 : 0 })} ${on === 'q' ? 'm³/s' : 'm'}`;

/** Lectura de un día → { v, on, l }. Un rango solo vale para su medidor: en el SAIH Ebro, el nuestro o el de RiverMap si es de esa misma estación. */
export function thatDay(readings, flow) {
  const x = (readings || []).find((r) => !r.reference && (r.q || r.h)); if (!x) return null;
  const ok = (r) => x[r.on] && (!String(x.key).startsWith('saih-ebro') || OWN.includes(r.src) || (r.src === 'Rivermap' && flow.rangeStation === x.key)), r = (flow?.ranges || []).find(ok), on = r?.on || (x.q ? 'q' : 'h'), l = r ? levelOf(x[on].v, r) : null;
  return Number.isFinite(x[on]?.v) ? { v: x[on].v, on, l: l === 'in' ? 'good' : l } : null;
}
export function rightNow(x, now = Date.now()) { const l = condition(x, now); return ['none', 'stale', 'reference', 'conflict'].includes(l) ? null : { v: x.v, on: x.on, l: l === 'norange' ? null : l }; }
/** Cinco tramos de color, de menos a más agua, con el de la lectura encendido. El color nunca va solo: el nivel también se lee. */
export const gauge = (x, label) => { const at = COLORS.find(([k]) => k === x.l); return `<span class="er-fl"><i aria-hidden="true">${(at ? COLORS : [['', '#6ea3cf']]).map(([k, c]) => `<b style="background:${c}"${!at || k === x.l ? ' class="on"' : ''}></b>`).join('')}</i><span><small>${label}</small> ${text(x.on, x.v)}${at ? ` · ${at[2]}` : ' · sin rango'}</span></span>`; };
