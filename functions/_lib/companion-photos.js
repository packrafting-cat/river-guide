// Photo selections remain independent of the pending sheet-edit queue.
export const photoId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,119}$/.test(value);
export function photoURL(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 2048 ? u.href : '';
  } catch { return ''; }
}
// Un avatar recortado vive en nuestra web (companion-avatars.js); el resto son enlaces HTTPS.
const ownAvatar = value => typeof value === 'string' && /^\/api\/companions\/avatar\/[a-z0-9][a-z0-9-]{0,119}\/[0-9a-f]{32}$/.test(value);
const unit = n => typeof n === 'number' && n >= 0 && n <= 1;
/** crop: x, y de 0 (izquierda, arriba) a 1 (derecha, abajo); z, zoom de 1 a 5. */
const cropOf = c => c && unit(c.x) && unit(c.y) && typeof c.z === 'number' && c.z >= 1 && c.z <= 5 ? { x: c.x, y: c.y, z: c.z } : null;
export function normalizePhoto(photo) {
  if (!photo || typeof photo !== 'object') return null;
  const url = ownAvatar(photo.url) ? photo.url : photoURL(photo.url);
  if (!url) return null;
  const original = ownAvatar(photo.original) ? photo.original : photoURL(photo.original), crop = cropOf(photo.crop);
  return { url, source: photoURL(photo.source), title: String(photo.title || '').slice(0,200), credit: String(photo.credit || '').slice(0,200), ...(original && crop ? { original, crop } : {}) };
}
export function normalizePhotoSelection(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const out = {};
  if (Object.hasOwn(body,'avatar')) {
    out.avatar = body.avatar === null ? null : normalizePhoto(body.avatar);
    if (body.avatar !== null && !out.avatar) return null;
  }
  // «candidates»: fotos marcadas para decidir después. Solo las ve administración.
  for (const [key, max] of [['gallery', 30], ['candidates', 40]]) {
    if (!Object.hasOwn(body, key)) continue;
    if (!Array.isArray(body[key]) || body[key].length > max) return null;
    const seen = new Set();
    out[key] = [];
    for (const raw of body[key]) {
      const p = normalizePhoto(raw);
      if (!p) return null;
      if (!seen.has(p.url)) { seen.add(p.url); out[key].push(p); }
    }
  }
  return Object.keys(out).length ? out : null;
}
export function publicPhotoSelections(photos, companions, decisions = {}) {
  const result = {};
  const safe = p => { const clean = normalizePhoto(p); return clean ? {url:clean.url,title:clean.title,credit:clean.credit} : null; };
  for (const companion of companions || []) {
    const id = companion.id;
    if (!photoId(id) || companion.publish !== true || decisions[id]?.publish === false || decisions[id]?.deleted || decisions[id]?.mergeInto) continue;
    const value = photos[id];
    if (!value) continue;
    const entry = {};
    if (Object.hasOwn(value,'avatar')) entry.avatar = safe(value.avatar);
    if (Array.isArray(value.gallery)) entry.gallery = value.gallery.map(safe).filter(Boolean);
    result[id] = entry;
  }
  return result;
}
