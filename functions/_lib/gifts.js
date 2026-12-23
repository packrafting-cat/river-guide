/**
 * Regalos y canjes. No se guardan nombres reales, teléfonos ni direcciones: cada canje tiene un código, se recoge en un
 * encuentro o, para que se lo envíen, la persona escribe a info@packrafting.cat con él y paga el envío.
 *
 * Estados de un canje: open (pedido) · ready (preparado) · done (entregado) · cancelled (las gotas vuelven).
 */
import { accountId } from './accounts.js';
import { awardsOf, balance } from './awards.js';
import { isMember } from './references.js';

export const ORDER_STATUSES = ['open', 'ready', 'done', 'cancelled'];
/** Un regalo físico por persona cada tres meses. */
export const PHYSICAL_MONTHS = 3;
/** Los socios pagan menos gotas por los regalos. No cambia insignias, podios ni lo que se gana. */
export const MEMBER_DISCOUNT = 20;
export const priceFor = (price, member) => (member ? Math.max(1, Math.ceil((price * (100 - MEMBER_DISCOUNT)) / 100)) : price);
/** Metas del río común, en gotas de todos. */
export const RIVER_GOALS = [1000, 5000, 10000];

/** Al borrar una cuenta: se cancela lo pendiente y lo entregado queda sin dueño. */
export const giftsOnDelete = [
  "UPDATE gift_orders SET status = 'cancelled' WHERE uid = ? AND status IN ('open', 'ready')",
  "UPDATE gift_orders SET uid = '' WHERE uid = ?",
];

/** Punto de partida, sin activar: nadie los ve hasta que se activan en /admin/regalos/. */
const DRAFTS = [
  ['Pegatinas', 'Pegatinas de Packrafting.cat', 100, 1], ['Calendario', 'Calendario de Packrafting.cat', 300, 1],
  ['Descuento en la cuota', '', 400, 0], ['Invitar a un socio', 'Un año de cuota para otra persona', 600, 0], ['Cuota propia gratis', 'Un año de cuota', 800, 0],
];
const ready = new WeakSet();
export async function ensureGifts(db) {
  if (ready.has(db)) return;
  await db.batch([
    // units: cuántos hay en total (null, sin límite); los que quedan se calculan restando los canjes sin cancelar.
    db.prepare('CREATE TABLE IF NOT EXISTS gifts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, about TEXT NOT NULL, price INTEGER NOT NULL, physical INTEGER NOT NULL, units INTEGER, active INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS gift_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, gift INTEGER NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL, physical INTEGER NOT NULL, code TEXT NOT NULL UNIQUE, status TEXT NOT NULL, note TEXT, created TEXT NOT NULL, updated TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS gift_orders_uid ON gift_orders(uid)'),
    ...DRAFTS.map((d, i) => db.prepare('INSERT OR IGNORE INTO gifts (id, name, about, price, physical, updated) VALUES (?, ?, ?, ?, ?, ?)').bind(i + 1, ...d, '')),
  ]);
  ready.add(db);
}

const clean = (s, max) => String(s ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** → { name, about, price, physical, units, active } o { error } */
export function normalizeGift(b) {
  const g = { name: clean(b.name, 60), about: clean(b.about, 200), price: Number(b.price), physical: b.physical ? 1 : 0, units: b.units === '' || b.units == null ? null : Number(b.units), active: b.active ? 1 : 0 };
  if (!g.name) return { error: 'Falta el nombre.' };
  if (!Number.isInteger(g.price) || g.price < 1 || g.price > 100000) return { error: 'El precio tiene que ser un número entero de gotas, desde 1.' };
  if (g.units !== null && (!Number.isInteger(g.units) || g.units < 0 || g.units > 100000)) return { error: 'Las unidades tienen que ser un número entero, o quedar vacías si no hay límite.' };
  return g;
}

const USED = "(SELECT COUNT(*) FROM gift_orders o WHERE o.gift = g.id AND o.status <> 'cancelled')";
const PENDING = "(SELECT COUNT(*) FROM gift_orders o WHERE o.gift = g.id AND o.status IN ('open', 'ready'))";
const left = (g) => (g.units === null ? null : Math.max(0, g.units - g.used));
/** all: también los borradores, para administración. member: con precio de socio (full es el normal). */
export async function giftList(db, all = false, member = false) {
  const { results } = await db.prepare(`SELECT g.*, ${USED} AS used${all ? `, ${PENDING} AS pending` : ''} FROM gifts g ${all ? '' : 'WHERE g.active = 1'} ORDER BY g.price, g.id`).all();
  return results.map((g) => ({ id: g.id, name: g.name, about: g.about, price: priceFor(g.price, member), ...(member ? { full: g.price } : {}), physical: !!g.physical, left: left(g), ...(all ? { units: g.units, used: g.used, pending: g.pending, active: !!g.active } : {}) }));
}

/** Lo que una cuenta ha gastado, para el saldo. */
export async function spentBy(db, uid) {
  const { results } = await db.prepare("SELECT price, name, created AS at FROM gift_orders WHERE uid = ? AND status <> 'cancelled'").bind(uid).all().catch(() => ({ results: [] }));
  return results;
}
export async function gotasOf(db, uid, now) {
  const id = accountId(uid);
  return balance((await awardsOf(db, [id]))[id], now, await spentBy(db, uid)).total;
}
export const ordersOf = async (db, uid) => (await db.prepare('SELECT id, name, price, physical, code, status, note, created FROM gift_orders WHERE uid = ? ORDER BY id DESC LIMIT 50').bind(uid).all()).results.map((x) => ({ ...x, physical: !!x.physical }));

/** Desde cuándo puede pedir otro regalo físico, o null si ya puede. */
export async function physicalFrom(db, uid, now) {
  const last = await db.prepare("SELECT MAX(created) AS at FROM gift_orders WHERE uid = ? AND physical = 1 AND status <> 'cancelled'").bind(uid).first();
  if (!last?.at) return null;
  const d = new Date(last.at); d.setUTCMonth(d.getUTCMonth() + PHYSICAL_MONTHS);
  return d.toISOString() > now ? d.toISOString() : null;
}

/** Código corto, sin letras ni números que se confundan. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => `RG-${[...crypto.getRandomValues(new Uint8Array(6))].map((x) => ALPHABET[x % ALPHABET.length]).join('')}`;

/** Pide un regalo y aparta sus gotas. → { order } o { error, status } */
export async function redeem(db, uid, giftId, now) {
  const g = await db.prepare(`SELECT g.*, ${USED} AS used FROM gifts g WHERE g.id = ? AND g.active = 1`).bind(giftId).first();
  if (!g) return { error: 'Este regalo ya no está disponible.', status: 404 };
  if (left(g) === 0) return { error: 'Este regalo se ha agotado.', status: 409 };
  const seen = (await db.prepare('SELECT COUNT(*) AS n FROM gift_orders WHERE uid = ?').bind(uid).first()).n;
  if (g.physical && await physicalFrom(db, uid, now)) return { error: 'Solo se puede pedir un regalo físico cada tres meses.', status: 409 };
  const price = priceFor(g.price, await isMember(db, uid));
  if (await gotasOf(db, uid, now) < price) return { error: 'No tienes gotas suficientes para este regalo.', status: 409 };
  // Todo se vuelve a comprobar al guardar: dos peticiones a la vez no gastan dos veces las mismas gotas ni pasan de las unidades.
  const row = await db.prepare(`INSERT INTO gift_orders (uid, gift, name, price, physical, code, status, created)
    SELECT ?1, g.id, g.name, ?7, g.physical, ?3, 'open', ?4 FROM gifts g
    WHERE g.id = ?2 AND g.active = 1 AND g.price = ?5 AND (g.units IS NULL OR ${USED} < g.units) AND (SELECT COUNT(*) FROM gift_orders WHERE uid = ?1) = ?6
    RETURNING id, name, code`).bind(uid, giftId, newCode(), now, g.price, seen, price).first();
  return row ? { order: row } : { error: 'Algo ha cambiado mientras lo pedías. Vuelve a intentarlo.', status: 409 };
}

/** Las gotas de todos. Nadie pierde las suyas: es una suma. */
export async function commonRiver(db) {
  const r = await db.prepare('SELECT COALESCE(SUM(points), 0) AS total, COUNT(*) AS n FROM awards WHERE points > 0').first().catch(() => null);
  return { total: r?.total || 0, n: r?.n || 0, goals: RIVER_GOALS };
}
