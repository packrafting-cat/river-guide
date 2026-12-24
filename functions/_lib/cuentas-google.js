/**
 * Cuenta de Google de cada socio (nombre@packrafting.cat). Se crean a mano en la consola de Google: aquí solo se apunta cuál es la de cada uno,
 * se prepara el mensaje de bienvenida y se recogen las peticiones de quien no puede entrar. La guía no conoce ni pide contraseñas.
 *
 * En la fila del socio (tabla socios): gacc, la dirección cifrada y ligada a la fila · gidx, su huella, para que dos socios no tengan la misma ·
 * gsent, cuándo se le dio la bienvenida · ghelp, desde cuándo pide ayuda para entrar.
 */
import { indexes, normalizeEmail, open, seal } from './emails.js';
import { googleText, sendMail } from './mail.js';

export const DOMAIN = 'packrafting.cat';
export const GOOGLE_COLUMNS = ['gacc TEXT', 'gidx TEXT', 'gsent INTEGER', 'ghelp INTEGER'];
export const MAX = 100;
const tied = (id) => `google:${id}`, marks = (l) => l.map(() => '?').join(',');

/** 'EvaMar' o 'evamar@packrafting.cat' → 'evamar@packrafting.cat'. '' si no vale o es de otro dominio. */
export function googleAddress(v) {
  const s = String(v ?? '').trim().toLowerCase(), full = normalizeEmail(s.includes('@') ? s : `${s}@${DOMAIN}`);
  return full.endsWith(`@${DOMAIN}`) && /^[a-z0-9]([a-z0-9._-]{0,62}[a-z0-9])?@/.test(full) ? full : '';
}
export const openGoogle = (env, row) => (row?.gacc ? open(env, row.gacc, tied(row.id)).catch(() => '') : '');
export const googleView = async (env, r) => ({ google: await openGoogle(env, r), welcomed: r.gsent || null, help: r.ghelp || null });

/** Apunta o quita cuentas, todas o ninguna. list: [{ id, google }]; google vacío, la quita. → { data } o { error, status } */
export async function setGoogle(db, env, list) {
  const no = (error, status = 400) => ({ error, status });
  if (!Array.isArray(list) || !list.length || list.length > MAX) return no(`De 1 a ${MAX} cuentas por envío.`);
  const { results } = await db.prepare('SELECT id, name, gidx FROM socios').all(), rows = new Map(results.map((r) => [r.id, r])), todo = new Map();
  for (const x of list) {
    const row = rows.get(x?.id);
    if (!row) return no('Esa persona ya no está en la lista. Recarga la página.', 404);
    const to = googleAddress(x.google);
    if (x.google && !to) return no(`Revisa la cuenta de ${row.name}: tiene que ser de @${DOMAIN}.`);
    if (todo.has(row.id)) return no(`${row.name} está dos veces.`);
    todo.set(row.id, { row, to, all: to ? await indexes(env, to) : [] });
  }
  const seen = new Map(results.filter((r) => r.gidx && !todo.has(r.id)).map((r) => [r.gidx, r.name])), run = [];
  for (const { row, to, all } of todo.values()) {
    const other = all.map((i) => seen.get(i)).find(Boolean);
    if (other) return no(`${to} ya es la cuenta de ${other}.`, 409);
    all.forEach((i) => seen.set(i, row.name));
    if (!to) run.push(db.prepare('UPDATE socios SET gacc = NULL, gidx = NULL, gsent = NULL, ghelp = NULL WHERE id = ?').bind(row.id));
    else if (!all.includes(row.gidx)) run.push(db.prepare('UPDATE socios SET gacc = ?, gidx = ?, gsent = NULL, ghelp = NULL WHERE id = ?').bind(await seal(env, to, tied(row.id)), all[0], row.id));
  }
  if (run.length) await db.batch(run);
  return { data: { ok: true, changed: run.length } };
}

/** Bienvenida. via: nada, solo el texto · 'wa' o 'copy', apunta que se ha enviado · 'mail', la envía al email de la lista, si aún lo tenemos. */
export async function welcome(db, env, row, { via, origin, t, notify }) {
  const no = (error, status = 400, code) => ({ error, status, code });
  const google = await openGoogle(env, row);
  if (!google) return no('Apunta primero su cuenta.', 409);
  const data = { name: row.name.split(' ')[0], google }, url = `${origin}/mi/`;
  if (!via) return { data: { ...googleText('gwelcome', row.lang, url, data), mail: !!row.enc } };
  if (!['wa', 'copy', 'mail'].includes(via)) return no('no encontrado', 404);
  if (via === 'mail') {
    // Al aceptar la invitación, el email pasa a ser el de recuperación de su cuenta, y ese no se usa para nada más.
    if (!row.enc) return no('Ya no guardamos su email en la lista: envíaselo desde tu correo.', 409);
    const to = await open(env, row.enc, row.id), r = await sendMail(db, env, { kind: 'gwelcome', to, who: (await indexes(env, to))[0], lang: row.lang, url, data, t, notify });
    if (r === 'full') return no('Hoy no se pueden enviar más emails. Sigue mañana.', 429, 'full');
    if (r === 'address') return no('Ya se le ha enviado varias veces en las últimas 24 horas.', 429);
    if (r !== 'sent') return no('No se ha podido enviar. Prueba dentro de un rato.', 502);
  }
  await db.prepare('UPDATE socios SET gsent = ? WHERE id = ?').bind(t, row.id).run();
  return { data: { ok: true } };
}

/** La cuenta de quien ha entrado en la guía: { google, help } o null. Solo si ha aceptado y es de la lista. */
export async function googleOf(db, env, uid) {
  const row = await db.prepare('SELECT id, gacc, ghelp FROM socios WHERE uid = ? AND accepted IS NOT NULL AND gacc IS NOT NULL').bind(uid).first().catch(() => null);
  const google = await openGoogle(env, row);
  return google ? { address: google, help: !!row.ghelp } : null;
}
/** Apunta que pide ayuda. Avisa al equipo una sola vez hasta que se resuelva, sin decir quién es: el aviso les llega a todos. */
async function ask(db, id, t, notify) {
  if (await db.prepare('UPDATE socios SET ghelp = ? WHERE id = ? AND ghelp IS NULL RETURNING id').bind(t, id).first()) {
    await notify({ title: 'Socios', body: `Un socio no puede entrar en su cuenta de @${DOMAIN}.`, url: '/admin/socios/' }).catch(() => {});
  }
}
/** Con la sesión abierta. → true si tiene cuenta. */
export async function askMine(db, uid, t, notify) {
  const row = await db.prepare('SELECT id FROM socios WHERE uid = ? AND accepted IS NOT NULL AND gacc IS NOT NULL').bind(uid).first().catch(() => null);
  if (row) await ask(db, row.id, t, notify);
  return !!row;
}
/** Sin sesión: si el email es de un socio, se le recuerda ahí cuál es su cuenta. Quien llama responde lo mismo lo sea o no. */
export async function askByEmail(db, env, { to, lang, url, t, notify }) {
  const all = await indexes(env, to), row = await db.prepare(`SELECT * FROM socios WHERE gacc IS NOT NULL AND idx IN (${marks(all)})`).bind(...all).first();
  const google = await openGoogle(env, row);
  if (!google) return;
  await ask(db, row.id, t, notify);
  await sendMail(db, env, { kind: 'gremind', to, who: all[0], lang, url, data: { google }, t, notify });
}
