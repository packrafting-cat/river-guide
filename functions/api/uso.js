/** GET /api/uso?h=24 → quién gasta las peticiones de la guía, por robot, ruta y red (functions/_lib/uso.js). Público, sin datos de nadie. */
import { usage } from '../_lib/uso.js';
export async function onRequestGet({ request, env }) {
  if (!env.DB) return Response.json({ error: 'Falta la base de datos (binding DB)' }, { status: 500 });
  const h = Math.min(Math.max(Number(new URL(request.url).searchParams.get('h')) || 24, 1), 168);
  return Response.json(await usage(env.DB, h), { headers: { 'cache-control': 'no-store' } });
}
