/**
 * Fotos elegidas con el asistente (/admin/fotos/): imagen destacada y galería de cada tramo.
 * Solo se guarda lo mínimo: las URL directas de Google Fotos (lh3…, sin sufijo de tamaño).
 *
 *   GET    /api/picks          → { picks: { <clave>: { row, feature, gallery[], updated } } }  (público)
 *   PUT    /api/picks/<clave>  → guarda { row, feature, gallery[] }        (requiere ADMIN_TOKEN)
 *   DELETE /api/picks/<clave>  → borra (deshacer)                          (requiere ADMIN_TOKEN)
 *
 * <clave> es el id fijo del tramo o «fila-N» si la fila no tiene id.
 * ADMIN_TOKEN: variable secreta del proyecto de Cloudflare Pages (Settings → Variables and Secrets).
 */
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const LH3 = /^https:\/\/lh3\.googleusercontent\.com\/pw\/[\w-]+$/;

async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS picks (key TEXT PRIMARY KEY, row INTEGER, feature TEXT, gallery TEXT, updated TEXT)').run();
  // «force»: la destacada elegida sustituye también a una imagen propia de la hoja.
  try { await db.prepare('ALTER TABLE picks ADD COLUMN force INTEGER DEFAULT 0').run(); } catch { /* ya existe */ }
}

function authorized(request, env) {
  const tok = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  return env.ADMIN_TOKEN && tok && tok.length === env.ADMIN_TOKEN.length && crypto.subtle.timingSafeEqual
    ? crypto.subtle.timingSafeEqual(new TextEncoder().encode(tok), new TextEncoder().encode(env.ADMIN_TOKEN))
    : !!env.ADMIN_TOKEN && tok === env.ADMIN_TOKEN;
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  await ensure(db);
  const key = (params.path || [])[0] || '';
  const m = request.method;

  if (m === 'GET' && !key) {
    const { results } = await db.prepare('SELECT key, row, feature, gallery, updated, force FROM picks').all();
    const picks = {};
    for (const r of results) picks[r.key] = { row: r.row, feature: r.feature, gallery: JSON.parse(r.gallery || '[]'), updated: r.updated, ...(r.force ? { force: 1 } : {}) };
    return json({ picks });
  }
  if (m === 'GET' && key === 'auth') {
    if (!env.ADMIN_TOKEN) return json({ ok: false, error: 'Falta la variable ADMIN_TOKEN en Cloudflare' }, 503);
    return json({ ok: authorized(request, env) }, authorized(request, env) ? 200 : 401);
  }
  if (!/^[a-z0-9-]{1,120}$/.test(key)) return json({ error: 'clave no válida' }, 400);
  if (!env.ADMIN_TOKEN) return json({ error: 'Falta la variable ADMIN_TOKEN en Cloudflare' }, 503);
  if (!authorized(request, env)) return json({ error: 'no autorizado' }, 401);

  if (m === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON no válido' }, 400); }
    const feature = body.feature && LH3.test(body.feature) ? body.feature : null;
    const gallery = (Array.isArray(body.gallery) ? body.gallery : []).filter((u) => typeof u === 'string' && LH3.test(u)).slice(0, 200);
    if (!feature && !gallery.length) return json({ error: 'nada que guardar' }, 400);
    await db.prepare('INSERT INTO picks (key, row, feature, gallery, updated, force) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET row = excluded.row, feature = excluded.feature, gallery = excluded.gallery, updated = excluded.updated, force = excluded.force')
      .bind(key, Number(body.row) || null, feature, JSON.stringify(gallery), new Date().toISOString(), body.force ? 1 : 0).run();
    return json({ ok: true, key, gallery: gallery.length });
  }
  if (m === 'DELETE') {
    await db.prepare('DELETE FROM picks WHERE key = ?').bind(key).run();
    return json({ ok: true });
  }
  return json({ error: 'método no permitido' }, 405);
}
