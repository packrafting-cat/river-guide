/**
 * Mensajes destacados de la web (novedades, eventos y avisos importantes). Datos en D1 (tabla mensajes).
 *
 *   GET    /api/mensajes         → público: { messages } publicados y ya empezados, del último año, del más nuevo al más antiguo (90)
 *   GET    /api/mensajes/admin   → todos, también borradores y programados
 *   POST   /api/mensajes         → crea
 *   PUT    /api/mensajes/<id>    → guarda el mensaje entero
 *   DELETE /api/mensajes/<id>
 *   GET    /api/mensajes/leidos  → { ids } leídos por esta cuenta, o { ids: null } sin cuenta
 *   POST   /api/mensajes/leidos  → { ids } los apunta como leídos en la cuenta
 * Salvo la lista pública y lo leído de cada uno, todo necesita la zona «mensajes» (_lib/auth.js).
 */
import { deny, whoami } from '../../_lib/auth.js';
import { KINDS, LANGS, LIMITS, isLive, quiet, safeUrl } from '../../../public/js/mensajes-modelo.js';

const json = (data, status = 200, cache = 'no-store') => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
});
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
/** El día en España: los mensajes empiezan y acaban a medianoche de aquí, no en UTC. */
export const today = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(d);
const parse = (row) => ({ ...row, tr: JSON.parse(row.tr || '{}') });

/** Valida lo que llega del formulario → { m } o { error }. */
function read(b) {
  const m = { kind: b.kind, mode: b.mode, status: b.status, starts: String(b.starts ?? ''), ends: String(b.ends ?? '') };
  for (const k of ['title', 'body', 'cta']) m[k] = clean(b[k], LIMITS[k]);
  if (!m.title) return { error: 'Falta el título.' };
  if (!Object.hasOwn(KINDS, m.kind) || !['flotante', 'lista'].includes(m.mode) || !['draft', 'published'].includes(m.status)) return { error: 'Hay una opción no válida.' };
  if (!isDay(m.starts) || !isDay(m.ends)) return { error: 'Revisa las fechas.' };
  if (m.ends < m.starts) return { error: 'La fecha de fin es anterior a la de inicio.' };
  const raw = clean(b.url, LIMITS.url);
  m.url = raw && safeUrl(raw);
  if (raw && !m.url) return { error: 'El enlace debe empezar por https:// o por / si es una página de la guía.' };
  const tr = {};
  for (const l of LANGS) {
    const t = {};
    for (const k of ['title', 'body', 'cta']) { const v = clean(b.tr?.[l]?.[k], LIMITS[k]); if (v) t[k] = v; }
    if (Object.keys(t).length) tr[l] = t;
  }
  if (quiet(m.kind)) m.mode = 'lista';
  m.tr = JSON.stringify(tr);
  return { m };
}
const COLS = ['kind', 'mode', 'status', 'starts', 'ends', 'title', 'body', 'url', 'cta', 'tr'];

export async function onRequest({ request, env, params }) {
  const db = env.DB, path = params.path || [], key = path[0] || '', method = request.method;
  const open = method === 'GET' && !path.length, mine = path.length === 1 && key === 'leidos';
  if (!open && !mine) { const no = await deny(request, env, 'mensajes'); if (no) return no; }
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (path.length > 1) return json({ error: 'no existe' }, 404);
  await db.prepare('CREATE TABLE IF NOT EXISTS mensajes (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT NOT NULL, title TEXT NOT NULL, body TEXT, url TEXT, cta TEXT, tr TEXT, by TEXT, created TEXT, updated TEXT)').run();

  if (mine) {
    const who = await whoami(request, env);
    if (method === 'GET' && !who?.id) return json({ ids: null });
    if (!who?.id) return json({ error: 'no autorizado' }, 401);
    await db.prepare('CREATE TABLE IF NOT EXISTS mensajes_leidos (uid TEXT NOT NULL, mid INTEGER NOT NULL, PRIMARY KEY (uid, mid))').run();
    if (method === 'GET') {
      const { results } = await db.prepare('SELECT mid FROM mensajes_leidos WHERE uid = ? ORDER BY mid DESC LIMIT 300').bind(who.id).all();
      return json({ ids: results.map((r) => r.mid) });
    }
    if (method !== 'POST') return json({ error: 'no existe' }, 404);
    const b = await request.json().catch(() => null), ids = (Array.isArray(b?.ids) ? b.ids : []).filter(Number.isSafeInteger).slice(0, 90); // D1 admite 100 valores por consulta
    // Solo mensajes que existen: nadie puede llenar la tabla con números inventados.
    if (ids.length) await db.prepare(`INSERT OR IGNORE INTO mensajes_leidos (uid, mid) SELECT ?, id FROM mensajes WHERE id IN (${ids.map(() => '?').join(', ')})`).bind(who.id, ...ids).run();
    return json({ ok: true });
  }
  if (open) {
    const day = today();
    const { results } = await db.prepare("SELECT * FROM mensajes WHERE status = 'published' AND starts <= ? AND ends >= date(?, '-1 year') ORDER BY starts DESC, id DESC LIMIT 90").bind(day, day).all();
    // Cinco minutos en el navegador: lo pide cada página que se abre.
    return json({ messages: results.map(parse).map((m) => ({ id: m.id, kind: m.kind, title: m.title, body: m.body, url: m.url, cta: m.cta, tr: m.tr, date: m.starts, live: isLive(m, day), pop: m.mode === 'flotante' })) }, 200, 'public, max-age=300');
  }
  if (method === 'GET' && key === 'admin') {
    const { results } = await db.prepare('SELECT * FROM mensajes ORDER BY starts DESC, id DESC').all();
    return json({ today: today(), messages: results.map(parse) });
  }
  const id = /^\d{1,9}$/.test(key) ? Number(key) : null;
  if (method === 'DELETE' && id) {
    const r = await db.prepare('DELETE FROM mensajes WHERE id = ? RETURNING id').bind(id).first();
    return r ? json({ ok: true }) : json({ error: 'El mensaje ya no existe.' }, 404);
  }
  if ((method === 'POST' && !key) || (method === 'PUT' && id)) {
    const { m, error } = read(await request.json().catch(() => null) || {});
    if (error) return json({ error }, 400);
    const at = new Date().toISOString(), by = (await whoami(request, env)).name, v = COLS.map((c) => m[c]);
    const r = id
      ? await db.prepare(`UPDATE mensajes SET ${COLS.map((c) => `${c} = ?`).join(', ')}, by = ?, updated = ? WHERE id = ? RETURNING *`).bind(...v, by, at, id).first()
      : await db.prepare(`INSERT INTO mensajes (${COLS.join(', ')}, by, created, updated) VALUES (${COLS.map(() => '?').join(', ')}, ?, ?, ?) RETURNING *`).bind(...v, by, at, at).first();
    return r ? json({ message: parse(r) }, id ? 200 : 201) : json({ error: 'El mensaje ya no existe.' }, 404);
  }
  return json({ error: 'no existe' }, 404);
}
