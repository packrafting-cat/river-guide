/**
 * GET /api/album?u=<enlace compartido de Google Fotos>
 * Devuelve las fotos de un álbum compartido públicamente: { title, photos: [{ u, w, h, t, v }] }.
 * «v»: 1 si es un vídeo (Google Fotos marca los vídeos con la clave 76647426 en sus datos).
 * «t»: cuándo se hizo, en milisegundos y con la hora de allí (no siempre viene).
 * «u» es la URL directa de la imagen (lh3.googleusercontent.com), sin sufijo de tamaño.
 * Solo acepta enlaces de Google Fotos (no es un proxy abierto) y guarda la respuesta 12 h en caché.
 * Sin las que el equipo ha escondido de la app (_lib/ocultas.js), salvo con «todas=1», que usa la administración.
 * Lo usa el asistente de imágenes destacadas (/admin/fotos/).
 */
import { ocultas } from '../_lib/ocultas.js';

const OK_HOSTS = /^(photos\.app\.goo\.gl|photos\.google\.com|goo\.gl)$/;

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=43200', ...extra },
});

/** La copia guardada las lleva todas: se quitan al contestar, así esconder una vale enseguida. */
async function sinOcultas(res, env, todas) {
  const es = todas ? null : await ocultas(env?.DB); if (!es) return res;
  const j = await res.clone().json(), photos = j.photos.filter((p) => !es(p)); return photos.length === j.photos.length ? res : json({ ...j, photos });
}

export async function onRequestGet({ request, env, waitUntil }) {
  const q = new URL(request.url).searchParams, u = q.get('u') || '', todas = q.has('todas');
  let target;
  try { target = new URL(u); } catch { return json({ error: 'enlace no válido' }, 400); }
  if (target.protocol !== 'https:' || !OK_HOSTS.test(target.hostname)) return json({ error: 'solo enlaces de Google Fotos' }, 400);

  const cache = caches.default;
  const key = new Request(`https://album-cache.local/v3/${encodeURIComponent(target.href)}`);
  const hit = await cache.match(key);
  if (hit) return sinOcultas(hit, env, todas);

  let res;
  try {
    res = await fetch(target.href, { redirect: 'follow', headers: { 'accept-language': 'es-ES,es;q=0.9', 'user-agent': 'Mozilla/5.0 (compatible; RiverGuideBot/1.0; +https://kayak-whitewater-river-guide.packrafting.cat)' } });
  } catch { return json({ error: 'no se pudo abrir el álbum' }, 502); }
  if (!res.ok) return json({ error: `Google Fotos respondió ${res.status}` }, 502);
  const html = await res.text();
  const seen = new Set();
  const photos = [];
  const all = [...html.matchAll(/\["(https:\/\/lh3\.googleusercontent\.com\/pw\/[^"]+)",(\d+),(\d+)/g)];
  for (let i = 0; i < all.length; i++) {
    const m = all[i];
    const base = m[1].replace(/=[^/=]*$/, '');
    if (seen.has(base)) continue;
    seen.add(base);
    const end = i + 1 < all.length ? all[i + 1].index : m.index + 3000;
    const rest = html.slice(m.index, Math.min(end, m.index + 3000)), video = rest.includes('"76647426":['), when = rest.match(/\],(\d{12,13}),"[^"]*",(-?\d{1,8}),\d{12,13}/);
    photos.push({ u: base, w: Number(m[2]), h: Number(m[3]), ...(when ? { t: Number(when[1]) + Number(when[2]) } : {}), ...(video ? { v: 1 } : {}) });
    if (photos.length >= 400) break;
  }
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1]?.replace(/\s*-\s*Google (Fotos|Photos)\s*$/, '') || '';
  const out = json({ title, photos, album: res.url });
  if (photos.length) waitUntil(cache.put(key, out.clone()));
  return sinOcultas(out, env, todas);
}
