/**
 * Historial personal de la campana: lo que se avisa de un tramo que sigues («tramos») o de lo que has enviado
 * («aportaciones»), de tus compras conjuntas («compras», _lib/compras-avisos.js), de los descensos en que te apuntan («companeros», _lib/companeros-avisos.js) y de las quedadas («quedadas», _lib/quedadas-avisos.js). El texto está en «messages»; aquí, de quién es y si está leído. Se guarda tres meses.
 *
 * cid, de quién es: «u:<cuenta>», la huella del navegador (como en las aportaciones, _lib/accounts.js) o
 * «e:<dirección de avisos>» si es un dispositivo sin cuenta. La tabla la crea schema() de _lib/push.js.
 */
export const KEEP_DAYS = 92;
const since = () => new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();
export const deviceId = (endpoint) => `e:${endpoint}`;

/** Tipos de push que un dispositivo puede elegir. «general» (tramos nuevos) va en su propia columna. */
export const PUSH_KINDS = ['importante', 'novedad', 'funcion', 'evento', 'tramos', 'aportaciones', 'compras', 'companeros', 'quedadas'];
/** Quien activó los avisos antes de poder elegir solo aceptó tramos nuevos, lo que sigue y lo que envía. */
const BEFORE = ['tramos', 'aportaciones'];
export const kindsOf = (value) => (value == null ? BEFORE : String(value).split(',').filter((k) => PUSH_KINDS.includes(k)));
/** Al seguir un tramo o pedir avisos de lo enviado, ese tipo se vuelve a encender si estaba apagado. */
export async function wantKind(db, endpoint, kind) {
  const s = await db.prepare('SELECT kinds FROM subs WHERE endpoint = ?').bind(endpoint).first();
  if (s?.kinds != null && !kindsOf(s.kinds).includes(kind)) await db.prepare('UPDATE subs SET kinds = ? WHERE endpoint = ?').bind([...kindsOf(s.kinds), kind].join(','), endpoint).run();
}

/** Apunta un mensaje a cada dueño, una sola vez aunque tenga varios dispositivos. */
export async function record(db, owners, mid, kind) {
  const at = new Date().toISOString(), list = [...new Set(owners.filter(Boolean))];
  if (!list.length) return;
  await db.batch([
    db.prepare('DELETE FROM avisos WHERE created < ?').bind(since()),
    ...list.map((cid) => db.prepare('INSERT OR IGNORE INTO avisos (cid, mid, kind, created, seen) VALUES (?, ?, ?, ?, 0)').bind(cid, mid, kind, at)),
  ]);
}
/** Lo guardado de esta persona, del más nuevo al más antiguo. */
export async function mine(db, owners) {
  if (!owners.length) return [];
  const { results } = await db.prepare(`SELECT a.mid, a.kind, a.created, MAX(a.seen) AS seen, m.title, m.body, m.url FROM avisos a JOIN messages m ON m.id = a.mid
    WHERE a.cid IN (${owners.map(() => '?').join(', ')}) AND a.created >= ? GROUP BY a.mid ORDER BY a.mid DESC LIMIT 60`).bind(...owners, since()).all();
  return results.map((r) => ({ id: `a${r.mid}`, kind: r.kind, title: r.title, body: r.body, url: r.url, date: r.created.slice(0, 10), read: !!r.seen }));
}
export async function markSeen(db, owners, mids) {
  if (!owners.length || !mids.length) return;
  await db.prepare(`UPDATE avisos SET seen = 1 WHERE cid IN (${owners.map(() => '?').join(', ')}) AND mid IN (${mids.map(() => '?').join(', ')})`).bind(...owners, ...mids).run();
}
