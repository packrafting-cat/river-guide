// El enlace antiguo sigue funcionando y conserva todos los filtros compartidos.
export function onRequest({request}) {
  const url = new URL(request.url);
  url.pathname = '/donde-remar-hoy/';
  return Response.redirect(url, 301);
}
