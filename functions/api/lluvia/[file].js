/**
 * Mapas de lluvia de la capa del mapa. Los deja cada hora .github/workflows/lluvia.yml en la rama «datos-lluvia» del
 * repositorio (público); aquí se sirven desde nuestro dominio, para que el navegador no hable con GitHub.
 *   GET /api/lluvia/index.json · /api/lluvia/<mapa>.png
 */
const RAW = 'https://raw.githubusercontent.com/packrafting-cat/river-guide/datos-lluvia/mapas/';
export async function onRequestGet({ params, request, env }) {
  const file = String(params.file || '');
  if (!/^(index\.json|(caida|prevista)-\d{1,3}\.png)$/.test(file)) return new Response('No existe', { status: 404 });
  // Vista previa de una rama que cambia los mapas: los suyos, si los tiene (.github/workflows/lluvia.yml).
  if (new URL(request.url).hostname.endsWith('.river-guide.pages.dev')) {
    const own = await env.ASSETS.fetch(new URL(`/data/lluvia-prueba/${file}`, request.url)), type = own.headers.get('content-type') || '';
    if (own.ok && !type.includes('html')) return own;
  }
  const v = new URL(request.url).searchParams.get('v') || '', json = file === 'index.json';
  const r = await fetch(`${RAW}${file}${/^[\d.]{1,12}$/.test(v) ? `?v=${v}` : ''}`, { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': json ? 120 : 3600, '400-599': 0 } } });
  if (!r.ok) return new Response('Sin mapas de lluvia', { status: 502, headers: { 'cache-control': 'no-store' } });
  return new Response(r.body, { headers: { 'content-type': json ? 'application/json; charset=utf-8' : 'image/png', 'cache-control': `public, max-age=${json ? 120 : 3600}`, 'x-content-type-options': 'nosniff' } });
}
