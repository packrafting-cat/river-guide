/**
 * Google Drive desde el navegador. El permiso (drive.file) solo deja ver y tocar lo que se ha subido con la guía, no el resto del Drive.
 * Dura una hora, vive en la memoria de esta página y no se manda a nuestro servidor.
 */
import { siguiente } from './fotos-modelo.js?v=1';

const SCOPE = 'https://www.googleapis.com/auth/drive.file', API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let gsi, token = null, dirs = null;

/** Carga la ventana de Google. Hay que llamarla antes del toque que pide el permiso: si no, el navegador bloquea la ventana. */
export function preparar() {
  return gsi ||= new Promise((ok, mal) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, onload: () => ok(), onerror: () => { gsi = null; s.remove(); mal(new Error('No se ha podido abrir Google. Revisa la conexión.')); } });
    document.head.append(s);
  });
}
export const conPermiso = () => !!token && token.until > Date.now();
/** Pide el permiso al socio, con su cuenta @packrafting.cat ya elegida. */
export function pedir({ client, google }) {
  if (conPermiso()) return Promise.resolve();
  return new Promise((ok, mal) => {
    const t = window.google.accounts.oauth2.initTokenClient({
      client_id: client, scope: SCOPE, login_hint: google, hd: 'packrafting.cat',
      callback: async (r) => {
        if (r.error || !window.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) { mal(new Error('Sin ese permiso no podemos guardar tus fotos en tu Drive.')); return; }
        token = { v: r.access_token, until: Date.now() + (Number(r.expires_in) - 90) * 1000 };
        // Quien tiene varias cuentas de Google puede haber elegido otra: las fotos acabarían en el sitio equivocado.
        try {
          const { user } = await api('about?fields=user(emailAddress)');
          if (user.emailAddress.toLowerCase() === google) { ok(); return; }
          token = null; mal(new Error(`Has entrado con ${user.emailAddress}. Elige tu cuenta ${google}.`));
        } catch (e) { token = null; mal(e); }
      },
      error_callback: (e) => mal(new Error(e.type === 'popup_failed_to_open' ? 'El navegador ha bloqueado la ventana de Google. Permítela y vuelve a intentarlo.' : 'No se ha dado el permiso de Google.')),
    });
    t.requestAccessToken();
  });
}
/** Permiso duradero para la cuenta de la guía, desde /admin/galeria/. → código para el servidor */
export const pedirCodigo = (client) => new Promise((ok, mal) => window.google.accounts.oauth2.initCodeClient({
  client_id: client, scope: SCOPE, ux_mode: 'popup', hd: 'packrafting.cat', select_account: true,
  callback: (r) => (r.code ? ok(r.code) : mal(new Error('No se ha dado el permiso de Google.'))), error_callback: () => mal(new Error('Se ha cerrado la ventana de Google.')),
}).requestCode());

async function api(path, method = 'GET', body) {
  if (!conPermiso()) throw Object.assign(new Error('El permiso de Google ha caducado. Vuelve a pulsar «Subir».'), { code: 'token' });
  const r = await fetch(`${API}/${path}`, { method, headers: { authorization: `Bearer ${token.v}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  if (r.status === 401) { token = null; throw Object.assign(new Error('El permiso de Google ha caducado. Vuelve a pulsar «Subir».'), { code: 'token' }); }
  if (r.status === 403 && /storageQuota/.test(await r.clone().text())) throw new Error('Tu Drive está lleno.');
  if (!r.ok) throw new Error('Google Drive no ha respondido. Prueba dentro de un rato.');
  return r.status === 204 ? {} : r.json();
}
const FOLDER = 'application/vnd.google-apps.folder';
async function carpeta(name, rg, parent) {
  const q = `appProperties has { key='rg' and value='${rg}' } and mimeType='${FOLDER}' and trashed=false`;
  const { files } = await api(`files?fields=files(id)&pageSize=1&q=${encodeURIComponent(q)}`);
  return files[0]?.id || (await api('files?fields=id', 'POST', { name, mimeType: FOLDER, appProperties: { rg }, ...(parent ? { parents: [parent] } : {}) })).id;
}
const carpetas = () => dirs ||= (async () => { const a = await carpeta('The River Guide', 'carpeta'); return { orig: a, web: await carpeta('Copias para la web', 'carpeta-web', a) }; })().catch((e) => { dirs = null; throw e; });

/** Abre una subida en el Drive del socio. parte: 'orig' | 'web' → dirección */
export async function abrirSubida(name, blob, parte) {
  const d = await carpetas();
  if (!conPermiso()) return api('about');
  const r = await fetch(`${UP}/files?uploadType=resumable&fields=id`, { method: 'POST', headers: { authorization: `Bearer ${token.v}`, 'content-type': 'application/json', 'x-upload-content-type': blob.type, 'x-upload-content-length': String(blob.size) }, body: JSON.stringify({ name, parents: [d[parte]] }) });
  const url = r.headers.get('location');
  if (!r.ok || !url) throw new Error(/storageQuota/.test(await r.text()) ? 'Tu Drive está lleno.' : 'Google Drive no ha respondido. Prueba dentro de un rato.');
  return url;
}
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
/** El enlace público de la copia para la web: solo lectura. El original no se comparte. */
export const compartir = (id) => api(`files/${id}/permissions?fields=id`, 'POST', { role: 'reader', type: 'anyone' });
export const dejarDeCompartir = (id) => api(`files/${id}/permissions/anyoneWithLink`, 'DELETE').catch((e) => { if (e.code === 'token') throw e; });
export const aLaPapelera = (id) => api(`files/${id}?fields=id`, 'PATCH', { trashed: true });
/** Una foto privada, para verla quien la subió. → blob: */
export async function verPrivada(id) {
  if (!conPermiso()) return api('about');
  const r = await fetch(`${API}/files/${id}?alt=media`, { headers: { authorization: `Bearer ${token.v}` } });
  if (!r.ok) throw new Error('No se ha podido abrir la foto.');
  return URL.createObjectURL(await r.blob());
}
