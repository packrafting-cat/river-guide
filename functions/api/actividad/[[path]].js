/**
 * Uso de la guía con cuenta (_lib/activity.js).
 *
 *   GET /api/actividad/top   → { year, people, min, lists } los más activos del año que han aceptado salir (público)
 *   GET /api/actividad       → { on, public, show, owner, name } lo mío                                        (cuenta)
 *   PUT /api/actividad       { on, show } contar o no mi actividad, y salir o no en el top               (cuenta)
 */
import { whoami } from '../../_lib/auth.js';
import { activityAdmin, activityTop, saveSettings, settingsOf } from '../../_lib/activity.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const fail = (error, status = 400) => json({ error }, status);

export async function onRequest({ request, env, params }) {
  const db = env.DB, path = (params.path || []).join('/'), m = request.method;
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  try {
    if (path === 'top' && m === 'GET') return json(await activityTop(db));
    if (path === 'admin' && m === 'GET') {
      const who = await whoami(request, env);
      if (!who?.id) return fail('Entra en tu cuenta.', 401);
      if (who.role !== 'owner') return fail('Solo el responsable puede consultar la actividad por cuenta.', 403);
      return json(await activityAdmin(db));
    }
    if (path) return fail('no encontrado', 404);
    const who = await whoami(request, env);
    if (!who?.id) return fail('Entra en tu cuenta.', 401);
    const owner = who.role === 'owner';
    if (m === 'GET') return json({ ...await settingsOf(db, who.id), owner, name: who.name });
    if (m !== 'PUT') return fail('método no permitido', 405);
    const b = await request.json().catch(() => null) || {};
    if (typeof b.on !== 'boolean' || typeof b.show !== 'boolean') return fail('Datos no válidos.');
    return json(await saveSettings(db, who.id, { on: b.on, show: b.show && !owner }));
  } catch (e) { console.error('actividad:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
