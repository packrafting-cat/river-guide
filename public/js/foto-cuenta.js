// Foto de la cuenta que se enseña en la cabecera, en «Tu cuenta» y en /admin/: la que se ha puesto (foto-perfil.js) o, si no hay, la pública de su ficha de compañero.
import { getMe } from './me.js?v=2';
import { photoOf } from './cabecera-modelo.js';

const OWN = 'rg-cuenta-foto', SEEN = 'rg-foto'; // rg-foto lo lee también el script de la cabecera (scripts/cabecera-html.mjs), que compara «id» con rg-me
const put = (s, k, v) => { try { if (v === null) s().removeItem(k); else s().setItem(k, v); } catch { /* sin almacenamiento */ } };
const local = () => localStorage, session = () => sessionStorage;

/** Dirección de la foto propia de la cuenta, o ''. */
export function ownPhoto() { try { const u = localStorage.getItem(OWN) || ''; return /^\/api\/auth\/foto\?v=[0-9a-f]{32}$/.test(u) ? u : ''; } catch { return ''; } }
/** Con lo que dice el servidor (null: no tiene). → true si ha cambiado */
export function setOwnPhoto(url) {
  if ((url || '') === ownPhoto()) return false;
  put(local, OWN, url || null); put(session, SEEN, null);
  return true;
}
export async function photo() {
  const id = getMe() || null, own = ownPhoto();
  const keep = (url) => { put(session, SEEN, JSON.stringify({ id, url, at: Date.now() })); return url; };
  if (own) return keep(own);
  if (!id) return '';
  let c = null;
  try { c = JSON.parse(sessionStorage.getItem(SEEN)); } catch { /* vacío */ }
  if (c?.id === id && Date.now() - c.at < 6e5) return c.url;
  const get = (u) => fetch(u, { cache: 'no-store' }).then((r) => { if (!r.ok) throw Error(r.status); return r.json(); });
  try { return keep(photoOf(id, ...await Promise.all([get('/data/companeros.json'), get('/api/companions/public-photos')]))); } catch { return ''; }
}
