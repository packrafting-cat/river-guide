// Frases con huecos, fechas y cifras en el idioma de la página. Los textos fijos del DOM los traduce i18n-runtime.js; esto es para lo que se compone
// en el código, se dibuja en un canvas o se copia. T('Hace {n} años', { n: 3 }): la frase con los huecos es la clave del diccionario (i18n/remanso.mjs).
import { makeTranslator, pluralForm } from './i18n-core.js?v=1';

export const LANG = globalThis.RG_LANG || 'es', LOCALE = { es: 'es-ES', en: 'en-GB' }[LANG] || LANG, PREFIX = LANG === 'es' ? '' : `/${LANG}`;
export const AND = { es: 'y', en: 'and', ca: 'i', fr: 'et', it: 'e', pl: 'i' }[LANG] || 'y';
let tr = (s) => s;
export const useDict = (dict) => { const t = makeTranslator(dict); tr = (s) => t.text(s); };
/** Hay que esperarlo antes de componer nada. Si el diccionario no llega, sale en castellano. */
export const ready = LANG === 'es' ? Promise.resolve() : fetch(`/i18n/${LANG}.json`).then((r) => r.json()).then(useDict).catch(() => {});
/** «{n:jedna|dwie|pięć}»: las tres formas del plural polaco. */
export const T = (s, v = {}) => tr(String(s ?? '')).replace(/\{(\w+)(?::([^|{}]*)\|([^|{}]*)\|([^{}]*))?\}/g, (m, k, ...f) => (!(k in v) ? m : f[0] === undefined ? v[k] : f[pluralForm(v[k])]));
