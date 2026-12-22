/**
 * Compañeros de ruta · datos privados para /admin/companeros/.
 *
 *   POST /api/companions/data       la sincronización deja aquí la lista completa (todos los nombres, texto libre,
 *                                   notas). Authorization: Bearer OIDC del workflow sync-data.yml (o ADMIN_TOKEN).
 *   GET  /api/companions/data       la lee el panel. Requiere ADMIN_TOKEN.
 *   GET  /api/companions/decisions  decisiones guardadas en el panel (publicar, avatar, fusiones, listas por fila).
 *   PUT  /api/companions/decisions  guarda las decisiones. Requiere ADMIN_TOKEN.
 *   GET  /api/companions/public-lists  ríos favoritos y ríos donde quiere ir, aprobados para la ficha pública.
 *
 * Nada de lo demás es público: la web solo usa /data/companeros.json, con los compañeros que tienen Publicar = s.
 */
import { photoId, normalizePhotoSelection, publicPhotoSelections } from '../../_lib/companion-photos.js';
import { publicLists } from '../../_lib/companion-lists.js';
import { inspectIngestOIDC } from '../../_lib/ingest-oidc.js';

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

async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)').run();
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  const key = (params.path || [])[0] || '';
  if (!['data', 'decisions', 'photos', 'public-photos', 'public-lists'].includes(key)) return json({ error: 'no encontrado' }, 404);
  const m = request.method;

  if (m === 'POST' && key === 'data') {
    const admin = isAdmin(request, env);
    const reason = admin ? null : await inspectIngestOIDC(request, 'companions', { env });
    const oidc = !admin && reason === null;
    if (!admin && !oidc) return json({ error: 'no autorizado', reason }, 401);
    const text = await request.text();
    if (text.length > 4_000_000) return json({ error: 'demasiado grande' }, 413);
    let data;
    try { data = JSON.parse(text); } catch { return json({ error: 'JSON no válido' }, 400); }
    const auth = oidc ? 'oidc' : 'admin';
    if (data?.probe === true) return json({ ok: true, auth });
    if (!Array.isArray(data?.companions) || !data.companions.length || !Array.isArray(data.rows)) return json({ error: 'Datos incompletos; se conserva la última sincronización' }, 400);
    await ensure(db);
    const updated = new Date().toISOString();
    await db.prepare('INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated')
      .bind('data', text, updated).run();
    // Confirmación de lo que quedó guardado en D1 sin devolver nombres, notas ni otros datos privados.
    const saved = await db.prepare('SELECT body, updated FROM companions_admin WHERE key = ?').bind('data').first();
    if (!saved || saved.body !== text) return json({ error: 'No se pudo confirmar la escritura' }, 500);
    return json({ ok: true, auth, companions: data.companions.length, rows: data.rows.length, updated: saved.updated });
  }
  // Only confirmed photos for companions from the published Sheet roster are exposed.
  // Never return private album URLs or notes from this endpoint.
  const read = async (k) => {
    const row = await db.prepare('SELECT body FROM companions_admin WHERE key = ?').bind(k).first();
    return row?.body ? JSON.parse(row.body) : {};
  };
  const byPrefix = async (prefix) => {
    const rows = await db.prepare('SELECT key, body FROM companions_admin WHERE key LIKE ?').bind(prefix + '%').all();
    return Object.fromEntries((rows.results || []).map(x => [x.key.slice(prefix.length), JSON.parse(x.body)]));
  };
  const photos = () => byPrefix('photo:');
  if (key === 'public-lists') {
    if (m !== 'GET') return json({ error: 'método no permitido' }, 405);
    await ensure(db);
    const [data, decisions, lists] = await Promise.all([read('data'), read('decisions'), byPrefix('lists:')]);
    return json(publicLists(lists, data.companions, decisions.comp));
  }
  if (key === 'public-photos') {
    if (m !== 'GET') return json({error: 'método no permitido'}, 405);
    await ensure(db);
    const [data, decisions, selected] = await Promise.all([read('data'),read('decisions'),photos()]);
    return json(publicPhotoSelections(selected, data.companions, decisions.comp));
  }
  if (!env.ADMIN_TOKEN) return json({ error: 'Falta la variable ADMIN_TOKEN en Cloudflare' }, 503);
  if (!isAdmin(request, env)) return json({ error: 'no autorizado' }, 401);
  await ensure(db);

  if (key === 'photos') {
    if (m === 'GET') return json(await photos());
    if (m !== 'PUT') return json({error: 'método no permitido'}, 405);
    const text = await request.text();
    if (text.length > 100_000) return json({error:'demasiado grande'},413);
    let input;
    try { input = JSON.parse(text); } catch { return json({error:'JSON no válido'},400); }
    const id = input?.id, selection = normalizePhotoSelection(input?.selection);
    if (!photoId(id) || !selection) return json({error:'selección no válida'},400);
    const data = await read('data');
    if (!data.companions?.some(c=>c.id === id)) return json({error:'compañero no encontrado'},404);
    const record = 'photo:' + id;
    // Merge top-level photo fields atomically, retaining independent avatar/gallery choices.
    await db.prepare("INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = CASE WHEN json_type(excluded.body, '$.avatar') IS NOT NULL AND json_type(excluded.body, '$.gallery') IS NOT NULL THEN excluded.body WHEN json_type(excluded.body, '$.avatar') IS NOT NULL THEN json_set(companions_admin.body, '$.avatar', json_extract(excluded.body, '$.avatar')) ELSE json_set(companions_admin.body, '$.gallery', json_extract(excluded.body, '$.gallery')) END, updated = excluded.updated")
      .bind(record, JSON.stringify(selection), new Date().toISOString()).run();
    return json({ok:true, selection:await read(record)});
  }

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

