/** Cliente OIDC de ingestión. Nunca imprime ni persiste el token. */
import { causa } from './guia-api.mjs';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const hasActionsOIDC = () => Boolean(process.env.ACTIONS_ID_TOKEN_REQUEST_URL && process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN);
export async function oidcToken(audience) {
  if (!hasActionsOIDC()) throw Error('OIDC no disponible (permissions: id-token: write)');
  const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience', audience);
  const r = await fetch(url, { headers: { authorization: 'Bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error('No se pudo obtener OIDC (HTTP ' + r.status + ')');
  const data = await r.json();
  if (typeof data.value !== 'string' || !data.value) throw Error('OIDC sin token');
  return data.value;
}
export async function ingestPost(url, audience, payload) {
  const token = await oidcToken(audience);
  const r = await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(60000) });
  const result = await r.json().catch(() => null);
  if (!r.ok || !result?.ok || result.auth !== 'oidc') throw Error('Ingestión OIDC: HTTP ' + r.status + (result?.error ? ' (' + String(result.error).slice(0, 100) + (typeof result.reason === 'string' && /^[a-z-]+$/.test(result.reason) ? '; ' + result.reason : '') + ')' : ''));
  return result;
}
export async function ingestGet(url, audience) {
  const r = await fetch(url, { headers: { authorization: 'Bearer ' + await oidcToken(audience) }, redirect: 'error', signal: AbortSignal.timeout(30000) });
  const text = await r.text(), why = causa(r.status, r.headers.get('content-type') || '', text);
  let result = null; try { result = JSON.parse(text); } catch { /* sin JSON: lo explica causa() */ }
  if (!r.ok || !result?.ok) throw Error('Lectura OIDC: ' + (why || 'HTTP ' + r.status));
  return result;
}
/** La sonda autenticada no escribe datos; valida también que la versión de Pages está desplegada. */
export async function waitForIngest(url, audience) {
  const attempts = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' ? 12 : 1;
  for (let i = 0; i < attempts; i++) {
    try {
      await ingestPost(url, audience, { probe: true });
      console.log('Ingestión OIDC: autenticación verificada.');
      return;
    } catch (e) {
      if (i === attempts - 1 || /; (issuer|audience|repository|repository-id|ref|workflow-ref|event|token-time|jwt-format|jwt-algorithm)\)/.test(e.message)) throw e;
      console.log('Esperando despliegue de Pages (intento ' + (i + 1) + '/' + attempts + ').');
      await sleep(10000);
    }
  }
}
