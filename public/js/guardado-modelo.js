// Lo que la cuenta guarda de cada persona para que la siga en todos sus dispositivos. Sin DOM: lo usan el navegador
// (guardado.js), el servidor (functions/_lib/guardado.js) y las pruebas.
//
// doc = { favs, go, sig, cau, set }
//   favs, go, sig, cau: { <tramo>: t } · t > 0, añadido en ese momento (ms); t < 0, quitado entonces.
//   set: { <ajuste>: [valor, t] }
// De cada cosa manda el cambio más reciente. Así, dos dispositivos que cambian cosas distintas no se pisan.
export const LISTS = ['favs', 'go', 'sig', 'cau'];
/** Ajustes que viajan. El alias no: es un nombre y la cuenta ya tiene el suyo. «capa» son las capas puestas en el mapa. */
export const KEYS = ['base', 'fade', 'layers', 'view', 'place', 'maxGrade', 'onlyAT', 'showUnverified', 'cluster', 'slalom', 'click', 'boats', 'rango', 'weather', 'hide', 'units', 'theme', 'capa'];
export const MAP_KEYS = ['base', 'layers', 'capa', 'cluster', 'slalom', 'rango'];
const MAX = 600, MAX_VALUE = 1500, FORGET = 365 * 864e5;
const isId = (x) => /^[a-z0-9-]{1,140}$/.test(x);
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
export const empty = () => ({ favs: {}, go: {}, sig: {}, cau: {}, set: {} });

/** Deja solo lo válido. Nada puede venir del futuro (relojes mal puestos) y lo quitado hace más de un año se olvida. */
export function clean(doc, now) {
  const out = empty(), d = obj(doc);
  const time = (t) => (Number.isFinite(t) && t ? Math.sign(t) * Math.min(Math.abs(Math.round(t)), now) : 0);
  for (const k of LISTS) {
    const rows = Object.entries(obj(d[k])).map(([id, t]) => [id, time(t)]).filter(([id, t]) => isId(id) && t && !(t < 0 && now + t > FORGET));
    rows.sort((a, b) => (b[1] > 0) - (a[1] > 0) || Math.abs(b[1]) - Math.abs(a[1]));
    out[k] = Object.fromEntries(rows.slice(0, MAX));
  }
  for (const k of KEYS) {
    const v = Object.hasOwn(obj(d.set), k) ? d.set[k] : null, t = Array.isArray(v) ? Math.abs(time(v[1])) : 0;
    if (t && v[0] !== undefined && JSON.stringify(v[0]).length <= MAX_VALUE) out.set[k] = [v[0], t];
  }
  return out;
}
export function merge(a, b) {
  const out = empty();
  for (const k of LISTS) { out[k] = { ...a[k] }; for (const [id, t] of Object.entries(b[k])) if (!out[k][id] || Math.abs(t) > Math.abs(out[k][id])) out[k][id] = t; }
  out.set = { ...a.set };
  for (const [k, v] of Object.entries(b.set)) if (!out.set[k] || v[1] > out.set[k][1]) out.set[k] = v;
  return out;
}
/** Tramos puestos en una lista, en el orden en que se añadieron. */
export const idsOf = (list) => Object.entries(list || {}).filter(([, t]) => t > 0).sort((a, b) => a[1] - b[1]).map(([id]) => id);

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * Qué ha cambiado en este navegador desde la última vez. local: { favs: [ids], go: [ids], set: { clave: valor } }.
 * snap: lo último que se supo de la cuenta, o null la primera vez. Entonces las listas se suman a las de la cuenta y los
 * ajustes solo valen si la cuenta no tenía (t = 1): quien entra desde un móvil nuevo recupera los suyos.
 */
export function changes(local, snap, now) {
  const out = empty(), was = snap || empty();
  for (const k of ['favs', 'go']) {
    const here = new Set(local[k]);
    local[k].forEach((id, i) => { if (!(was[k][id] > 0)) out[k][id] = now + i; });
    for (const id of idsOf(was[k])) if (!here.has(id)) out[k][id] = -now;
  }
  for (const k of KEYS) {
    const v = local.set[k] ?? null, w = was.set[k];
    if (w ? !same(w[0], v) : v !== null) out.set[k] = [v, snap ? now : 1];
  }
  return out;
}
export const isEmpty = (doc) => LISTS.every((k) => !Object.keys(doc[k]).length) && !Object.keys(doc.set).length;
/** ¿Tiene la cuenta un mapa ya elegido? */
export const hasMap = (doc) => MAP_KEYS.some((k) => doc.set[k]?.[0] != null);
