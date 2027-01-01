/**
 * Errores de la hoja · datos privados para /admin/hoja/ (tarea 123). No escribe en la hoja.
 *
 *   POST   /api/hoja/data        la sincronización deja aquí la lista. OIDC del workflow sync-data.yml (o ADMIN_TOKEN).
 *   GET    /api/hoja             → { data, marks }                              Zona «hoja».
 *   GET    /api/hoja/ficha/<fila> → { s, d } cómo quedaría la ficha de una fila que no la tiene. Zona «hoja».
 *   GET    /api/hoja/summary     → { total, counts, updated } (portada)         Zona «hoja».
 *   PUT    /api/hoja/marks/<key> { mark: 'luego' | 'no-tramo', note }           Zona «hoja».
 *   DELETE /api/hoja/marks/<key> quita la marca                                 Zona «hoja».
 */
import { allowed, deny } from '../../_lib/auth.js';
import { inspectIngestOIDC } from '../../_lib/ingest-oidc.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const MARKS = new Set(['luego', 'no-tramo']);

async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS sheet_issues (key TEXT PRIMARY KEY, body TEXT, updated TEXT)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS sheet_marks (key TEXT PRIMARY KEY, mark TEXT, note TEXT, updated TEXT)').run();
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  const [area = '', key = ''] = params.path || [];
  const m = request.method;

  if (m === 'POST' && area === 'data') {
    const admin = await allowed(request, env, 'hoja');
    const reason = admin ? null : await inspectIngestOIDC(request, 'hoja', { env });
    if (reason !== null) return json({ error: 'no autorizado', reason }, 401);
    const text = await request.text();
    if (text.length > 1_800_000) return json({ error: 'demasiado grande' }, 413);
    let data;
    try { data = JSON.parse(text); } catch { return json({ error: 'JSON no válido' }, 400); }
    const auth = admin ? 'admin' : 'oidc';
    if (data?.probe === true) return json({ ok: true, auth });
    // Una lectura fallida de la hoja no debe borrar la lista anterior.
    if (!Array.isArray(data?.rows) || !(data.checked > 0)) return json({ error: 'Datos incompletos; se conserva la última lista' }, 400);
    await ensure(db);
    // Las fichas de prueba van aparte: la lista se lee entera en cada visita y ellas, de una en una.
    const { fichas, ...list } = data, at = new Date().toISOString();
    const save = (key, body) => db.prepare('INSERT INTO sheet_issues (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated').bind(key, body, at).run();
    await save('data', JSON.stringify(list));
    if (fichas) await save('fichas', JSON.stringify(fichas));
    return json({ ok: true, auth, rows: data.rows.length });
  }

  const no = await deny(request, env, 'hoja');
  if (no) return no;
  await ensure(db);

  if (m === 'GET' && (!area || area === 'summary')) {
    const row = await db.prepare('SELECT body FROM sheet_issues WHERE key = ?').bind('data').first();
    const data = row?.body ? JSON.parse(row.body) : null;
    const { results } = await db.prepare('SELECT key, mark, note, updated FROM sheet_marks').all();
    const marks = Object.fromEntries((results || []).map((r) => [r.key, { mark: r.mark, note: r.note || '', updated: r.updated }]));
    if (!area) return json({ data, marks });
    const open = (data?.rows || []).filter((x) => !marks[x.key] && !x.idea);
    const counts = {};
    for (const x of open) for (const q of x.issues) counts[q.k] = (counts[q.k] || 0) + 1;
    return json({ total: data ? open.length : null, counts, auto: data?.auto?.length || 0, updated: data?.updated || null });
  }
  if (m === 'GET' && area === 'ficha') {
    const row = /^\d{1,6}$/.test(key) ? await db.prepare('SELECT body FROM sheet_issues WHERE key = ?').bind('fichas').first() : null;
    const f = row?.body ? JSON.parse(row.body)[key] : null;
    return f ? json(f) : json({ error: 'no encontrado' }, 404);
  }
  if (area === 'marks') {
    if (!/^[a-z0-9-]{1,160}$/.test(key)) return json({ error: 'id no válido' }, 400);
    if (m === 'PUT') {
      let b;
      try { b = await request.json(); } catch { return json({ error: 'JSON no válido' }, 400); }
      if (!MARKS.has(b?.mark)) return json({ error: 'marca no válida' }, 400);
      await db.prepare('INSERT INTO sheet_marks (key, mark, note, updated) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET mark = excluded.mark, note = excluded.note, updated = excluded.updated')
        .bind(key, b.mark, String(b.note || '').slice(0, 300), new Date().toISOString()).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') { await db.prepare('DELETE FROM sheet_marks WHERE key = ?').bind(key).run(); return json({ ok: true }); }
    return json({ error: 'método no permitido' }, 405);
  }
  return json({ error: 'no encontrado' }, 404);
}
