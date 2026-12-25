/**
 * Verifica exclusivamente tokens OIDC de los workflows de ingestión de producción.
 * No acepta tokens de PR, forks, otras ramas, notificaciones ni otras audiencias.
 * Los tokens de administración siguen siendo independientes.
 */
const ISSUER = 'https://token.actions.githubusercontent.com';
const REPO = 'packrafting-cat/river-guide';
const REPO_ID = '1498882121';
const REF = 'refs/heads/main';
const SCOPES = {
  companions: { aud: 'river-guide-companions', workflow: 'sync-data.yml', events: ['schedule', 'workflow_dispatch', 'repository_dispatch'] },
  memberSheet: { aud: 'river-guide-member-sheet', workflow: 'sync-data.yml', events: ['schedule', 'workflow_dispatch', 'repository_dispatch'] },
  hoja: { aud: 'river-guide-hoja', workflow: 'sync-data.yml', events: ['schedule', 'workflow_dispatch', 'repository_dispatch'] },
  saih: { aud: 'river-guide-saih-ebro', workflow: 'flow-collect.yml', events: ['schedule', 'workflow_dispatch'] },
};
const decoder = new TextDecoder(), encoder = new TextEncoder();
const decode = (s) => {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw Error('JWT malformado');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  // Relleno «=»: el atob de algunos entornos (Workers) no acepta base64 sin él.
  return Uint8Array.from(atob(b64 + '='.repeat((4 - b64.length % 4) % 4)), c => c.charCodeAt(0));
};
const keyCache = new Map();
async function getKeys(fetcher, jwksUrl, force = false) {
  const now = Date.now(), cached = keyCache.get(jwksUrl);
  if (!force && cached && cached.expires > now) return cached.keys;
  const r = await fetcher(jwksUrl, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Error('jwks-http');
  const j = await r.json();
  if (!Array.isArray(j.keys)) throw Error('jwks-format');
  keyCache.set(jwksUrl, { keys: j.keys, expires: now + 5 * 60_000 });
  return j.keys;
}

/**
 * Usa la configuración OIDC YA existente en Pages (igual que /api/push).
 * El emisor y las claves provienen exclusivamente de variables de Cloudflare,
 * nunca del token recibido. Devuelve un motivo fijo para diagnosticar sin
 * registrar JWT, nombres ni otros datos privados.
 */
export async function inspectIngestOIDC(request, scope, { fetcher = fetch, now = Math.floor(Date.now() / 1000), env = {} } = {}) {
  const rule = SCOPES[scope];
  if (!rule) return 'scope';
  const issuer = String(env.OIDC_ISSUER || ISSUER);
  const jwksUrl = String(env.OIDC_JWKS_URL || issuer + '/.well-known/jwks');
  let phase = 'jwt';
  try {
    const auth = request.headers.get('authorization') || '';
    const match = auth.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);
    if (!match || match[1].length > 16000) return 'jwt-format';
    const [h, p, s] = match[1].split('.');
    const header = JSON.parse(decoder.decode(decode(h)));
    const claims = JSON.parse(decoder.decode(decode(p)));
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 200) return 'jwt-algorithm';
    if (claims.iss !== issuer) return 'issuer';
    if (claims.aud !== rule.aud) return 'audience';
    if (claims.repository !== REPO) return 'repository';
    if (String(claims.repository_id) !== REPO_ID) return 'repository-id';
    if (claims.ref !== REF) return 'ref';
    if (claims.workflow_ref !== REPO + '/.github/workflows/' + rule.workflow + '@' + REF) return 'workflow-ref';
    if (!rule.events.includes(claims.event_name)) return 'event';
    if (!Number.isFinite(claims.exp) || claims.exp <= now - 30 ||
        !Number.isFinite(claims.iat) || claims.iat > now + 30 || claims.exp <= claims.iat ||
        (claims.nbf != null && (!Number.isFinite(claims.nbf) || claims.nbf > now + 30))) return 'token-time';
    phase = 'jwks';
    let jwk = (await getKeys(fetcher, jwksUrl)).find(k => k.kid === header.kid && k.kty === 'RSA');
    if (!jwk) jwk = (await getKeys(fetcher, jwksUrl, true)).find(k => k.kid === header.kid && k.kty === 'RSA');
    if (!jwk) return 'jwks-key';
    phase = 'signature';
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(s), encoder.encode(h + '.' + p)) ? null : 'signature';
  } catch { return phase; }
}

export async function verifyIngestOIDC(request, scope, options) {
  return (await inspectIngestOIDC(request, scope, options)) === null;
}
