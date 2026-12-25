/**
 * GET /api/pendiente → { total, items: [{ n, text, url, days }] }: lo que espera revisión, de las zonas que lleva quien pregunta.
 * Es la misma cuenta que el resumen diario (_lib/digest.js). La enseña la barra de /admin/ (admin/barra.js). Sin sesión del equipo, 401.
 */
import { canRole, whoami } from '../_lib/auth.js';
import { pendingWork } from '../_lib/digest.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: 'Base de datos no configurada' }, 500);
  const who = await whoami(request, env);
  if (!who || who.role === 'user') return json({ error: 'No autorizado' }, 401);
  const work = (await pendingWork(env.DB)).filter((x) => canRole(who.role, x.area));
  return json({
    total: work.reduce((n, x) => n + x.n, 0),
    items: work.map((x) => ({ n: x.n, text: x.n === 1 ? x.one : x.many, url: x.url, days: Math.max(0, Math.floor((Date.now() - Date.parse(x.oldest)) / 864e5)) || 0 })),
  });
}
