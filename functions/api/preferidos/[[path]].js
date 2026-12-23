/**
 * Top 5 de ríos, tramos y expediciones (_lib/favorites.js).
 *
 *   GET    /api/preferidos                → { cats: { <cat>: { voters, top } }, awards, figures } resultado de la comunidad (público)
 *   GET    /api/preferidos/ficha/<id>     → { picks } top 5 de un compañero que ha querido publicarlo (público)
 *   GET    /api/preferidos/mios           → { picks, profile, show } los míos; show: sale en mi ficha sin pedirlo (cuenta)
 *   PUT    /api/preferidos/mios           { cat, items, show? } cambia una categoría            (cuenta)
 *   DELETE /api/preferidos/ficha          deja de enseñarlos en mi ficha                        (cuenta)
 */
import { whoami } from '../../_lib/auth.js';
import { awardsByYear, closeYear, community, ensureFavorites, figures, hideFromProfile, known, picksOf, picksOfCompanion, profileOf, savePicks, showByDefault } from '../../_lib/favorites.js';

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
const fail = (error, status = 400) => json({ error }, status);

export async function onRequest({ request, env, params }) {
  const db = env.DB, [area = '', id] = params.path || [], m = request.method, t = new Date().toISOString();
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  try {
    await ensureFavorites(db);
    if (!area && m === 'GET') {
      const cats = await community(db);
      await closeYear(db, cats, t);
      const [awards, f] = await Promise.all([awardsByYear(db), figures(db)]);
      return json({ cats, awards, figures: f }, 200, { 'cache-control': 'public, max-age=60' });
    }
    if (area === 'ficha' && id && m === 'GET') return json({ picks: await picksOfCompanion(db, id) });
    const who = await whoami(request, env);
    if (!who?.id) return fail('Entra en tu cuenta.', 401);
    if (area === 'ficha' && !id && m === 'DELETE') { await hideFromProfile(db, who.id); return json({ ok: true }); }
    if (area !== 'mios' || id) return fail('no encontrado', 404);
    if (m === 'GET') return json({ picks: await picksOf(db, who.id), profile: await profileOf(db, who.id), show: await showByDefault(db, who.id) });
    if (m !== 'PUT') return fail('método no permitido', 405);
    const b = await request.json().catch(() => null) || {};
    const r = await savePicks(db, who.id, b.cat, b.items, (cat, items) => known(env, request, cat, items), t, b.show === true);
    return r.error ? fail(r.error) : json({ ok: true, show: await showByDefault(db, who.id) });
  } catch (e) { console.error('preferidos:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
