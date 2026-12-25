// Nivel de caudal actual de todos los tramos, para el filtro «Caudal ahora» y la capa «Caudal actual» del mapa.
// Los datos salen de /api/flow/levels: mismas estaciones, rangos y criterio que el estado de cada ficha.
import { esc } from './data.js';
import { fmtFlow, getSettings } from './settings.js?v=3';
import { SOURCES, viewBy } from './rango-modelo.js?v=2';
import { pickFor } from './rango-segun.js?v=2';

/** Niveles, de menos a más agua. Mismos colores que la ficha (css/flow.css); en gris (como RiverMap), con lectura pero sin agua suficiente; en azul apagado, con lectura pero sin rango; en negro, sin nivel conocido ahora. */
export const FLOW_LEVELS = [
  { id: 'vlow', color: '#4d4d4d', label: 'Bajo mínimos', title: 'Por debajo del mínimo: demasiado poca agua' },
  { id: 'low', color: '#1040ff', label: 'En mínimos', title: 'Entre el mínimo y el nivel ideal' },
  { id: 'good', color: '#00ff4c', label: 'Ideal', title: 'En su rango ideal o dentro del rango recomendado' },
  { id: 'high', color: '#ffe600', label: 'Alto', title: 'Entre el nivel ideal y el máximo' },
  { id: 'vhigh', color: '#ff0000', label: 'Pasado', title: 'Por encima del máximo recomendado' },
  { id: 'norange', color: '#6ea3cf', label: 'Sin rango', title: 'Hay lectura, pero falta el rango de navegación para valorarla' },
  { id: 'reference', color: '#60758a', label: 'Orientativo', title: 'Medidor de referencia: no indica el estado de navegación del tramo' },
  { id: 'stale', color: '#000000', label: 'Lectura antigua', title: 'Tiene estación, pero sin lecturas en las últimas 6 horas' },
  { id: 'none', color: '#000000', label: 'Sin datos', title: 'Sin información de caudal en tiempo real' },
];
/** Mar y lagos: no tienen caudal, pero salen en la capa con su propio color. No es un nivel: no está en el filtro. */
export const WATER = { id: 'water', color: '#a43dff', label: 'Mar y lagos', title: 'Travesía por mar, lago o embalse: no depende del caudal' };
const BY_ID = new Map([...FLOW_LEVELS, WATER].map((l) => [l.id, l]));

let data = null;      // { tramos: { id: { l, on, v, t } }, late }
let loading = null;
let bust = ''; // tras leer los medidores de RiverMap, para no repetir la respuesta guardada
const fetchLevels = () => fetch(`/api/flow/levels${bust}`).then((r) => (r.ok ? r.json() : null)).then((d) => (d?.tramos ? d : null)).catch(() => null);

export const flowReady = () => !!data;
/** Nivel de un tramo del índice según la fuente elegida: { l, on, v, t, s }, o null si no es un río. */
export function flowOf(s) {
  if (s.t !== 'river') return null;
  const x = data?.tramos[s.id];
  return x ? viewBy(x, pickFor(s.id)) : { l: 'none' };
}
/** Con qué se pinta un tramo en la capa: su nivel de caudal o, si no es un río, «water». */
export const paintOf = (s) => flowOf(s)?.l || 'water';
export const flowInfo = (l) => BY_ID.get(l) || BY_ID.get('none');

/**
 * Carga los niveles una vez. Si hay estaciones atrasadas, pide a la guía que las ponga al día por tandas y
 * avisa con `onChange` cada vez que hay niveles nuevos. Se para si se oculta la página.
 */
export function ensureLevels(onChange) {
  loading ||= (async () => {
    data = await fetchLevels();
    if (!data) { loading = null; return false; }
    if (data.lateRm) riverMap(onChange);
    catchUp(onChange);
    return true;
  })();
  return loading;
}
/** Medidores de los tramos de RiverMap: una consulta los trae todos (la primera vez hace falta otra, la de la lista de estaciones). */
async function riverMap(onChange) {
  for (let i = 0; i < 2; i++) {
    const r = await fetch('/api/flow/rivermap').then((x) => x.json()).catch(() => null);
    if (!r?.ok) return;
    if (r.more) continue;
    bust = `?rm=${Date.now()}`;
    const d = await fetchLevels();
    if (d) { data = d; onChange(); }
    return;
  }
}
async function catchUp(onChange) {
  let late = data.late || 0;
  for (let i = 1; late > 0 && i <= 16 && !document.hidden; i++) {
    const r = await fetch('/api/flow/refresh?max=8').then((x) => x.json()).catch(() => null);
    if (!r) return;
    // «skipped»: otra visita acaba de lanzar una tanda; se espera y se sigue.
    if (!r.skipped) late = r.pending || 0;
    if (i % 4 === 0 || late <= 0) {
      const d = await fetchLevels();
      if (d) { data = d; onChange(); }
    }
    await new Promise((ok) => { setTimeout(ok, 3200); });
  }
}

/** Nombre de una fuente como la enseñan el mapa y la ficha. */
export const sourceName = (s) => SOURCES.find(([k]) => k === s)?.[1] || s;
const nf = (n) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const fmtLevel = (h) => (getSettings().units.flow === 'cfs' ? `${nf(h * 3.28084)} ft` : `${nf(h)} m`);
/** Línea para el globo de la capa: punto de color, nivel, valor y hora. */
export function flowTipHtml(s) {
  const x = flowOf(s);
  if (!x) return '';
  const i = flowInfo(x.l);
  const val = x.v == null ? '' : ` <b>${esc(x.on === 'q' ? fmtFlow(x.v) : fmtLevel(x.v))}</b>`;
  const when = x.t ? ` <small>${esc(new Date(x.t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small>` : '';
  const who = x.no ? `<br><small><span>Sin rango de</span> <span>${esc(sourceName(x.no))}</span></small>`
    : x.s && x.l !== 'stale' ? `<br><small><span>según</span> <span>${esc(sourceName(x.s))}</span>${x.d ? ' · <span>las fuentes no coinciden</span>' : ''}</small>` : '';
  return `<br><i class="flow-dot" style="background:${i.color}"></i> <span>${esc(i.title)}${x.reference ? ` · ${esc(x.reference)}` : ""}${x.stale ? " · Dato antiguo" : ""}</span>${val || when ? `<br>${val}${when}` : ''}${who}`;
}
