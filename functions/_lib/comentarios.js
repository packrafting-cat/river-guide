/**
 * Comentarios libres de un tramo, sin estrellas (los que van con una valoración están en «ratings»). Se publican al aprobarlos.
 * Estados: pending · ok · rejected. `correction`: la corrección de la que salió, si el equipo la dejó también como comentario.
 */
export const COMMENT_STATUSES = ['pending', 'ok', 'rejected'];
export const COMMENT_MAX = 1500;

export async function ensureComments(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL, text TEXT NOT NULL, name TEXT, status TEXT NOT NULL, note TEXT, correction INTEGER, created TEXT NOT NULL, updated TEXT, ip TEXT, cid TEXT)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS comments_sid ON comments(sid, status)').run();
}
/** Guarda un comentario; el mismo texto de la misma persona en el mismo tramo no se repite. */
export async function addComment(db, sid, { text, name, status = 'pending', correction = null, ip, cid, at }) {
  if (await db.prepare("SELECT 1 AS x FROM comments WHERE sid = ? AND cid = ? AND text = ? AND status <> 'rejected'").bind(sid, cid ?? '', text).first()) return false;
  await db.prepare('INSERT INTO comments (sid, text, name, status, correction, created, ip, cid) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(sid, text, name || '', status, correction, at, ip || '', cid ?? '').run();
  return true;
}
/** Los publicados de una ficha, con la misma forma que los que llevan estrellas. */
export const publicComments = async (db, sid) => (await db.prepare("SELECT NULL AS stars, text, name, created AS date FROM comments WHERE sid = ? AND status = 'ok' ORDER BY created DESC, id DESC LIMIT 50").bind(sid).all()).results;
export const commentList = async (db, where) => (await db.prepare(`SELECT id, sid, text, name, status, correction, created AS date, CASE WHEN cid LIKE 'u:%' THEN 0 ELSE 1 END AS anon FROM comments WHERE ${where}`).all()).results;
