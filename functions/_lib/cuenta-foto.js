/**
 * Foto de perfil de una cuenta (D1, tabla account_photos): una activa por cuenta y un historial privado, todas ya recortadas en el navegador (512 × 512, sin ubicación ni datos de
 * la cámara). Solo la ve su dueño. Para que salga en su ficha pública hay que pedirlo: se copia a companion_avatars y espera revisión.
 */
import { AVATAR_PATH, dropAvatar, readAvatar, readJpeg, saveAvatar } from './companion-avatars.js';

import { publicFichaOf } from './links.js';

export const PHOTO_PATH = '/api/auth/foto';
const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS account_photos (uid TEXT PRIMARY KEY, hash TEXT NOT NULL, data BLOB NOT NULL, updated TEXT NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS account_photo_history (uid TEXT NOT NULL, hash TEXT NOT NULL, data BLOB NOT NULL, updated TEXT NOT NULL, PRIMARY KEY (uid, hash))').run();
  ready.add(db);
}
const urlOf = (hash) => `${PHOTO_PATH}?v=${hash}`;
export const photoOnDelete = ['DELETE FROM account_photos WHERE uid = ?', 'DELETE FROM account_photo_history WHERE uid = ?'];

/** Dirección de la foto de una cuenta, o null. Cambia con cada foto, así que el navegador la puede guardar. */
export async function accountPhoto(db, uid) {
  const r = await db.prepare('SELECT hash FROM account_photos WHERE uid = ?').bind(uid).first().catch(() => null); // sin tabla todavía: nadie tiene foto
  return r ? urlOf(r.hash) : null;
}
export async function dropPhoto(db, uid) { await ensure(db); for (const q of photoOnDelete) await db.prepare(q).bind(uid).run(); }
const HASH = /^[0-9a-f]{32}$/;
const current = (db, uid) => db.prepare('SELECT hash, updated FROM account_photos WHERE uid = ?').bind(uid).first();
const archive = (db, uid) => db.prepare('INSERT OR IGNORE INTO account_photo_history (uid, hash, data, updated) SELECT uid, hash, data, updated FROM account_photos WHERE uid = ?').bind(uid);
const set = (db, uid, hash, data) => db.prepare('INSERT INTO account_photos (uid, hash, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET hash = excluded.hash, data = excluded.data, updated = excluded.updated').bind(uid, hash, data, new Date().toISOString());
/** Recuperación de la foto pública que aún exista; nunca se acepta una ficha o URL indicada por el cliente. */
async function publicPhoto(db, uid) {
  const companion = await publicFichaOf(db, uid);
  if (!companion) return null;
  const r = await db.prepare("SELECT json_extract(body, '$.avatar.url') AS url FROM companions_admin WHERE key = ?").bind(`photo:${companion}`).first().catch(() => null);
  const prefix = AVATAR_PATH + companion + '/', hash = r?.url?.slice(prefix.length);
  if (!r?.url?.startsWith(prefix) || !HASH.test(hash)) return null;
  const data = await readAvatar(db, companion, hash, false);
  return data ? { hash, data, url: r.url } : null;
}
/** GET (foto o historial), PUT (JPEG), POST (restauración) y DELETE de la foto propia. */
export async function ownPhoto(db, uid, request) {
  const m = request.method, json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  await ensure(db);
  const q = new URL(request.url).searchParams;
  if (m === 'GET' && q.has('historial')) {
    const active = await current(db, uid);
    const { results } = await db.prepare('SELECT hash, updated FROM account_photo_history WHERE uid = ? ORDER BY updated DESC, hash').bind(uid).all();
    const publicOne = await publicPhoto(db, uid);
    const list = [...(active ? [{ ...active, current: true }] : []), ...results.filter(x => x.hash !== active?.hash)]
      .map(x => ({ id: x.hash, url: urlOf(x.hash), date: x.updated, current: !!x.current }));
    if (publicOne && !list.some(x => x.id === publicOne.hash)) list.push({ id: publicOne.hash, url: publicOne.url, public: true });
    return json({ photos: list });
  }
  if (m === 'GET') {
    const hash = q.get('v') || '';
    const r = await db.prepare('SELECT data FROM account_photos WHERE uid = ? AND hash = ? UNION ALL SELECT data FROM account_photo_history WHERE uid = ? AND hash = ? LIMIT 1').bind(uid, hash, uid, hash).first();
    if (!r) return json({ error: 'no encontrado' }, 404);
    return new Response(new Uint8Array(r.data), { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } });
  }
  if (m === 'PUT') {
    const j = await readJpeg(request);
    if (j.error) return json({ error: j.error }, j.status);
    await db.batch([archive(db, uid), set(db, uid, j.id, j.data)]);
    return json({ ok: true, photo: urlOf(j.id) });
  }
  if (m === 'POST' && q.has('restaurar')) {
    const hash = q.get('restaurar');
    if (!HASH.test(hash || '')) return json({ error: 'Foto no válida.' }, 400);
    let r = await db.prepare('SELECT data FROM account_photo_history WHERE uid = ? AND hash = ?').bind(uid, hash).first();
    if (!r) {
      const pub = await publicPhoto(db, uid);
      if (pub?.hash === hash) r = pub;
    }
    if (!r) return json({ error: 'Esa foto ya no está disponible.' }, 404);
    await db.batch([archive(db, uid), set(db, uid, hash, new Uint8Array(r.data))]);
    return json({ ok: true, photo: urlOf(hash) });
  }
  if (m === 'DELETE' && q.has('v')) {
    const hash = q.get('v');
    if (!HASH.test(hash || '')) return json({ error: 'Foto no válida.' }, 400);
    if ((await current(db, uid))?.hash === hash) return json({ error: 'Primero cambia o quita la foto actual.' }, 409);
    await db.prepare('DELETE FROM account_photo_history WHERE uid = ? AND hash = ?').bind(uid, hash).run();
    return json({ ok: true });
  }
  if (m === 'DELETE') {
    await db.batch([archive(db, uid), db.prepare('DELETE FROM account_photos WHERE uid = ?').bind(uid)]);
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
