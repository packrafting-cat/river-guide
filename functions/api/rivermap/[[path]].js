/**
 * Decisiones sobre los tramos de RiverMap (/admin/rivermap/). Zona «hoja» (editor, o la clave de los procesos automáticos).
 * Los candidatos son estáticos (/data/rivermap-candidatos.json, los deja la Action «Auditorías externas»); aquí solo
 * se guarda qué se ha decidido. El Apps Script importar-rivermap.gs lo pasa a la hoja, que sigue siendo la base de datos.
 *
 *   GET  /api/rivermap            → { decisions: { <uuid>: { a, t, h, d, s, m } } }   a acción, t ficha, h huella, d fecha, s en la hoja, m aviso
 *   GET  /api/rivermap/summary    → { counts, pending }
 *   POST /api/rivermap            → { items: [{ uuid, action, target?, hash, light, data? }] }  hasta 300 de golpe
 *   GET  /api/rivermap/capa       → { source, sections } PÚBLICO: lo validado, para que salga en el mapa sin esperar a la hoja
 *   GET  /api/rivermap/export     → { orders: [...], more }                          (Apps Script)
 *   POST /api/rivermap/ack        → { items: [{ uuid, updated, op, msg? }] }          (Apps Script)
 */
import { deny } from '../../_lib/auth.js';
import { cleanItem, order } from '../../_lib/rivermap.js';
import { riverMapSection, RIVERMAP_SOURCE } from '../../../scripts/rivermap-layer.mjs';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const MAX = 300, PAGE = 150;
const DUE = "(exported IS NULL OR exported <> updated) AND (action IN ('add', 'variant', 'same') OR in_sheet = 1)";

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  // Lo único público: los tramos validados, con los mismos campos que /data/rivermap.json.
  if (request.method === 'GET' && params.path?.length === 1 && params.path[0] === 'capa') {
    // Se pide en cada visita al mapa: se guarda un minuto en la caché de Cloudflare para no leer la base de datos cada vez.
    const store = globalThis.caches?.default, key = new Request(new URL('/api/rivermap/capa', request.url));
    const hit = await store?.match(key);
    if (hit) return hit;
    const { results } = await db.prepare("SELECT uuid, action, target, light, data, updated, in_sheet FROM rivermap_decisions WHERE action IN ('add', 'variant', 'same')").all().catch(() => ({ results: [] }));
    const sections = results.filter((x) => x.action !== 'same').map((x) => riverMapSection(order(x)?.row || {})).filter(Boolean);
    const links = Object.fromEntries(results.filter((x) => x.action === 'same' && x.data).map((x) => [x.target, JSON.parse(x.data).id]));
    const res = new Response(JSON.stringify({ source: RIVERMAP_SOURCE, sections, links }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' } });
    await store?.put(key, res.clone());
    return res;
  }
  const no = await deny(request, env, 'hoja');
  if (no) return no;
  await db.prepare(`CREATE TABLE IF NOT EXISTS rivermap_decisions (uuid TEXT PRIMARY KEY, action TEXT NOT NULL, target TEXT, hash TEXT, light TEXT, data TEXT,
    updated TEXT NOT NULL, exported TEXT, in_sheet INTEGER NOT NULL DEFAULT 0, msg TEXT)`).run();
  const [area = ''] = params.path || [];
  const m = request.method;

  if (m === 'GET' && !area) {
    const { results } = await db.prepare('SELECT uuid, action, target, hash, updated, exported, msg FROM rivermap_decisions').all();
    return json({ decisions: Object.fromEntries(results.map((r) => [r.uuid, { a: r.action, t: r.target || '', h: r.hash, d: r.updated, s: r.exported === r.updated ? 1 : 0, m: r.msg || '' }])) });
  }
  if (m === 'GET' && area === 'summary') {
    const { results } = await db.prepare('SELECT action, COUNT(*) AS n FROM rivermap_decisions GROUP BY action').all();
    const due = await db.prepare(`SELECT COUNT(*) AS n FROM rivermap_decisions WHERE ${DUE}`).first();
    return json({ counts: Object.fromEntries(results.map((r) => [r.action, r.n])), pending: due.n });
  }
  if (m === 'GET' && area === 'export') {
    const { results } = await db.prepare(`SELECT * FROM rivermap_decisions WHERE ${DUE} ORDER BY updated, uuid LIMIT ${PAGE + 1}`).all();
    return json({ orders: results.slice(0, PAGE).map(order).filter(Boolean), more: results.length > PAGE });
  }
  if (m !== 'POST' || !['', 'ack'].includes(area)) return json({ error: 'no existe' }, 404);

  const b = await request.json().catch(() => null);
  if (!Array.isArray(b?.items) || !b.items.length || b.items.length > MAX) return json({ error: `se esperaba una lista de 1 a ${MAX} elementos` }, 400);

  if (area === 'ack') {
    const items = b.items.map((x) => ({ uuid: String(x?.uuid || ''), updated: String(x?.updated || ''), msg: String(x?.msg || '').slice(0, 300), op: String(x?.op || '') }));
    // Solo si no se ha cambiado mientras tanto: «updated» debe seguir siendo el que se exportó.
    const r = await db.prepare(`UPDATE rivermap_decisions SET exported = updated, msg = j.msg, in_sheet = CASE j.op WHEN 'guardar' THEN 1 WHEN 'quitar' THEN 0 ELSE in_sheet END
      FROM (SELECT json_extract(value, '$.uuid') AS uuid, json_extract(value, '$.updated') AS u, json_extract(value, '$.msg') AS msg, json_extract(value, '$.op') AS op FROM json_each(?)) AS j
      WHERE rivermap_decisions.uuid = j.uuid AND rivermap_decisions.updated = j.u`).bind(JSON.stringify(items)).run();
    // «quitar» y después enlazar: la orden de enlazar sigue pendiente.
    await db.prepare("UPDATE rivermap_decisions SET exported = NULL WHERE action = 'same' AND in_sheet = 0 AND uuid IN (SELECT json_extract(value, '$.uuid') FROM json_each(?) WHERE json_extract(value, '$.op') = 'quitar')").bind(JSON.stringify(items)).run();
    return json({ ok: true, changed: r.meta?.changes ?? null });
  }

  const items = b.items.map(cleanItem);
  const bad = items.findIndex((x) => !x);
  if (bad >= 0) return json({ error: `elemento ${bad + 1} no válido` }, 400); // todo o nada
  const at = new Date().toISOString();
  await db.prepare(`INSERT INTO rivermap_decisions (uuid, action, target, hash, light, data, updated)
    SELECT json_extract(value, '$.uuid'), json_extract(value, '$.action'), json_extract(value, '$.target'), json_extract(value, '$.hash'), json_extract(value, '$.light'), json_extract(value, '$.data'), ?
    FROM json_each(?) WHERE true
    ON CONFLICT(uuid) DO UPDATE SET action = excluded.action, target = excluded.target, hash = excluded.hash, light = excluded.light, data = excluded.data, updated = excluded.updated, msg = NULL`)
    .bind(at, JSON.stringify(items.map((x) => ({ ...x, data: x.data ? JSON.stringify(x.data) : null })))).run();
  await db.prepare("DELETE FROM rivermap_decisions WHERE action = 'none' AND in_sheet = 0").run();
  return json({ ok: true, saved: items.length, updated: at });
}
