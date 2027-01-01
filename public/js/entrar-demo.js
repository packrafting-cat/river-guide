/**
 * Muestra de «Entrar» para las vistas previas, que no tienen base de datos. No envía ni guarda nada. El código siempre es 123456.
 * Emails: con «socio», la cuenta de un socio invitado; con «cuenta», alguien que ya la tenía; cualquier otro, una cuenta nueva.
 */
export function demo(k) {
  let email = '';
  const wait = () => new Promise((ok) => { setTimeout(ok, 500); }), err = (m, code) => Object.assign(new Error(m), { status: 400, code });
  return {
    ...k, quick: async () => false, login: async () => { await wait(); throw err('En la vista previa no se puede entrar con la huella.', 'NotAllowedError'); }, signup: wait, add: wait,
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
