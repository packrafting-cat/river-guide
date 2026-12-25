// Fuente del rango elegida por la persona. La de la capa de caudal (ajuste «rango») vale para todos los tramos; la de una ficha, solo para
// ese tramo. Manda lo último: elegir una fuente en la capa borra lo elegido ficha a ficha.
import { getSettings, setSettings } from './settings.js?v=3';
import { isSource } from './rango-modelo.js?v=2';

const KEY = 'rg-flow-range';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let own = null;
const saved = () => (own ||= read());
const tell = () => document.dispatchEvent(new CustomEvent('rg:rango'));
export const mainPick = () => { const v = getSettings().rango; return isSource(v) ? v : 'auto'; };
export const pickFor = (id) => saved()[id] || mainPick();
export function setMain(v) {
  own = {};
  try { localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
  setSettings({ rango: isSource(v) ? v : 'auto' });
  tell();
}
export function setFor(id, src) {
  saved()[id] = src;
  try { localStorage.setItem(KEY, JSON.stringify(own)); } catch { /* sin almacenamiento */ }
  tell();
}
