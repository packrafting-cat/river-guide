/** Imágenes de los mensajes destacados, en la D1: la recortada (pública) y la original reducida («s…», solo administración, para cambiar el recorte). */
const MAX = { p: 400e3, s: 1200e3, r: 900e3 }; // r: la que se deja lista para una red social, también pública
export const isImg = (id) => /^s?[0-9a-f]{32}$/.test(id);

const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS mensajes_img (id TEXT PRIMARY KEY, data BLOB NOT NULL, created TEXT NOT NULL)').run();
  ready.add(db);
}
/** Solo JPEG: los genera el formulario al recortar, así que llegan ya sin la ubicación ni otros datos de la foto. → { id } o { error } */
export async function saveImg(db, request, source, net) {
  const max = source ? MAX.s : net ? MAX.r : MAX.p;
  if (Number(request.headers.get('content-length')) > max) return { error: 'La imagen pesa demasiado.' };
  const data = await request.arrayBuffer(), b = new Uint8Array(data);
  if (b.length > max) return { error: 'La imagen pesa demasiado.' };
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return { error: 'La imagen no es válida.' };
  await ensure(db);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
  const id = (source ? 's' : '') + hash, at = new Date().toISOString();
  await db.prepare('INSERT INTO mensajes_img (id, data, created) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET created = excluded.created').bind(id, b, at).run();
  return { id };
}
export async function getImg(db, id) {
  await ensure(db);
  const r = await db.prepare('SELECT data FROM mensajes_img WHERE id = ?').bind(id).first();
  return r && new Uint8Array(r.data); // la D1 devuelve los BLOB como lista de números
}
export async function hasImg(db, id) {
  await ensure(db);
  return !!await db.prepare('SELECT 1 AS n FROM mensajes_img WHERE id = ?').bind(id).first();
}
/** Las que ya no usa ningún mensaje, pasado un día (puede haber un formulario a medias). */
export async function sweepImgs(db) {
  await ensure(db);
  await db.prepare('DELETE FROM mensajes_img WHERE created < ? AND NOT EXISTS (SELECT 1 FROM mensajes m WHERE m.img = mensajes_img.id OR m.img_src = mensajes_img.id) AND NOT EXISTS (SELECT 1 FROM mensajes_redes r WHERE r.img = mensajes_img.id)').bind(new Date(Date.now() - 864e5).toISOString()).run();
}
