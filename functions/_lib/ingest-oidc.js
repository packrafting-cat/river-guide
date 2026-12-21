/**
 * Verifica exclusivamente tokens OIDC de los dos workflows de ingestión de producción.
 * No acepta tokens de PR, forks, otras ramas, notificaciones ni otras audiencias.
 * Los tokens de administración siguen siendo independientes.
 */
const ISSUER = 'https://token.actions.githubusercontent.com';
const REPO = 'packrafting-cat/river-guide';
const REPO_ID = '1498882121';
const REF = 'refs/heads/main';
const SCOPES = {
  companions: { aud: 'river-guide-companions', workflow: 'sync-data.yml', events: ['schedule', 'workflow_dispatch', 'repository_dispatch'] },
  saih: { aud: 'river-guide-saih-ebro', workflow: 'flow-collect.yml', events: ['schedule', 'workflow_dispatch'] },
};
const decoder = new TextDecoder(), encoder = new TextEncoder();
const decode = (s) => {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw Error('JWT malformado');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  // Relleno «=»: el atob de algunos entornos (Workers) no acepta base64 sin él.
  return Uint8Array.from(atob(b64 + '='.repeat((4 - b64.length % 4) % 4)), c => c.charCodeAt(0));
};
let cachedKeys, expires = 0;
async function getKeys(fetcher, force = false) {
  const now = Date.now();
  if (!force && cachedKeys && expires > now) return cachedKeys;
  const r = await fetcher(ISSUER + '/.well-known/jwks', { redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Error('JWKS no disponible');
  const j = await r.json();
  if (!Array.isArray(j.keys)) throw Error('JWKS inválido');
  cachedKeys = j.keys; expires = now + 5 * 60_000;
  return cachedKeys;
}

/** Devuelve true solo para un JWT firmado, vigente, y emitido para el workflow y la audiencia exactos. */
export async function verifyIngestOIDC(request, scope, { fetcher = fetch, now = Math.floor(Date.now() / 1000) } = {}) {
  const rule = SCOPES[scope];
  if (!rule) return false;
  try {
    const auth = request.headers.get('authorization') || '';
    const match = auth.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);
    if (!match || match[1].length > 16000) return false;
    const [h, p, s] = match[1].split('.');
    const header = JSON.parse(decoder.decode(decode(h)));
    const claims = JSON.parse(decoder.decode(decode(p)));
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length > 200) return false;
    if (claims.iss !== ISSUER || claims.aud !== rule.aud || claims.repository !== REPO ||
        String(claims.repository_id) !== REPO_ID || claims.ref !== REF ||
        claims.workflow_ref !== REPO + '/.github/workflows/' + rule.workflow + '@' + REF ||
        !rule.events.includes(claims.event_name)) return false;
    if (!Number.isFinite(claims.exp) || claims.exp <= now - 30 ||
        !Number.isFinite(claims.iat) || claims.iat > now + 30 || claims.exp <= claims.iat ||
        (claims.nbf != null && (!Number.isFinite(claims.nbf) || claims.nbf > now + 30))) return false;
    let jwk = (await getKeys(fetcher)).find(k => k.kid === header.kid && k.kty === 'RSA');
    if (!jwk) jwk = (await getKeys(fetcher, true)).find(k => k.kid === header.kid && k.kty === 'RSA');
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(s), encoder.encode(h + '.' + p));
  } catch { return false; }
}
