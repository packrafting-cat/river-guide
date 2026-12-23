/**
 * Compras conjuntas (_lib/compras.js).
 *
 * Con el enlace de la compra. Quien ya ha dicho quién es manda su clave en la cabecera x-buy-key:
 *   GET    /api/compras/p/<enlace>               presentación; con clave, también los pedidos
 *   POST   /api/compras/p/<enlace>/entrar        { member } → { key } elige su nombre, si está libre
 *   POST   /api/compras/p/<enlace>/acceso        { name } → { key } no está en la lista: pide acceso
 *   POST   /api/compras/p/<enlace>/salir         deja libre su nombre, si aún no ha pedido nada
 *   PUT    /api/compras/p/<enlace>/yo            { hidden, donate }
 *   POST   /api/compras/p/<enlace>/pedido        { qty, what, variant?, url?, note? }
 *   PUT    /api/compras/p/<enlace>/pedido/<id>   lo mismo · DELETE lo quita
 * Administración (zona «compras»):
 *   GET    /api/compras/admin                    → { suppliers, buys, companions }
 *   POST   /api/compras/admin/proveedor · PUT …/proveedor/<id>
 *   POST   /api/compras/admin/compra    · GET y PUT …/compra/<id>
 *   POST   /api/compras/admin/compra/<id>/gente  { people: [{ id?, name }] }
 *   POST   /api/compras/admin/compra/<id>/enlace cambia el enlace: el anterior deja de funcionar
 *   POST   /api/compras/admin/persona/<id>       { action: approve | reject | release | remove }
 *   POST   /api/compras/admin/pedido             { member, … } · PUT y DELETE …/pedido/<id>
 */
import { deny, random, sha } from '../../_lib/auth.js';
import { LIMITS, clean, companionNames, ensureBuys, guestView, isOpen, normalizeBuy, normalizeSupplier, saveItem } from '../../_lib/compras.js';
import { notifyAdmins } from '../../_lib/push.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ error }, status);
const ID = /^\d{1,9}$/;
const done = (r, status = 200) => (r.error ? fail(r.error, r.status) : json({ ok: true, id: r.id }, status));

async function guest(request, db, [token, what, id], body) {
  const m = request.method;
  const buy = /^[\w-]{20,64}$/.test(token || '') && await db.prepare('SELECT * FROM buys WHERE token = ?').bind(token).first();
  if (!buy) return fail('Este enlace no funciona. Pide el nuevo a quien organiza la compra.', 404);
  if (buy.status === 'draft') return fail('Esta compra todavía no está abierta. Vuelve a probar cuando te avisen.', 403);
  const key = request.headers.get('x-buy-key') || '';
  const me = /^[\w-]{43}$/.test(key) ? await db.prepare('SELECT * FROM buy_members WHERE buy = ? AND keyhash = ?').bind(buy.id, await sha(key)).first() : null;
  if (m === 'GET' && !what) return json(await guestView(db, buy, me));

  if (m === 'POST' && (what === 'entrar' || what === 'acceso')) {
    if (me) return fail('Ya has dicho quién eres. Recarga la página.', 409);
    if (!isOpen(buy)) return fail('Esta compra ya está cerrada.', 409);
    const fresh = random(), hash = await sha(fresh);
    if (what === 'entrar') {
      // La condición va en el UPDATE: si dos personas eligen el mismo nombre a la vez, solo entra una.
      const r = await db.prepare("UPDATE buy_members SET keyhash = ?, status = 'joined' WHERE id = ? AND buy = ? AND keyhash IS NULL AND status IN ('invited', 'joined')").bind(hash, Number(body.member) || 0, buy.id).run();
      return r.meta.changes ? json({ key: fresh }) : fail('Ese nombre ya lo ha elegido otra persona. Si eres tú, avisa a quien organiza la compra para que lo libere.', 409);
    }
    const name = clean(body.name, 60);
    if (name.length < 2) return fail('Escribe tu nombre.');
    const r = await db.prepare("INSERT INTO buy_members (buy, name, status, keyhash, created) SELECT ?1, ?2, 'pending', ?3, ?4 WHERE (SELECT COUNT(*) FROM buy_members WHERE buy = ?1 AND status = 'pending') < ?5 AND (SELECT COUNT(*) FROM buy_members WHERE buy = ?1) < ?6 RETURNING id").bind(buy.id, name, hash, new Date().toISOString(), LIMITS.pending, LIMITS.people).first();
    if (!r) return fail('Hay demasiadas peticiones pendientes. Avisa a quien organiza la compra.', 429);
    await notifyAdmins(db, { title: `🛒 ${name} pide acceso`, body: buy.title, url: `/admin/compras/#${buy.id}` }).catch(() => {});
    return json({ key: fresh }, 201);
  }

  if (me?.status !== 'joined') return fail('Primero di quién eres.', 401);
  if (what === 'yo' && m === 'PUT') {
    await db.prepare('UPDATE buy_members SET hidden = ?, donate = ? WHERE id = ?').bind(body.hidden ? 1 : 0, body.donate ? 1 : 0, me.id).run();
    return json({ ok: true });
  }
  if (what === 'salir' && m === 'POST') {
    const r = await db.prepare("UPDATE buy_members SET keyhash = NULL, status = 'invited', hidden = 0, donate = 0 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM buy_items WHERE member = ?1)").bind(me.id).run();
    return r.meta.changes ? json({ ok: true }) : fail('Antes tienes que quitar los productos que hay a este nombre.', 409);
  }
  if (what === 'pedido') {
    if (!isOpen(buy)) return fail('Esta compra ya está cerrada: no se puede cambiar el pedido.', 409);
    if (m === 'POST' && !id) return done(await saveItem(db, buy, me.id, body), 201);
    if (m === 'PUT' && ID.test(id || '')) return done(await saveItem(db, buy, me.id, body, Number(id)));
    if (m === 'DELETE' && ID.test(id || '')) {
      const r = await db.prepare('DELETE FROM buy_items WHERE id = ? AND buy = ? AND member = ?').bind(Number(id), buy.id, me.id).run();
      return r.meta.changes ? json({ ok: true }) : fail('Este pedido ya no existe.', 404);
    }
  }
  return fail('no encontrado', 404);
}

async function admin(request, db, [kind, id, sub], body) {
  const m = request.method, t = new Date().toISOString(), n = ID.test(id || '') ? Number(id) : null;
  if (m === 'GET' && !kind) {
    const [s, b, companions] = await Promise.all([
      db.prepare('SELECT * FROM buy_suppliers ORDER BY active DESC, name COLLATE NOCASE').all(),
      db.prepare("SELECT b.*, s.name AS supplier_name, (SELECT COUNT(*) FROM buy_members WHERE buy = b.id AND status = 'pending') AS pending, (SELECT COUNT(DISTINCT member) FROM buy_items WHERE buy = b.id) AS buyers, (SELECT COALESCE(SUM(qty), 0) FROM buy_items WHERE buy = b.id) AS units FROM buys b LEFT JOIN buy_suppliers s ON s.id = b.supplier ORDER BY b.id DESC").all(),
      companionNames(db),
    ]);
    return json({ suppliers: s.results, buys: b.results, companions });
  }
  if (kind === 'proveedor') {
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
    if (id && !buy) return fail('No encontrada', 404);
    if (m === 'GET' && buy && !sub) {
      const [people, items] = await Promise.all([
        db.prepare("SELECT id, companion, name, status, hidden, donate, keyhash IS NOT NULL AS linked, created FROM buy_members WHERE buy = ? ORDER BY status = 'pending' DESC, name COLLATE NOCASE").bind(n).all(),
        db.prepare('SELECT * FROM buy_items WHERE buy = ? ORDER BY id').bind(n).all(),
      ]);
      return json({ buy: { ...buy, open: isOpen(buy) }, people: people.results, items: items.results });
    }
    if ((m === 'POST' && !id) || (m === 'PUT' && buy && !sub)) {
      const x = normalizeBuy(body);
      if (x.error) return fail(x.error);
      if (!await db.prepare('SELECT 1 AS ok FROM buy_suppliers WHERE id = ?').bind(x.supplier).first()) return fail('Elige un proveedor.');
      const v = [x.supplier, x.title, x.intro, x.shipping, x.discount, x.deadline, x.status, t];
      if (buy) await db.prepare('UPDATE buys SET supplier = ?, title = ?, intro = ?, shipping = ?, discount = ?, deadline = ?, status = ?, updated = ? WHERE id = ?').bind(...v, n).run();
      return buy ? json({ ok: true, id: n }) : json({ id: (await db.prepare('INSERT INTO buys (supplier, title, intro, shipping, discount, deadline, status, updated, created, token) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id').bind(...v, t, random(18)).first()).id }, 201);
    }
    if (m === 'POST' && buy && sub === 'enlace') {
      await db.prepare('UPDATE buys SET token = ?, updated = ? WHERE id = ?').bind(random(18), t, n).run();
      return json({ ok: true });
    }
    if (m === 'POST' && buy && sub === 'gente') {
      const list = (Array.isArray(body.people) ? body.people : []).slice(0, LIMITS.people).map((p) => ({ id: clean(p?.id, 80) || null, name: clean(p?.name, 60) })).filter((p) => p.name.length > 1);
      if (!list.length) return fail('Elige al menos a una persona.');
      if ((await db.prepare('SELECT COUNT(*) AS n FROM buy_members WHERE buy = ?').bind(n).first()).n + list.length > LIMITS.people) return fail(`El máximo es de ${LIMITS.people} personas por compra.`, 409);
      await db.batch(list.map((p) => db.prepare("INSERT OR IGNORE INTO buy_members (buy, companion, name, status, created) VALUES (?, ?, ?, 'invited', ?)").bind(n, p.id, p.name, t)));
      return json({ ok: true });
    }
  }
  if (kind === 'persona' && m === 'POST' && n) {
    const run = {
      approve: ["UPDATE buy_members SET status = 'joined' WHERE id = ? AND status IN ('pending', 'rejected')"],
      reject: ["UPDATE buy_members SET status = 'rejected' WHERE id = ? AND status = 'pending'"],
      release: ["UPDATE buy_members SET keyhash = NULL, status = 'invited' WHERE id = ? AND status = 'joined'"],
      remove: ['DELETE FROM buy_items WHERE member = ?', 'DELETE FROM buy_members WHERE id = ?'],
    };
    if (!Object.hasOwn(run, body.action)) return fail('Acción no válida.');
    await db.batch(run[body.action].map((q) => db.prepare(q).bind(n)));
    return json({ ok: true });
  }
  if (kind === 'pedido') {
    // La administración puede apuntar y corregir pedidos también con la compra cerrada.
    if (m === 'DELETE' && n) return json({ ok: !!(await db.prepare('DELETE FROM buy_items WHERE id = ?').bind(n).run()).meta.changes });
    const old = n && await db.prepare('SELECT buy, member FROM buy_items WHERE id = ?').bind(n).first();
    const who = old || await db.prepare("SELECT id AS member, buy FROM buy_members WHERE id = ? AND status IN ('invited', 'joined')").bind(Number(body.member) || 0).first();
    if (!who || (id && !old)) return fail('Elige de quién es el pedido.', 404);
    if ((m === 'POST' && !id) || (m === 'PUT' && old)) return done(await saveItem(db, { id: who.buy }, who.member, body, n), old ? 200 : 201);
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
    if (area === 'admin') return await admin(request, db, rest, body);
    if (area === 'p') return await guest(request, db, rest, body);
    return fail('no encontrado', 404);
  } catch (e) { console.error('compras:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
