/**
 * Entrar con un código de 6 cifras por email (Sergi, 1/1/2027): para quien no tiene aquí su passkey, tenga cuenta o no. Sin contraseñas.
 *
 *   1. pedir: sale un código a la dirección, exista o no la cuenta, y este navegador recibe un resguardo. La respuesta es siempre la misma.
 *   2. gastar: resguardo y código. Vale 10 minutos, una vez y con 5 intentos.
 *   3. entrarCon: la dirección ya está comprobada. Es de una cuenta, de una invitación de socio sin aceptar o de nadie (cuenta nueva).
 *
 * En la base de datos no hay nada con lo que entrar: del resguardo queda la huella, y la del código se calcula con el resguardo.
 * Nunca da acceso de administración: el equipo entra solo con su passkey.
 */
import { now, openSession, personName, random, sha } from './auth.js';
import { signupAllowed, signupOpen } from './accounts.js';
import { startMailPref } from './companeros-avisos.js';
import { cleanCredit } from './credits.js';
import { indexes, open, seal } from './emails.js';
import { memberByEmail, memberConfirmed } from './members.js';
import { aliasOf } from '../../public/js/bienvenida-modelo.js';

export const MINUTOS = 10, INTENTOS = 5;
export const CODE_TABLE = 'CREATE TABLE IF NOT EXISTS auth_codes (hash TEXT PRIMARY KEY, code TEXT NOT NULL, enc TEXT NOT NULL, uid TEXT, tries INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL)';
const marks = (l) => l.map(() => '?').join(',');

/** Seis cifras sin sesgo. */
export function cifras() {
  for (;;) { const [n] = crypto.getRandomValues(new Uint32Array(1)); if (n < 4294000000) return String(n % 1000000).padStart(6, '0'); }
}
export const provisional = () => `Palista ${1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000)}`;

/** uid: solo para confirmar que sigue siendo la misma persona en una sesión abierta. → { ticket, code, olvidar() } */
export async function pedir(db, env, to, { uid = null, t = now() } = {}) {
  const ticket = random(), code = cifras(), hash = await sha(ticket);
  await db.batch([
    db.prepare('DELETE FROM auth_codes WHERE expires <= ?').bind(t),
    db.prepare('INSERT INTO auth_codes (hash, code, enc, uid, expires) VALUES (?, ?, ?, ?, ?)').bind(hash, await sha(`${ticket}:${code}`), await seal(env, to, hash), uid, t + MINUTOS * 60),
  ]);
  return { ticket, code, olvidar: () => db.prepare('DELETE FROM auth_codes WHERE hash = ?').bind(hash).run() };
}
/** → { to, uid } o { error, status, code }. El intento se cuenta antes de comparar: pedir muchos a la vez no da intentos de más. */
export async function gastar(db, env, ticket, code, t = now()) {
  const old = { error: 'Este código ha caducado o ya se ha usado. Pide otro.', status: 410, code: 'old' };
  if (typeof ticket !== 'string' || !/^[\w-]{43}$/.test(ticket)) return old;
  const hash = await sha(ticket), typed = String(code ?? '').replace(/\D/g, '');
  const r = await db.prepare('UPDATE auth_codes SET tries = tries + 1 WHERE hash = ? AND expires > ? AND tries < ? RETURNING code, enc, uid, tries').bind(hash, t, INTENTOS).first();
  if (!r) return old;
  if (r.code !== await sha(`${ticket}:${typed}`)) return r.tries >= INTENTOS ? { error: 'Demasiados intentos. Pide otro código.', status: 410, code: 'old' } : { error: 'El código no es correcto. Míralo otra vez.', status: 400, code: 'wrong' };
  if (!await db.prepare('DELETE FROM auth_codes WHERE hash = ? RETURNING hash').bind(hash).first()) return old;
  return { to: await open(env, r.enc, hash), uid: r.uid };
}

/** La dirección es suya. → { cookie, uid, como: 'entra' | 'socio' | 'nueva', name } o { error, status, code } */
export async function entrarCon(request, env, db, to, lang, t = now()) {
  const all = await indexes(env, to), no = (error, status, code) => ({ error, status, code });
  const user = (id) => db.prepare('SELECT id, name, role, status FROM auth_users WHERE id = ?').bind(id).first();
  const dentro = async (u, como) => ({ cookie: await openSession(db, { userId: u.id, role: 'user' }), uid: u.id, como, name: u.name });

  const own = await db.prepare(`SELECT user_id FROM auth_emails WHERE idx IN (${marks(all)})`).bind(...all).first(), u = own && await user(own.user_id);
  if (u) {
    if (u.role !== 'user') return no('Tu cuenta es de administración: entra con la huella, la cara o el PIN.', 403, 'staff');
    if (u.status !== 'active') return no('Esta cuenta no tiene acceso. Escríbenos a info@packrafting.cat.', 403, 'off');
    await memberConfirmed(db, env, u.id, all, t).catch((e) => console.error('socio:', e?.message)); // le habían invitado teniendo ya cuenta
    return dentro(u, 'entra');
  }
  const m = await memberByEmail(db, env, all, t);
  // Aceptó la invitación de otra forma y su cuenta no tiene este email. El de la lista lo escribió el equipo: no basta para abrir una cuenta ya estrenada.
  if (m?.taken) return no('Con este email ya hay una cuenta de socio, y se entra en ella con la huella, la cara o el PIN. Si no puedes, escríbenos a info@packrafting.cat.', 409, 'taken');
  if (m) return dentro(await user(m.uid), 'socio');

  if (!signupOpen(request, env)) return no('Las cuentas todavía no están abiertas.', 403, 'closed');
  if (!await signupAllowed(db, request, t)) return no('Se han creado muchas cuentas desde esta conexión. Prueba dentro de un rato.', 429);
  const id = random(16), name = personName(cleanCredit(aliasOf(to))) || provisional();
  await db.batch([
    db.prepare("INSERT INTO auth_users (id, name, role, status, created) VALUES (?, ?, 'user', 'active', ?)").bind(id, name, t),
    db.prepare('INSERT INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, ?)').bind(id, await seal(env, to, id), all[0], t),
  ]);
  await startMailPref(db, id, lang).catch((e) => console.error('avisos por email:', e?.message));
  return dentro({ id, name }, 'nueva');
}
