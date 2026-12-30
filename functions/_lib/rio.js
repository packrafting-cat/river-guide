/**
 * Remanso (/remanso/): paladas (un «me gusta» por persona y salida) y relanzamientos (una salida vuelve arriba del todo, con el nombre de quien la relanza).
 * Las paladas van con «cid», como los votos: la cuenta o, sin ella, la huella del navegador. Solo se publica cuántas hay.
 * Para relanzar hace falta una cuenta con ficha pública. Se guarda la cuenta, no el nombre: si la ficha deja de ser pública, desaparece del Remanso.
 */
import { anonimo, conVale } from './escudo.js';
import { publicFichaOf } from './links.js';
import { outings } from '../../public/js/el-rio-modelo.js';

export const LIMIT = { ip: 300, relays: 5, days: 14 };
const ID = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,80}$/;
const ready = new WeakSet();
export async function ensureRio(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS rio_paladas (post TEXT NOT NULL, cid TEXT NOT NULL, ip TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (post, cid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS rio_relanzar (post TEXT NOT NULL, uid TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (post, uid))'),
  ]);
  await conVale(db, 'rio_paladas');
  ready.add(db);
}
export const rioOnDelete = ['DELETE FROM rio_relanzar WHERE uid = ?'];
/** Solo salidas que existen: el mismo reparto por días que hace la página. → { o, people } o null */
export async function findPost(env, id) {
  if (!ID.test(id || '')) return null;
  const [cal, people] = await Promise.all(['calendar', 'companeros'].map((f) => env.ASSETS.fetch(new URL(`https://assets.local/data/${f}.json`)).then((r) => r.json())));
  const o = outings(cal, people).find((x) => x.id === id);
  return o ? { o, people } : null;
}
/** → { paladas: { salida: cuántas }, fotos: { salida: cuántas ha subido la gente }, relanzadas: [{ id, who, at }] }, de la más reciente a la primera. */
export async function readRio(db, now = Date.now()) {
  const since = new Date(now - LIMIT.days * 864e5).toISOString();
  const [likes, relays, fotos] = await Promise.all([db.prepare('SELECT post, COUNT(*) AS n FROM rio_paladas WHERE vale = 1 GROUP BY post').all(), db.prepare('SELECT post, uid, created FROM rio_relanzar WHERE created > ? ORDER BY created DESC LIMIT 60').bind(since).all(),
    // Las sube la gente con ctx «descenso:<salida>» (_lib/fotos.js). El rango usa el índice. Sin tabla, no hay fotos.
    db.prepare("SELECT ctx, COUNT(*) AS n FROM fotos WHERE ctx > 'descenso:' AND ctx < 'descenso;' AND estado = 'ok' AND vis = 'si' GROUP BY ctx").all().catch(() => ({ results: [] }))]);
  const who = new Map(await Promise.all([...new Set(relays.results.map((x) => x.uid))].map(async (u) => [u, await publicFichaOf(db, u)])));
  return { paladas: Object.fromEntries(likes.results.map((x) => [x.post, x.n])), fotos: Object.fromEntries(fotos.results.map((x) => [x.ctx.slice(9), x.n])), relanzadas: relays.results.filter((x) => who.get(x.uid)).map((x) => ({ id: x.post, who: who.get(x.uid), at: x.created })) };
}
/** Sin cuenta no cuentan para los demás hasta que el equipo las da por buenas. puerta: comprueba los envíos sin cuenta (_lib/escudo.js). */
export async function paddle(db, post, on, { cid, ip, at = new Date().toISOString(), puerta = null }) {
  if (!on) await db.prepare('DELETE FROM rio_paladas WHERE post = ? AND cid = ?').bind(post, cid).run();
  else if (!await db.prepare('SELECT 1 AS x FROM rio_paladas WHERE post = ? AND cid = ?').bind(post, cid).first()) {
    if (ip && (await db.prepare('SELECT COUNT(*) AS n FROM rio_paladas WHERE ip = ? AND created > ?').bind(ip, new Date(Date.parse(at) - 864e5).toISOString()).first()).n >= LIMIT.ip) return { error: 'Muchas paladas hoy. Sigue mañana.', status: 429 };
    const stop = await puerta?.();
    if (stop) return { stop };
    await db.prepare('INSERT OR IGNORE INTO rio_paladas (post, cid, ip, created, vale) VALUES (?, ?, ?, ?, ?)').bind(post, cid, ip, at, anonimo(cid) ? 0 : 1).run();
  }
  return { on, n: (await db.prepare('SELECT COUNT(*) AS n FROM rio_paladas WHERE post = ? AND (vale = 1 OR cid = ?)').bind(post, cid).first()).n };
}
export async function relay(db, post, on, { uid, at = new Date().toISOString() }) {
  if (!on) { await db.prepare('DELETE FROM rio_relanzar WHERE post = ? AND uid = ?').bind(post, uid).run(); return { on }; }
  const who = await publicFichaOf(db, uid);
  if (!who) return { error: 'Para relanzar hace falta tener tu ficha de compañero enlazada a la cuenta.', status: 403, code: 'ficha' };
  if ((await db.prepare('SELECT COUNT(*) AS n FROM rio_relanzar WHERE uid = ? AND created > ? AND post <> ?').bind(uid, new Date(Date.parse(at) - 864e5).toISOString(), post).first()).n >= LIMIT.relays) return { error: `Puedes relanzar ${LIMIT.relays} salidas al día. Sigue mañana.`, status: 429 };
  await db.prepare('INSERT INTO rio_relanzar (post, uid, created) VALUES (?1, ?2, ?3) ON CONFLICT (post, uid) DO UPDATE SET created = ?3').bind(post, uid, at).run();
  return { on, who };
}
