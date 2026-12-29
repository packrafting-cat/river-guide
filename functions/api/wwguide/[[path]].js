/**
 * Decisiones sobre los tramos de whitewater.guide (/admin/wwguide/). Zona «hoja». Los candidatos son estáticos
 * (/data/wwguide-candidatos.json, los deja la Action «Auditorías externas»). Los elegidos salen en el mapa con la sincronización de cada hora. No escribe en la hoja.
 *
 *   GET  /api/wwguide           → { decisions: { <uuid>: { a, t, d } } }   a acción, t ficha nuestra, d fecha
 *   GET  /api/wwguide/summary   → { counts }
 *   GET  /api/wwguide/capa      → { uuids } PÚBLICO: los elegidos; lo lee la sincronización (scripts/wwguide-capa.mjs)
 *   POST /api/wwguide           { items: [{ uuid, action, target? }] }     hasta 300; action: add, same, later, discard, none
 */
import { deny } from '../../_lib/auth.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, ACTIONS = ['add', 'same', 'later', 'discard', 'none'], MAX = 300;

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (request.method === 'GET' && params.path?.[0] === 'capa') {
    const { results } = await db.prepare("SELECT uuid FROM wwguide_decisions WHERE action = 'add' ORDER BY uuid").all().catch((e) => { if (/no such table/i.test(e.message)) return { results: [] }; throw e; });
    return json({ uuids: results.map((r) => r.uuid) });
  }
  const no = await deny(request, env, 'hoja');
  if (no) return no;
  await db.prepare('CREATE TABLE IF NOT EXISTS wwguide_decisions (uuid TEXT PRIMARY KEY, action TEXT NOT NULL, target TEXT, updated TEXT NOT NULL)').run();
  const [area = ''] = params.path || [], m = request.method;
  if (m === 'GET' && !area) {
    const { results } = await db.prepare('SELECT uuid, action, target, updated FROM wwguide_decisions').all();
    return json({ decisions: Object.fromEntries(results.map((r) => [r.uuid, { a: r.action, t: r.target || '', d: r.updated }])) });
  }
  if (m === 'GET' && area === 'summary') {
    const { results } = await db.prepare('SELECT action, COUNT(*) AS n FROM wwguide_decisions GROUP BY action').all();
    return json({ counts: Object.fromEntries(results.map((r) => [r.action, r.n])) });
  }
  if (m !== 'POST' || area) return json({ error: 'no existe' }, 404);
  const b = await request.json().catch(() => null);
  if (!Array.isArray(b?.items) || !b.items.length || b.items.length > MAX) return json({ error: `se esperaba una lista de 1 a ${MAX} elementos` }, 400);
  const items = b.items.map((x) => ({ uuid: String(x?.uuid || '').toLowerCase(), action: x?.action, target: x?.action === 'same' ? String(x?.target || '') : '' }));
  if (items.some((x) => !UUID.test(x.uuid) || !ACTIONS.includes(x.action) || (x.action === 'same' && !/^[a-z0-9-]{1,160}$/.test(x.target)))) return json({ error: 'datos no válidos' }, 400);
  const at = new Date().toISOString();
  // Dos sentencias para toda la tanda: D1 limita las consultas por petición.
  const list = JSON.stringify(items);
  await db.prepare(`INSERT INTO wwguide_decisions (uuid, action, target, updated)
    SELECT json_extract(value, '$.uuid'), json_extract(value, '$.action'), json_extract(value, '$.target'), ? FROM json_each(?) WHERE true
    ON CONFLICT(uuid) DO UPDATE SET action = excluded.action, target = excluded.target, updated = excluded.updated`).bind(at, list).run();
  await db.prepare("DELETE FROM wwguide_decisions WHERE action = 'none'").run();
  return json({ ok: true, saved: items.length, updated: at });
}
