// Photo selections remain independent of the pending sheet-edit queue.
export const photoId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,119}$/.test(value);
export function photoURL(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 2048 ? u.href : '';
  } catch { return ''; }
}
export function normalizePhoto(photo) {
  if (!photo || typeof photo !== 'object') return null;
  const url = photoURL(photo.url);
  if (!url) return null;
  return { url, source: photoURL(photo.source), title: String(photo.title || '').slice(0,200), credit: String(photo.credit || '').slice(0,200) };
}
export function normalizePhotoSelection(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const out = {};
  if (Object.hasOwn(body,'avatar')) {
    out.avatar = body.avatar === null ? null : normalizePhoto(body.avatar);
    if (body.avatar !== null && !out.avatar) return null;
  }
  if (Object.hasOwn(body,'gallery')) {
    if (!Array.isArray(body.gallery) || body.gallery.length > 30) return null;
    const seen = new Set();
    out.gallery = [];
    for (const raw of body.gallery) {
      const p = normalizePhoto(raw);
      if (!p) return null;
      if (!seen.has(p.url)) { seen.add(p.url); out.gallery.push(p); }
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
