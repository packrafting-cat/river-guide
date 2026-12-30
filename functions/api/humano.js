/** POST /api/humano { token } → cambia el resultado de Turnstile por un pase de una hora para enviar sin cuenta (functions/_lib/escudo.js). */
import { canjear } from '../_lib/escudo.js';

export async function onRequestPost({ request, env }) {
  if (!env.DB) return Response.json({ error: 'Base de datos no configurada' }, { status: 500 });
  const t = await request.text();
  let b = {};
  try { b = t.length < 4000 ? JSON.parse(t) || {} : {}; } catch { /* sin token */ }
  return canjear(request, env, env.DB, b.token);
}
