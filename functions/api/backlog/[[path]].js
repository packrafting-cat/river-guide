/**
 * Backlog compartido del equipo (/admin/backlog/). Todo es privado, también la lectura:
 * cada petición necesita la zona «backlog» (_lib/auth.js). Datos en D1 (tabla backlog).
 *
 *   GET    /api/backlog         → { tasks: [{ id, title, body, status, owner, by, created, updated, rev }] }
 *   GET    /api/backlog/md      → todo el backlog en texto Markdown, para leerlo con una IA
 *   POST   /api/backlog         → crea { title, body?, status?, owner?, by? }
 *   POST   /api/backlog/import  → { text, by? } en Markdown; no repite títulos que ya están
 *   PUT    /api/backlog/<id>    → cambia los campos enviados; «rev» es la versión leída (409 si otra persona la cambió)
 *   DELETE /api/backlog/<id>?rev=
 */
import { deny, whoami } from '../../_lib/auth.js';
import { parseBacklog } from '../../_lib/backlog-import.js';
import { toMarkdown } from '../../../public/admin/backlog/markdown.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const STATUS = ['blocked', 'todo', 'doing', 'done'];
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
const LIMITS = { title: 200, body: 8000, owner: 60 };
const same = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const INSERT = 'INSERT INTO backlog (title, body, status, owner, by, created, updated, rev) VALUES (?, ?, ?, ?, ?, ?, ?, 1)';

export async function onRequest({ request, env, params }) {
  const no = await deny(request, env, 'backlog');
  if (no) return no;
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  await db.prepare('CREATE TABLE IF NOT EXISTS backlog (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT, status TEXT NOT NULL, owner TEXT, by TEXT, created TEXT, updated TEXT, rev INTEGER NOT NULL DEFAULT 1)').run();

  const path = params.path || [];
  const key = path[0] || '';
  const m = request.method;
  const get = (id) => db.prepare('SELECT * FROM backlog WHERE id = ?').bind(id).first();
  if (path.length > 1) return json({ error: 'no existe' }, 404);
  if (m === 'GET' && (!key || key === 'md')) {
    const { results } = await db.prepare('SELECT * FROM backlog ORDER BY id').all();
    if (key === 'md') return new Response(toMarkdown(results), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    return json({ tasks: results });
  }

  let b = {};
  if (m === 'POST' || m === 'PUT') {
    try { b = await request.json(); } catch { /* se rechaza abajo */ }
    if (!b || typeof b !== 'object' || Array.isArray(b)) b = {};
    if ('status' in b && !STATUS.includes(b.status)) return json({ error: 'estado no válido' }, 400);
  }
  const at = new Date().toISOString(), by = (await whoami(request, env)).name || clean(b.by, 60); // con passkey, el nombre lo pone el servidor

  if (m === 'POST' && !key) {
    const title = clean(b.title, LIMITS.title);
    if (!title) return json({ error: 'falta el título' }, 400);
    const r = await db.prepare(`${INSERT} RETURNING *`).bind(title, clean(b.body, LIMITS.body), b.status || 'todo', clean(b.owner, LIMITS.owner), by, at, at).first();
    return json({ task: r }, 201);
  }
  if (m === 'POST' && key === 'import') {
    const found = parseBacklog(String(b.text || '').slice(0, 300000));
    if (!found.length) return json({ error: 'no he encontrado tareas: cada una debe ser una línea «- [ ] **Título**: texto»' }, 400);
    const { results } = await db.prepare('SELECT title FROM backlog').all();
    const seen = new Set(results.map((r) => same(r.title)));
    const fresh = [];
    for (const t of found) {
      const title = clean(t.title, LIMITS.title);
      if (!title || seen.has(same(title))) continue;
      seen.add(same(title));
      fresh.push(db.prepare(INSERT).bind(title, clean(t.body, LIMITS.body), t.status, '', by, at, at));
    }
    if (fresh.length > 500) return json({ error: 'demasiadas tareas: 500 como máximo' }, 400);
    if (fresh.length) await db.batch(fresh);
    return json({ added: fresh.length, skipped: found.length - fresh.length });
  }

  if (!/^\d{1,9}$/.test(key)) return json({ error: 'no existe' }, 404);
  const id = Number(key);
  const stale = async () => {
    const task = await get(id);
    return task ? json({ error: 'otra persona ha cambiado esta tarea', task }, 409) : json({ error: 'la tarea ya no existe' }, 404);
  };
  if (m === 'PUT') {
    const old = await get(id);
    if (!old || old.rev !== Number(b.rev)) return stale();
    const v = (k) => (k in b ? clean(b[k], LIMITS[k]) : old[k]);
    if (!v('title')) return json({ error: 'falta el título' }, 400);
    // La versión va también en el WHERE: dos guardados a la vez no se pisan.
    const r = await db.prepare('UPDATE backlog SET title = ?, body = ?, status = ?, owner = ?, by = ?, updated = ?, rev = rev + 1 WHERE id = ? AND rev = ? RETURNING *')
      .bind(v('title'), v('body'), b.status || old.status, v('owner'), by, at, id, old.rev).first();
    return r ? json({ task: r }) : stale();
  }
  if (m === 'DELETE') {
    const r = await db.prepare('DELETE FROM backlog WHERE id = ? AND rev = ? RETURNING id').bind(id, Number(new URL(request.url).searchParams.get('rev'))).first();
    return r ? json({ ok: true }) : stale();
  }
  return json({ error: 'método no permitido' }, 405);
}
