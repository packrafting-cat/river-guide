/**
 * Avatares recortados en /admin/companeros/fotos/ (D1, tabla companion_avatars). Se guarda solo el recorte: la foto
 * original sigue en su sitio y su enlace queda en la selección, privado, para poder cambiar el encuadre.
 */
import { photoId } from './companion-photos.js';

const MAX = 300e3, MAX_UPLOAD = 1.6e6, MAX_SOURCE = 15e6;
export const AVATAR_PATH = '/api/companions/avatar/';
const HASH = /^[0-9a-f]{32}$/;

async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS companion_avatars (id TEXT NOT NULL, companion TEXT NOT NULL, data BLOB NOT NULL, created TEXT NOT NULL, PRIMARY KEY (companion, id))').run();
}

/** Guarda el JPEG que genera el recortador (sin ubicación ni otros datos de la foto). «whole»: la foto subida entera, para
 * poder cambiar el encuadre después; solo la lee administración, porque nunca es el avatar elegido. → { url } o { error, status } */
export async function saveAvatar(db, companion, request, whole = false) {
  const max = whole ? MAX_UPLOAD : MAX;
  if (Number(request.headers.get('content-length')) > max) return { error: 'La imagen pesa demasiado.', status: 413 };
  const data = await request.arrayBuffer(), b = new Uint8Array(data);
  if (b.length > max) return { error: 'La imagen pesa demasiado.', status: 413 };
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return { error: 'La imagen no es válida.', status: 400 };
  await ensure(db);
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
  await db.prepare('INSERT INTO companion_avatars (id, companion, data, created) VALUES (?, ?, ?, ?) ON CONFLICT (companion, id) DO UPDATE SET created = excluded.created')
    .bind(id, companion, b, new Date().toISOString()).run();
  return { url: `${AVATAR_PATH}${companion}/${id}` };
}

/** La imagen, si es la elegida ahora mismo y la ficha es pública (o si quien la pide es de administración). */
export async function readAvatar(db, companion, id, isAdmin) {
  if (!photoId(companion) || !HASH.test(id || '')) return null;
  await ensure(db);
  if (!isAdmin) {
    const url = `${AVATAR_PATH}${companion}/${id}`;
    const ok = await db.prepare(`SELECT 1 AS n FROM companions_admin p WHERE p.key = 'photo:' || ?1 AND json_extract(p.body, '$.avatar.url') = ?2
      AND EXISTS (SELECT 1 FROM companions_admin d, json_each(d.body, '$.companions') c WHERE d.key = 'data' AND json_extract(c.value, '$.id') = ?1 AND json_extract(c.value, '$.publish') = 1)
      AND NOT EXISTS (SELECT 1 FROM companions_admin x, json_each(x.body, '$.comp') k WHERE x.key = 'decisions' AND k.key = ?1
        AND (json_extract(k.value, '$.publish') = 0 OR json_extract(k.value, '$.deleted') = 1 OR json_extract(k.value, '$.mergeInto') IS NOT NULL))`).bind(companion, url).first();
    if (!ok) return null;
  }
  const r = await db.prepare('SELECT data FROM companion_avatars WHERE companion = ? AND id = ?').bind(companion, id).first();
  return r && new Uint8Array(r.data); // la D1 devuelve los BLOB como lista de números
}

/** Tras guardar la selección: fuera lo anterior de esa persona. Se quedan el recorte y, si se subió, su foto entera. */
export async function sweepAvatars(db, companion, avatar) {
  await ensure(db);
  const id = (u) => String(u || '').split('/').pop();
  await db.prepare('DELETE FROM companion_avatars WHERE companion = ? AND id NOT IN (?, ?)').bind(companion, id(avatar?.url), id(avatar?.original)).run();
}

// Google Fotos no deja que el navegador lea sus imágenes para recortarlas: se traen por aquí. No es un proxy abierto.
const SOURCES = /^(lh3\.googleusercontent\.com|exposure\.accelerator\.net)$/;
export async function fetchSource(value) {
  let u;
  try { u = new URL(value); } catch { return { error: 'Enlace no válido.', status: 400 }; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !SOURCES.test(u.hostname)) return { error: 'Esa web no está permitida.', status: 400 };
  // Se recorta sobre la foto original: con una copia pequeña, un recorte con zoom queda borroso. Las del blog llegan
  // ampliadas («;resize(1400,_).jpg»); sin eso se ve su tamaño real y el recortador avisa si falta resolución.
  const href = u.hostname === 'lh3.googleusercontent.com' ? `${u.href.replace(/=[^/=]*$/, '')}=w4096-h4096` : u.href.replace(/;resize\([^)]*\)\.\w+/, '');
  let r;
  try { r = await fetch(href, { redirect: 'manual' }); } catch { return { error: 'No se ha podido abrir la foto.', status: 502 }; }
  const type = (r.headers.get('content-type') || '').split(';')[0];
  if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return { error: 'No se ha podido abrir la foto.', status: 502 };
  if (Number(r.headers.get('content-length')) > MAX_SOURCE) return { error: 'La foto pesa demasiado.', status: 413 };
  return { body: r.body, type };
}
