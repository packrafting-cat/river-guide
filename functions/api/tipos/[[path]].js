/**
 * Tipo de río, tipo de kayak y suministro por revisar (/admin/tipos/). La lista de dudas está en public/admin/tipos/dudas.json.
 *
 *   GET    /api/tipos       → { tipos: { <id del tramo>: { yes[], no[], updated } } }  (público: son datos de la ficha; lo lee la sincronización)
 *   PUT    /api/tipos       { items: [{ id, yes[], no[] }] }                            Zona «hoja».
 *   DELETE /api/tipos/<id>  vuelve a dejarlo por revisar                                Zona «hoja».
 *
 * Lo confirmado (yes) se suma a lo que diga la hoja en la siguiente sincronización. No escribe en la hoja.
 */
import { deny } from '../../_lib/auth.js';
import { CHARACTER } from '../../../public/js/caracter.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const TAGS = new Set(Object.values(CHARACTER).flatMap((g) => Object.keys(g.tags))), ID = /^[a-z0-9-]{1,160}$/;
const list = (v) => (Array.isArray(v) ? [...new Set(v)].filter((x) => TAGS.has(x)) : []);

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  await db.prepare('CREATE TABLE IF NOT EXISTS river_tags (id TEXT PRIMARY KEY, yes TEXT, no TEXT, updated TEXT)').run();
  const id = (params.path || [])[0] || '', m = request.method;
  if (m === 'GET' && !id) {
    const { results } = await db.prepare('SELECT id, yes, no, updated FROM river_tags ORDER BY id').all();
    return json({ tipos: Object.fromEntries((results || []).map((r) => [r.id, { yes: JSON.parse(r.yes || '[]'), no: JSON.parse(r.no || '[]'), updated: r.updated }])) });
  }
  const stop = await deny(request, env, 'hoja');
  if (stop) return stop;
  if (m === 'PUT' && !id) {
    let b;
    try { b = await request.json(); } catch { return json({ error: 'JSON no válido' }, 400); }
    const items = (Array.isArray(b?.items) ? b.items : []).slice(0, 200).map((x) => ({ id: String(x?.id || ''), yes: list(x?.yes), no: list(x?.no) }));
    if (!items.length || items.some((x) => !ID.test(x.id) || !(x.yes.length + x.no.length) || x.yes.some((t) => x.no.includes(t)))) return json({ error: 'datos no válidos' }, 400);
    const now = new Date().toISOString();
    await db.batch(items.map((x) => db.prepare('INSERT INTO river_tags (id, yes, no, updated) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET yes = excluded.yes, no = excluded.no, updated = excluded.updated').bind(x.id, JSON.stringify(x.yes), JSON.stringify(x.no), now)));
    return json({ ok: true, saved: items.length, updated: now });
  }
  if (m === 'DELETE' && ID.test(id)) { await db.prepare('DELETE FROM river_tags WHERE id = ?').bind(id).run(); return json({ ok: true }); }
  return json({ error: 'método no permitido' }, 405);
}
