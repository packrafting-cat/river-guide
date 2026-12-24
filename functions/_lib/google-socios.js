/**
 * Actuar en el Drive de un socio sin que entre en Google: delegación de todo el dominio, limitada a drive.file (solo lo subido con la guía).
 * Sin claves de Google, que la organización tiene bloqueadas:
 *   1. La guía firma con su propia llave quién es · 2. Google (Workload Identity Federation) la reconoce y le da un permiso de una hora ·
 *   3. con él pide firmar, como la cuenta de servicio, «actúo por fulano@packrafting.cat» · 4. y lo cambia por el permiso de ese Drive.
 * La llave privada se crea aquí, se guarda cifrada con EMAIL_SECRET y no sale nunca; Google solo tiene la pública.
 * Quien llama tiene que haber comprobado antes que esa dirección es la de la persona que ha entrado en la guía (googleOf).
 */
import { b64u, now } from './auth.js';
import { open, seal } from './emails.js';
import { fromB64u } from './webauthn.js';

const PROJECT = '99458022832', POOL = 'river-guide-web', PROVIDER = 'guia', SUBJECT = 'river-guide-fotos', TIED = 'fotos-llave';
export const ISSUER = 'https://kayak-whitewater-river-guide.packrafting.cat';
export const ACCOUNT = 'river-guide-fotos@river-guide-517907.iam.gserviceaccount.com';
export const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const NAME = `projects/${PROJECT}/locations/global/workloadIdentityPools/${POOL}`, TOKEN = 'https://oauth2.googleapis.com/token';
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, enc = new TextEncoder();

export const LLAVE_TABLE = 'CREATE TABLE IF NOT EXISTS fotos_llave (id INTEGER PRIMARY KEY CHECK (id = 1), enc TEXT NOT NULL, pub TEXT NOT NULL, activa INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)';
const fila = (db) => db.prepare('SELECT * FROM fotos_llave WHERE id = 1').first();
export const delegada = async (db) => !!(await fila(db))?.activa;

/** Crea la llave si no hay. nueva: la cambia por otra, que hay que volver a registrar en Google; mientras, queda apagada. */
export async function crearLlave(db, env, nueva = false) {
  if (!nueva && await fila(db)) return estadoLlave(db);
  const k = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  const { n, e } = await crypto.subtle.exportKey('jwk', k.publicKey), kid = b64u(await crypto.subtle.digest('SHA-256', enc.encode(n))).slice(0, 16);
  await db.prepare('INSERT INTO fotos_llave (id, enc, pub, activa, created) VALUES (1, ?1, ?2, 0, ?3) ON CONFLICT (id) DO UPDATE SET enc = ?1, pub = ?2, activa = 0, created = ?3')
    .bind(await seal(env, b64u(await crypto.subtle.exportKey('pkcs8', k.privateKey)), TIED), JSON.stringify({ kty: 'RSA', use: 'sig', alg: 'RS256', kid, n, e }), now()).run();
  cached.clear();
  return estadoLlave(db);
}
export async function activar(db, si) { await db.prepare('UPDATE fotos_llave SET activa = ? WHERE id = 1').bind(si ? 1 : 0).run(); cached.clear(); return estadoLlave(db); }
export async function estadoLlave(db) {
  const f = await fila(db);
  return f ? { hay: true, activa: !!f.activa, jwks: { keys: [JSON.parse(f.pub)] }, issuer: ISSUER, account: ACCOUNT, scope: SCOPE, pool: POOL, provider: PROVIDER, principal: `principal://iam.googleapis.com/${NAME}/subject/${SUBJECT}` } : { hay: false, activa: false };
}

const cached = new Map();
export const olvidar = () => cached.clear();
async function guardado(key, pedir) {
  const c = cached.get(key);
  if (c && c.until > Date.now()) return c.token;
  const j = await pedir();
  if (cached.size > 200) cached.clear();
  cached.set(key, { token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 });
  return j.access_token;
}
async function pedir(paso, url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers, body }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`${paso}: ${j.error_description || j.error?.message || j.error || r.status}`), { paso, google: typeof j.error === 'string' ? j.error : j.error?.status });
  return j;
}
const JSON_H = { 'content-type': 'application/json' };
async function firmado(db, env) {
  const f = await fila(db);
  if (!f) throw Object.assign(new Error('llave: falta'), { paso: 'llave' });
  const key = await crypto.subtle.importKey('pkcs8', fromB64u(await open(env, f.enc, TIED)), RSA, false, ['sign']), t = now(), part = (x) => b64u(enc.encode(JSON.stringify(x)));
  const text = `${part({ alg: 'RS256', typ: 'JWT', kid: JSON.parse(f.pub).kid })}.${part({ iss: ISSUER, sub: SUBJECT, aud: `https://iam.googleapis.com/${NAME}/providers/${PROVIDER}`, iat: t - 30, exp: t + 600 })}`;
  return `${text}.${b64u(await crypto.subtle.sign(RSA.name, key, enc.encode(text)))}`;
}
/** Permiso de una hora para el Drive de address. Los errores llevan { paso: 'llave' | 'identidad' | 'firma' | 'delegacion', google }. */
export async function tokenSocio(db, env, address) {
  if (!/^[a-z0-9._-]+@packrafting\.cat$/.test(address || '')) throw Object.assign(new Error('dirección no válida'), { paso: 'llave' });
  return guardado(address, async () => {
    const guia = await guardado('guia', async () => pedir('identidad', 'https://sts.googleapis.com/v1/token', JSON_H, JSON.stringify({
      grantType: 'urn:ietf:params:oauth:grant-type:token-exchange', requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token', subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
      audience: `//iam.googleapis.com/${NAME}/providers/${PROVIDER}`, scope: 'https://www.googleapis.com/auth/cloud-platform', subjectToken: await firmado(db, env),
    })));
    const t = now(), { signedJwt } = await pedir('firma', `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${ACCOUNT}:signJwt`, { ...JSON_H, authorization: `Bearer ${guia}` }, JSON.stringify({ payload: JSON.stringify({ iss: ACCOUNT, sub: address, scope: SCOPE, aud: TOKEN, iat: t - 30, exp: t + 3000 }) }));
    return pedir('delegacion', TOKEN, { 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedJwt }));
  });
}
