/**
 * Compras conjuntas: proveedores, compras, quién participa y qué pide cada uno.
 *
 * El enlace de una compra lo puede abrir cualquiera que lo tenga, así que hasta decir quién eres solo se ven la
 * presentación y los nombres abreviados. El primer navegador que elige un nombre se lo queda (se guarda la huella de su
 * clave); solo quien organiza puede liberarlo. Quien entra con su cuenta no tiene que elegir si esa cuenta ya está en la
 * compra o tiene su ficha enlazada (links.js), y vale en todos sus dispositivos. Elegir un nombre aquí no enlaza la cuenta. Los teléfonos y las notas de proveedores no salen nunca de /admin/.
 *
 * Cada compra tiene una cuenta organizadora, que gestiona solo la suya. Los socios pueden proponer compras: no se abren
 * hasta que las valida quien administra. Lo que ha pagado cada persona solo lo ven ella y quien gestiona la compra.
 *
 * El repositorio es público: aquí solo van datos que el proveedor ya publica en su web.
 */
import { ensureAuth, random } from './auth.js';
import { reference } from './compras-tienda.js';
import { publicPhotoSelections } from './companion-photos.js';
import { ensureReferences } from './references.js';
import { fichaOf } from './links.js';
import { alike } from '../../public/js/nombres-ficha.js';
import { CLUB, CLUB_NAME, PAYMENTS, STATUS, HIDDEN, accounts, cents, discountText, introFor, shippingText } from '../../public/js/compra-textos.js';

export const LIMITS = { people: 200, pending: 30, items: 40 };

const SUPPLIERS = [
  ['Current Raft', 'Tim Eggen', 'Alemania', 'https://currentraft.com/es/collections/all', 'current-raft@t-online.de', 'en'],
  ['Mekong', '', 'Francia', 'https://www.mekongpackraft.com/accessoires/', 'olivier@mekongpackraft.com', 'fr'],
  ['Prokayaker', 'Quim', 'España', 'https://www.prokayaker.es/shop/', '', 'es'],
];
/** Direcciones que hemos puesto antes a cada proveedor: pasan a la actual si nadie las ha cambiado a mano. */
const BEFORE = [[1, 'https://currentraft.com'], [2, 'https://mekongpackraft.com'], [2, 'https://www.mekongpackraft.com/nos-packrafts'], [3, 'https://www.prokayaker.es']];
const FIRST = {
  title: 'Bolsas de proa estancas',
  intro: `${introFor({ title: 'bolsas de proa estancas', supplier: 'Current Raft' })}

Precios de su web, con IVA y sin descuento ni portes (23/12/2026):
• 25 L: 59,99 €
• 40 L: 69,99 €
• 60 L: 99,99 €

Colores: amarillo, azul, azul claro, negro, verde oscuro, verde oliva, rojo, naranja y gris.

Ver la bolsa: https://currentraft.com/products/bugtasche-bowbag-25l-40l-60l-wasserdicht-waterproof`,
};

const ADDED = [
  "ALTER TABLE buys ADD COLUMN organizer TEXT NOT NULL DEFAULT ''", "ALTER TABLE buys ADD COLUMN payinfo TEXT NOT NULL DEFAULT ''", "ALTER TABLE buys ADD COLUMN review TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE buy_members ADD COLUMN paid TEXT NOT NULL DEFAULT ''", "ALTER TABLE buy_members ADD COLUMN paid_at TEXT", 'ALTER TABLE buy_members ADD COLUMN delivered_at TEXT', 'ALTER TABLE buy_members ADD COLUMN uid TEXT', // cuenta con la que ha abierto la compra: para avisarle
  'ALTER TABLE buy_items ADD COLUMN price INTEGER', 'ALTER TABLE buy_items ADD COLUMN ref TEXT', 'ALTER TABLE buys ADD COLUMN ship_cents INTEGER', 'ALTER TABLE buys ADD COLUMN disc REAL', // céntimos y %
  'ALTER TABLE buys ADD COLUMN auto INTEGER NOT NULL DEFAULT 0', // avisa sola a quien falta (compras-falta.js)
];
/** Frase que llevaban las presentaciones hasta el 23/12/2026. */
const OLD_LINE = '\n\nApuntarte no te compromete: te confirmaremos el precio final antes de hacer el pedido.';
const ready = new WeakSet();
export async function ensureBuys(db) {
  if (ready.has(db)) return;
  await ensureAuth(db); await ensureReferences(db);
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS buy_suppliers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', web TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'es', phone TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, updated TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS buys (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, supplier INTEGER NOT NULL, title TEXT NOT NULL, intro TEXT NOT NULL, shipping TEXT NOT NULL DEFAULT '', discount TEXT NOT NULL DEFAULT '', deadline TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'draft', created TEXT NOT NULL, updated TEXT NOT NULL)"),
    // status: invited (propuesto, nadie lo ha elegido) · joined · pending (pide acceso) · rejected · archived (quitado con pedidos o pago: no cuenta, pero se puede recuperar)
    db.prepare("CREATE TABLE IF NOT EXISTS buy_members (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, companion TEXT, name TEXT NOT NULL, status TEXT NOT NULL, keyhash TEXT, hidden INTEGER NOT NULL DEFAULT 0, donate INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL, UNIQUE (buy, companion))"),
    db.prepare("CREATE TABLE IF NOT EXISTS buy_items (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, member INTEGER NOT NULL, qty INTEGER NOT NULL, what TEXT NOT NULL, variant TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, updated TEXT NOT NULL)"),
    db.prepare('CREATE INDEX IF NOT EXISTS buy_items_buy ON buy_items(buy)'),
    // Navegadores de más de una persona, tras unir dos filas: el primero está en buy_members.keyhash.
    db.prepare('CREATE TABLE IF NOT EXISTS buy_keys (keyhash TEXT PRIMARY KEY, member INTEGER NOT NULL)'),
    // Uniones: cómo estaban las dos filas (body) y qué pedidos eran de la que desapareció (items), para deshacerlas.
    db.prepare('CREATE TABLE IF NOT EXISTS buy_joins (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, kept INTEGER NOT NULL, gone INTEGER NOT NULL, name TEXT NOT NULL, items TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL, undone TEXT)'),
    // Avisos (compras-avisos.js): cambios en los pedidos por contar, y lo ya avisado o cuándo se entró en un estado.
    db.prepare('CREATE TABLE IF NOT EXISTS buy_news (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, name TEXT NOT NULL, act TEXT NOT NULL, at TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS buy_notices (buy INTEGER NOT NULL, what TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (buy, what))'),
    db.prepare('CREATE TABLE IF NOT EXISTS buy_nudges (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, member INTEGER NOT NULL, via TEXT NOT NULL, need TEXT NOT NULL, at TEXT NOT NULL)'),
    ...SUPPLIERS.map((s, i) => db.prepare('INSERT OR IGNORE INTO buy_suppliers (id, name, contact, country, web, email, lang, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(i + 1, ...s, '')),
    ...BEFORE.map(([id, old]) => db.prepare('UPDATE buy_suppliers SET web = ? WHERE id = ? AND web IN (?, ?)').bind(SUPPLIERS[id - 1][3], id, old, `${old}/`)),
    db.prepare("INSERT OR IGNORE INTO buys (id, token, supplier, title, intro, created, updated) VALUES (1, ?, 1, ?, ?, '', '')").bind(random(18), FIRST.title, FIRST.intro),
  ]);
  for (const q of ADDED) { try { await db.prepare(q).run(); } catch { /* ya existe */ } }
  await db.batch([
    db.prepare("UPDATE buys SET intro = REPLACE(intro, ?, '')").bind(OLD_LINE),
    // Una compra sin organizador (las primeras, o si borró su cuenta) pasa a la persona responsable de la guía.
    db.prepare("UPDATE buys SET organizer = COALESCE((SELECT id FROM auth_users WHERE role = 'owner' AND status = 'active' ORDER BY created, id LIMIT 1), '') WHERE organizer NOT IN (SELECT id FROM auth_users WHERE status = 'active')"),
  ]);
  ready.add(db);
}

export const clean = (s, max) => String(s ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanText = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, ' ').trim().slice(0, max);
/** '' si está vacío, null si no es una dirección web. */
export function webUrl(v) {
  const s = clean(v, 500);
  if (!s) return '';
  try { const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !u.username ? u.href : null; } catch { return null; }
}

export function normalizeSupplier(b) {
  const s = { name: clean(b.name, 80), contact: clean(b.contact, 80), country: clean(b.country, 60), web: webUrl(b.web), email: clean(b.email, 120), lang: ['es', 'ca', 'en', 'fr'].includes(b.lang) ? b.lang : 'es', phone: clean(b.phone, 40), note: cleanText(b.note, 1000), active: b.active === false ? 0 : 1 };
  if (!s.name) return { error: 'Falta el nombre del proveedor.' };
  if (s.web === null) return { error: 'La web no parece una dirección válida.' };
  if (s.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)) return { error: 'El email no parece válido.' };
  return s;
}
export function normalizeBuy(b) {
  const x = { supplier: Number(b.supplier), title: clean(b.title, 100), intro: cleanText(b.intro, 4000), shipping: cleanText(b.shipping, 400), discount: cleanText(b.discount, 400), payinfo: cleanText(b.payinfo, 600), deadline: clean(b.deadline, 10), status: b.status || 'draft' };
  // Si no vienen, se dejan como estaban.
  if (b.ship !== undefined) { x.ship_cents = cents(b.ship); if (Number.isNaN(x.ship_cents)) return { error: 'Los portes tienen que ser una cantidad en euros, como 12,50.' }; }
  if (b.disc !== undefined) {
    const d = String(b.disc ?? '').replace(/[\s%]/g, '').replace(',', '.');
    x.disc = d === '' ? null : Number(d);
    if (x.disc !== null && !(/^\d{1,3}(\.\d{1,2})?$/.test(d) && x.disc <= 100)) return { error: 'El descuento tiene que ser un porcentaje, de 0 a 100.' };
  }
  if (!x.title) return { error: 'Falta el nombre de la compra.' };
  if (!Number.isInteger(x.supplier)) return { error: 'Elige un proveedor.' };
  if (x.deadline && (!/^\d{4}-\d\d-\d\d$/.test(x.deadline) || Number.isNaN(Date.parse(x.deadline)))) return { error: 'La fecha límite no es válida.' };
  if (!Object.hasOwn(STATUS, x.status)) return { error: 'Estado no válido.' };
  return x;
}
export function normalizeItem(b) {
  const x = { qty: Number(b.qty), what: clean(b.what, 200), variant: clean(b.variant, 120), url: webUrl(b.url), note: clean(b.note, 400), price: cents(b.price) };
  if (!Number.isInteger(x.qty) || x.qty < 1 || x.qty > 99) return { error: 'La cantidad tiene que ser un número entero, de 1 a 99.' };
  if (!x.what) return { error: 'Escribe qué quieres pedir.' };
  if (Number.isNaN(x.price)) return { error: 'El precio tiene que ser una cantidad en euros, como 59,99.' };
  if (x.url === null) return { error: 'El enlace del producto no parece una dirección válida.' };
  return x;
}

/** Hoy en Madrid. La fecha límite se incluye entera. */
export const today = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(d);
export const isOpen = (buy) => buy.status === 'open' && (!buy.deadline || today() <= buy.deadline);

const brief = (name) => {
  const w = name.split(' ');
  return w.length > 1 && /^\p{Lu}/u.test(w[1]) ? `${w[0]} ${w[1][0]}.` : name; // «Dani de Zaragoza» se queda igual
};
/** { id: nombre e inicial }; si dos coinciden, el nombre entero. */
export function shortNames(people) {
  const n = new Map();
  for (const p of people) n.set(brief(p.name), (n.get(brief(p.name)) || 0) + 1);
  return Object.fromEntries(people.map((p) => [p.id, n.get(brief(p.name)) > 1 ? p.name : brief(p.name)]));
}

/**
 * Lo que ve quien abre el enlace. Sin haber entrado: ni pedidos ni quién participa.
 * manage: 'admin' o 'mias' si quien mira gestiona la compra; ve todos los nombres y puede cambiar los pedidos desde la lista.
 */
export async function guestView(db, buy, me, manage = '') {
  const supplier = await db.prepare('SELECT name, web FROM buy_suppliers WHERE id = ?').bind(buy.supplier).first();
  const organizer = (await db.prepare('SELECT name FROM auth_users WHERE id = ?').bind(buy.organizer).first())?.name || 'Packrafting.cat';
  const people = (await db.prepare("SELECT id, companion, name, status, hidden, donate, paid, keyhash, uid FROM buy_members WHERE buy = ? AND status IN ('invited', 'joined') ORDER BY name COLLATE NOCASE").bind(buy.id).all()).results;
  const names = shortNames(people), hidden = new Set(people.filter((p) => p.hidden).map((p) => p.id));
  const out = {
    buy: { title: buy.title, intro: buy.intro, status: buy.status, open: isOpen(buy), deadline: buy.deadline, shipping: shippingText(buy), discount: discountText(buy), supplier, organizer, ...(me?.status === 'joined' ? { payinfo: buy.payinfo } : {}) },
    me: me && { id: me.id, name: names[me.id] || me.name, status: me.status, hidden: !!me.hidden, donate: !!me.donate, account: !!me.uid, ...(me.sure ? { sure: true } : {}), ...(me.status === 'joined' ? { paid: me.paid, delivered: me.delivered_at } : {}) },
  };
  if (me?.status !== 'joined') return { ...out, people: people.filter((p) => p.companion !== CLUB).map((p) => ({ id: p.id, name: names[p.id], taken: !!(p.keyhash || p.uid) })) };
  const { results } = await db.prepare(`SELECT id, member, qty, what, variant, url, note, price FROM buy_items WHERE buy = ? AND ${NOT_ARCHIVED} ORDER BY (SELECT MIN(f.id) FROM buy_items f WHERE f.buy = buy_items.buy AND f.member = buy_items.member), id`).bind(buy.id).all();
  const paid = Object.fromEntries(people.map((p) => [p.id, p.paid]));
  const club = people.find((p) => p.companion === CLUB)?.id, faces = await avatars(db), face = Object.fromEntries(people.map((p) => [p.id, faces[p.companion] || '']));
  // Lo que dona cada persona solo sale en sus propias cuentas.
  const { each, donated, ...totals } = accounts(results, buy, new Set(me.donate ? [me.id] : []), club);
  return {
    ...out, ...(manage ? { manage } : {}), totals: { ...totals, people: totals.people - (each[club] ? 1 : 0), club: !!each[club], disc: buy.disc, mine: each[me.id] || null },
    items: results.map(({ member, ...x }) => {
      const secret = !manage && member !== me.id && hidden.has(member);
      return { ...x, mine: member === me.id, who: secret ? HIDDEN : names[member] || HIDDEN, avatar: secret ? '' : face[member] || '', ...(member === club ? { club: true } : {}), ...(manage ? { person: member, paid: paid[member] || '', ...(hidden.has(member) ? { secret: true } : {}) } : {}) };
    }),
  };
}

/** Pedidos de una compra con lo que dice la tienda de cada enlace. Los que aún no se han podido mirar se miran ahora. */
export async function itemsWithRef(db, buy, shop) {
  const { results } = await db.prepare(`SELECT * FROM buy_items WHERE buy = ? AND ${NOT_ARCHIVED} ORDER BY id`).bind(buy).all();
  await Promise.all(results.filter((x) => x.ref == null).slice(0, 10).map(async (x) => {
    x.ref = await reference(x.url, shop);
    if (x.ref != null) await db.prepare('UPDATE buy_items SET ref = ? WHERE id = ? AND url = ?').bind(x.ref, x.id, x.url).run();
  }));
  return results.map((x) => ({ ...x, ref: x.ref ? JSON.parse(x.ref) : null }));
}

/** Participante que representa a la asociación en una compra; se crea la primera vez. → id */
export async function clubMember(db, buy) {
  await db.prepare("INSERT OR IGNORE INTO buy_members (buy, companion, name, status, created) VALUES (?, ?, ?, 'joined', ?)").bind(buy, CLUB, CLUB_NAME, new Date().toISOString()).run();
  return (await db.prepare('SELECT id FROM buy_members WHERE buy = ? AND companion = ?').bind(buy, CLUB).first()).id;
}

const NOT_ARCHIVED = "member NOT IN (SELECT id FROM buy_members WHERE status = 'archived')";
const no = (error, status = 409) => ({ error, status });
const rowOf = (db, id) => db.prepare('SELECT * FROM buy_members WHERE id = ?').bind(id).first();
const keysOf = async (db, id) => (await db.prepare('SELECT keyhash FROM buy_keys WHERE member = ?').bind(id).all()).results.map((x) => x.keyhash);
/** Quién entró con este navegador. Tras unir dos filas, una persona puede tener más de uno. */
export const memberByKey = (db, buy, hash) => db.prepare('SELECT * FROM buy_members WHERE buy = ?1 AND (keyhash = ?2 OR id = (SELECT member FROM buy_keys WHERE keyhash = ?2))').bind(buy, hash).first();
/** Olvida los navegadores de más: al liberar el nombre o al quitar a la persona. */
export const forgetKeys = 'DELETE FROM buy_keys WHERE member = ?';

/**
 * Une una persona de la compra a su ficha de compañero. Si la ficha ya estaba en la compra, junta las dos filas (joinRows).
 * auto: lo hace la app sola; no repite una unión que alguien ha deshecho. → { ok, id } o { error, status }
 */
export async function joinFicha(db, id, ficha, { auto = false } = {}) {
  const from = await rowOf(db, id);
  if (!from) return no('Esa persona ya no está en la compra.', 404);
  if (from.companion) return from.companion === ficha.id ? { ok: true, id } : no('Esta persona ya está unida a otra ficha.');
  if (from.status === 'archived') return no(`«${from.name}» está archivada. Recupérala antes.`);
  if (auto && await db.prepare('SELECT 1 AS x FROM buy_joins WHERE gone = ? AND undone IS NOT NULL').bind(id).first()) return no('Esta unión se deshizo a mano.');
  const to = await db.prepare('SELECT * FROM buy_members WHERE buy = ? AND companion = ?').bind(from.buy, ficha.id).first();
  if (to) return joinRows(db, from, to);
  const r = await db.batch([
    db.prepare("INSERT INTO buy_joins (buy, kept, gone, name, items, body, at) SELECT buy, id, id, name, '[]', ?, ? FROM buy_members WHERE id = ? AND companion IS NULL AND NOT EXISTS (SELECT 1 FROM buy_members o WHERE o.buy = buy_members.buy AND o.companion = ?)").bind(JSON.stringify({ from }), new Date().toISOString(), id, ficha.id),
    db.prepare('UPDATE OR IGNORE buy_members SET companion = ?, name = ? WHERE id = ? AND companion IS NULL').bind(ficha.id, ficha.name, id),
  ]);
  return r[1].meta.changes ? { ok: true, id } : no('Alguien lo ha cambiado a la vez. Recarga la página.');
}
/** Junta dos filas de la misma compra cuando ninguna de las dos, o solo la que se queda, tiene ficha. */
export async function joinMember(db, id, other) {
  const [from, to] = [await rowOf(db, id), await rowOf(db, other)];
  if (!from || !to || from.buy !== to.buy || from.id === to.id) return no('Esa persona ya no está en la compra.', 404);
  if (from.companion || to.companion === CLUB) return no('Estas dos personas no se pueden unir.');
  return joinRows(db, from, to);
}
/**
 * from pasa a ser to: pedidos, pago, entrega y todos los navegadores y la cuenta con los que entró. Quien pedía acceso entra si la otra
 * fila ya estaba invitada. No junta nada si habría que elegir qué se conserva. Guarda cómo estaban las dos, para poder deshacerlo.
 */
async function joinRows(db, from, to) {
  const id = from.id;
  for (const x of [from, to]) if (x.status === 'archived') return no(`«${x.name}» está archivada. Recupérala antes.`);
  if (from.uid && to.uid && from.uid !== to.uid) return no(`«${from.name}» y «${to.name}» han entrado con cuentas distintas: comprueba antes quién es cada una.`);
  const has = async (x) => !!await db.prepare('SELECT 1 AS x FROM buy_items WHERE member = ? LIMIT 1').bind(x.id).first();
  const real = []; for (const x of [to, from]) if (x.paid || await has(x)) real.push(x); // solo cuenta el pago de quien ha pedido o pagado
  if (new Set(real.map((x) => x.paid || '')).size > 1) return no('Las dos filas tienen pagos distintos. Déjalas igual y vuelve a unirlas.');
  const given = real.length && real.every((x) => x.delivered_at) ? real.map((x) => x.delivered_at).sort().at(-1) : null;
  const is = (s) => from.status === s || to.status === s, linked = from.keyhash || from.uid || to.keyhash || to.uid;
  const now = {
    status: is('joined') || (is('invited') && linked) ? 'joined' : is('invited') ? 'invited' : is('pending') ? 'pending' : 'rejected',
    keyhash: to.keyhash || from.keyhash || null, uid: from.uid || to.uid || null, hidden: from.hidden || to.hidden ? 1 : 0, donate: from.donate || to.donate ? 1 : 0,
    paid: real[0]?.paid || '', paid_at: real.map((x) => x.paid_at).filter(Boolean).sort()[0] || null, delivered_at: given,
  };
  const body = JSON.stringify({ from, to, now, keys: await keysOf(db, id) });
  const r = await db.batch([
    // Los pedidos se leen aquí, no antes: así cuenta también uno que entre a la vez.
    db.prepare('INSERT INTO buy_joins (buy, kept, gone, name, items, body, at) SELECT buy, ?1, id, name, (SELECT json_group_array(i.id) FROM buy_items i WHERE i.member = ?2), ?3, ?4 FROM buy_members WHERE id = ?2').bind(to.id, id, body, new Date().toISOString()),
    db.prepare('UPDATE buy_items SET member = ? WHERE member = ?').bind(to.id, id),
    db.prepare('UPDATE buy_keys SET member = ? WHERE member = ?').bind(to.id, id),
    db.prepare('UPDATE buy_nudges SET member = ? WHERE member = ?').bind(to.id, id),
    ...(from.keyhash && to.keyhash ? [db.prepare('INSERT OR IGNORE INTO buy_keys (keyhash, member) VALUES (?, ?)').bind(from.keyhash, to.id)] : []),
    db.prepare('DELETE FROM buy_members WHERE id = ?').bind(id),
    db.prepare('UPDATE buy_members SET status = ?, keyhash = ?, uid = ?, hidden = ?, donate = ?, paid = ?, paid_at = ?, delivered_at = ? WHERE id = ?').bind(...Object.values(now), to.id),
  ]);
  return r[0].meta.changes ? { ok: true, id: to.id } : no('Alguien lo ha cambiado a la vez. Recarga la página.');
}

/** Última unión de cada persona que aún se puede deshacer: { id de la fila: { id, name, at } }. */
export async function joinsOf(db, buy) {
  const { results } = await db.prepare('SELECT MAX(id) AS id, kept, name, at, gone FROM buy_joins WHERE buy = ? AND undone IS NULL GROUP BY kept').bind(buy).all();
  return Object.fromEntries(results.map((x) => [x.kept, { id: x.id, name: x.name, at: x.at, ...(x.gone === x.kept ? { link: true } : {}) }]));
}
/**
 * Deshace la última unión de una persona: cada fila vuelve a tener sus pedidos, su pago y con qué entró. Lo pedido después se queda en la
 * fila que se conservó, y un nombre liberado después no se vuelve a ocupar. Si el pago o la entrega han cambiado, no lo hace.
 */
export async function undoJoin(db, kept) {
  const j = await db.prepare('SELECT * FROM buy_joins WHERE kept = ? AND undone IS NULL ORDER BY id DESC LIMIT 1').bind(kept).first(), cur = await rowOf(db, kept);
  if (!j || !cur) return no('Esta unión ya no se puede deshacer.', 404);
  if (cur.status === 'archived') return no(`«${cur.name}» está archivada. Recupérala antes.`);
  const { from, to, now, keys = [] } = JSON.parse(j.body), done = db.prepare('UPDATE buy_joins SET undone = ? WHERE id = ? AND undone IS NULL').bind(new Date().toISOString(), j.id);
  if (!to) { // solo se había enlazado con su ficha
    await db.batch([done, db.prepare('UPDATE buy_members SET companion = NULL, name = ? WHERE id = ?').bind(from.name, kept)]);
    return { ok: true, id: kept };
  }
  if (['paid', 'delivered_at'].some((k) => (cur[k] || '') !== (now[k] || ''))) return no('El pago o la entrega han cambiado desde que las uniste. Déjalos como estaban y vuelve a deshacerlo.');
  const have = [cur.keyhash, ...await keysOf(db, kept)].filter(Boolean), own = [from.keyhash, ...keys].filter((k) => k && have.includes(k)), rest = have.filter((k) => !own.includes(k));
  const uid = from.uid && cur.uid === from.uid ? from.uid : null, stay = uid && !to.uid ? null : cur.uid;
  const state = (old, linked) => (linked ? (old === 'invited' ? 'joined' : old) : old === 'joined' ? 'invited' : old);
  const opt = (k) => (cur[k] === now[k] ? to[k] : cur[k]);
  const more = (list, id) => list.slice(1).map((k) => db.prepare('INSERT INTO buy_keys (keyhash, member) VALUES (?, ?)').bind(k, id));
  await db.batch([
    done,
    db.prepare(forgetKeys).bind(kept),
    db.prepare('INSERT INTO buy_members (id, buy, companion, name, status, keyhash, uid, hidden, donate, paid, paid_at, delivered_at, created) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(from.id, from.buy, from.name, state(from.status, own.length || uid), own[0] || null, uid, from.hidden, from.donate, from.paid, from.paid_at, from.delivered_at, from.created),
    db.prepare('UPDATE buy_items SET member = ? WHERE member = ? AND id IN (SELECT value FROM json_each(?))').bind(from.id, kept, j.items),
    db.prepare('UPDATE buy_members SET status = ?, keyhash = ?, uid = ?, hidden = ?, donate = ?, paid = ?, paid_at = ?, delivered_at = ? WHERE id = ?')
      .bind(state(to.status, rest.length || stay), rest[0] || null, stay, opt('hidden'), opt('donate'), to.paid, to.paid_at, to.delivered_at, kept),
    ...more(own, from.id), ...more(rest, kept),
  ]);
  return { ok: true, id: from.id };
}

/** Quita a una persona. Con pedidos o un pago no se borra: queda archivada, fuera de la lista y de los totales, y se puede recuperar. */
export async function removeMember(db, id) {
  const r = await db.batch([
    db.prepare("UPDATE buy_members SET status = 'archived' WHERE id = ?1 AND (paid <> '' OR EXISTS (SELECT 1 FROM buy_items WHERE member = ?1))").bind(id),
    db.prepare("DELETE FROM buy_keys WHERE member = ?1 AND NOT EXISTS (SELECT 1 FROM buy_members WHERE id = ?1 AND status = 'archived')").bind(id),
    db.prepare("DELETE FROM buy_members WHERE id = ? AND status <> 'archived'").bind(id),
  ]);
  return { ok: true, archived: r[0].meta.changes > 0 };
}
export const restoreMember = "UPDATE buy_members SET status = CASE WHEN keyhash IS NOT NULL OR COALESCE(uid, '') <> '' THEN 'joined' ELSE 'invited' END WHERE id = ? AND status = 'archived'";
/** Borra del todo a alguien archivado, con sus pedidos y lo guardado para deshacer sus uniones. */
export async function purgeMember(db, id) {
  const gone = "(SELECT id FROM buy_members WHERE id = ? AND status = 'archived')";
  await db.batch(['DELETE FROM buy_items WHERE member IN', 'DELETE FROM buy_keys WHERE member IN', 'DELETE FROM buy_joins WHERE kept IN', 'DELETE FROM buy_nudges WHERE member IN', 'DELETE FROM buy_members WHERE id IN'].map((q) => db.prepare(`${q} ${gone}`).bind(id)));
  return { ok: true };
}

const nameOfFicha = async (db, id) => (await companionNames(db)).find((c) => c.id === id) || null;
/** Quién es en esta compra la cuenta que ha entrado. me: lo que dice la clave de su navegador, que va primero. → fila o null */
export async function memberOfAccount(db, buy, uid, me) {
  const read = (cond, ...v) => db.prepare(`SELECT * FROM buy_members WHERE buy = ? AND ${cond}`).bind(buy.id, ...v).first(), ficha = await fichaOf(db, uid);
  if (!me) me = await read('uid = ? ORDER BY companion IS NULL LIMIT 1', uid);
  if (me) {
    // Entró sin estar unida a nadie, y ahora se sabe quién es: se une sola, si no hay nada que decidir.
    if (ficha && !me.companion && me.uid === uid && me.status === 'joined') {
      const f = await nameOfFicha(db, ficha), r = f && await joinFicha(db, me.id, f, { auto: true });
      if (r?.ok) me = await read('id = ?', r.id);
    }
  } else if (ficha) {
    // Su nombre está en la lista: entra con él, aunque ya lo eligiera antes sin cuenta. Con la compra cerrada, solo si ya participaba.
    const r = await db.prepare(`UPDATE buy_members SET uid = ?1, status = 'joined' WHERE buy = ?2 AND companion = ?3 AND COALESCE(uid, '') = '' AND status IN ('invited', 'joined')${isOpen(buy) ? '' : ' AND (keyhash IS NOT NULL OR EXISTS (SELECT 1 FROM buy_items i WHERE i.member = buy_members.id))'}`).bind(uid, buy.id, ficha).run();
    me = r.meta.changes ? await read('uid = ?', uid) : await read("companion = ? AND status = 'archived'", ficha);
  }
  return me ? { ...me, sure: !!ficha && me.companion === ficha } : null;
}
/** Ficha con la que pide acceso una cuenta enlazada, si no está ya en la compra. */
export async function fichaToAsk(db, buy, uid) {
  const id = await fichaOf(db, uid);
  return id && !await db.prepare('SELECT 1 AS x FROM buy_members WHERE buy = ? AND companion = ?').bind(buy.id, id).first() ? id : null;
}
/** Nombres libres de la lista que pueden ser los de quien pide acceso, para preguntárselo. → [{ id, name }], con el nombre abreviado */
export async function likeNames(db, buy, name) {
  const { results } = await db.prepare("SELECT id, companion, name, status, keyhash, uid FROM buy_members WHERE buy = ? AND status IN ('invited', 'joined')").bind(buy.id).all();
  const short = shortNames(results), hits = results.filter((p) => !p.keyhash && !p.uid && p.companion !== CLUB).map((p) => ({ id: p.id, name: short[p.id], n: alike(name, p.name) })).filter((p) => p.n);
  return hits.sort((a, b) => b.n - a.n).slice(0, 3).map(({ n, ...p }) => p);
}

/** Añade o cambia un pedido. member: de quién es. */
export async function saveItem(db, buy, member, body, id = null) {
  const x = normalizeItem(body), t = new Date().toISOString();
  if (x.error) return { error: x.error, status: 400 };
  const shop = x.url ? (await db.prepare('SELECT s.web FROM buys b JOIN buy_suppliers s ON s.id = b.supplier WHERE b.id = ?').bind(buy.id).first())?.web : '';
  const v = [x.qty, x.what, x.variant, x.url, x.note, x.price, await reference(x.url, shop)];
  if (id) {
    const r = await db.prepare('UPDATE buy_items SET qty = ?, what = ?, variant = ?, url = ?, note = ?, price = ?, ref = ?, updated = ? WHERE id = ? AND buy = ? AND member = ?').bind(...v, t, id, buy.id, member).run();
    return r.meta.changes ? { id } : { error: 'Este pedido ya no existe.', status: 404 };
  }
  const r = await db.prepare('INSERT INTO buy_items (buy, member, qty, what, variant, url, note, price, ref, created, updated) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10 WHERE (SELECT COUNT(*) FROM buy_items WHERE buy = ?1 AND member = ?2) < ?11 AND EXISTS (SELECT 1 FROM buy_members WHERE id = ?2) RETURNING id').bind(buy.id, member, ...v, t, LIMITS.items).first();
  return r ? { id: r.id } : { error: 'Has llegado al máximo de productos por persona.', status: 409 };
}

export const isPayment = (v) => v === '' || Object.hasOwn(PAYMENTS, v);
/** Cuentas que pueden organizar: el equipo y los socios. */
export const organizers = async (db) => (await db.prepare("SELECT id, name FROM auth_users u WHERE status = 'active' AND (role <> 'user' OR EXISTS (SELECT 1 FROM ref_honors h WHERE h.uid = u.id AND h.kind IN ('socio', 'honor'))) ORDER BY name COLLATE NOCASE").all()).results;

const stored = async (db, k) => { const r = await db.prepare('SELECT body FROM companions_admin WHERE key = ?').bind(k).first().catch(() => null); return r?.body ? JSON.parse(r.body) : {}; };
/** { id de compañero: foto }. Solo quien tiene ficha pública, igual que en /companeros/. */
export async function avatars(db) {
  const [data, dec, rows] = await Promise.all([stored(db, 'data'), stored(db, 'decisions'), db.prepare("SELECT key, body FROM companions_admin WHERE key LIKE 'photo:%'").all().catch(() => ({ results: [] }))]);
  const picked = Object.fromEntries(rows.results.map((x) => [x.key.slice(6), JSON.parse(x.body)])), out = {};
  const all = Object.fromEntries((data.companions || []).map((c) => [c.id, { avatar: c.avatar ? { url: c.avatar } : null, ...picked[c.id] }]));
  for (const [id, p] of Object.entries(publicPhotoSelections(all, data.companions, dec.comp))) if (p.avatar?.url) out[id] = p.avatar.url;
  return out;
}

/** Compañeros para el desplegable del panel: nombre actual, sin los fusionados ni los quitados. */
export async function companionNames(db) {
  const [data, dec] = await Promise.all([stored(db, 'data'), stored(db, 'decisions')]), all = new Map();
  for (const c of data.companions || []) all.set(c.id, c);
  for (const [id, c] of Object.entries(dec.comp || {})) all.set(id, { ...(all.get(id) || { id }), ...c });
  return [...all.values()].filter((c) => c.id && c.name && !c.mergeInto && !c.deleted).map((c) => ({ id: c.id, name: c.name, variants: c.variants || [], public: c.publish === true })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
