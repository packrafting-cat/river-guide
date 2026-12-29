/**
 * Publicaciones programadas en Instagram y Facebook (/admin/redes/). Datos en la D1:
 *   redes_posts   una fila por publicación: texto, imágenes, redes, hora (de España) y estado
 *   redes_envios  una fila por red y, en las historias, por imagen: por dónde va y qué contestó Meta
 *   redes_img     las imágenes, ya en JPEG y a su tamaño. Son públicas: Meta las recoge de su dirección
 *   redes_cuenta  la página conectada, con su clave cifrada (_lib/meta.js)
 *
 * `redesTick` da un solo paso cada vez. Lo llaman flow-cron (cada 3 minutos, por /api/flow/refresh), mensajes-programados.yml
 * y, con «Publicar ahora», el propio panel. Regla principal: antes que publicar dos veces, se para y pregunta.
 */
import { notifyAdmins } from './push.js';
import { CLIENTS, MetaError, SITE, configured, unseal } from './meta.js';
import { stamp } from './mensajes.js';

const HOUR = 36e5, LATE = 6 * HOUR, LEASE = 90e3, TRIES = 4, SLOW = 10 * 60e3;

const ready = new WeakSet();
export async function ensureRedes(db) {
  if (ready.has(db)) return;
  await db.prepare("CREATE TABLE IF NOT EXISTS redes_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, nets TEXT NOT NULL, text TEXT NOT NULL, link TEXT NOT NULL DEFAULT '', imgs TEXT NOT NULL, at TEXT NOT NULL, status TEXT NOT NULL, by TEXT, created TEXT NOT NULL, updated TEXT NOT NULL)").run();
  await db.prepare('CREATE TABLE IF NOT EXISTS redes_envios (pid INTEGER NOT NULL, net TEXT NOT NULL, idx INTEGER NOT NULL, status TEXT NOT NULL, box TEXT, since INTEGER, remote TEXT, url TEXT, error TEXT, tries INTEGER NOT NULL DEFAULT 0, next INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (pid, net, idx))').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS redes_img (id TEXT PRIMARY KEY, data BLOB NOT NULL, created TEXT NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS redes_cuenta (id INTEGER PRIMARY KEY, data TEXT NOT NULL, by TEXT, at TEXT NOT NULL)').run();
  ready.add(db);
}

/** La página conectada → { page, ig, token }, o null. id 1: la buena; 2: páginas entre las que falta elegir. */
export async function account(db, env, id = 1) {
  if (!configured(env)) return null;
  const r = await db.prepare('SELECT data FROM redes_cuenta WHERE id = ?').bind(id).first();
  return r && unseal(env, r.data);
}

const parse = (p) => ({ ...p, nets: JSON.parse(p.nets), imgs: JSON.parse(p.imgs) });
/** Las publicaciones con sus envíos, sin nada interno de Meta. */
export async function list(db, id) {
  const { results } = await db.prepare(`SELECT * FROM redes_posts ${id ? 'WHERE id = ?' : 'ORDER BY updated DESC LIMIT 100'}`).bind(...(id ? [id] : [])).all(), sends = {};
  // Las historias van por orden; D1 admite 100 valores por consulta.
  if (results.length) for (const e of (await db.prepare(`SELECT pid, net, idx, status, url, error FROM redes_envios WHERE pid IN (${results.map(() => '?').join(', ')}) ORDER BY net DESC, idx`).bind(...results.map((p) => p.id)).all()).results) (sends[e.pid] ||= []).push({ net: e.net, idx: e.idx, status: e.status, url: e.url || '', error: e.error || '' });
  return results.map((p) => ({ ...parse(p), sends: sends[p.id] || [] }));
}

/** Prepara los envíos de una publicación que pasa a estar programada. */
export function sendRows(db, id, p) {
  const n = p.kind === 'story' ? p.imgs.length : 1, rows = p.nets.flatMap((net) => Array.from({ length: n }, (_, idx) => [net, idx]));
  return [db.prepare('DELETE FROM redes_envios WHERE pid = ?').bind(id), ...rows.map(([net, idx]) => db.prepare("INSERT INTO redes_envios (pid, net, idx, status) VALUES (?, ?, ?, 'pending')").bind(id, net, idx))];
}

/** Estado de la publicación según sus envíos. Avisa al equipo si algo no ha salido. */
async function settle(db, pid) {
  const { results } = await db.prepare('SELECT status, error FROM redes_envios WHERE pid = ?').bind(pid).all(), bad = results.filter((e) => ['error', 'check'].includes(e.status));
  // Tras un fallo en una red, las historias que iban detrás esperan; la otra red sigue.
  const waiting = await db.prepare(`SELECT 1 AS n FROM redes_envios e WHERE ${NEXT} AND e.pid = ? LIMIT 1`).bind(pid).first();
  if (waiting || results.some((e) => e.status === 'publishing')) return;
  const status = bad.length ? 'error' : 'done';
  const r = await db.prepare("UPDATE redes_posts SET status = ?, updated = ? WHERE id = ? AND status = 'sending' RETURNING id").bind(status, new Date().toISOString(), pid).first();
  if (r && bad.length) await notifyAdmins(db, { title: 'Una publicación no ha salido', body: bad[0].error || 'Revísala en Publicar en redes.', url: '/admin/redes/', ref: `redes${pid}` }).catch((e) => console.error('redes, aviso:', e?.message));
}
/** Envíos que pueden seguir: en las historias, solo si las anteriores de esa red ya han salido. */
const NEXT = "e.status IN ('pending', 'preparing') AND NOT EXISTS (SELECT 1 FROM redes_envios b WHERE b.pid = e.pid AND b.net = e.net AND b.idx < e.idx AND b.status <> 'done')";
const DUE = `FROM redes_envios e JOIN redes_posts p ON p.id = e.pid WHERE p.status IN ('scheduled', 'sending') AND p.at <= ? AND ((${NEXT}) OR e.status = 'publishing')`;

/** ¿Hay algo que hacer ya? Sin crear tablas: se pregunta cada 3 minutos. */
export const redesDue = async (db, env, now = Date.now()) => configured(env) && !!await db.prepare(`SELECT 1 AS n ${DUE} AND e.next <= ? LIMIT 1`).bind(stamp(new Date(now)), now).first().catch(() => null);

const urlsOf = (p, idx) => (p.kind === 'story' ? [p.imgs[idx]] : p.imgs).map((id) => `${SITE}/api/redes/imagen/${id}.jpg`);
/** En Facebook los enlaces se pueden tocar: va al final del texto, con la marca que lee /admin/estadisticas/. */
export function textFor(p, net) {
  if (net !== 'facebook' || !p.link) return p.text;
  const u = new URL(p.link, SITE);
  if (u.origin === SITE) u.searchParams.set('utm_source', 'facebook');
  return `${p.text}\n\n👉 ${u.href}`;
}

/** Un paso del siguiente envío que toca. → ¿conviene volver a llamar enseguida? only: solo esa publicación. */
export async function redesTick(db, env, { now = Date.now(), only = 0 } = {}) {
  if (!configured(env)) return false;
  await ensureRedes(db);
  // Si a su hora no se pudo (sin conexión con Meta, por ejemplo), no sale horas después sin que nadie lo decida.
  await db.prepare("UPDATE redes_posts SET status = 'late' WHERE status = 'scheduled' AND at < ?").bind(stamp(new Date(now - LATE))).run();
  for (const { id } of (await db.prepare("SELECT id FROM redes_posts WHERE status = 'sending' AND at < ?").bind(stamp(new Date(now - LATE))).all()).results) { // a medias desde hace horas: lo mismo
    await db.prepare("UPDATE redes_envios SET status = 'error', box = NULL, error = 'Se pasó la hora sin poder publicarla.' WHERE pid = ? AND status IN ('pending', 'preparing')").bind(id).run();
    await settle(db, id);
  }
  const c = await account(db, env);
  if (!c) return false;
  const row = await db.prepare(`SELECT e.*, p.kind, p.nets, p.text, p.link, p.imgs, p.at ${DUE} AND e.next <= ? ${only ? 'AND p.id = ?' : ''} ORDER BY p.at, p.id, e.idx, e.net DESC LIMIT 1`).bind(stamp(new Date(now)), now, ...(only ? [only] : [])).first();
  if (!row) return false;
  const key = [row.pid, row.net, row.idx], lease = now + LEASE;
  const set = (f) => db.prepare(`UPDATE redes_envios SET ${Object.keys(f).map((k) => `${k} = ?`).join(', ')} WHERE pid = ? AND net = ? AND idx = ?`).bind(...Object.values(f), ...key).run();
  // Dos llamadas a la vez: solo una se queda este envío.
  if (!await db.prepare('UPDATE redes_envios SET next = ? WHERE pid = ? AND net = ? AND idx = ? AND status = ? AND next = ? RETURNING pid').bind(lease, ...key, row.status, row.next).first()) return true;
  if (!await db.prepare("UPDATE redes_posts SET status = 'sending' WHERE id = ? AND status IN ('scheduled', 'sending') RETURNING id").bind(row.pid).first()) return true; // la han cancelado justo ahora
  const p = parse(row), net = CLIENTS[row.net], post = { kind: p.kind, text: textFor(p, row.net), urls: urlsOf(p, row.idx) }, box = row.box ? JSON.parse(row.box) : null;
  const fail = async (e, status = 'error') => { await set({ status, error: e.message, ...(status === 'error' ? { box: null } : {}) }); await settle(db, row.pid); return true; };
  if (row.net === 'instagram' && !c.ig) return fail(Error('No hay ninguna cuenta de Instagram conectada.'));

  /** Ya ha salido: se apunta antes de pedir su enlace, que es lo de menos. */
  const finish = async (remote) => {
    await set({ status: 'done', remote: remote || '', error: null, box: null });
    if (remote) { const url = await net.link(c, remote, p.kind).catch(() => ''); if (/^https:\/\//.test(url || '')) await set({ url }); }
    await settle(db, row.pid);
    return true;
  };
  if (row.status === 'publishing') { // se cortó al publicar: se pregunta a Meta y no se repite a ciegas
    const out = await net.sure(c, box).catch(() => null);
    if (out === true) return finish('');
    if (out === false) { await set({ status: 'preparing', next: now }); return true; }
    return fail(Error('Meta no ha confirmado si ha salido. Míralo en la red antes de repetirlo.'), 'check');
  }
  try {
    const step = box?.photos ? { box, ready: true } : await net.prepare(c, post, box), since = row.since && row.status === 'preparing' ? row.since : now;
    if (!step.ready) {
      if (now - since > SLOW) throw new MetaError('Instagram ha tardado demasiado en preparar las imágenes.', 'no');
      await set({ status: 'preparing', box: JSON.stringify(step.box), since, next: now + 2000 });
      return true;
    }
    if (!await db.prepare("UPDATE redes_envios SET status = 'publishing', box = ? WHERE pid = ? AND net = ? AND idx = ? AND next = ? AND status IN ('pending', 'preparing') RETURNING pid").bind(JSON.stringify(step.box), ...key, lease).first()) return true;
    let remote;
    try { remote = await net.publish(c, post, step.box); } catch (e) {
      if (e.kind === 'no') return fail(e);
      return true; // duda: se queda en «publicando» y se comprueba cuando acabe el turno
    }
    return finish(remote);
  } catch (e) {
    // Preparando no se ha visto nada en público: se puede repetir solo.
    if (e.kind === 'duda' && row.tries + 1 < TRIES) { await set({ status: 'preparing', since: row.since || now, tries: row.tries + 1, next: now + 60e3 * (row.tries + 1) }); return true; }
    return fail(e instanceof MetaError ? e : Error('Ha fallado la guía al prepararla. Vuelve a intentarlo.'));
  }
}

// ---------------------------------------------------------------- imágenes
export async function saveImage(db, request, max) {
  if (Number(request.headers.get('content-length')) > max) return { error: 'La imagen pesa demasiado.' };
  const data = await request.arrayBuffer(), b = new Uint8Array(data);
  if (b.length > max) return { error: 'La imagen pesa demasiado.' };
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return { error: 'La imagen no es un JPEG válido.' };
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
  await db.prepare('INSERT INTO redes_img (id, data, created) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET created = excluded.created').bind(id, b, new Date().toISOString()).run();
  return { id };
}
export async function readImage(db, id) {
  const r = await db.prepare('SELECT data FROM redes_img WHERE id = ?').bind(id).first();
  return r && new Uint8Array(r.data);
}
export const hasImages = async (db, ids) => !ids.length || (await db.prepare(`SELECT COUNT(*) AS n FROM redes_img WHERE id IN (${ids.map(() => '?').join(', ')})`).bind(...ids).first()).n === new Set(ids).size;
/** Fuera las que no usa nadie, pasado un día, y las de lo publicado hace más de un mes: ya están en la red. */
export async function sweepRedes(db, now = Date.now()) {
  const ago = (d) => new Date(now - d * 24 * HOUR).toISOString();
  await db.prepare("DELETE FROM redes_img WHERE created < ? AND NOT EXISTS (SELECT 1 FROM redes_posts p WHERE instr(p.imgs, redes_img.id) > 0 AND (p.status <> 'done' OR p.updated > ?))").bind(ago(1), ago(30)).run();
}
