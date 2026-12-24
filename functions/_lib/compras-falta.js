/**
 * Quién falta en una compra conjunta y cómo avisarle: por la guía (campana y push) o por WhatsApp.
 * Qué le falta a cada persona lo dice missing() en public/js/compra-textos.js, igual en el panel que aquí.
 *
 *   buy_nudges: avisos ya dados. via: 'app' desde el panel · 'auto' solos · 'wa' se ha abierto WhatsApp (no se sabe si se envió)
 *   buys.auto: la compra avisa sola, solo por la guía. Apagado mientras no se marque.
 *
 * El teléfono sale de la lista de socios (socios.tel, cifrado) y solo lo ve quien administra, nunca un organizador que no lo sea.
 */
import { ensureLinks, roster } from './links.js';
import { openPhone } from './phones.js';
import { once, tell } from './compras-avisos.js';
import { fichasFor } from '../../public/js/nombres-ficha.js';
import { missing, nudgeText } from '../../public/js/compra-textos.js';

const DAY = 864e5, AGAIN = 20 * 36e5; // no se avisa dos veces a la misma persona en menos de 20 horas
export const AUTO = { wait: 3 * DAY, every: 7 * DAY, max: 3 };

/** { [id de participante]: { uid, tel } }. uid: su cuenta, con la que ha entrado o la enlazada a su ficha. env: solo si hacen falta teléfonos. */
export async function contacts(db, people, env = null) {
  await ensureLinks(db);
  const links = (await db.prepare("SELECT f.companion, f.uid FROM account_fichas f JOIN auth_users u ON u.id = f.uid AND u.status = 'active' WHERE f.companion IS NOT NULL").all()).results;
  const owner = new Map(links.map((x) => [x.companion, x.uid])), out = {};
  for (const p of people) out[p.id] = { uid: p.uid || owner.get(p.companion) || null, tel: '' };
  if (!env) return out;
  const socios = (await db.prepare("SELECT id, uid, name, accepted, tel FROM socios WHERE COALESCE(tel, '') <> ''").all().catch(() => ({ results: [] }))).results;
  if (!socios.length) return out;
  // Quien aún no tiene cuenta se busca por su nombre, y solo vale si no hay dudas: una ficha, y nadie más de la lista con esa misma.
  const all = (await db.prepare('SELECT id, name FROM socios').all()).results, { list } = await roster(db), times = new Map(), ficha = new Map();
  for (const s of all) { const hits = fichasFor(s.name, list); for (const c of hits) times.set(c.id, (times.get(c.id) || 0) + 1); if (hits.length === 1) ficha.set(s.id, hits[0].id); }
  for (const p of people) {
    const s = socios.find((x) => x.accepted && x.uid && x.uid === out[p.id].uid) || (!out[p.id].uid && p.companion && times.get(p.companion) === 1 && socios.find((x) => !x.accepted && ficha.get(x.id) === p.companion));
    if (s) out[p.id].tel = await openPhone(env, s.tel, s.id).catch(() => '');
  }
  return out;
}

/** Último aviso a cada persona: { [id]: { app?, wa? } }, con la fecha. */
export async function nudgesOf(db, buy) {
  const out = {};
  for (const x of (await db.prepare("SELECT member, CASE via WHEN 'wa' THEN 'wa' ELSE 'app' END AS way, MAX(at) AS at FROM buy_nudges WHERE buy = ? GROUP BY member, way").bind(buy).all()).results) (out[x.member] ??= {})[x.way] = x.at;
  return out;
}
export const noteNudge = (db, buy, member, via, need, t = new Date()) => db.prepare('INSERT INTO buy_nudges (buy, member, via, need, at) VALUES (?, ?, ?, ?, ?)').bind(buy, member, via, need, t.toISOString()).run();

/** buy lleva open (isOpen). → quién falta, con su cuenta; sin quien organiza. */
async function pendingOf(db, buy) {
  const [people, items] = await Promise.all([
    db.prepare("SELECT id, companion, name, status, donate, paid, delivered_at, uid, (keyhash IS NOT NULL OR COALESCE(uid, '') <> '') AS linked FROM buy_members WHERE buy = ? AND status IN ('invited', 'joined')").bind(buy.id).all(),
    db.prepare("SELECT member, qty, price FROM buy_items WHERE buy = ? AND member NOT IN (SELECT id FROM buy_members WHERE status = 'archived')").bind(buy.id).all(),
  ]);
  const who = await contacts(db, people.results);
  return missing({ buy, people: people.results, items: items.results }).map((x) => ({ ...x, uid: who[x.id].uid })).filter((x) => !buy.organizer || x.uid !== buy.organizer);
}
/** Envía a cada grupo su texto. Los push se reparten para no pasar del límite de peticiones; en la campana salen todos. */
async function deliver(db, buy, list, via, t) {
  const groups = new Map();
  for (const x of list) { const k = x.needs.join('+'); groups.set(k, [...(groups.get(k) || []), x]); }
  for (const [need, l] of groups) {
    await tell(db, l.map((x) => x.uid), { ...nudgeText(need.split('+'), buy), url: `/compra/#${buy.token}` }, Math.floor(40 / groups.size));
    await db.batch(l.map((x) => db.prepare('INSERT INTO buy_nudges (buy, member, via, need, at) VALUES (?, ?, ?, ?, ?)').bind(buy.id, x.id, via, need, t.toISOString())));
  }
}
/** Desde el panel. ids: a quién. → { sent, recent, off } recent: ya avisados hace poco · off: sin cuenta */
export async function nudge(db, buy, ids, t = new Date()) {
  const list = (await pendingOf(db, buy)).filter((x) => ids.includes(x.id)), last = await nudgesOf(db, buy.id);
  const on = list.filter((x) => x.uid), go = on.filter((x) => !(t - new Date(last[x.id]?.app || 0) < AGAIN));
  if (go.length) await deliver(db, buy, go, 'app', t);
  return { sent: go.length, recent: on.length - go.length, off: list.length - on.length };
}
/**
 * Los que van solos (lo llama buyTick, de 9 a 21 h). Abierta: una vez, cuando faltan dos días o menos. Después: a quien no ha pagado o
 * recogido, a los tres días de entrar en ese estado y luego cada semana, tres veces como mucho.
 * since: cuándo entró la compra en su estado · soon: se acaba el plazo
 */
export async function autoNudge(db, buy, { since, soon }, t = new Date()) {
  if (!buy.auto) return;
  if (buy.status === 'open' ? !soon : !since || t - new Date(since) < AUTO.wait) return;
  const list = (await pendingOf(db, buy)).filter((x) => x.uid);
  if (!list.length) return;
  const last = await nudgesOf(db, buy.id), go = [];
  const n = Object.fromEntries((await db.prepare("SELECT member, COUNT(*) AS n FROM buy_nudges WHERE buy = ? AND via = 'auto' AND need LIKE 'p%' AND need <> 'price' GROUP BY member").bind(buy.id).all()).results.map((x) => [x.member, x.n]));
  for (const x of list) {
    const ago = t - new Date(last[x.id]?.app || 0);
    if (buy.status === 'open') { if (ago >= AGAIN && await once(db, buy.id, `auto:${x.id}:${buy.deadline}`)) go.push(x); }
    // La marca evita que dos visitas a la vez avisen dos veces.
    else if ((n[x.id] || 0) < AUTO.max && ago >= AUTO.every && await once(db, buy.id, `auto:${x.id}:${n[x.id] || 0}`)) go.push(x);
  }
  if (go.length) await deliver(db, buy, go, 'auto', t);
}
