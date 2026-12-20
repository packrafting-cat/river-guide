/**
 * Compañeros de ruta · datos privados para /admin/companeros/.
 *
 *   POST /api/companions/data       la sincronización deja aquí la lista completa (todos los nombres, texto libre,
 *                                   notas). Authorization: Bearer FLOW_INGEST_TOKEN (o ADMIN_TOKEN).
 *   GET  /api/companions/data       la lee el panel. Requiere ADMIN_TOKEN.
 *   GET  /api/companions/decisions  decisiones guardadas en el panel (publicar, avatar, fusiones, listas por fila).
 *   PUT  /api/companions/decisions  guarda las decisiones. Requiere ADMIN_TOKEN.
 *
 * Nada de esto es público: la web solo usa /data/companeros.json, con los compañeros que tienen Publicar = s.
 */
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const tokenOf = (request) => (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
function same(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(x, y) : a === b;
}
const isAdmin = (request, env) => same(tokenOf(request), String(env.ADMIN_TOKEN || '').trim());
const isIngest = (request, env) => isAdmin(request, env) || same(tokenOf(request), String(env.FLOW_INGEST_TOKEN || '').trim());

async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)').run();
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  const key = (params.path || [])[0] || '';
  if (!['data', 'decisions'].includes(key)) return json({ error: 'no encontrado' }, 404);
  await ensure(db);
  const m = request.method;

  if (m === 'POST' && key === 'data') {
    // Sin revelar la clave: solo si la variable existe en Cloudflare, para diagnosticar desde el registro de la Action.
    if (!isIngest(request, env)) return json({ error: 'no autorizado', ingestConfigured: !!env.FLOW_INGEST_TOKEN, adminConfigured: !!env.ADMIN_TOKEN }, 401);
    const text = await request.text();
    if (text.length > 4_000_000) return json({ error: 'demasiado grande' }, 413);
    try { JSON.parse(text); } catch { return json({ error: 'JSON no válido' }, 400); }
    await db.prepare('INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated')
      .bind('data', text, new Date().toISOString()).run();
    return json({ ok: true });
  }
  if (!env.ADMIN_TOKEN) return json({ error: 'Falta la variable ADMIN_TOKEN en Cloudflare' }, 503);
  if (!isAdmin(request, env)) return json({ error: 'no autorizado' }, 401);

  if (m === 'GET') {
    const r = await db.prepare('SELECT body, updated FROM companions_admin WHERE key = ?').bind(key).first();
    return new Response(r?.body || (key === 'data' ? '{"companions":[],"rows":[]}' : '{}'), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-updated': r?.updated || '' } });
  }
  if (m === 'PUT' && key === 'decisions') {
    const text = await request.text();
    if (text.length > 1_000_000) return json({ error: 'demasiado grande' }, 413);
    try { JSON.parse(text); } catch { return json({ error: 'JSON no válido' }, 400); }
    await db.prepare('INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated')
      .bind('decisions', text, new Date().toISOString()).run();
    return json({ ok: true });
  }
  return json({ error: 'método no permitido' }, 405);
}
