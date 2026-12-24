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
import { alike, fichasFor, nameWords, sameName } from '../../public/js/nombres-ficha.js';
import { CLUB, CLUB_NAME, PAYMENTS, STATUS, HIDDEN, accounts, cents, discountText, introFor, shippingText } from '../../public/js/compra-textos.js';

export const LIMITS = { people: 200, pending: 30, items: 40 };
export const UNDO_DAYS = 30;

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
    // status: invited (propuesto, nadie lo ha elegido) · joined · pending (pide acceso) · rejected
    db.prepare("CREATE TABLE IF NOT EXISTS buy_members (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, companion TEXT, name TEXT NOT NULL, status TEXT NOT NULL, keyhash TEXT, hidden INTEGER NOT NULL DEFAULT 0, donate INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL, UNIQUE (buy, companion))"),
    db.prepare("CREATE TABLE IF NOT EXISTS buy_items (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, member INTEGER NOT NULL, qty INTEGER NOT NULL, what TEXT NOT NULL, variant TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, updated TEXT NOT NULL)"),
    db.prepare('CREATE INDEX IF NOT EXISTS buy_items_buy ON buy_items(buy)'),
    // Avisos (compras-avisos.js): cambios en los pedidos por contar, y lo ya avisado o cuándo se entró en un estado.
    db.prepare('CREATE TABLE IF NOT EXISTS buy_news (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, name TEXT NOT NULL, act TEXT NOT NULL, at TEXT NOT NULL)'),
    // Cómo estaban las filas antes de unirlas, para poder deshacerlo durante UNDO_DAYS.
    db.prepare('CREATE TABLE IF NOT EXISTS buy_joins (id INTEGER PRIMARY KEY AUTOINCREMENT, buy INTEGER NOT NULL, member INTEGER NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS buy_notices (buy INTEGER NOT NULL, what TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (buy, what))'),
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
  const { results } = await db.prepare('SELECT id, member, qty, what, variant, url, note, price FROM buy_items WHERE buy = ? ORDER BY (SELECT MIN(f.id) FROM buy_items f WHERE f.buy = buy_items.buy AND f.member = buy_items.member), id').bind(buy.id).all();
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
  const { results } = await db.prepare('SELECT * FROM buy_items WHERE buy = ? ORDER BY id').bind(buy).all();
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

/**
 * Une una persona de la compra a su ficha de compañero. Si la ficha ya estaba en la compra, junta las dos filas: pedidos, pago,
 * entrega y con qué entró (se puede deshacer: splitFicha); quien estaba pidiendo acceso entra, porque ya estaba invitado. No junta nada si se perdería información. → { ok, id } o { error, status }
 */
export async function joinFicha(db, id, ficha) {
  const no = (error, status = 409) => ({ error, status });
  const from = await db.prepare('SELECT * FROM buy_members WHERE id = ?').bind(id).first();
  if (!from) return no('Esa persona ya no está en la compra.', 404);
  if (from.companion) return from.companion === ficha.id ? { ok: true, id } : no('Esta persona ya está unida a otra ficha.');
  const to = await db.prepare('SELECT * FROM buy_members WHERE buy = ? AND companion = ?').bind(from.buy, ficha.id).first();
  if (!to) {
    const r = await db.prepare('UPDATE OR IGNORE buy_members SET companion = ?, name = ? WHERE id = ? AND companion IS NULL').bind(ficha.id, ficha.name, id).run();
    if (!r.meta.changes) return no('Alguien lo ha cambiado a la vez. Recarga la página.');
    await keep(db, from.buy, id, { from }).run();
    return { ok: true, id };
  }
  if (from.uid && to.uid && from.uid !== to.uid) return no(`«${from.name}» y «${to.name}» han entrado con cuentas distintas: comprueba antes quién es cada una.`);
  const has = async (x) => !!await db.prepare('SELECT 1 AS x FROM buy_items WHERE member = ? LIMIT 1').bind(x.id).first();
  const real = []; for (const x of [to, from]) if (x.paid || await has(x)) real.push(x); // solo cuenta el pago de quien ha pedido o pagado
  if (new Set(real.map((x) => x.paid || '')).size > 1) return no('Las dos filas tienen pagos distintos. Déjalas igual y vuelve a unirlas.');
  const given = real.length && real.every((x) => x.delivered_at) ? real.map((x) => x.delivered_at).sort().at(-1) : null;
  const items = (await db.prepare('SELECT id FROM buy_items WHERE member IN (?, ?)').bind(id, to.id).all()).results.map((x) => x.id), hers = (await db.prepare('SELECT id FROM buy_items WHERE member = ?').bind(id).all()).results.map((x) => x.id);
  const after = { keyhash: from.keyhash || to.keyhash || null, uid: from.uid || to.uid || null, paid: real[0]?.paid || '', delivered_at: given };
  await db.batch([
    db.prepare('DELETE FROM buy_joins WHERE at < ?').bind(new Date(Date.now() - UNDO_DAYS * 864e5).toISOString()),
    keep(db, from.buy, to.id, { from, to, items, hers, after }),
    db.prepare('UPDATE buy_items SET member = ? WHERE member = ?').bind(to.id, id),
    db.prepare('DELETE FROM buy_members WHERE id = ?').bind(id),
    db.prepare('UPDATE buy_members SET status = ?, keyhash = ?, uid = ?, hidden = ?, donate = ?, paid = ?, paid_at = ?, delivered_at = ? WHERE id = ?')
      .bind(from.status === 'joined' || to.status === 'joined' || from.keyhash || from.uid ? 'joined' : to.status, after.keyhash, after.uid, from.hidden || to.hidden ? 1 : 0, from.donate || to.donate ? 1 : 0,
        after.paid, real.map((x) => x.paid_at).filter(Boolean).sort()[0] || null, given, to.id),
  ]);
  return { ok: true, id: to.id };
}

const keep = (db, buy, member, body) => db.prepare('INSERT INTO buy_joins (buy, member, body, at) VALUES (?, ?, ?, ?)').bind(buy, member, JSON.stringify(body), new Date().toISOString());
const COLS = ['id', 'buy', 'companion', 'name', 'status', 'keyhash', 'hidden', 'donate', 'created', 'paid', 'paid_at', 'delivered_at', 'uid'];
/** Deshace la última unión de una persona: vuelven las dos filas, cada una con sus pedidos. → { ok } o { error, status } */
export async function splitFicha(db, id) {
  const no = (error, status = 409) => ({ error, status });
  const j = await db.prepare('SELECT id, body FROM buy_joins WHERE member = ? AND at >= ? ORDER BY id DESC LIMIT 1').bind(id, new Date(Date.now() - UNDO_DAYS * 864e5).toISOString()).first();
  const cur = j && await db.prepare('SELECT * FROM buy_members WHERE id = ?').bind(id).first();
  if (!cur) return no('Esta unión ya no se puede deshacer.', 404);
  const { from, to, items, hers, after } = JSON.parse(j.body), gone = db.prepare('DELETE FROM buy_joins WHERE id = ?').bind(j.id);
  if (!to) { await db.batch([db.prepare('UPDATE buy_members SET companion = NULL, name = ? WHERE id = ?').bind(from.name, id), gone]); return { ok: true }; }
  // Lo que se cobró o se entregó después es de las dos: no se puede repartir solo.
  if ((cur.paid || '') !== after.paid || !!cur.delivered_at !== !!after.delivered_at) return no('El pago o la entrega han cambiado desde que se unieron. Déjalos como estaban y vuelve a probar.');
  // Quien entró después con su cuenta es quien tenía la clave. Si se liberó el nombre, no se devuelve ninguna.
  const freed = after.keyhash && !cur.keyhash, back = { ...from, keyhash: freed ? null : from.keyhash, uid: freed ? null : from.uid || (from.keyhash && cur.uid !== to.uid ? cur.uid : null) };
  // Lo pedido después se queda con quien sigue dentro: la fila que se había unido, si había entrado.
  const now = (await db.prepare('SELECT id FROM buy_items WHERE member = ?').bind(id).all()).results.map((x) => x.id), move = now.filter((x) => hers.includes(x) || (!items.includes(x) && !!(back.keyhash || back.uid)));
  await db.batch([
    db.prepare(`INSERT INTO buy_members (${COLS.join(', ')}) VALUES (${COLS.map(() => '?').join(', ')})`).bind(...COLS.map((c) => back[c] ?? (c === 'paid' ? '' : null))),
    ...move.map((x) => db.prepare('UPDATE buy_items SET member = ? WHERE id = ?').bind(from.id, x)),
    db.prepare('UPDATE buy_members SET status = ?, keyhash = ?, uid = ?, hidden = ?, donate = ?, paid = ?, paid_at = ?, delivered_at = ? WHERE id = ?')
      .bind(to.status, freed ? null : to.keyhash, freed ? null : to.uid || null, to.hidden, to.donate, to.paid || '', to.paid_at || null, to.delivered_at || null, id),
    gone,
  ]);
  return { ok: true };
}
/** ¿Se puede quitar a alguien sin perder nada? → motivo o '' */
export async function whyKeep(db, id) {
  const p = await db.prepare('SELECT paid, (SELECT COUNT(*) FROM buy_items WHERE member = buy_members.id) AS n FROM buy_members WHERE id = ?').bind(id).first();
  return p?.n ? 'No se puede quitar: tiene productos en su pedido. Quítaselos antes, uno a uno.' : p?.paid ? 'No se puede quitar: consta que ha pagado. Cambia antes su pago.' : '';
}

const nameOfFicha = async (db, id) => (await companionNames(db)).find((c) => c.id === id) || null;
/** Quién es en esta compra la cuenta que ha entrado. me: lo que dice la clave de su navegador, que va primero. → fila o null */
export async function memberOfAccount(db, buy, uid, me) {
  const read = (cond, ...v) => db.prepare(`SELECT * FROM buy_members WHERE buy = ? AND ${cond}`).bind(buy.id, ...v).first(), ficha = await fichaOf(db, uid);
  if (!me) me = await read('uid = ? ORDER BY companion IS NULL LIMIT 1', uid);
  if (me) {
    // Entró sin estar unida a nadie, y ahora se sabe quién es: se une sola, si no hay nada que decidir.
    if (ficha && !me.companion && me.uid === uid && me.status === 'joined') {
      const f = await nameOfFicha(db, ficha), r = f && await joinFicha(db, me.id, f);
      if (r?.ok) me = await read('id = ?', r.id);
    }
  } else if (ficha) {
    // Su nombre está en la lista: entra con él, aunque ya lo eligiera antes sin cuenta. Con la compra cerrada, solo si ya participaba.
    const r = await db.prepare(`UPDATE buy_members SET uid = ?1, status = 'joined' WHERE buy = ?2 AND companion = ?3 AND COALESCE(uid, '') = '' AND status IN ('invited', 'joined')${isOpen(buy) ? '' : ' AND (keyhash IS NOT NULL OR EXISTS (SELECT 1 FROM buy_items i WHERE i.member = buy_members.id))'}`).bind(uid, buy.id, ficha).run();
    if (r.meta.changes) me = await read('uid = ?', uid);
  }
  return me ? { ...me, sure: !!ficha && me.companion === ficha } : null;
}
/** Ficha con la que pide acceso una cuenta enlazada, si no está ya en la compra. */
export async function fichaToAsk(db, buy, uid) {
  const id = await fichaOf(db, uid);
  return id && !await db.prepare('SELECT 1 AS x FROM buy_members WHERE buy = ? AND companion = ?').bind(buy.id, id).first() ? id : null;
}
/** ¿El nombre de quien pide acceso ya está en la lista, sin elegir? → { is: nombre abreviado o '', maybe: [{ id, name }] parecidos, para preguntar } */
export async function alreadyListed(db, buy, name) {
  const { results } = await db.prepare("SELECT id, companion, name, status, keyhash, uid FROM buy_members WHERE buy = ? AND status IN ('invited', 'joined')").bind(buy.id).all();
  const free = results.filter((p) => !p.keyhash && !p.uid && p.companion !== CLUB), hits = nameWords(name).length > 1 ? fichasFor(name, free).concat(free.filter((p) => sameName(p.name, name))) : [];
  const short = shortNames(results), one = new Set(hits).size === 1;
  return { is: one ? short[hits[0].id] : '', maybe: one ? [] : free.filter((p) => alike(p.name, name)).slice(0, 4).map((p) => ({ id: p.id, name: short[p.id] })) };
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
  const r = await db.prepare('INSERT INTO buy_items (buy, member, qty, what, variant, url, note, price, ref, created, updated) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10 WHERE (SELECT COUNT(*) FROM buy_items WHERE buy = ?1 AND member = ?2) < ?11 RETURNING id').bind(buy.id, member, ...v, t, LIMITS.items).first();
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
