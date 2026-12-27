// GET /api/resumen/foto?u=<foto de un álbum compartido>: la foto en JPEG para dibujarla en las láminas de /wrapped/.
// Google Fotos no deja que el navegador lea sus imágenes. No es un proxy abierto: solo fotos de álbumes compartidos (LH3), a un tamaño fijo.
import { traerFoto } from '../../_lib/laminas.js';

const WIDTH = 1440;
export async function onRequestGet({ request, waitUntil }) {
  const u = new URL(request.url).searchParams.get('u') || '';
  const key = new Request(`https://resumen-cache.local/v1/${WIDTH}/${encodeURIComponent(u)}`), cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  const r = await traerFoto(u, WIDTH);
  if (r.error) return new Response(JSON.stringify({ error: r.error }), { status: r.status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  const res = new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=604800' } });
  waitUntil(cache.put(key, res.clone()));
  return res;
}
