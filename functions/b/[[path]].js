/**
 * Archivos compilados (/b/, scripts/build.mjs). Durante una publicación puede pedirse uno que todavía no ha llegado, y Pages
 * responde con la portada y un 200. Guardada un año con ese nombre, dejaba la página sin estilos o sin JavaScript: aquí es un 404 que no se guarda.
 */
export async function onRequest({ next }) {
  const r = await next();
  if (r.status !== 404 && !(r.headers.get('content-type') || '').includes('text/html')) return r;
  return new Response('Todavía no está publicado.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
