/** POST /api/humano { token } → cambia el resultado de Turnstile por un pase de una hora para enviar sin cuenta (functions/_lib/escudo.js). */
import { canjear, conTurnstile } from '../_lib/escudo.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return Response.json({ error: 'Base de datos no configurada' }, { status: 500 });
  const t = await request.text();
  let b = {};
  try { b = t.length < 4000 ? JSON.parse(t) || {} : {}; } catch { /* sin token */ }
  return canjear(request, env, env.DB, b.token);
}

/**
 * GET /api/humano → { activo, variables }: si la comprobación está en marcha y con qué nombres le llegan las claves a esta publicación
 * (por nombre o porque el valor tiene forma de clave de Turnstile). Solo nombres, nunca valores.
 */
export function onRequestGet({ env }) {
  const variables = Object.keys(env).filter((k) => /turnst/i.test(k) || (typeof env[k] === 'string' && /^\s*0x4AAA/.test(env[k])));
  return Response.json({ activo: conTurnstile(env), variables }, { headers: { 'cache-control': 'no-store' } });
}
