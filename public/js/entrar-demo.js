/**
 * Muestra de «Entrar» para las vistas previas, que no tienen base de datos. No envía ni guarda nada en la guía. El código siempre es 123456.
 * Emails: con «socio», la cuenta de un socio invitado; con «cuenta», alguien que ya la tenía; cualquier otro, una cuenta nueva.
 * La huella sí es de verdad: la llave se crea en el móvil para la dirección de la vista previa, sin comprobarla en el servidor.
 */
const azar = (n) => crypto.getRandomValues(new Uint8Array(n));
export function demo(k) {
  let email = '';
  const wait = () => new Promise((ok) => { setTimeout(ok, 500); }), err = (m, code) => Object.assign(new Error(m), { status: 400, code });
  const rp = { id: location.hostname, name: 'The River Guide · vista previa' };
  const crear = async () => {
    try {
      await navigator.credentials.create({ publicKey: { challenge: azar(32), rp, user: { id: azar(16), name: email || 'Prueba', displayName: email || 'Prueba' }, pubKeyCredParams: [-7, -257].map((alg) => ({ type: 'public-key', alg })), timeout: 300000, attestation: 'none', authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' } } });
    } catch (e) { throw err(`No se ha creado la passkey (${e.name}).`, e.name); }
  };
  const usar = async (more = {}) => {
    try { await navigator.credentials.get({ publicKey: { challenge: azar(32), rpId: rp.id, userVerification: 'required', timeout: 120000, allowCredentials: [] }, ...more }); } catch (e) { throw err(`No se ha entrado (${e.name}).`, e.name); }
  };
  return {
    ...k, known: () => false, login: () => usar(), signup: crear, add: crear,
    quick: async () => {
      const can = await window.PublicKeyCredential?.getClientCapabilities?.().catch(() => null);
      if (!can?.immediateGet) return false;
      try { await usar({ uiMode: 'immediate' }); return true; } catch { return false; }
    },
    call: async (path, method, body = {}) => {
      if (path !== 'code' && path !== 'code/verify') return k.call(path, method, body);
      await wait();
      if (path === 'code') { email = body.email.toLowerCase(); return { ok: true, ticket: 'demo', sent: email }; }
      if (body.code !== '123456') throw err('El código no es correcto. Míralo otra vez.', 'wrong');
      const como = email.includes('socio') ? 'socio' : email.includes('cuenta') ? 'entra' : 'nueva';
      return { ok: true, como, name: como === 'socio' ? 'Eva Mar' : email.split('@')[0], passkey: true };
    },
  };
}
