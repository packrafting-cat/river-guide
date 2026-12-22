// Listas públicas de un compañero: ríos favoritos (fav) y ríos donde quiere ir (go).
// Se guardan como «lists:<id>» en companions_admin cuando se aprueba la propuesta «lists».
import { photoId } from './companion-photos.js';

const SID = /^[a-z0-9-]{1,140}$/;
export const MAX_LIST = 200;
const list = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && SID.test(x)))].slice(0, MAX_LIST) : []);
/** Solo ids de tramo válidos y sin repetir. Dos listas vacías son válidas: sirven para retirarlas de la ficha. */
export const normalizeLists = (b) => ({ fav: list(b?.fav), go: list(b?.go) });

/** Solo compañeros publicados en la hoja y no retirados ni fusionados desde el panel. */
export function publicLists(saved, companions, decisions = {}) {
  const out = {};
  for (const { id, publish } of companions || []) {
    const d = decisions[id];
    if (!photoId(id) || publish !== true || d?.publish === false || d?.deleted || d?.mergeInto || !saved[id]) continue;
    const l = normalizeLists(saved[id]);
    if (l.fav.length || l.go.length) out[id] = l;
  }
  return out;
}
