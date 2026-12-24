/**
 * Avisos de las compras conjuntas en la campana (tipo «compras»): siempre quedan en el historial de la cuenta y, además,
 * salen por push en los dispositivos que lo han elegido. Una incidencia al avisar nunca deshace lo que se estaba guardando.
 *
 * A quien organiza: acceso pedido y propuesta revisada, al momento. Pedidos nuevos, cambiados o quitados, juntos en un
 * solo aviso (buy_news). Plazo, pagos y entregas pendientes, una vez cada uno (buy_notices recuerda lo ya avisado).
 * A quien participa y ha abierto la compra con su cuenta: estado y pago.
 */
import { accountId } from './accounts.js';
import { kindsOf, record } from './avisos.js';
import { ensureBuys, isOpen, today } from './compras.js';
import { autoNudge } from './compras-falta.js';
import { pushTo, saveMessage, schema } from './push.js';
import { CLUB, longDay } from '../../public/js/compra-textos.js';

const MAX_PUSH = 40; // subpeticiones por llamada
const WAIT = 20 * 6e4; // los cambios en los pedidos esperan un rato, por si hay más
const REMIND = 3 * 864e5; // días que se dejan antes de recordar pagos o entregas
const marks = (l) => l.map(() => '?').join(', ');
const quietly = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { console.error('avisos de compras:', e?.message); return null; } };

/** uids: cuentas · extra: dispositivos que ya reciben estos avisos por otro camino. */
async function send(db, uids, m, extra = [], max = MAX_PUSH) {
  await schema(db);
  const list = [...new Set(uids.filter(Boolean))].slice(0, 90);
  const devices = list.length ? (await db.prepare(`SELECT endpoint, kinds FROM subs WHERE uid IN (${marks(list)})`).bind(...list).all()).results.filter((s) => kindsOf(s.kinds).includes('compras')).map((s) => s.endpoint) : [];
  const to = [...new Set([...devices, ...extra])].slice(0, max);
  if (!list.length && !to.length) return;
  const mid = await saveMessage(db, m);
  await record(db, list.map(accountId), mid, 'compras');
  await pushTo(db, to, mid, { targeted: true });
}

/** Un aviso a unas cuentas. A diferencia de los demás, si falla lo dice: quien lo pide espera saber si ha salido. */
export const tell = (db, uids, m, max) => send(db, uids, m, [], max);

/** direct: acceso y propuestas; llegan también a los dispositivos que ya los recibían antes de existir este tipo. */
async function organizer(db, buy, title, body, direct = false) {
  await schema(db);
  const boss = !buy.organizer || !!await db.prepare("SELECT 1 AS x FROM auth_users WHERE id = ? AND role = 'owner'").bind(buy.organizer).first();
  let extra = [];
  if (direct) {
    extra = boss ? (await db.prepare('SELECT endpoint FROM subs WHERE admin = 1 LIMIT 20').all()).results
      : (await db.prepare('SELECT p.endpoint, s.kinds FROM community_notice_subs p JOIN subs s ON s.endpoint = p.endpoint WHERE p.cid = ? LIMIT 10').bind(accountId(buy.organizer)).all()).results.filter((s) => kindsOf(s.kinds).includes('aportaciones'));
  }
  await send(db, [buy.organizer], { title, body, url: `${boss ? '/admin/compras/' : '/compras/'}#${buy.id}` }, extra.map((x) => x.endpoint));
}
export const tellOrganizer = quietly(organizer);

/** Apunta un aviso para no repetirlo. → true solo la primera vez. */
export const once = async (db, buy, what) => (await db.prepare('INSERT OR IGNORE INTO buy_notices (buy, what, at) VALUES (?, ?, ?)').bind(buy, what, new Date().toISOString()).run()).meta.changes > 0;

const STAGES = {
  closed: ['✅ Compra cerrada', 'Ya no se pueden añadir ni cambiar productos. Estamos preparando el pedido.'],
  ordered: ['🧾 Pedido hecho', 'Ya hemos hecho el pedido al proveedor. Te avisaremos cuando confirme el envío.'],
  shipped: ['🚚 En camino', 'El proveedor ha confirmado el envío. Te avisaremos cuando llegue.'],
  received: ['📦 Ya puedes recoger tu pedido', 'Ha llegado. Queda con quien organiza la compra para recogerlo.'],
  cancelled: ['Compra cancelada', 'Esta compra no sigue adelante. Si tienes dudas, habla con quien la organiza.'],
};
/** Cambio de estado: a quien ha pedido algo, una vez por estado aunque se vaya y se vuelva. by: quien lo cambia, que ya lo sabe. */
export const tellStatus = quietly(async (db, buy, status, by) => {
  await db.prepare('INSERT OR REPLACE INTO buy_notices (buy, what, at) VALUES (?, ?, ?)').bind(buy.id, `in:${status}`, new Date().toISOString()).run();
  if (!Object.hasOwn(STAGES, status) || !await once(db, buy.id, `told:${status}`)) return;
  const { results } = await db.prepare("SELECT DISTINCT uid FROM buy_members p WHERE buy = ? AND status = 'joined' AND uid <> '' AND uid <> ? AND EXISTS (SELECT 1 FROM buy_items i WHERE i.member = p.id)").bind(buy.id, by || '').all();
  const [title, body] = STAGES[status];
  if (results.length) await send(db, results.map((r) => r.uid), { title: `${title}: ${buy.title}`, body, url: `/compra/#${buy.token}` });
});
/** Pago apuntado: una sola vez por persona, sin decir el importe. */
export const tellPaid = quietly(async (db, member, by) => {
  const p = await db.prepare('SELECT p.uid, b.id, b.title, b.token FROM buy_members p JOIN buys b ON b.id = p.buy WHERE p.id = ?').bind(member).first();
  if (!p?.uid || p.uid === by || !await once(db, p.id, `paid:${member}`)) return;
  await send(db, [p.uid], { title: `💶 Pago recibido: ${p.title}`, body: 'Quien organiza la compra ha apuntado tu pago. ¡Gracias!', url: `/compra/#${p.token}` });
});

/** Un participante ha cambiado lo suyo. act: add | edit | del. Se avisa más tarde, junto con lo demás. */
export const noteChange = quietly((db, buy, me, act) => db.prepare('INSERT INTO buy_news (buy, name, act, at) VALUES (?, ?, ?, ?)').bind(buy.id, me.name, act, new Date().toISOString()).run());

const WORDS = { add: ['añadido', 'añadidos'], edit: ['cambiado', 'cambiados'], del: ['quitado', 'quitados'] };
/** → { title, body } con lo que ha hecho cada persona. */
export function newsText(title, rows) {
  const by = new Map();
  for (const r of rows) { const p = by.get(r.name) || {}; p[r.act] = (p[r.act] || 0) + 1; by.set(r.name, p); }
  return {
    title: `🛒 ${rows.length === 1 ? 'Un cambio' : `${rows.length} cambios`} en los pedidos: ${title}`,
    body: [...by].map(([name, p]) => `${name}: ${Object.keys(WORDS).filter((k) => p[k]).map((k) => `${p[k]} ${WORDS[k][p[k] === 1 ? 0 : 1]}`).join(', ')}`).join(' · '),
  };
}
const people = (n) => `${n} ${n === 1 ? 'persona' : 'personas'}`;
const hour = (d) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(d));

/** Lo que va con reloj. Lo llaman las visitas a la guía (buyVisit) y, sin visitas, mensajes-programados.yml; de noche espera a las nueve. */
export const buyTick = quietly(async (db, now = new Date()) => {
  if (hour(now) < 9 || hour(now) >= 21) return;
  await ensureBuys(db);
  const { results: buys } = await db.prepare("SELECT * FROM buys WHERE status IN ('open', 'closed', 'ordered', 'shipped', 'received', 'done')").all();
  const news = (await db.prepare('SELECT buy, MIN(at) AS first FROM buy_news GROUP BY buy').all()).results;
  const since = Object.fromEntries((await db.prepare("SELECT buy, what, at FROM buy_notices WHERE what LIKE 'in:%'").all()).results.map((r) => [`${r.buy} ${r.what}`, r.at]));
  const old = (buy, what) => { const at = since[`${buy.id} ${what}`]; return !!at && now - new Date(at) >= REMIND; };
  const left = async (buy, cond) => (await db.prepare(`SELECT COUNT(*) AS n FROM buy_members p WHERE buy = ? AND status <> 'archived' AND companion IS NOT ? AND ${cond} AND EXISTS (SELECT 1 FROM buy_items i WHERE i.member = p.id)`).bind(buy.id, CLUB).first()).n;
  for (const buy of buys) {
    const near = isOpen(buy) && !!buy.deadline && today(new Date(+now + 2 * 864e5)) >= buy.deadline;
    // Si falla con una compra, las demás siguen.
    await autoNudge(db, { ...buy, open: isOpen(buy) }, { since: since[`${buy.id} in:${buy.status}`], soon: near }, now).catch((e) => console.error('recordatorios:', e?.message));
    if (news.some((x) => x.buy === buy.id && now - new Date(x.first) >= WAIT)) {
      // Se borran al leerlos: si dos procesos coinciden, solo avisa uno.
      const rows = (await db.prepare('DELETE FROM buy_news WHERE buy = ? RETURNING name, act').bind(buy.id).all()).results;
      if (rows.length) { const t = newsText(buy.title, rows); await tellOrganizer(db, buy, t.title, t.body); }
    }
    if (buy.status === 'open' && buy.deadline) {
      const day = today(now), soon = today(new Date(+now + 2 * 864e5)) >= buy.deadline;
      if (day > buy.deadline) {
        if (await once(db, buy.id, `past:${buy.deadline}`)) await tellOrganizer(db, buy, `⏰ Ha terminado el plazo: ${buy.title}`, 'Ya no se admiten pedidos. Revisa la lista, cambia el estado a «Cerrada» y prepara el mensaje para el proveedor.');
      } else if (soon && isOpen(buy) && await once(db, buy.id, `soon:${buy.deadline}`)) {
        await tellOrganizer(db, buy, `⏰ Se acaba el plazo: ${buy.title}`, `Se puede pedir hasta el ${longDay(buy.deadline)}. ${await left(buy, '1 = 1') === 1 ? 'Ha pedido' : 'Han pedido'} ${people(await left(buy, '1 = 1'))}. Puedes enviar el recordatorio al grupo.`);
      }
    }
    if (buy.status !== 'open' && old(buy, 'in:closed')) {
      const n = await left(buy, "paid = ''");
      if (n && await once(db, buy.id, 'unpaid')) await tellOrganizer(db, buy, `💶 Pagos pendientes: ${buy.title}`, `${n === 1 ? 'Falta' : 'Faltan'} por pagar ${people(n)}.`);
    }
    if (['received', 'done'].includes(buy.status) && old(buy, 'in:received')) {
      const n = await left(buy, 'delivered_at IS NULL');
      if (n && await once(db, buy.id, 'undelivered')) await tellOrganizer(db, buy, `📦 Entregas pendientes: ${buy.title}`, `${n === 1 ? 'Falta' : 'Faltan'} por recoger su pedido ${people(n)}.`);
    }
  }
});

const looked = new WeakMap();
/** Con cada visita, como mucho una vez cada cinco minutos por servidor. Si coinciden dos, buyTick no repite avisos. */
export async function buyVisit(db, now = new Date()) {
  if (now - (looked.get(db) || 0) < 3e5) return;
  looked.set(db, +now);
  await buyTick(db, now);
}
