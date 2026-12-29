/**
 * Publicar en Instagram y Facebook desde el panel (/admin/redes/). La cola y el envío están en _lib/redes.js; Meta, en _lib/meta.js.
 *
 *   GET    /api/redes                → { posts, account: { page, instagram, at } | null, choose: [{ id, name, instagram }], configured, now }
 *   POST   /api/redes                → crea. { kind, nets, text, link, imgs, at, action: 'draft' | 'schedule' | 'now' } → { post }
 *   PUT    /api/redes/<id>           → lo mismo, si todavía no ha empezado a salir
 *   DELETE /api/redes/<id>           → la quita del panel. Lo publicado sigue en la red
 *   POST   /api/redes/<id>/cancelar  → de programada a borrador
 *   POST   /api/redes/<id>/reintentar → repite solo lo que no salió
 *   POST   /api/redes/<id>/aclarar   → { net, idx, out }: lo que Meta no confirmó, ¿ha salido?
 *   POST   /api/redes/enviar         → { id? } da el siguiente paso de lo que toca ahora. { pending }
 *   POST   /api/redes/imagen         → guarda un JPEG. { id } · GET /api/redes/imagen/<id>.jpg es pública: Meta la recoge de ahí
 *   POST   /api/redes/conectar       → { url } de Meta para dar permiso
 *   POST   /api/redes/vuelta         → { code, state } al volver de Meta. { account } o { choose }
 *   POST   /api/redes/elegir         → { page } si esa persona lleva varias páginas
 *   DELETE /api/redes/conexion       → olvida la cuenta
 * Todo necesita la zona «redes», menos ver una imagen.
 */
import { deny, ensureAuth, now as seconds, random, sha, whoami } from '../../_lib/auth.js';
import { configured, dialogUrl, pagesFrom, seal } from '../../_lib/meta.js';
import { stamp } from '../../_lib/mensajes.js';
import { account, ensureRedes, hasImages, list, readImage, redesTick, saveImage, sendRows, sweepRedes } from '../../_lib/redes.js';
import { safeUrl } from '../../../public/js/mensajes-modelo.js';
import { KINDS, MAX, NETS, isAt, isImg, problem } from '../../../public/admin/redes/redes-modelo.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const clean = (s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
const face = (c) => ({ page: c.page.name, instagram: c.ig?.name || '' });
/** Se puede cambiar mientras no haya empezado a salir, o si no llegó a salir nada. */
const OPEN = "status IN ('draft', 'scheduled', 'late', 'error') AND NOT EXISTS (SELECT 1 FROM redes_envios e WHERE e.pid = redes_posts.id AND e.status IN ('publishing', 'done', 'check'))";

function read(b) {
  const p = { kind: b.kind, text: clean(b.text), link: '', imgs: Array.isArray(b.imgs) ? b.imgs : [], nets: Object.keys(NETS).filter((n) => Array.isArray(b.nets) && b.nets.includes(n)), at: String(b.at || '') };
  if (!Object.hasOwn(KINDS, p.kind) || !['draft', 'schedule', 'now'].includes(b.action)) return { error: 'Hay una opción no válida.' };
  if (p.kind === 'story') p.text = ''; // las historias no llevan texto aparte
  if (p.text.length > MAX.text) return { error: `El texto es demasiado largo: ${MAX.text} caracteres como mucho.` };
  if (p.imgs.length > MAX.imgs || !p.imgs.every((x) => typeof x === 'string' && isImg(x)) || new Set(p.imgs).size !== p.imgs.length) return { error: `Las imágenes no son válidas: ${MAX.imgs} como mucho y sin repetir.` };
  const raw = p.kind === 'story' ? '' : clean(b.link);
  if (raw) { p.link = raw.length <= MAX.link ? safeUrl(raw) : ''; if (!p.link) return { error: 'El enlace debe empezar por https:// o por / si es una página de la guía.' }; }
  if (p.at && !isAt(p.at)) return { error: 'Revisa el día y la hora.' };
  if (b.action !== 'draft') { const error = problem(p); if (error) return { error }; }
  return { p };
}

export async function onRequest({ request, env, params }) {
  const db = env.DB, path = params.path || [], [key = '', sub = ''] = path, method = request.method, id = /^\d{1,9}$/.test(key) ? Number(key) : 0;
  const pic = method === 'GET' && key === 'imagen' && path.length === 2 ? sub.replace(/\.jpg$/, '') : null;
  if (pic === null) { const no = await deny(request, env, 'redes'); if (no) return no; }
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  await ensureRedes(db);
  if (pic !== null) {
    const data = isImg(pic) && await readImage(db, pic);
    return data ? new Response(data, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'cache-control': 'public, max-age=86400' } }) : json({ error: 'no existe' }, 404);
  }
  if (path.length > 2) return json({ error: 'no existe' }, 404);
  const who = await whoami(request, env), at = new Date().toISOString();
  const one = async (n, status = 200) => { const [post] = await list(db, n); return post ? json({ post }, status) : json({ error: 'Esa publicación ya no existe.' }, 404); };

  if (method === 'GET' && !path.length) {
    const c = await account(db, env), wait = c ? null : await account(db, env, 2);
    return json({ posts: await list(db), account: c && face(c), choose: (wait || []).map((p) => ({ id: p.id, name: p.name, instagram: p.ig?.name || '' })), configured: configured(env), now: stamp() });
  }
  if (method === 'POST' && key === 'imagen' && path.length === 1) { const r = await saveImage(db, request, MAX.bytes); return json(r, r.error ? 400 : 201); }
  if (method === 'DELETE' && key === 'conexion' && path.length === 1) { await db.prepare('DELETE FROM redes_cuenta').run(); return json({ ok: true }); }

  const b = method === 'POST' || method === 'PUT' ? await request.json().catch(() => null) || {} : {};
  if (method === 'POST' && path.length === 1 && ['conectar', 'vuelta', 'elegir'].includes(key)) {
    if (!configured(env)) return json({ error: 'Faltan META_APP_ID y META_APP_SECRET en Cloudflare.' }, 400);
    const keep = (row, data) => seal(env, data).then((s) => db.prepare('INSERT OR REPLACE INTO redes_cuenta (id, data, by, at) VALUES (?, ?, ?, ?)').bind(row, s, who.name || '', at).run());
    const use = async (p) => { await keep(1, { page: { id: p.id, name: p.name }, ig: p.ig, token: p.token }); await db.prepare('DELETE FROM redes_cuenta WHERE id = 2').run(); return json({ account: face({ page: p, ig: p.ig }) }); };
    if (key === 'conectar') {
      const state = random(); await ensureAuth(db);
      await db.prepare('INSERT INTO auth_challenges (hash, kind, subject, expires) VALUES (?, ?, ?, ?)').bind(await sha(state), 'meta', who.id || '', seconds() + 900).run();
      return json({ url: dialogUrl(env, state) });
    }
    if (key === 'elegir') { const p = (await account(db, env, 2) || []).find((x) => x.id === b.page); return p ? use(p) : json({ error: 'Esa página no está en la lista. Vuelve a conectar.' }, 400); }
    // La vuelta de Meta solo vale para quien la pidió, una vez y durante un cuarto de hora.
    await ensureAuth(db);
    const ok = await db.prepare("DELETE FROM auth_challenges WHERE hash = ? AND kind = 'meta' AND expires > ? RETURNING subject").bind(await sha(String(b.state || '')), seconds()).first();
    if (!ok || ok.subject !== (who.id || '') || !b.code) return json({ error: 'La conexión ha caducado. Vuelve a pulsar «Conectar».' }, 400);
    try {
      const pages = await pagesFrom(env, String(b.code));
      if (!pages.length) return json({ error: 'Meta no ha dado ninguna página. Al conectar, marca la página de la asociación.' }, 400);
      if (pages.length === 1) return await use(pages[0]);
      await db.prepare('DELETE FROM redes_cuenta WHERE id = 1').run(); await keep(2, pages);
      return json({ choose: pages.map((p) => ({ id: p.id, name: p.name, instagram: p.ig?.name || '' })) });
    } catch (e) { return json({ error: e.message }, 400); }
  }
  if (method === 'POST' && key === 'enviar' && path.length === 1) return json({ pending: await redesTick(db, env, { only: Number.isSafeInteger(b.id) ? b.id : 0 }) });

  if ((method === 'POST' && !path.length) || (method === 'PUT' && id && path.length === 1)) {
    const { p, error } = read(b);
    if (error) return json({ error }, 400);
    if (!await hasImages(db, p.imgs)) return json({ error: 'Alguna imagen no se ha guardado. Vuelve a añadirla.' }, 400);
    if (b.action !== 'draft') {
      const c = await account(db, env);
      if (!c) return json({ error: 'Primero hay que conectar la cuenta de Meta. Mientras tanto, guárdala como borrador.' }, 409);
      if (p.nets.includes('instagram') && !c.ig) return json({ error: 'La página conectada no tiene Instagram. Quita Instagram o vuelve a conectar.' }, 409);
      if (b.action === 'now') p.at = stamp();
      else if (!p.at) return json({ error: 'Pon el día y la hora.' }, 400);
      else if (p.at <= stamp()) return json({ error: 'Esa hora ya ha pasado.' }, 400);
    }
    const status = b.action === 'draft' ? 'draft' : 'scheduled', v = [p.kind, JSON.stringify(p.nets), p.text, p.link, JSON.stringify(p.imgs), p.at];
    // Primero como borrador: no puede salir hasta que sus envíos estén apuntados.
    const r = id
      ? await db.prepare(`UPDATE redes_posts SET kind = ?, nets = ?, text = ?, link = ?, imgs = ?, at = ?, status = 'draft', by = ?, updated = ? WHERE id = ? AND ${OPEN} RETURNING id`).bind(...v, who.name || '', at, id).first()
      : await db.prepare("INSERT INTO redes_posts (kind, nets, text, link, imgs, at, status, by, created, updated) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?) RETURNING id").bind(...v, who.name || '', at, at).first();
    if (!r) return json({ error: 'Ya no se puede cambiar: ha empezado a publicarse o se ha borrado.' }, 409);
    await db.batch([...sendRows(db, r.id, p), db.prepare("UPDATE redes_posts SET status = ? WHERE id = ? AND status = 'draft'").bind(status, r.id)]);
    await sweepRedes(db);
    return one(r.id, id ? 200 : 201);
  }
  if (!id) return json({ error: 'no existe' }, 404);
  if (method === 'DELETE' && path.length === 1) {
    const r = await db.prepare("DELETE FROM redes_posts WHERE id = ? AND status <> 'sending' RETURNING id").bind(id).first();
    if (!r) return json({ error: 'No se puede quitar: se está publicando o ya no existe.' }, 409);
    await db.prepare('DELETE FROM redes_envios WHERE pid = ?').bind(id).run();
    return json({ ok: true });
  }
  if (method === 'POST' && sub === 'cancelar') {
    const r = await db.prepare("UPDATE redes_posts SET status = 'draft', updated = ? WHERE id = ? AND status = 'scheduled' RETURNING id").bind(at, id).first();
    return r ? one(id) : json({ error: 'Ya no se puede cancelar: ha empezado a publicarse.' }, 409);
  }
  if (method === 'POST' && sub === 'aclarar') {
    // Que no salió: queda como fallo, para que repetirla sea un paso aparte.
    const r = await db.prepare("UPDATE redes_envios SET status = ?, error = ?, box = NULL WHERE pid = ? AND net = ? AND idx = ? AND status = 'check' RETURNING pid").bind(b.out === true ? 'done' : 'error', b.out === true ? null : 'No ha salido.', id, String(b.net), Number(b.idx) || 0).first();
    if (!r) return json({ error: 'Eso ya está aclarado.' }, 409);
    await db.prepare("UPDATE redes_posts SET status = 'done', updated = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM redes_envios WHERE pid = ? AND status <> 'done')").bind(at, id, id).run();
    return one(id);
  }
  if (method === 'POST' && sub === 'reintentar') {
    if (!await account(db, env)) return json({ error: 'Primero hay que conectar la cuenta de Meta.' }, 409);
    if (await db.prepare("SELECT 1 AS n FROM redes_envios WHERE pid = ? AND status = 'check'").bind(id).first()) return json({ error: 'Antes di si ha salido lo que está sin confirmar.' }, 409);
    // Los que esperaban detrás de un fallo siguen en espera: salen después. at pasa a ahora.
    await db.prepare("UPDATE redes_envios SET status = 'pending', box = NULL, since = NULL, error = NULL, tries = 0, next = 0 WHERE pid = ? AND status = 'error' AND EXISTS (SELECT 1 FROM redes_posts WHERE id = ? AND status = 'error')").bind(id, id).run();
    const r = await db.prepare("UPDATE redes_posts SET status = 'sending', at = ?, updated = ? WHERE id = ? AND status = 'error' RETURNING id").bind(stamp(), at, id).first();
    return r ? one(id) : json({ error: 'No hay nada que repetir.' }, 409);
  }
  return json({ error: 'no existe' }, 404);
}
