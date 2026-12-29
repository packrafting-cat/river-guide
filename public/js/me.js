// «Quién eres» en The River Guide: el compañero de ruta que el usuario dice ser (opcional).
// Solo se guarda en este navegador (rg-me) y viaja con el código de «Ajustes → Tus datos».
// Si la cuenta con la que se ha entrado tiene su ficha enlazada (/admin/socios/), manda esa y no hay que elegir nada.
// Lo que se elige a mano no está verificado: sirve para personalizar /mi/, nunca para dar permisos ni guardar nada en el servidor.
import { forCrew } from './cifras.js';
const KEY = 'rg-me';
export function getMe() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }
export function setMe(id) { if (!meIsLinked()) put(id); }
function put(id) {
  try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
  document.dispatchEvent(new CustomEvent('rg:me', { detail: id || '' }));
}
const LINKED = 'rg-me-cuenta'; // la ficha la ha puesto la cuenta, no la persona
export function meIsLinked() { try { return !!getMe() && localStorage.getItem(LINKED) === getMe(); } catch { return false; } }
/** Con lo que dice el servidor: la ficha de la cuenta, o null si no tiene o no ha entrado. */
export function meFromAccount(ficha) {
  const was = meIsLinked();
  try { if (ficha) localStorage.setItem(LINKED, ficha); else localStorage.removeItem(LINKED); } catch { return; }
  if (ficha ? ficha !== getMe() || !was : was) put(ficha || '');
}
/** Descensos de un compañero en calendar.json (el titular del registro cuenta todas las filas con descensos o km, pero no los de la comunidad en los que no iba). */
export const descentsOf = (cal, c) => forCrew(cal).filter((e) => !e.v && ((c.owner && !e.cm) || (e.p || []).includes(c.id)));
