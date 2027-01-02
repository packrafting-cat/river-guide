// Passkeys en el navegador: entrar y dar de alta. No sabe nada de /admin/, para poder usarlo también con usuarios públicos.
import { enviar } from './humano.js?v=1';

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const b64u = (b) => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };

export const supported = () => !!(window.PublicKeyCredential && navigator.credentials?.create && navigator.credentials?.get);

/**
 * Llama a /api/auth. Los errores llevan { status, code }. Si las funciones no responden (p. ej. al pasar del límite diario de
 * Cloudflare), llega la portada con un 200 u otra página: es un corte («down»), no una sesión cerrada.
 */
export async function call(path, method = 'GET', body) {
  let r;
  try {
    r = await enviar(`/api/auth/${path}`, { method, cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  } catch { throw Object.assign(new Error('Sin conexión. Vuelve a intentarlo.'), { status: 0 }); }
  const j = await r.json().catch(() => null);
  if (!j) throw Object.assign(new Error('Ahora mismo no se puede entrar. Prueba más tarde.'), { status: r.ok ? 503 : r.status, code: 'down' });
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status, code: j.code });
  return j;
}

function explain(e, creating) {
  if (e.status !== undefined) return e;
  const text = {
    NotAllowedError: creating ? 'No se ha creado la passkey: se ha cancelado o ha pasado demasiado tiempo. Vuelve a intentarlo.' : 'No se ha entrado: se ha cancelado o este dispositivo no tiene tu passkey.',
    InvalidStateError: 'Este dispositivo ya tiene tu passkey (quizá sincronizada). Entra con ella, o abre el enlace en otro dispositivo.',
    NotSupportedError: 'Este dispositivo no puede guardar passkeys.',
    ConstraintError: 'Activa el bloqueo de pantalla (huella, cara o PIN) en este dispositivo y vuelve a intentarlo.',
    SecurityError: 'Las passkeys no funcionan en esta dirección.',
  }[e.name];
  return Object.assign(new Error(text || 'El dispositivo no ha podido usar la passkey. Vuelve a intentarlo.'), { code: e.name });
}

const KNOWN = 'rg-passkey'; // en este dispositivo ya se ha entrado con passkey; se queda al salir de la cuenta
export const known = () => { try { return localStorage.getItem(KNOWN) === '1'; } catch { return false; } };
const keep = () => { try { localStorage.setItem(KNOWN, '1'); } catch { /* sin almacenamiento */ } };

export async function login() {
  try { await enter(); } catch (e) { throw explain(e, false); }
}
/** ¿Sabe este navegador decir si hay passkey sin enseñar su ventana? Chrome 148 y posteriores. */
export async function silent() {
  const can = supported() && await window.PublicKeyCredential.getClientCapabilities?.().catch(() => null);
  return !!can?.immediateGet;
}
/**
 * Entrar sin preguntar nada si la passkey está en este dispositivo. → false si no hay, se ha cerrado o el navegador no sabe decirlo sin enseñar
 * su ventana de «No hay llaves de acceso». Hay que llamarla al pulsar un botón.
 */
export async function quick() {
  if (!await silent()) return false;
  try { await enter({ uiMode: 'immediate' }); return true; } catch (e) { if (e.name === 'NotAllowedError') return false; throw explain(e, false); }
}
async function enter(more = {}) {
  const { publicKey: o } = await call('login/options', 'POST', {});
  const c = await navigator.credentials.get({ publicKey: { ...o, challenge: bytes(o.challenge), allowCredentials: [] }, ...more });
  const r = c.response;
  await call('login/verify', 'POST', {
    credential: {
      id: c.id,
      response: { clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature), userHandle: r.userHandle?.byteLength ? b64u(r.userHandle) : null },
    },
  });
  keep();
}

async function create(o, path, extra) {
  const c = await navigator.credentials.create({
    publicKey: { ...o, challenge: bytes(o.challenge), user: { ...o.user, id: bytes(o.user.id) }, excludeCredentials: o.excludeCredentials.map((x) => ({ ...x, id: bytes(x.id) })) },
  });
  const r = c.response;
  if (!r.getPublicKey?.()) throw Object.assign(new Error(), { name: 'NotSupportedError' });
  const saved = await call(path, 'POST', {
    ...extra,
    credential: {
      id: c.id,
      response: {
        clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.getAuthenticatorData()), publicKey: b64u(r.getPublicKey()),
        publicKeyAlgorithm: r.getPublicKeyAlgorithm(), transports: r.getTransports?.() || [],
      },
    },
  });
  keep();
  return saved;
}
/** Guarda la passkey de este dispositivo en la cuenta con la que ya se ha entrado. */
export async function add(label) {
  try { return await create((await call('passkey/options', 'POST', {})).publicKey, 'passkey/verify', { label }); } catch (e) { throw explain(e, true); }
}
/** options: lo que devuelve register/options para esta invitación. */
export async function register(invite, options, label) {
  try { return await create(options.publicKey, 'register/verify', { invite, label }); } catch (e) { throw explain(e, true); }
}
/** Cuenta pública nueva. Sin `name`, `alias` es solo una propuesta: si no vale, el servidor pone un nombre provisional. */
export async function signup(name, label, alias) {
  try { return await create((await call('signup/options', 'POST', { name, alias })).publicKey, 'signup/verify', { label }); } catch (e) { throw explain(e, true); }
}

/** Nombre sencillo para reconocer el dispositivo en la lista. */
export function deviceName() {
  const u = navigator.userAgent;
  const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /CrOS/.test(u) ? 'Chromebook' : /Macintosh/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : 'Dispositivo';
  const app = /Edg/.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : '';
  return app ? `${os} · ${app}` : os;
}
