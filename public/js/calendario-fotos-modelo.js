// Votos, propuestas y pedidos del calendario: reglas comunes a la página de socios, la de administración y la API. Sin DOM.
export const ANYO = 2027;
/** Último día (en España) para votar, proponer y escribir pies, y para decir qué calendario se quiere. */
export const CIERRE = '2027-01-06', PEDIDOS = '2027-01-07';
export const TIPOS = { packrafters: 'Packrafters', paisajes: 'Paisajes' };
/**
 * De cada calendario puede haber varias versiones, y cada socio escoge la suya. La primera lleva la clave del tipo («paisajes») y las demás, un número detrás («paisajes~2»).
 */
export const MAX_VERSIONES = 6, NOMBRE_VERSION = 32;
const CLAVE = new RegExp(`^(${Object.keys(TIPOS).join('|')})(?:~([2-${MAX_VERSIONES}]))?$`);
export const esClave = (v) => typeof v === 'string' && CLAVE.test(v);
/** Además, otras láminas para un mes suelto: «paisajes_2» es la opción 2 de cada mes que la tenga. La 1 es la de la versión. */
export const MAX_OPCIONES = 6;
const OPCION = new RegExp(`^(${Object.keys(TIPOS).join('|')})_([2-${MAX_OPCIONES}])$`);
export const esOpcion = (v) => typeof v === 'string' && OPCION.test(v);
export const numeroOpcion = (clave) => Number(String(clave).split('_')[1] || 1);
/** El calendario de una versión o de una opción. */
export const tipoDe = (clave) => String(clave).split(/[~_]/)[0];
export const numeroDe = (clave) => Number(String(clave).split('~')[1] || 1);
/** El nombre corto de una versión: el que le ha puesto el equipo o su número. */
export const corto = (v) => v.nombre || `Versión ${numeroDe(v.clave)}`;
/** Con su calendario delante. Si es la única y no tiene nombre, basta el calendario. lista: las que se ofrecen a la vez. */
export const largo = (v, lista = []) => (v.nombre || numeroDe(v.clave) > 1 || lista.filter((x) => tipoDe(x.clave) === tipoDe(v.clave)).length > 1 ? `${TIPOS[tipoDe(v.clave)]} · ${corto(v)}` : TIPOS[tipoDe(v.clave)]);
export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const MAX = { propias: 12, pie: 220, vista: 220, autor: 60, copias: 5, encuentro: 80 };
export const ENTREGA = {
  prisa: ['Sin prisa', 'Me lo dais cuando coincidamos en una salida o una quedada'],
  encuentro: ['Lo recojo en una quedada', ''],
  casa: ['En casa', 'Descargo el PDF y lo pido a una imprenta, que me lo envía'],
  solo: ['Solo participo', 'No necesito calendario de papel'],
};
/** Las que van en el pedido conjunto de la asociación. */
export const conjunta = (e) => e === 'prisa' || e === 'encuentro';
export const texto = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
/** Puntos por pulgada de una foto que llena un hueco de w × h milímetros. */
const ppp = (f, w, h) => 25.4 / Math.max(w / f.w, h / f.h);
/** Para qué da el tamaño, a 150 ppp o más: lámina entera, media lámina (con otra foto) o nada. */
export const talla = (f) => (ppp(f, 303, 213) >= 150 ? 'entera' : ppp(f, 151, 213) >= 150 || ppp(f, 303, 106) >= 150 ? 'media' : 'no');
export const mesDe = (t) => (Number.isFinite(t) ? new Date(t).getUTCMonth() + 1 : 0);

/** Lo que se pide → { pedido } o { error }. versiones: { tipo: clave }, vacía si no ha elegido o solo hay una. */
export function leerPedido(b) {
  if (!b || !Object.hasOwn(ENTREGA, b.entrega)) return { error: 'Elige cómo lo quieres.' };
  const n = (v) => (Number.isInteger(v) && v >= 0 && v <= MAX.copias ? v : null), p = { entrega: b.entrega, paisajes: n(b.paisajes), packrafters: n(b.packrafters), encuentro: b.entrega === 'encuentro' ? texto(b.encuentro, MAX.encuentro) : '', versiones: {} };
  for (const t of Object.keys(TIPOS)) { const c = b.versiones?.[t]; if (p[t] && esClave(c) && tipoDe(c) === t) p.versiones[t] = c; }
  if (!conjunta(p.entrega)) return { pedido: { ...p, paisajes: 0, packrafters: 0, versiones: {} } };
  if (p.paisajes === null || p.packrafters === null) return { error: `Como mucho, ${MAX.copias} de cada uno.` };
  if (!p.paisajes && !p.packrafters) return { error: 'Di cuántos quieres de cada calendario.' };
  if (p.entrega === 'encuentro' && !p.encuentro) return { error: 'Di en qué quedada lo recoges.' };
  return { pedido: p };
}
