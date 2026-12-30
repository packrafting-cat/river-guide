/** Direcciones del permiso para el conector de Claude (RFC 8414). */
export function onRequestGet({ request }) {
  const { origin } = new URL(request.url);
  return Response.json({
    issuer: origin,
    authorization_endpoint: `${origin}/admin/conectar/`,
    token_endpoint: `${origin}/api/conector/token`,
    registration_endpoint: `${origin}/api/conector/alta`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    client_id_metadata_document_supported: true,
    code_challenge_methods_supported: ['S256'],
  });
}
