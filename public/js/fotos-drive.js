/**
 * Lo que el navegador hace con Google: abrir una vez la ventana del permiso y mandar los archivos.
 * El permiso (drive.file) solo deja ver y tocar lo que se ha subido con la guía, no el resto del Drive.
 */
import { siguiente } from './fotos-modelo.js?v=2';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let gsi;

/** Carga la ventana de Google. Hay que llamarla antes del toque que pide el permiso: si no, el navegador bloquea la ventana. */
export function preparar() {
  return gsi ||= new Promise((ok, mal) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, onload: () => ok(), onerror: () => { gsi = null; s.remove(); mal(new Error('No se ha podido abrir Google. Revisa la conexión.')); } });
    document.head.append(s);
  });
}
/** Abre la ventana, con la cuenta ya elegida si se sabe cuál es (google). → código para el servidor */
export const pedirCodigo = (client, google = '') => new Promise((ok, mal) => window.google.accounts.oauth2.initCodeClient({
  client_id: client, scope: SCOPE, ux_mode: 'popup', hd: 'packrafting.cat', ...(google ? { login_hint: google } : { select_account: true }),
  callback: (r) => (r.code && window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE) ? ok(r.code) : mal(new Error(r.code ? 'Sin ese permiso no podemos guardar tus fotos en tu Drive.' : 'No se ha dado el permiso de Google.'))),
  error_callback: (e) => mal(new Error(e.type === 'popup_failed_to_open' ? 'El navegador ha bloqueado la ventana de Google. Permítela y vuelve a intentarlo.' : 'No se ha dado el permiso de Google.')),
}).requestCode());

const enviar = (url, body, headers, avance) => new Promise((ok) => {
  const x = new XMLHttpRequest();
  x.open('PUT', url);
  for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
  if (avance) x.upload.onprogress = (e) => avance(e.loaded);
  x.onload = () => ok({ status: x.status, range: x.getResponseHeader('range'), text: x.responseText });
  x.onerror = x.onabort = x.ontimeout = () => ok({ status: 0 });
  x.send(body);
});
/** Manda el archivo y, si se corta, sigue por donde iba. avance(0…1) → id en Drive */
export async function mandar(url, blob, avance = () => {}) {
  let at = 0, r = await enviar(url, blob, {}, (n) => avance(n / blob.size));
  for (let i = 0; i < 6 && !(r.status >= 200 && r.status < 300); i++) {
    if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) break;
    if (r.status !== 308) await wait(Math.min(1000 * 2 ** i, 15_000));
    r = await enviar(url, null, { 'content-range': `bytes */${blob.size}` });
    if (r.status !== 308) continue;
    at = siguiente(r.range);
    r = await enviar(url, blob.slice(at), { 'content-range': `bytes ${at}-${blob.size - 1}/${blob.size}` }, (n) => avance((at + n) / blob.size));
  }
  if (!(r.status >= 200 && r.status < 300)) throw new Error('Se ha cortado la subida.');
  avance(1);
  return JSON.parse(r.text).id;
}
