/**
 * Compras conjuntas (_lib/compras.js).
 *
 * Con el enlace de la compra. Quien ya ha dicho quién es manda su clave en la cabecera x-buy-key:
 *   GET    /api/compras/p/<enlace>               presentación; con clave, también los pedidos
 *   POST   /api/compras/p/<enlace>/entrar        { member } → { key } elige su nombre, si está libre
 *   POST   /api/compras/p/<enlace>/acceso        { name } → { key } no está en la lista: pide acceso
 *   POST   /api/compras/p/<enlace>/salir         deja libre su nombre, si aún no ha pedido nada
 *   PUT    /api/compras/p/<enlace>/yo            { hidden, donate }
 *   POST   /api/compras/p/<enlace>/pedido        { qty, what, variant?, price?, url?, note? } price en euros, por unidad
 *   PUT    /api/compras/p/<enlace>/pedido/<id>   lo mismo · DELETE lo quita
 *   GET    /api/compras/p/<enlace>/producto?url=  qué producto de la tienda es un enlace (también …/compra/<id>/producto)
 * Gestión. Con /admin/ (zona «compras»), todas las compras. Con /mias/, las que organiza la cuenta que ha entrado:
 *   GET    …                       → { can, me, suppliers, buys, companions?, organizers? }
 *   POST   …/compra                crea; desde /mias/ queda propuesta hasta que se valida { …, newSupplier? }
 *   GET y PUT …/compra/<id>        PUT con resend: true vuelve a proponer una compra no aprobada
 *   POST   …/compra/<id>/gente     { people: [{ id?, name }] }
 *   POST   …/compra/<id>/enlace    cambia el enlace: el anterior deja de funcionar
 *   POST   …/persona/<id>          { action: approve | reject | release | remove | restore | purge | pay | deliver | ficha | join | undo, method?, on?, companion?, with? }
 *                                  ficha: es ese compañero; si ya estaba en la compra, se juntan las dos filas. join: es la persona «with» de la misma compra
 *                                  undo: deshace su última unión · remove: con pedidos o pago, archiva (restore la recupera, purge la borra)
 *                                  wa: se ha abierto WhatsApp para escribirle
 *   POST   …/compra/<id>/avisar    { ids } aviso por la guía a quien le falta algo → { sent, recent, off }
 *   POST   …/compra/<id>/auto      { on } que avise sola
 *   POST   …/pedido                { member, … } · PUT y DELETE …/pedido/<id>
 * Vista previa, para quien gestiona la compra, aunque sea un borrador:
 *   GET    /api/compras/vista/<id>  → { before, inside } lo que ve un invitado antes y después de decir quién es
 * Solo /admin/:
 *   POST   …/proveedor · PUT …/proveedor/<id>
 *   POST   …/compra/<id>/asociacion  un producto para la asociación; solo /admin/ lo añade, lo cambia o lo quita
 *   POST   …/compra/<id>/validar   { ok, note? } aprueba o no una compra propuesta
 */
import { sameName } from '../../../public/js/nombres-ficha.js';
import { canRole, deny, random, sha, whoami } from '../../_lib/auth.js';
import { noteChange, tellOrganizer, tellPaid, tellStatus } from '../../_lib/compras-avisos.js';
import { contacts, noteNudge, nudge, nudgesOf } from '../../_lib/compras-falta.js';
import { readProduct } from '../../_lib/compras-tienda.js';
import { LIMITS, avatars, clean, companionNames, clubMember, ensureBuys, fichaToAsk, forgetKeys, guestView, isOpen, isPayment, itemsWithRef, joinFicha, joinMember, joinsOf, likeNames, memberByKey, memberOfAccount, normalizeBuy, normalizeSupplier, organizers, purgeMember, removeMember, restoreMember, saveItem, undoJoin, webUrl } from '../../_lib/compras.js';
import { CLUB } from '../../../public/js/compra-textos.js';
import { isMember } from '../../_lib/references.js';
import { notifyAdmins } from '../../_lib/push.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ error }, status);
const ID = /^\d{1,9}$/;
const shopOf = async (db, buy) => (await db.prepare('SELECT web FROM buy_suppliers WHERE id = ?').bind(buy.supplier).first())?.web || '';
/** ?url= → { product } con sus variantes, o { product: null } si no se reconoce. Solo mira la tienda del proveedor. */
async function product(request, db, buy) {
  return json({ product: await readProduct(String(new URL(request.url).searchParams.get('url') || '').slice(0, 500), await shopOf(db, buy)) || null });
}
const ONLY_ADMIN = 'Los productos para la asociación solo los cambia quien administra la guía.';
const HELD = ['proposed', 'rejected'];
const done = (r, status = 200) => (r.error ? fail(r.error, r.status) : json({ ok: true, id: r.id }, status));

async function guest(request, env, db, [token, what, id], body) {
  const m = request.method;
  const buy = /^[\w-]{20,64}$/.test(token || '') && await db.prepare('SELECT * FROM buys WHERE token = ?').bind(token).first();
  if (!buy) return fail('Este enlace no funciona. Pide el nuevo a quien organiza la compra.', 404);
  if (buy.status === 'draft' || HELD.includes(buy.status)) return fail('Esta compra todavía no está abierta. Vuelve a probar cuando te avisen.', 403);
  const key = request.headers.get('x-buy-key') || '';
  let me = /^[\w-]{43}$/.test(key) ? await memberByKey(db, buy.id, await sha(key)) : null;
  const who = await whoami(request, env); // quien participa u organiza puede tener también su sesión abierta
  // La primera cuenta con la que se abre la compra queda unida a ese nombre, para avisarle.
  if (me && !me.uid && who?.id) { await db.prepare("UPDATE buy_members SET uid = ? WHERE id = ? AND COALESCE(uid, '') = ''").bind(who.id, me.id).run(); me.uid = who.id; }
  if (who?.id) me = await memberOfAccount(db, buy, who.id, me);
  /** Lo que cambia en su pedido quien organiza no hace falta contárselo. */
  const changed = async (r, act) => { if (!r.error && who?.id !== buy.organizer) await noteChange(db, buy, me, act); return r; };
  if (m === 'GET' && !what) {
    return json(await guestView(db, buy, me, !who ? '' : canRole(who.role, 'compras') ? 'admin' : who.id && who.id === buy.organizer ? 'mias' : ''));
  }

  if (m === 'POST' && (what === 'entrar' || what === 'acceso')) {
    if (me) return fail('Ya has dicho quién eres. Recarga la página.', 409);
    if (!isOpen(buy)) return fail('Esta compra ya está cerrada.', 409);
    const fresh = random(), hash = await sha(fresh);
    if (what === 'entrar') {
      // La condición va en el UPDATE: si dos personas eligen el mismo nombre a la vez, solo entra una.
      const r = await db.prepare("UPDATE buy_members SET keyhash = ?, status = 'joined' WHERE id = ? AND buy = ? AND keyhash IS NULL AND COALESCE(uid, '') = '' AND status IN ('invited', 'joined') AND companion IS NOT ?").bind(hash, Number(body.member) || 0, buy.id, CLUB).run();
      return r.meta.changes ? json({ key: fresh }) : fail('Ese nombre ya lo ha elegido otra persona. Si eres tú, avisa a quien organiza la compra para que lo libere.', 409);
    }
    const name = clean(body.name, 60);
    if (name.length < 2) return fail('Escribe tu nombre.');
    // Se parece a alguien de la lista: se pregunta antes de crear otra fila. other: ya ha dicho que no es ninguno.
    const like = body.other === true ? [] : await likeNames(db, buy, name);
    if (like.length) return json({ error: `¿Eres ${like.map((x) => `«${x.name}»`).join(' o ')}? Si es así, elige ese nombre aquí arriba.`, like }, 409);
    const r = await db.prepare("INSERT INTO buy_members (buy, name, status, keyhash, created, uid, companion) SELECT ?1, ?2, 'pending', ?3, ?4, ?7, ?8 WHERE (SELECT COUNT(*) FROM buy_members WHERE buy = ?1 AND status = 'pending') < ?5 AND (SELECT COUNT(*) FROM buy_members WHERE buy = ?1) < ?6 RETURNING id").bind(buy.id, name, hash, new Date().toISOString(), LIMITS.pending, LIMITS.people, who?.id || null, who?.id ? await fichaToAsk(db, buy, who.id) : null).first();
    if (!r) return fail('Hay demasiadas peticiones pendientes. Avisa a quien organiza la compra.', 429);
    await tellOrganizer(db, buy, `🛒 ${name} pide acceso`, buy.title, true);
    return json({ key: fresh }, 201);
  }

  if (me?.status !== 'joined') return fail('Primero di quién eres.', 401);
  if (what === 'producto' && m === 'GET') return product(request, db, buy);
  if (what === 'yo' && m === 'PUT') {
    await db.prepare('UPDATE buy_members SET hidden = ?, donate = ? WHERE id = ?').bind(body.hidden ? 1 : 0, body.donate ? 1 : 0, me.id).run();
    return json({ ok: true });
  }
  if (what === 'salir' && m === 'POST') {
    const r = await db.prepare("UPDATE buy_members SET keyhash = NULL, uid = NULL, status = 'invited', hidden = 0, donate = 0 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM buy_items WHERE member = ?1)").bind(me.id).run();
    if (r.meta.changes) await db.prepare(forgetKeys).bind(me.id).run();
    return r.meta.changes ? json({ ok: true }) : fail('Antes tienes que quitar los productos que hay a este nombre.', 409);
  }
  if (what === 'pedido') {
    if (!isOpen(buy)) return fail('Esta compra ya está cerrada: no se puede cambiar el pedido.', 409);
    if (m === 'POST' && !id) return done(await changed(await saveItem(db, buy, me.id, body), 'add'), 201);
    if (m === 'PUT' && ID.test(id || '')) return done(await changed(await saveItem(db, buy, me.id, body, Number(id)), 'edit'));
    if (m === 'DELETE' && ID.test(id || '')) {
      const r = await db.prepare('DELETE FROM buy_items WHERE id = ? AND buy = ? AND member = ?').bind(Number(id), buy.id, me.id).run();
      if (r.meta.changes) await changed({}, 'del');
      return r.meta.changes ? json({ ok: true }) : fail('Este pedido ya no existe.', 404);
    }
  }
  return fail('no encontrado', 404);
}

/** who: la cuenta que ha entrado. all: gestiona todas las compras; si no, solo las que organiza. */
async function manage(request, env, db, who, all, [kind, id, sub], body) {
  const m = request.method, t = new Date().toISOString(), n = ID.test(id || '') ? Number(id) : null;
  const mine = (buy) => all || (!!buy && buy.organizer === who.id);
  if (m === 'GET' && !kind) {
    const [s, b, people, names] = await Promise.all([
      db.prepare(all ? 'SELECT * FROM buy_suppliers ORDER BY active DESC, name COLLATE NOCASE' : 'SELECT id, name, contact, country, web, email, lang, active FROM buy_suppliers WHERE active = 1 OR id IN (SELECT supplier FROM buys WHERE organizer = ?) ORDER BY name COLLATE NOCASE').bind(...(all ? [] : [who.id])).all(),
      db.prepare(`SELECT b.*, s.name AS supplier_name, u.name AS organizer_name, (SELECT COUNT(*) FROM buy_members WHERE buy = b.id AND status = 'pending') AS pending, (SELECT COUNT(DISTINCT member) FROM buy_items i JOIN buy_members p ON p.id = i.member WHERE i.buy = b.id AND p.status <> 'archived') AS buyers, (SELECT COALESCE(SUM(qty), 0) FROM buy_items i JOIN buy_members p ON p.id = i.member WHERE i.buy = b.id AND p.status <> 'archived') AS units FROM buys b LEFT JOIN buy_suppliers s ON s.id = b.supplier LEFT JOIN auth_users u ON u.id = b.organizer ${all ? '' : 'WHERE b.organizer = ?'} ORDER BY b.status = 'proposed' DESC, b.id DESC`).bind(...(all ? [] : [who.id])).all(),
      all ? organizers(db) : null, all ? companionNames(db) : null, // sin ser administración, la página usa solo los compañeros publicados
    ]);
    return json({ me: { id: who.id, name: who.name }, can: all || who.role !== 'user' || await isMember(db, who.id), suppliers: s.results, buys: b.results, ...(all ? { organizers: people, companions: names.map(({ variants, public: p, ...c }) => c) } : {}) });
  }
  if (kind === 'proveedor' && all) {
    const s = normalizeSupplier(body);
    if (s.error) return fail(s.error);
    const v = [s.name, s.contact, s.country, s.web, s.email, s.lang, s.phone, s.note, s.active, t];
    if (m === 'POST' && !id) return json({ id: (await db.prepare('INSERT INTO buy_suppliers (name, contact, country, web, email, lang, phone, note, active, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id').bind(...v).first()).id }, 201);
    if (m === 'PUT' && n) {
      const r = await db.prepare('UPDATE buy_suppliers SET name = ?, contact = ?, country = ?, web = ?, email = ?, lang = ?, phone = ?, note = ?, active = ?, updated = ? WHERE id = ?').bind(...v, n).run();
      return r.meta.changes ? json({ ok: true, id: n }) : fail('No encontrado', 404);
    }
  }
  if (kind === 'compra') {
    const buy = n && await db.prepare('SELECT * FROM buys WHERE id = ?').bind(n).first();
    if (id && (!buy || !mine(buy))) return fail('No encontrada', 404);
    if (m === 'GET' && buy && !sub) {
      const [people, items, faces, joins, told] = await Promise.all([
        db.prepare("SELECT id, companion, name, status, hidden, donate, paid, paid_at, delivered_at, (keyhash IS NOT NULL OR COALESCE(uid, '') <> '') AS linked, created, uid, (SELECT COUNT(*) FROM buy_items WHERE member = buy_members.id) AS things FROM buy_members WHERE buy = ? ORDER BY status = 'pending' DESC, name COLLATE NOCASE").bind(n).all(),
        shopOf(db, buy).then((web) => itemsWithRef(db, n, web)),
        avatars(db),
        joinsOf(db, n), nudgesOf(db, n),
      ]);
      const reach = await contacts(db, people.results, all ? env : null); // el teléfono, solo para quien administra
      return json({ buy: { ...buy, open: isOpen(buy) }, people: people.results.map(({ uid, ...p }) => ({ ...p, account: !!reach[p.id].uid, boss: !!buy.organizer && reach[p.id].uid === buy.organizer, told: told[p.id] || null, ...(all ? { tel: reach[p.id].tel } : {}), avatar: faces[p.companion] || '', ...(joins[p.id] ? { joined: joins[p.id] } : {}) })), items });
    }
    if ((m === 'POST' && !id) || (m === 'PUT' && buy && !sub)) {
      const fresh = !buy, propose = fresh ? !all : body.resend === true && buy.status === 'rejected';
      if (fresh && !all) {
        if (who.role === 'user' && !await isMember(db, who.id)) return fail('Solo los socios de Packrafting.cat pueden proponer compras.', 403);
        if ((await db.prepare("SELECT COUNT(*) AS n FROM buys WHERE organizer = ? AND status = 'proposed'").bind(who.id).first()).n >= 3) return fail('Ya tienes tres compras pendientes de validar. Espera a que las revisemos.', 409);
      }
      const extra = !all && fresh && body.newSupplier ? { name: clean(body.newSupplier.name, 80), web: webUrl(body.newSupplier.web) } : null;
      if (extra && !extra.name) return fail('Escribe el nombre del proveedor.');
      if (extra && extra.web === null) return fail('La web del proveedor no parece una dirección válida.');
      const x = normalizeBuy({ ...body, ...(extra ? { supplier: 0 } : {}), status: propose ? 'proposed' : buy && HELD.includes(buy.status) ? buy.status : body.status });
      if (x.error) return fail(x.error);
      if (!propose && HELD.includes(x.status) && x.status !== buy?.status) return fail('Estado no válido.');
      const old = buy?.supplier === x.supplier;
      if (!extra && !old && !await db.prepare(`SELECT 1 AS ok FROM buy_suppliers WHERE id = ?${all ? '' : ' AND active = 1'}`).bind(x.supplier).first()) return fail('Elige un proveedor.');
      let organizer = buy?.organizer ?? who.id ?? '';
      if (all && body.organizer && body.organizer !== organizer) {
        if (!(await organizers(db)).some((o) => o.id === body.organizer)) return fail('Elige quién organiza la compra.');
        organizer = body.organizer;
      }
      // El proveedor nuevo queda oculto para los demás hasta que se valida la compra.
      if (extra) x.supplier = (await db.prepare('INSERT INTO buy_suppliers (name, web, active, updated) VALUES (?, ?, 0, ?) RETURNING id').bind(extra.name, extra.web, t).first()).id;
      const v = [x.supplier, x.title, x.intro, x.shipping, x.discount, x.payinfo, x.ship_cents === undefined ? buy?.ship_cents ?? null : x.ship_cents, x.disc === undefined ? buy?.disc ?? null : x.disc, x.deadline, x.status, organizer, t];
      const saved = buy
        ? await db.prepare('UPDATE buys SET supplier = ?, title = ?, intro = ?, shipping = ?, discount = ?, payinfo = ?, ship_cents = ?, disc = ?, deadline = ?, status = ?, organizer = ?, updated = ? WHERE id = ? RETURNING id').bind(...v, n).first()
        : await db.prepare('INSERT INTO buys (supplier, title, intro, shipping, discount, payinfo, ship_cents, disc, deadline, status, organizer, updated, created, token) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id').bind(...v, t, random(18)).first();
      if (buy && buy.status !== x.status) await tellStatus(db, { ...buy, title: x.title }, x.status, who.id);
      if (propose) await notifyAdmins(db, { title: '🛒 Compra conjunta por validar', body: `${who.name}: ${x.title}`, url: `/admin/compras/#${saved.id}` }).catch(() => {});
      return json({ ok: true, id: saved.id }, buy ? 200 : 201);
    }
    if (m === 'POST' && buy && sub === 'validar' && all) {
      if (typeof body.ok !== 'boolean') return fail('Falta decir si se aprueba.');
      const r = await db.prepare("UPDATE buys SET status = ?, review = ?, updated = ? WHERE id = ? AND status = 'proposed'").bind(body.ok ? 'draft' : 'rejected', body.ok ? '' : clean(body.note, 300), t, n).run();
      if (!r.meta.changes) return fail('Esta compra ya estaba revisada.', 409);
      if (body.ok) await db.prepare('UPDATE buy_suppliers SET active = 1 WHERE id = ?').bind(buy.supplier).run();
      await tellOrganizer(db, buy, body.ok ? 'Tu compra conjunta está aprobada 🛒' : 'Tu compra conjunta no se ha aprobado', body.ok ? `${buy.title}: ya puedes abrirla y enviar el enlace.` : `${buy.title}: mira el motivo y vuelve a proponerla si quieres.`, true);
      return json({ ok: true });
    }
    if (m === 'POST' && buy && sub === 'asociacion' && all) return done(await saveItem(db, buy, await clubMember(db, n), body), 201);
    if (m === 'GET' && buy && sub === 'producto') return product(request, db, buy);
    if (m === 'POST' && buy && sub === 'enlace') {
      await db.prepare('UPDATE buys SET token = ?, updated = ? WHERE id = ?').bind(random(18), t, n).run();
      return json({ ok: true });
    }
    if (m === 'POST' && buy && sub === 'avisar') {
      if (['draft', ...HELD].includes(buy.status)) return fail('Esta compra todavía no está abierta.', 409);
      return json(await nudge(db, { ...buy, open: isOpen(buy) }, (Array.isArray(body.ids) ? body.ids : []).map(Number).slice(0, LIMITS.people)));
    }
    if (m === 'POST' && buy && sub === 'auto') {
      await db.prepare('UPDATE buys SET auto = ? WHERE id = ?').bind(body.on === true ? 1 : 0, n).run();
      return json({ ok: true });
    }
    if (m === 'POST' && buy && sub === 'gente') {
      const list = (Array.isArray(body.people) ? body.people : []).slice(0, LIMITS.people).map((p) => ({ id: clean(p?.id, 80) || null, name: clean(p?.name, 60) })).filter((p) => p.name.length > 1 && p.id !== CLUB);
      if (!list.length) return fail('Elige al menos a una persona.');
      if ((await db.prepare('SELECT COUNT(*) AS n FROM buy_members WHERE buy = ?').bind(n).first()).n + list.length > LIMITS.people) return fail(`El máximo es de ${LIMITS.people} personas por compra.`, 409);
      // Quien ya había entrado con ese mismo nombre, sin ficha, no se repite: se une a la suya.
      const loose = (await db.prepare("SELECT id, name FROM buy_members WHERE buy = ? AND companion IS NULL AND status <> 'archived'").bind(n).all()).results;
      for (const p of list.filter((x) => x.id)) { const same = loose.filter((x) => sameName(x.name, p.name)); if (same.length === 1) await joinFicha(db, same[0].id, p, { auto: true }); }
      await db.batch(list.map((p) => db.prepare("INSERT OR IGNORE INTO buy_members (buy, companion, name, status, created) VALUES (?, ?, ?, 'invited', ?)").bind(n, p.id, p.name, t)));
      return json({ ok: true });
    }
  }
  if (kind === 'persona' && m === 'POST' && n) {
    const person = await db.prepare('SELECT b.organizer, p.companion, p.buy FROM buy_members p JOIN buys b ON b.id = p.buy WHERE p.id = ?').bind(n).first();
    if (!person || !mine(person)) return fail('No encontrada', 404);
    if (person.companion === CLUB && !all && !['pay', 'deliver'].includes(body.action)) return fail(ONLY_ADMIN, 403);
    if (body.action === 'pay') {
      if (!isPayment(body.method)) return fail('Forma de pago no válida.');
      await db.prepare("UPDATE buy_members SET paid = ?, paid_at = CASE WHEN ? = '' THEN NULL ELSE COALESCE(paid_at, ?) END WHERE id = ?").bind(body.method, body.method, t, n).run();
      if (body.method) await tellPaid(db, n, who.id);
      return json({ ok: true });
    }
    if (body.action === 'deliver') {
      await db.prepare('UPDATE buy_members SET delivered_at = ? WHERE id = ?').bind(body.on ? t : null, n).run();
      return json({ ok: true });
    }
    if (body.action === 'ficha') {
      const f = (await companionNames(db)).find((c) => c.id === body.companion && (all || c.public));
      if (!f || person.companion === CLUB) return fail('Elige una ficha de compañero.');
      return done(await joinFicha(db, n, f));
    }
    if (body.action === 'wa') { await noteNudge(db, person.buy, n, 'wa', ''); return json({ ok: true }); }
    if (body.action === 'join') return done(await joinMember(db, n, Number(body.with) || 0));
    if (body.action === 'undo') return done(await undoJoin(db, n));
    if (['remove', 'purge'].includes(body.action)) {
      if (person.companion === CLUB) return fail('La asociación no se puede quitar: quita sus productos.');
      return json(await (body.action === 'remove' ? removeMember : purgeMember)(db, n));
    }
    const run = {
      approve: ["UPDATE buy_members SET status = 'joined' WHERE id = ? AND status IN ('pending', 'rejected')"],
      reject: ["UPDATE buy_members SET status = 'rejected' WHERE id = ? AND status = 'pending'"],
      release: ["UPDATE buy_members SET keyhash = NULL, uid = NULL, status = 'invited' WHERE id = ? AND status = 'joined'", forgetKeys],
      restore: [restoreMember],
    };
    if (!Object.hasOwn(run, body.action)) return fail('Acción no válida.');
    await db.batch(run[body.action].map((q) => db.prepare(q).bind(n)));
    return json({ ok: true });
  }
  if (kind === 'pedido') {
    // Quien gestiona puede apuntar y corregir pedidos también con la compra cerrada.
    const old = n && await db.prepare('SELECT i.buy, i.member, b.organizer, p.companion FROM buy_items i JOIN buys b ON b.id = i.buy LEFT JOIN buy_members p ON p.id = i.member WHERE i.id = ?').bind(n).first();
    const target = id ? old : await db.prepare("SELECT p.id AS member, p.buy, b.organizer, p.companion FROM buy_members p JOIN buys b ON b.id = p.buy WHERE p.id = ? AND p.status IN ('invited', 'joined')").bind(Number(body.member) || 0).first();
    if (!target || !mine(target)) return fail(id ? 'Este pedido ya no existe.' : 'Elige de quién es el pedido.', 404);
    if (target.companion === CLUB && !all) return fail(ONLY_ADMIN, 403);
    if (m === 'DELETE' && old) { await db.prepare('DELETE FROM buy_items WHERE id = ?').bind(n).run(); return json({ ok: true }); }
    if ((m === 'POST' && !id) || (m === 'PUT' && old)) return done(await saveItem(db, { id: target.buy }, target.member, body, n), old ? 200 : 201);
  }
  return fail('no encontrado', 404);
}

export async function onRequest({ request, env, params }) {
  const db = env.DB, [area = '', ...rest] = params.path || [];
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  try {
    if (area === 'admin') { const no = await deny(request, env, 'compras'); if (no) return no; }
    await ensureBuys(db);
    let body = ['POST', 'PUT'].includes(request.method) ? await request.json().catch(() => null) : null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    if (area === 'admin') return await manage(request, env, db, await whoami(request, env), true, rest, body);
    if (area === 'vista' && request.method === 'GET' && ID.test(rest[0] || '')) {
      const who = await whoami(request, env), buy = await db.prepare('SELECT * FROM buys WHERE id = ?').bind(Number(rest[0])).first();
      if (!who) return fail('Entra en tu cuenta para ver la vista previa.', 401);
      if (!buy || !(canRole(who.role, 'compras') || (who.id && buy.organizer === who.id))) return fail('No encontrada', 404);
      const shown = { ...buy, status: ['draft', ...HELD].includes(buy.status) ? 'open' : buy.status };
      return json({ before: await guestView(db, shown, null), inside: await guestView(db, shown, { id: 0, name: 'Tu nombre', status: 'joined', paid: '', delivered_at: null }) });
    }
    if (area === 'mias') {
      const who = await whoami(request, env);
      return who?.id ? await manage(request, env, db, who, false, rest, body) : fail('Entra en tu cuenta.', 401);
    }
    if (area === 'p') return await guest(request, env, db, rest, body);
    return fail('no encontrado', 404);
  } catch (e) { console.error('compras:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
