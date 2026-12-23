/**
 * Email de recuperación de una cuenta pública. En la base de datos solo están:
 *   enc: la dirección cifrada (AES-GCM, ligada a su cuenta) · idx: su huella con clave (HMAC), para buscarla sin descifrar.
 * Las claves salen de la variable EMAIL_SECRET, que no está en la base de datos. Formato: «1:secreto» y, para cambiarla,
 * «1:viejo,2:nuevo»: se cifra con la última y se sigue leyendo con las anteriores. Cada secreto, 32 caracteres o más.
 */
import { b64u } from './auth.js';
import { fromB64u } from './webauthn.js';

const enc = new TextEncoder(), dec = new TextDecoder();
export const EMAIL_TABLES = [
  'CREATE TABLE IF NOT EXISTS auth_emails (user_id TEXT PRIMARY KEY, enc TEXT NOT NULL, idx TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS auth_email_codes (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, enc TEXT NOT NULL, idx TEXT NOT NULL, expires INTEGER NOT NULL)',
];

export function normalizeEmail(v) {
  const s = String(v ?? '').trim().toLowerCase();
  return s.length <= 120 && /^[^\s@<>"(),:;\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(s) && !s.includes('..') ? s : '';
}

function secrets(env) {
  const list = String(env.EMAIL_SECRET || '').split(',').map((x) => x.trim().match(/^(\d+):(.{32,})$/)).filter(Boolean).map((m) => ({ v: m[1], secret: m[2] }));
  if (!list.length) throw new Error('EMAIL_SECRET no es válida');
  return list;
}
async function derive(secret, use) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey']);
  const params = { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('river-guide'), info: enc.encode(use) };
  return use === 'email-enc'
    ? crypto.subtle.deriveKey(params, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    : crypto.subtle.deriveKey(params, base, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
}
const indexWith = async ({ v, secret }, email) => `${v}.${b64u(await crypto.subtle.sign('HMAC', await derive(secret, 'email-idx'), enc.encode(email)))}`;

/** Huella con cada clave, la actual primero. */
export const indexes = async (env, email) => Promise.all(secrets(env).reverse().map((s) => indexWith(s, email)));
export async function seal(env, email, userId) {
  const s = secrets(env).at(-1), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(userId) }, await derive(s.secret, 'email-enc'), enc.encode(email));
  return `${s.v}.${b64u(iv)}.${b64u(data)}`;
}
export async function open(env, sealed, userId) {
  const [v, iv, data] = sealed.split('.'), s = secrets(env).find((x) => x.v === v);
  if (!s) throw new Error('falta la clave del email');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64u(iv), additionalData: enc.encode(userId) }, await derive(s.secret, 'email-enc'), fromB64u(data)));
}
/** m•••@gmail.com */
export const mask = (email) => email.replace(/^(.).*(@.*)$/, '$1•••$2');
