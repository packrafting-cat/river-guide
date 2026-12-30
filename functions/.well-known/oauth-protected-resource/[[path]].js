/** Dónde se da permiso para usar /mcp (RFC 9728). */
export function onRequestGet({ request }) {
  const { origin } = new URL(request.url);
  return Response.json({ resource: `${origin}/mcp`, authorization_servers: [origin], bearer_methods_supported: ['header'], resource_name: 'The River Guide' });
}
