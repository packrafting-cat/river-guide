// Reglas de la cuenta en la cabecera, sin DOM (pruebas: scripts/cabecera.test.mjs).

/** «Sergi Tur» → ST · «nuria» → N. */
export const initials = (name) => String(name || '').trim().split(/\s+/).map((w) => Array.from(w.replace(/^[^\p{L}\p{N}\p{Extended_Pictographic}]+/u, ''))[0] || '').filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';

/** Foto pública de una ficha de compañero, o ''. La decisión del panel (incluso quitarla) manda sobre la hoja. */
export function photoOf(id, roster, photos) {
  const c = roster.find((x) => x.id === id);
  if (!c) return '';
  const own = photos[id] || {}, url = Object.hasOwn(own, 'avatar') ? own.avatar?.url : c.avatar;
  if (!/^(https:\/\/|\/(?!\/))/.test(url || '')) return '';
  return /googleusercontent\.com/.test(url) ? `${url.replace(/=[^/=]*$/, '')}=w80-h80-p` : url;
}

/** ¿Hay que preguntar al servidor por la sesión? Con cuenta, cada dos minutos; sin ella, cada media hora. */
export const needsCheck = ({ flag, name, seen, now }) => flag !== !!name || now - seen > (flag ? 12e4 : 18e5);
