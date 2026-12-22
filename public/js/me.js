// «Quién eres» en The River Guide: el compañero de ruta que el usuario dice ser (opcional).
// Solo se guarda en este navegador (rg-me) y viaja con el código de «Ajustes → Tus datos».
// No está verificado: sirve para personalizar /mi/, nunca para dar permisos ni guardar nada en el servidor.
const KEY = 'rg-me';
export function getMe() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }
export function setMe(id) {
  try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* sin almacenamiento */ }
  document.dispatchEvent(new CustomEvent('rg:me', { detail: id || '' }));
}
/** Descensos de un compañero en calendar.json (el titular del registro cuenta todas las filas con descensos o km, pero no los de la comunidad en los que no iba). */
export const descentsOf = (cal, c) => cal.filter((e) => !e.v && ((c.owner && !e.cm) || (e.p || []).includes(c.id)));
