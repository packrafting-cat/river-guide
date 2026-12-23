/**
 * Passkeys (WebAuthn) sin dependencias. Solo lo que usa la guía: passkeys residentes, con verificación de la
 * persona (huella, cara o PIN), sin certificado del fabricante («attestation: none») y con firmas ES256 o RS256.
 * No sabe nada de administradores ni de D1. Norma: https://www.w3.org/TR/webauthn-3/#sctn-verifying-assertion
 */
const dec = new TextDecoder();
export const ALGS = [-7, -257];
export const fromB64u = (s) => {
  if (typeof s !== 'string' || !/^[\w-]*$/.test(s) || s.length > 20000) throw new Error('base64url');
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
};
const sha256 = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const equal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

const MAIN_ORIGIN = 'https://kayak-whitewater-river-guide.packrafting.cat';
export const RP_NAME = 'The River Guide · Packrafting.cat';
/**
 * Dominio al que se liga la passkey (rpId) y dirección desde la que se acepta (origin).
 *  - La guía: rpId «packrafting.cat», para que siga valiendo si cambia de subdominio. Solo se aceptan las direcciones
 *    de la guía, no cualquier subdominio. Si cambia, se pone la nueva en la variable AUTH_ORIGINS (separadas por comas).
 *  - Vistas previas de Cloudflare y localhost: su propio dominio, solo para probar.
 * Devuelve null donde no se puede entrar (p. ej. river-guide.pages.dev).
 */
export function relyingParty(request, env = {}) {
  const { origin, hostname } = new URL(request.url);
  const main = [MAIN_ORIGIN, ...String(env.AUTH_ORIGINS || '').split(',').map((x) => x.trim())];
  if (main.includes(origin) && hostname.endsWith('.packrafting.cat')) return { id: 'packrafting.cat', origin };
  if (hostname === 'localhost' || /^[a-z0-9-]+\.river-guide\.pages\.dev$/.test(hostname)) return { id: hostname, origin };
  return null;
}
export const mainOrigin = MAIN_ORIGIN;

/** Lee y comprueba clientDataJSON. Devuelve el reto, que quien llama debe buscar y gastar. */
export function readClientData(raw, type, rp) {
  const c = JSON.parse(dec.decode(fromB64u(raw)));
  if (c.type !== type) throw new Error('tipo');
  if (c.origin !== rp.origin || c.crossOrigin === true) throw new Error('origen');
  if (typeof c.challenge !== 'string' || !/^[\w-]{43}$/.test(c.challenge)) throw new Error('reto');
  return c.challenge;
}

async function readAuthData(bytes, rp) {
  if (bytes.length < 37) throw new Error('authData');
  if (!equal(bytes.subarray(0, 32), await sha256(new TextEncoder().encode(rp.id)))) throw new Error('dominio');
  const flags = bytes[32];
  if (!(flags & 0x01) || !(flags & 0x04)) throw new Error('sin verificar a la persona');
  if ((flags & 0x10) && !(flags & 0x08)) throw new Error('marcas');
  return { flags, synced: !!(flags & 0x10), counter: new DataView(bytes.buffer, bytes.byteOffset + 33, 4).getUint32(0) };
}

const importKey = (spki, alg) => (alg === -7
  ? crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  : crypto.subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));

/** Firma ECDSA: de DER (WebAuthn) a r||s (WebCrypto). */
function derToRaw(der) {
  const out = new Uint8Array(64);
  let i = 2;
  if (der[0] !== 0x30 || der[1] !== der.length - 2) throw new Error('firma');
  for (const end of [32, 64]) {
    if (der[i] !== 0x02) throw new Error('firma');
    let n = der.subarray(i + 2, i + 2 + der[i + 1]);
    i += 2 + der[i + 1];
    while (n.length > 32 && n[0] === 0) n = n.subarray(1);
    if (!n.length || n.length > 32) throw new Error('firma');
    out.set(n, end - n.length);
  }
  if (i !== der.length) throw new Error('firma');
  return out;
}

/** Alta. credential = { id, response: { clientDataJSON, authenticatorData, publicKey, publicKeyAlgorithm, transports } } */
export async function verifyRegistration(credential, rp) {
  const r = credential.response;
  const data = fromB64u(r.authenticatorData), a = await readAuthData(data, rp);
  if (!(a.flags & 0x40) || data.length < 55) throw new Error('sin credencial');
  const n = new DataView(data.buffer, data.byteOffset + 53, 2).getUint16(0);
  const id = fromB64u(credential.id);
  if (!n || n > 1023 || !equal(data.subarray(55, 55 + n), id)) throw new Error('credencial');
  const alg = Number(r.publicKeyAlgorithm);
  if (!ALGS.includes(alg)) throw new Error('algoritmo');
  await importKey(fromB64u(r.publicKey), alg); // rechaza una clave mal formada
  const transports = (Array.isArray(r.transports) ? r.transports : []).filter((t) => /^[a-z-]{2,20}$/.test(t)).slice(0, 6);
  return { id: credential.id, publicKey: r.publicKey, alg, counter: a.counter, synced: a.synced, transports };
}

/** Entrada. saved = { public_key, alg, counter }. Lanza un error si algo no cuadra. */
export async function verifyAssertion(credential, saved, rp) {
  const r = credential.response;
  const data = fromB64u(r.authenticatorData), a = await readAuthData(data, rp);
  const hash = await sha256(fromB64u(r.clientDataJSON));
  const signed = new Uint8Array(data.length + 32);
  signed.set(data); signed.set(hash, data.length);
  const key = await importKey(fromB64u(saved.public_key), saved.alg), sig = fromB64u(r.signature);
  const ok = saved.alg === -7
    ? await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(sig), signed)
    : await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signed);
  if (!ok) throw new Error('firma');
  // Un contador que no avanza indica una llave copiada (las passkeys sincronizadas lo dejan siempre a 0).
  if ((a.counter || saved.counter) && a.counter <= saved.counter) throw new Error('contador');
  return { counter: a.counter, synced: a.synced };
}
