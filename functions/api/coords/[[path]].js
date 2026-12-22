/**
 * Correcciones de coordenadas decididas en /admin/trazados/. No escribe en la hoja: guarda qué hay que
 * cambiar y lo devuelve como lista de celdas (fila, columna, valor nuevo) para aplicarlo después
 * (a mano, con la IA y el conector de Google Sheets o con un Apps Script).
 *
 *   GET    /api/coords             → { fixes: { <id>: { row, action, start, end, loop, note, status, updated } } }
 *   GET    /api/coords/export      → { cells: [{ id, row, column, value, before }], points: [...], fixes: [...] }  (solo «pendiente»)
 *   PUT    /api/coords/<id>        → guarda la decisión de un tramo
 *   POST   /api/coords/applied     → { ids: [...] } marca como aplicadas en la hoja
 *   DELETE /api/coords/<id>        → borra la decisión (vuelve a «sin decidir»)
 *
 * Todo requiere ADMIN_TOKEN. Tabla `coord_fixes` en la D1 (binding DB).
 *
 * action: start | end | both | invert | keep (la hoja está bien) | loop (solo marcar ruta circular) | manual | alts (solo puntos alternativos)
 * alts: embarques y desembarques alternativos [{ type: putin|takeout, name, p: [lat, lon] }] → filas nuevas de la pestaña «Puntos» (124)
 * status: pendiente (por aplicar en la hoja) | aplicado | ok (no hay que tocar la hoja)
 */
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const ACTIONS = new Set(['start', 'end', 'both', 'invert', 'keep', 'loop', 'manual', 'alts']);
// Columnas de la pestaña «Rutas». «Circular» todavía no existe en la hoja: hay que crearla para aplicar ese cambio.
const COL = { startLat: 'Latitud_inicio', startLon: 'Longitud_inicio', endLat: 'LatitudFin', endLon: 'LongitudFin', loop: 'Circular' };

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS coord_fixes (
    id TEXT PRIMARY KEY, row INTEGER, action TEXT, start TEXT, end TEXT, loop INTEGER,
    before TEXT, note TEXT, status TEXT, updated TEXT, alts TEXT)`).run();
  // Tablas creadas antes de la 124: sin la columna «alts».
  const { results } = await db.prepare('PRAGMA table_info(coord_fixes)').all();
  if (!results.some((c) => c.name === 'alts')) await db.prepare('ALTER TABLE coord_fixes ADD COLUMN alts TEXT').run();
}

function authorized(request, env) {
  const tok = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!env.ADMIN_TOKEN || !tok || tok.length !== env.ADMIN_TOKEN.length) return false;
  return crypto.subtle.timingSafeEqual
    ? crypto.subtle.timingSafeEqual(new TextEncoder().encode(tok), new TextEncoder().encode(env.ADMIN_TOKEN))
    : tok === env.ADMIN_TOKEN;
}

const point = (p) => (Array.isArray(p) && p.length === 2 && p.every((x) => Number.isFinite(Number(x)))
  && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 ? [Number(Number(p[0]).toFixed(6)), Number(Number(p[1]).toFixed(6))] : null);
const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const row = (r) => ({
  row: r.row, action: r.action, start: parse(r.start), end: parse(r.end), loop: r.loop == null ? null : !!r.loop,
  alts: parse(r.alts), before: parse(r.before), note: r.note || '', status: r.status, updated: r.updated,
});

const ALT_TYPE = { putin: 'Embarque alternativo', takeout: 'Desembarque alternativo' };
const cleanAlts = (v) => (Array.isArray(v) ? v : []).slice(0, 6)
  .map((a) => ({ type: ALT_TYPE[a?.type] ? a.type : null, name: String(a?.name || '').trim().slice(0, 90) || null, p: point(a?.p) }))
  .filter((a) => a.type && a.p);
/** Filas nuevas de la pestaña «Puntos» (el PK lo calcula la sincronización). */
const pointRows = (id, f) => (f.alts || []).map((a) => ({ id, tipo: ALT_TYPE[a.type], nombre: a.name || '', lat: a.p[0], lon: a.p[1], publicar: 's' }));

/** Celdas que hay que escribir en la hoja para una decisión. */
function cells(id, f) {
  const out = [];
  const b = f.before || {};
  const put = (column, value, before) => out.push({ id, row: f.row, column, value, before: before ?? null });
  if (f.start) { put(COL.startLat, f.start[0], b.start?.[0]); put(COL.startLon, f.start[1], b.start?.[1]); }
  if (f.end) { put(COL.endLat, f.end[0], b.end?.[0]); put(COL.endLon, f.end[1], b.end?.[1]); }
  if (f.loop != null) put(COL.loop, f.loop ? 's' : 'n', null);
  return out;
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (!env.ADMIN_TOKEN) return json({ error: 'Falta la variable ADMIN_TOKEN en Cloudflare' }, 503);
  if (!authorized(request, env)) return json({ error: 'no autorizado' }, 401);
  await ensure(db);
  const key = (params.path || [])[0] || '';
  const m = request.method;

  if (m === 'GET' && (!key || key === 'export')) {
    const { results } = await db.prepare('SELECT * FROM coord_fixes').all();
    const fixes = Object.fromEntries(results.map((r) => [r.id, row(r)]));
    if (!key) return json({ fixes });
    const pend = Object.entries(fixes).filter(([, f]) => f.status === 'pendiente').sort((a, b) => (a[1].row || 0) - (b[1].row || 0));
    return json({
      sheet: 'Rutas', generated: new Date().toISOString(),
      help: 'Escribir cada «value» en la columna «column» de la fila «row» de la pestaña Rutas (comprobar antes que la fila es el tramo «id»: columna id). Cada «point» es una fila nueva de la pestaña Puntos. Después, POST /api/coords/applied con los id.',
      fixes: pend.map(([id, f]) => ({ id, ...f })),
      cells: pend.flatMap(([id, f]) => cells(id, f)),
      points: pend.flatMap(([id, f]) => pointRows(id, f)),
    });
  }

  if (m === 'POST' && key === 'applied') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON no válido' }, 400); }
    const ids = (Array.isArray(body.ids) ? body.ids : []).filter((x) => typeof x === 'string').slice(0, 1000);
    const now = new Date().toISOString();
    for (const id of ids) await db.prepare("UPDATE coord_fixes SET status = 'aplicado', updated = ? WHERE id = ? AND status = 'pendiente'").bind(now, id).run();
    return json({ ok: true, n: ids.length });
  }

  if (!/^[a-z0-9-]{1,120}$/.test(key)) return json({ error: 'id no válido' }, 400);

  if (m === 'PUT') {
    let body;
    try { body = await request.json(); } catch { return json({ error: 'JSON no válido' }, 400); }
    const action = ACTIONS.has(body.action) ? body.action : null;
    if (!action) return json({ error: 'acción no válida' }, 400);
    const start = point(body.start), end = point(body.end);
    const loop = body.loop == null ? null : body.loop ? 1 : 0;
    if (['start', 'both', 'invert'].includes(action) && !start) return json({ error: 'falta el embarque' }, 400);
    if (['end', 'both', 'invert'].includes(action) && !end) return json({ error: 'falta el desembarque' }, 400);
    const alts = cleanAlts(body.alts);
    if (action === 'alts' && !alts.length) return json({ error: 'faltan los puntos alternativos' }, 400);
    const touchesSheet = !!(start || end || loop != null || alts.length);
    const status = action === 'keep' && !touchesSheet ? 'ok' : 'pendiente';
    const before = { start: point(body.before?.start), end: point(body.before?.end) };
    await db.prepare(`INSERT INTO coord_fixes (id, row, action, start, end, loop, before, note, status, updated, alts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET row = excluded.row, action = excluded.action, start = excluded.start, end = excluded.end, loop = excluded.loop,
      before = excluded.before, note = excluded.note, status = excluded.status, updated = excluded.updated, alts = excluded.alts`)
      .bind(key, Number(body.row) || null, action, start ? JSON.stringify(start) : null, end ? JSON.stringify(end) : null, loop,
        JSON.stringify(before), String(body.note || '').slice(0, 500), status, new Date().toISOString(), alts.length ? JSON.stringify(alts) : null).run();
    return json({ ok: true, id: key, status });
  }
  if (m === 'DELETE') {
    await db.prepare('DELETE FROM coord_fixes WHERE id = ?').bind(key).run();
    return json({ ok: true });
  }
  return json({ error: 'método no permitido' }, 405);
}
