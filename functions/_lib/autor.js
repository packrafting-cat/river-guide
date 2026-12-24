/**
 * Asignar a mano el autor de una propuesta que llegó sin cuenta. Lo hace una persona responsable (zona «accesos», como la lista de socios).
 *
 * proposals.assigned: { key, name, prev, at }. prev: el «cid» con que llegó, para poder deshacerlo. key es una de estas:
 *   u:<cuenta>     → la propuesta pasa a su cuenta: la ve en «Mi guía», se le puede preguntar y son suyas las gotas.
 *   s:<socio>      → invitación sin aceptar: pasa a su cuenta en cuanto la acepte (_lib/members.js).
 *   c:<compañero>  → no tiene cuenta: solo se apunta quién es.
 * El nombre asignado es para el equipo. En la ficha solo sale el que escribió la propia persona (_lib/credits.js).
 */
import { accountId, proposalOwner } from './accounts.js';
import { ensureDescents } from './descents.js';
import { ensureLinks, roster } from './links.js';
import { ensureAsks, tellPerson } from './preguntas.js';
import { fichasFor } from '../../public/js/nombres-ficha.js';

/** Cuentas, socios sin aceptar y compañeros, cada persona una vez → [{ key, name, also?, state: 'account' | 'invited' | 'none', socio }] */
export async function people(db) {
  await ensureLinks(db);
  const read = (sql) => db.prepare(sql).all().then((r) => r.results, () => []); // la tabla de socios se crea con la primera carga
  const [users, members, links, { list }] = await Promise.all([
    read("SELECT id, name FROM auth_users WHERE status = 'active'"), read('SELECT id, uid, name, accepted FROM socios'), read('SELECT uid, companion FROM account_fichas'), roster(db)]);
  const ficha = new Map(links.map((x) => [x.uid, x.companion]));
  const out = users.map((u) => {
    const m = members.find((x) => x.accepted && x.uid === u.id);
    return { key: accountId(u.id), name: u.name, state: 'account', socio: !!m, names: [m?.name, u.name].filter(Boolean), card: ficha.get(u.id) };
  });
  for (const m of members) if (!m.accepted) out.push({ key: `s:${m.id}`, name: m.name, state: 'invited', socio: true, names: [m.name] });
  // Su ficha: la enlazada en /admin/socios/ y, si aún no tiene cuenta, la única a la que lleva su nombre. Si hay dudas, la ficha sale aparte.
  const taken = new Set(out.map((p) => p.card).filter(Boolean)), free = list.filter((c) => !taken.has(c.id)), times = new Map();
  const maybe = out.filter((p) => p.state === 'invited').map((p) => [p, fichasFor(p.name, free)]);
  for (const [, hits] of maybe) for (const c of hits) times.set(c.id, (times.get(c.id) || 0) + 1);
  for (const [p, hits] of maybe) if (hits.length === 1 && times.get(hits[0].id) === 1) { p.card = hits[0].id; taken.add(p.card); }
  for (const p of out) if (p.card) p.names.push(list.find((c) => c.id === p.card)?.name || p.name);
  const alone = list.filter((c) => !taken.has(c.id)).map((c) => ({ key: `c:${c.id}`, name: c.name, state: 'none', socio: false, names: [c.name] }));
  return [...out, ...alone].map(({ names, card, ...p }) => {
    const also = [...new Set(names)].filter((n) => n !== p.name);
    return { ...p, ...(also.length ? { also } : {}) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

const parse = (s) => { try { return JSON.parse(s || 'null'); } catch { return null; } };
const STATES = { u: 'account', s: 'invited', c: 'none' };
/** Lo que ve el equipo. canAssign: false si la envió con su propia cuenta, porque entonces ya se sabe quién es. */
export function authorView(r) {
  const a = parse(r.assigned), first = a ? a.prev : r.cid;
  return { by: a ? { name: a.name, state: STATES[a.key[0]] } : null, canAssign: !first?.startsWith('u:'),
    from: !r.cid ? null : r.cid.startsWith('u:') ? 'account' : 'browser' };
}

/** Cambia de quién es la propuesta y lo que cuelga de ella. → preguntas que se ha llevado consigo, o null si alguien la ha cambiado a la vez. */
async function move(db, p, cid, assigned, accepted = false) {
  const r = await db.prepare('UPDATE proposals SET cid = ?, assigned = ? WHERE id = ? AND cid IS ? AND assigned IS ?').bind(cid, assigned && JSON.stringify(assigned), p.id, p.cid, p.assigned).run();
  if (!r.meta.changes) return null;
  await ensureAsks(db); await ensureDescents(db);
  // Lo que esperaba a un socio (cid = su clave «s:…») solo le llega a él: si se cambia de persona, se retira.
  const old = parse(p.assigned)?.key;
  if (!accepted && old?.startsWith('s:') && old !== assigned?.key) await db.prepare("DELETE FROM preguntas WHERE ref = ? AND cid = ? AND status = 'sent'").bind(p.id, old).run();
  if (cid === p.cid) return 0;
  // Su descenso, si la ruta ya está en la hoja (queueDescent, en api/propuestas).
  await db.prepare('UPDATE descents SET cid = ? WHERE data LIKE ? AND cid IS ?').bind(cid, `{"proposal":${p.id},%`, p.cid).run();
  // Lo preguntado a una cuenta asignada por error se retira; lo que esperaba en un navegador pasa a la cuenta.
  if (p.cid?.startsWith('u:')) { await db.prepare("DELETE FROM preguntas WHERE ref = ? AND cid = ? AND status = 'sent'").bind(p.id, p.cid).run(); return 0; }
  return (await db.prepare("UPDATE preguntas SET cid = ? WHERE ref = ? AND status = 'sent'").bind(cid, p.id).run()).meta.changes;
}

const tellAsk = (db, cid) => tellPerson(db, cid, { title: '💬 Tenemos una pregunta sobre tu ruta', body: '', url: '/mi/#preguntas' });
/** El socio sin aceptar al que se le ha asignado, si sigue invitado: sus preguntas esperan con esa clave. → 's:…' o null */
export async function awaited(db, p) {
  const key = parse(p.assigned)?.key;
  return key?.startsWith('s:') && await db.prepare('SELECT 1 AS x FROM socios WHERE id = ? AND accepted IS NULL').bind(key.slice(2)).first().catch(() => null) ? key : null;
}

/** key: una de people(), o null para quitar lo asignado. → { row } o { error, status } */
export async function assign(db, id, key) {
  const read = () => db.prepare('SELECT id, cid, assigned FROM proposals WHERE id = ?').bind(id).first();
  const p = await read(), no = (error, status) => ({ error, status });
  if (!p) return no('No existe', 404);
  if (!authorView(p).canAssign) return no('La envió con su cuenta: ya se sabe de quién es.', 409);
  const old = parse(p.assigned), prev = old ? old.prev : p.cid;
  let who = null;
  if (key !== null) {
    who = (await people(db)).find((x) => x.key === key);
    if (!who) return no('Esa persona ya no está en la lista. Recarga la página.', 404);
  }
  const cid = who?.state === 'account' ? who.key : prev;
  const n = await move(db, p, cid, who && { key: who.key, name: who.name, prev, at: new Date().toISOString() });
  if (n === null) return no('Alguien la acaba de cambiar. Recarga la página.', 409);
  if (n && cid?.startsWith('u:')) await tellAsk(db, cid);
  return { row: await read() };
}

/** Un socio acepta la invitación: lo que se le había asignado pasa a su cuenta, con las preguntas que le esperaban. */
export async function claim(db, member, uid) {
  if (!await db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'proposals'").first()) return;
  await proposalOwner(db);
  const { results } = await db.prepare("SELECT id, cid, assigned FROM proposals WHERE json_extract(assigned, '$.key') = ?").bind(`s:${member}`).all();
  let n = 0;
  for (const p of results) n += await move(db, p, accountId(uid), { ...parse(p.assigned), key: accountId(uid) }, true) || 0;
  if (n) await tellAsk(db, accountId(uid));
}
