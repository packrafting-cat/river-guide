// Elegir fotos por descensos: qué foto sirve para qué reparto y qué días enseñar. Sin DOM: lo prueba scripts/calendario-explorar.test.mjs.
import { JUSTA, MINIMA } from '../paginas.js';
import { huecos } from '../lamina.js';
import { daysOf, isDay } from '../../companeros/fotos/albumes.js';

/** El hueco de las fotos en la lámina de un mes, en mm (con sangrado), y el de la portada. */
export const HUECO = { mes: [303, 213], portada: [275, 343.75] };
/** Los dos repartos que se ofrecen (Sergi, 25/12/2026): una foto, o dos verticales al lado. */
export const REPARTOS = { una: [1, 'Una foto'], columnas: [2, 'Dos al lado'] };
/** Lo que tiene que quedar de la foto al recortarla para llenar su hueco. Menos es otra foto. */
export const QUEDA = 0.6, CORTA = 0.75;

/** Cómo queda una foto en un reparto: { ppp, queda } (queda: de 0 a 1, la parte que se ve). */
export function cabe(f, forma, m = 1) {
  const [w, h] = huecos(REPARTOS[forma][0], forma, 0, 0, ...(m ? HUECO.mes : HUECO.portada))[0].slice(2), r = f.w / f.h, s = w / h;
  return { ppp: Math.round(25.4 / Math.max(w / f.w, h / f.h)), queda: Math.min(r / s, s / r) };
}
/** Anchos de pantalla de móvil. Una foto de cámara tan alargada tiene otros (1472, 1840…). */
const PANTALLAS = new Set([720, 750, 828, 1080, 1125, 1170, 1179, 1206, 1242, 1284, 1290, 1320, 1440]);
/** Parece una captura de pantalla: el ancho justo de una pantalla y su misma forma alargada. */
export const captura = (f) => PANTALLAS.has(Math.min(f.w, f.h)) && Math.max(f.w, f.h) / Math.min(f.w, f.h) >= 1.9;
/** Para qué sirve: { forma: 'una' | 'columnas' | '', ppp, queda, justa, corta, motivo }. Gana el reparto que menos recorta. */
export function uso(f, m = 1) {
  if (captura(f)) return { forma: '', ppp: 0, queda: 0, motivo: 'captura' };
  const l = Object.keys(REPARTOS).map((forma) => ({ forma, ...cabe(f, forma, m) })).sort((a, b) => b.queda - a.queda);
  const x = l.find((y) => y.ppp >= MINIMA && y.queda >= QUEDA);
  return x ? { ...x, justa: x.ppp < JUSTA, corta: x.queda < CORTA } : { forma: '', ppp: l[0].ppp, queda: l[0].queda, motivo: l[0].ppp < MINIMA ? 'pequeña' : 'muy alargada' };
}
export const FILTROS = { sirven: 'Las que sirven', una: 'Horizontales', columnas: 'Verticales', todas: 'Todas' };
/** recorte: enseñar también las que pierden más de un 25 %. Con «Todas» no se esconde nada. */
export const pasa = (u, filtro, recorte = false) => filtro === 'todas' || ((filtro === 'sirven' ? !!u.forma : u.forma === filtro) && (recorte || !u.corta));

/** Casi iguales: de la misma cámara, con SEGUIDAS segundos o menos entre una y otra y sin pasar de RAFAGA en total. */
export const SEGUIDAS = 4, RAFAGA = 15;
/** Fotos → grupos, en el orden de la primera de cada uno. Sin hora no se agrupan. */
export function agrupar(fotos) {
  const orden = new Map(fotos.map((f, i) => [f, i])), out = [], abiertos = new Map();
  for (const f of [...fotos].sort((a, b) => (a.t ?? 0) - (b.t ?? 0) || orden.get(a) - orden.get(b))) {
    const k = `${f.w}x${f.h}`, g = f.t == null ? null : abiertos.get(k);
    if (g && f.t - g.at(-1).t <= SEGUIDAS * 1000 && f.t - g[0].t <= RAFAGA * 1000) { g.push(f); continue; }
    const n = [f]; out.push(n); if (f.t != null) abiertos.set(k, n);
  }
  return out.sort((a, b) => Math.min(...a.map((f) => orden.get(f))) - Math.min(...b.map((f) => orden.get(f))));
}

/** Por qué no se recomienda una foto para un hueco, en el orden en que se mira. */
export const PEGAS = { captura: 'capturas de pantalla', justa: 'justas de resolución', recorte: 'se recortan mucho', repetida: 'casi iguales a otra' };
/** Fotos que caben en un hueco de w × h mm (n: sus ppp ahí) → las mismas, en el mismo orden, con «pega»: una clave de PEGAS, o '' si se recomienda. De cada ráfaga queda la del medio. */
export function cribar(fotos, w, h) {
  const queda = (f) => { const r = (f.w / f.h) / (w / h); return Math.min(r, 1 / r); };
  const l = fotos.map((f) => ({ ...f, pega: captura(f) ? 'captura' : f.n < JUSTA ? 'justa' : queda(f) < CORTA ? 'recorte' : '' }));
  for (const g of agrupar(l.filter((f) => !f.pega))) g.forEach((f, i) => { if (i !== Math.floor(g.length / 2)) f.pega = 'repetida'; });
  return l;
}

/** Une el calendario público (solo lleva álbum si hay artículo) con las filas privadas del panel, que los llevan todos. */
export function filas(publico, privadas, nombres = new Map()) {
  if (privadas?.length) return privadas.filter((r) => isDay(r.d) && !r.v).map((r) => ({ ...r, quien: (r.ids || []).map((id) => nombres.get(id)).filter(Boolean) }));
  return publico.filter((e) => isDay(e.d) && !e.v && !e.cm).map((e) => ({ d: e.d, r: e.r, s: e.s || '', albums: e.f || [], page: e.id ? `/tramo/${e.id}` : '', quien: (e.p || []).map((id) => nombres.get(id)).filter(Boolean) }));
}
/** Los días de un mes, en orden, con quién iba. */
export const delMes = (rows, anyo, m) => {
  const de = `${anyo}-${String(m).padStart(2, '0')}`, l = rows.filter((r) => r.d.startsWith(de));
  return daysOf(l).sort((a, b) => a.d.localeCompare(b.d)).map((x) => ({ ...x, quien: [...new Set(l.filter((r) => r.d === x.d).flatMap((r) => r.quien))] }));
};
export const anyos = (rows) => [...new Set(rows.map((r) => r.d.slice(0, 4)))].sort().reverse();
/** La misma foto tiene otra dirección en cada álbum: también se reconoce por hora y medidas. */
export const misma = (a, b) => a.src === b.src || (a.t != null && a.t === b.t && a.w === b.w && a.h === b.h);
/** Pone una foto en la mesa. Una vertical abre «Dos al lado»; una horizontal, «Una foto». → { forma, fotos } */
export function poner(mesa, f, forma) {
  const i = mesa.fotos.findIndex((x) => x && misma(x, f));
  if (i >= 0) return { ...mesa, fotos: mesa.fotos.map((x, j) => (j === i ? null : x)) }; // tocarla otra vez la quita
  if (forma === 'columnas' && mesa.forma === 'columnas') { const l = [mesa.fotos[0] || null, mesa.fotos[1] || null], k = l.indexOf(null); l[k < 0 ? 1 : k] = f; return { forma, fotos: l }; }
  return { forma: forma || 'una', fotos: [f] };
}

/** «t» lleva la hora de allí: el día se lee en UTC. Sin hora, vacío. */
export const diaDe = (f) => (Number.isFinite(f.t) ? new Date(f.t).toISOString().slice(0, 10) : '');
/** Las de una galería de favoritas: de un año ('' = todos) y de un mes (0 = cualquiera), de la más nueva a la más antigua. Las que no tienen fecha solo salen sin filtros. */
export const deGaleria = (fotos, anyo = '', m = 0) => fotos.filter((f) => { const d = diaDe(f); return (!anyo || d.slice(0, 4) === anyo) && (!m || Number(d.slice(5, 7)) === m); }).sort((a, b) => (b.t ?? -Infinity) - (a.t ?? -Infinity) || 0);
export const anyosDe = (fotos) => [...new Set(fotos.map((f) => diaDe(f).slice(0, 4)).filter(Boolean))].sort().reverse();
