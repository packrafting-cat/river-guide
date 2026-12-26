/**
 * Foto de perfil de una cuenta (D1, tabla account_photos): una por cuenta, ya recortada en el navegador (512 × 512, sin ubicación ni datos de
 * la cámara). Solo la ve su dueño. Para que salga en su ficha pública hay que pedirlo: se copia a companion_avatars y espera revisión.
 */
import { AVATAR_PATH, dropAvatar, readJpeg, saveAvatar } from './companion-avatars.js';

export const PHOTO_PATH = '/api/auth/foto';
const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS account_photos (uid TEXT PRIMARY KEY, hash TEXT NOT NULL, data BLOB NOT NULL, updated TEXT NOT NULL)').run();
  ready.add(db);
}
const urlOf = (hash) => `${PHOTO_PATH}?v=${hash}`;
export const photoOnDelete = ['DELETE FROM account_photos WHERE uid = ?'];

/** Dirección de la foto de una cuenta, o null. Cambia con cada foto, así que el navegador la puede guardar. */
export async function accountPhoto(db, uid) {
  const r = await db.prepare('SELECT hash FROM account_photos WHERE uid = ?').bind(uid).first().catch(() => null); // sin tabla todavía: nadie tiene foto
  return r ? urlOf(r.hash) : null;
}
export async function dropPhoto(db, uid) { await ensure(db); for (const q of photoOnDelete) await db.prepare(q).bind(uid).run(); }
/** GET, PUT (JPEG) y DELETE de la foto propia. */
export async function ownPhoto(db, uid, request) {
  const m = request.method, json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  await ensure(db);
  if (m === 'GET') {
    const r = await db.prepare('SELECT data FROM account_photos WHERE uid = ? AND hash = ?').bind(uid, new URL(request.url).searchParams.get('v') || '').first();
    if (!r) return json({ error: 'no encontrado' }, 404);
    return new Response(new Uint8Array(r.data), { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=2592000, immutable' } });
  }
  if (m === 'PUT') {
    const j = await readJpeg(request);
    if (j.error) return json({ error: j.error }, j.status);
    await db.prepare('INSERT INTO account_photos (uid, hash, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET hash = excluded.hash, data = excluded.data, updated = excluded.updated')
      .bind(uid, j.id, j.data, new Date().toISOString()).run();
    return json({ ok: true, photo: urlOf(j.id) });
  }
  if (m === 'DELETE') {
    await db.prepare('DELETE FROM account_photos WHERE uid = ?').bind(uid).run();
    return json({ ok: true, photo: null });
  }
  return json({ error: 'método no permitido' }, 405);
}

/** Copia la foto de la cuenta entre los avatares de su ficha, para proponerla. No es pública hasta que se aprueba. → dirección o null */
export async function photoForFicha(db, uid, companion) {
  await ensure(db);
  const r = await db.prepare('SELECT data FROM account_photos WHERE uid = ?').bind(uid).first();
  if (!r) return null;
  return (await saveAvatar(db, companion, new Request('https://x/', { method: 'POST', body: new Uint8Array(r.data) }))).url || null;
}
/** Quita las propuestas de avatar sin revisar que hizo esta cuenta con su foto, con su copia: vale solo la última. */
export async function dropPending(db, cid, companion = null) {
  const { results } = await db.prepare("SELECT id, companion, payload FROM companion_proposals WHERE cid = ? AND kind = 'avatar' AND status = 'open'").bind(cid).all().catch(() => ({ results: [] }));
  for (const p of results) {
    const url = JSON.parse(p.payload).photo?.url || '';
    if ((companion && p.companion !== companion) || !url.startsWith(AVATAR_PATH)) continue;
    await db.prepare("DELETE FROM companion_proposals WHERE id = ? AND status = 'open'").bind(p.id).run();
    await dropAvatar(db, p.companion, url);
  }
}
