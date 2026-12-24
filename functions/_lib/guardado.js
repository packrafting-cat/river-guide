/**
 * Favoritos, «Quiero ir», tramos seguidos y ajustes de cada cuenta, para tenerlos en todos sus dispositivos.
 * Una fila por cuenta, cifrada con la clave de los emails (EMAIL_SECRET), que no está en la base de datos. El formato y
 * las reglas para juntar cambios, en public/js/guardado-modelo.js. No se usa para estadísticas ni lo ve el equipo.
 */
import { b64u } from './auth.js';
import { open, seal } from './emails.js';
import { clean, empty, idsOf, isEmpty, merge } from '../../public/js/guardado-modelo.js';

const tied = (uid) => `guardado:${uid}`;
const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS guardado (uid TEXT PRIMARY KEY, enc TEXT NOT NULL, rev INTEGER NOT NULL, updated TEXT NOT NULL)').run();
  ready.add(db);
}
export const savedOnDelete = ['DELETE FROM guardado WHERE uid = ?'];
/** Para que el navegador note que ha entrado otra persona, sin enseñarle el id de la cuenta. */
export const ownerTag = async (uid) => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tied(uid)))).slice(0, 16);

/** Lo guardado. Lo necesita quien solo lee; null si aún no hay nada. */
export async function read(db, env, uid) {
  await ensure(db);
  const row = await db.prepare('SELECT enc, rev FROM guardado WHERE uid = ?').bind(uid).first();
  return row ? { doc: { ...empty(), ...JSON.parse(await open(env, row.enc, tied(uid))) }, rev: row.rev } : null;
}
/** Junta los cambios con lo guardado. → doc. Si otro dispositivo escribe a la vez, se repite con lo suyo. */
export async function save(db, env, uid, changes, now = Date.now()) {
  const add = clean(changes, now);
  for (let i = 0; i < 4; i++) {
    const old = await read(db, env, uid), before = old?.doc || empty();
    if (isEmpty(add)) return before;
    const doc = clean(merge(before, add), now);
    if (old && JSON.stringify(doc) === JSON.stringify(clean(before, now))) return before;
    const enc = await seal(env, JSON.stringify(doc), tied(uid)), at = new Date(now).toISOString();
    const r = old ? await db.prepare('UPDATE guardado SET enc = ?, rev = rev + 1, updated = ? WHERE uid = ? AND rev = ?').bind(enc, at, uid, old.rev).run()
      : await db.prepare('INSERT OR IGNORE INTO guardado (uid, enc, rev, updated) VALUES (?, ?, 1, ?)').bind(uid, enc, at).run();
    if (r.meta.changes) return doc;
  }
  throw new Error('guardado: demasiados cambios a la vez');
}

/**
 * Iguala los tramos seguidos de este dispositivo con los de la cuenta. Hace falta schema() de _lib/push.js antes.
 * Lo que ya seguía pasa a la cuenta, salvo que el dispositivo fuera de otra: entonces manda la que entra.
 * → true si ha cambiado algo en el dispositivo
 */
export async function followHere(db, env, uid, endpoint, now = Date.now()) {
  const sub = endpoint ? await db.prepare('SELECT uid FROM subs WHERE endpoint = ?').bind(endpoint).first() : null;
  if (!sub) return false;
  const { results } = await db.prepare('SELECT sid, flow, created FROM follows WHERE endpoint = ?').bind(endpoint).all();
  const mine = empty(), foreign = sub.uid && sub.uid !== uid;
  if (!foreign) for (const r of results) { const t = Date.parse(r.created) || 1; mine.sig[r.sid] = t; if (r.flow) mine.cau[r.sid] = t; }
  const doc = await save(db, env, uid, mine, now), want = new Set(idsOf(doc.sig)), flow = new Set(idsOf(doc.cau)), run = [];
  if (sub.uid !== uid) run.push(db.prepare('UPDATE subs SET uid = ? WHERE endpoint = ?').bind(uid, endpoint));
  const owned = run.length, has = new Map(results.map((r) => [r.sid, !!r.flow])), at = new Date(now).toISOString();
  for (const sid of has.keys()) if (!want.has(sid)) run.push(db.prepare('DELETE FROM follows WHERE endpoint = ? AND sid = ?').bind(endpoint, sid));
  for (const sid of want) {
    const on = flow.has(sid) ? 1 : 0;
    if (!has.has(sid)) run.push(db.prepare('INSERT OR IGNORE INTO follows (endpoint, sid, created, flow) VALUES (?, ?, ?, ?)').bind(endpoint, sid, at, on));
    else if (has.get(sid) !== !!on) run.push(db.prepare('UPDATE follows SET flow = ? WHERE endpoint = ? AND sid = ?').bind(on, endpoint, sid));
  }
  for (let i = 0; i < run.length; i += 50) await db.batch(run.slice(i, i + 50));
  return run.length > owned;
}
/** Seguir o dejar de seguir con la sesión abierta: a la cuenta y a todos sus dispositivos con avisos. flow: true, false o undefined (como estaba). */
export async function followAll(db, env, uid, sid, on, flow, now = Date.now()) {
  const c = empty();
  c.sig[sid] = on ? now : -now;
  if (!on || typeof flow === 'boolean') c.cau[sid] = on && flow ? now : -now;
  const doc = await save(db, env, uid, c, now), f = doc.cau[sid] > 0 ? 1 : 0;
  if (on) await db.prepare('INSERT INTO follows (endpoint, sid, created, flow) SELECT endpoint, ?1, ?2, ?3 FROM subs WHERE uid = ?4 ON CONFLICT(endpoint, sid) DO UPDATE SET flow = excluded.flow').bind(sid, new Date(now).toISOString(), f, uid).run();
  else await db.prepare('DELETE FROM follows WHERE sid = ? AND endpoint IN (SELECT endpoint FROM subs WHERE uid = ?)').bind(sid, uid).run();
}
/** Tramos seguidos según la cuenta: { follows, flowFollows } */
export async function followed(db, env, uid) {
  const doc = (await read(db, env, uid))?.doc || empty(), follows = idsOf(doc.sig);
  return { follows, flowFollows: idsOf(doc.cau).filter((x) => follows.includes(x)) };
}
