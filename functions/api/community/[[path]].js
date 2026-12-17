/**
 * Comunidad de The River Guide: valoraciones (estrellas + comentario moderado), votos a artículos
 * pendientes, propuestas de corrección y panel de administración. Datos en D1 (binding DB).
 *
 * Público:
 *   GET  /api/community/stats              → { r: { <tramo>: [n, media] }, v: { <tramo>: votos } }
 *   GET  /api/community/tramo/<id>         → { n, avg, comments: [{ stars, text, name, date }], votes }
 *   POST /api/community/rate               → { sid, cid, stars, text?, name?, web? }
 *   POST /api/community/vote               → { sid, cid, on }
 *   POST /api/community/correction         → { sid, text, email?, cid?, web? }
 *   GET  /api/community/mine?cid=          → valoraciones, votos y correcciones de ese navegador
 * Administración (Authorization: Bearer ADMIN_TOKEN):
 *   GET  /api/community/admin              → comentarios pendientes y correcciones abiertas
 *   GET  /api/community/admin/new?since=   → correcciones y comentarios creados después de «since»
 *   POST /api/community/admin/comment/<n>  → { status: 'ok' | 'rejected' }
 *   POST /api/community/admin/correction/<n> → { status: 'open' | 'done' | 'rejected' }
 *
 * Privacidad: no se guardan IP ni datos de navegador. «cid» es un identificador aleatorio del
 * navegador (se guarda resumido con SHA-256) para que cada uno vote una vez; la IP solo se usa
 * resumida para limitar abusos y se borra a los 7 días. El email de una corrección es opcional y
 * solo lo ve el administrador.
 */
import { notifyAdmins, isAdmin } from '../../_lib/push.js';

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
});
const SID = /^[a-z0-9-]{1,140}$/;
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const clean = (s, max) => String(s || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\s+\n/g, '\n').trim().slice(0, max);
const now = () => new Date().toISOString();

let ready = false;
async function schema(db) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS ratings (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT, cid TEXT, stars INTEGER, text TEXT, name TEXT, status TEXT, created TEXT, updated TEXT, ip TEXT, UNIQUE (sid, cid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS votes (sid TEXT, cid TEXT, created TEXT, ip TEXT, PRIMARY KEY (sid, cid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS corrections (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT, text TEXT, email TEXT, status TEXT, created TEXT, ip TEXT)'),
  ]);
  try { await db.prepare('ALTER TABLE corrections ADD COLUMN cid TEXT').run(); } catch { /* ya existe */ }
  ready = true;
}

/** Comprueba que el tramo existe y devuelve su nombre (desde el índice publicado). */
let indexCache = null;
async function tramo(env, request, sid) {
  if (!SID.test(sid || '')) return null;
  if (!indexCache || Date.now() - indexCache.at > 300e3) {
    const r = await env.ASSETS.fetch(new URL('/data/index.json', request.url));
    const list = r.ok ? await r.json() : [];
    indexCache = { at: Date.now(), map: new Map(list.map((s) => [s.id, s])) };
  }
  return indexCache.map.get(sid) || null;
}

async function ipHash(request) {
  const ip = request.headers.get('cf-connecting-ip') || '';
  return ip ? (await sha(`rg-ip:${ip}`)).slice(0, 24) : '';
}

/** Límite sencillo: como mucho 30 envíos por hora desde la misma IP. */
async function limited(db, ip) {
  if (!ip) return false;
  const since = new Date(Date.now() - 3600e3).toISOString();
  const q = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ip = ? AND created > ?`).bind(ip, since).first();
  const [a, b, c] = await Promise.all([q('ratings'), q('votes'), q('corrections')]);
  return a.n + b.n + c.n >= 30;
}

async function body(request) {
  try { return await request.json(); } catch { return {}; }
}

// ------------------------------------------------------------------ público
async function stats(db) {
  const r = await db.prepare('SELECT sid, COUNT(*) AS n, AVG(stars) AS a FROM ratings GROUP BY sid').all();
  const v = await db.prepare('SELECT sid, COUNT(*) AS n FROM votes GROUP BY sid').all();
  const out = { r: {}, v: {} };
  for (const x of r.results) out.r[x.sid] = [x.n, Math.round(x.a * 10) / 10];
  for (const x of v.results) out.v[x.sid] = x.n;
  return json(out, 200, { 'cache-control': 'public, max-age=60' });
}

async function tramoInfo(db, sid) {
  if (!SID.test(sid)) return json({ error: 'tramo no válido' }, 400);
  const agg = await db.prepare('SELECT COUNT(*) AS n, AVG(stars) AS a FROM ratings WHERE sid = ?').bind(sid).first();
  const { results } = await db.prepare("SELECT stars, text, name, COALESCE(updated, created) AS date FROM ratings WHERE sid = ? AND status = 'ok' AND text <> '' ORDER BY date DESC LIMIT 50").bind(sid).all();
  const votes = (await db.prepare('SELECT COUNT(*) AS n FROM votes WHERE sid = ?').bind(sid).first()).n;
  return json({ n: agg.n, avg: agg.n ? Math.round(agg.a * 10) / 10 : null, comments: results.map((c) => ({ ...c, date: c.date.slice(0, 10) })), votes });
}

async function rate(request, env, db) {
  const b = await body(request);
  if (b.web) return json({ ok: true }); // campo trampa para robots
  const s = await tramo(env, request, b.sid);
  const stars = Math.round(Number(b.stars));
  const cid = String(b.cid || '');
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  if (!(stars >= 1 && stars <= 5)) return json({ error: 'elige de 1 a 5 estrellas' }, 400);
  if (!/^[\w-]{16,64}$/.test(cid)) return json({ error: 'identificador no válido' }, 400);
  const ip = await ipHash(request);
  if (await limited(db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
  const text = clean(b.text, 1000);
  const name = clean(b.name, 60).replace(/\n/g, ' ');
  const status = text ? 'pending' : 'ok';
  const hc = await sha(`rg-cid:${cid}`);
  const prev = await db.prepare('SELECT text, status FROM ratings WHERE sid = ? AND cid = ?').bind(b.sid, hc).first();
  // Si solo cambian las estrellas y el comentario ya estaba aprobado, se mantiene aprobado.
  const keep = prev && prev.status === 'ok' && prev.text === text;
  await db.prepare('INSERT INTO ratings (sid, cid, stars, text, name, status, created, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(sid, cid) DO UPDATE SET stars = excluded.stars, text = excluded.text, name = excluded.name, status = ?, updated = ?, ip = excluded.ip')
    .bind(b.sid, hc, stars, text, name, status, now(), ip, keep ? 'ok' : status, now()).run();
  if (text && !keep) {
    await notifyAdmins(db, { title: `Comentario nuevo · ${s.r}`, body: `${'★'.repeat(stars)} ${text.slice(0, 140)}`, url: '/admin/comunidad/' }).catch(() => {});
  }
  return json({ ok: true, pending: !!text && !keep });
}

async function vote(request, env, db) {
  const b = await body(request);
  const s = await tramo(env, request, b.sid);
  const cid = String(b.cid || '');
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  if (!/^[\w-]{16,64}$/.test(cid)) return json({ error: 'identificador no válido' }, 400);
  const hc = await sha(`rg-cid:${cid}`);
  if (b.on === false) {
    await db.prepare('DELETE FROM votes WHERE sid = ? AND cid = ?').bind(b.sid, hc).run();
  } else {
    const ip = await ipHash(request);
    if (await limited(db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
    await db.prepare('INSERT OR IGNORE INTO votes (sid, cid, created, ip) VALUES (?, ?, ?, ?)').bind(b.sid, hc, now(), ip).run();
  }
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM votes WHERE sid = ?').bind(b.sid).first()).n;
  return json({ ok: true, votes: n, on: b.on !== false });
}

async function correction(request, env, db) {
  const b = await body(request);
  if (b.web) return json({ ok: true });
  const s = await tramo(env, request, b.sid);
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  const text = clean(b.text, 3000);
  if (text.length < 10) return json({ error: 'Cuéntanos un poco más (mínimo 10 caracteres).' }, 400);
  const email = clean(b.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'El email no parece válido.' }, 400);
  const ip = await ipHash(request);
  if (await limited(db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
  const cid = /^[\w-]{16,64}$/.test(String(b.cid || '')) ? await sha(`rg-cid:${b.cid}`) : null;
  await db.prepare("INSERT INTO corrections (sid, text, email, status, created, ip, cid) VALUES (?, ?, ?, 'open', ?, ?, ?)").bind(b.sid, text, email, now(), ip, cid).run();
  await notifyAdmins(db, { title: `Corrección propuesta · ${s.r} · ${s.s}`, body: text.slice(0, 160), url: '/admin/comunidad/' }).catch(() => {});
  return json({ ok: true });
}

/** Aportaciones de este navegador (identificado por su cid). */
async function mine(request, db) {
  const cid = new URL(request.url).searchParams.get('cid') || '';
  if (!/^[\w-]{16,64}$/.test(cid)) return json({ error: 'identificador no válido' }, 400);
  const hc = await sha(`rg-cid:${cid}`);
  const r = await db.prepare('SELECT sid, stars, text, name, status, COALESCE(updated, created) AS date FROM ratings WHERE cid = ? ORDER BY date DESC').bind(hc).all();
  const v = await db.prepare('SELECT v.sid, v.created AS date, (SELECT COUNT(*) FROM votes x WHERE x.sid = v.sid) AS total FROM votes v WHERE v.cid = ? ORDER BY v.created DESC').bind(hc).all();
  const c = await db.prepare('SELECT sid, text, status, created AS date FROM corrections WHERE cid = ? ORDER BY id DESC').bind(hc).all();
  return json({ ratings: r.results, votes: v.results, corrections: c.results });
}

// ------------------------------------------------------------ administración
async function admin(request, db, route) {
  const u = new URL(request.url);
  if (request.method === 'GET' && route === 'admin') {
    const c = await db.prepare("SELECT id, sid, stars, text, name, status, COALESCE(updated, created) AS date FROM ratings WHERE status = 'pending' ORDER BY date").all();
    const k = await db.prepare("SELECT id, sid, text, email, status, created AS date FROM corrections WHERE status = 'open' ORDER BY id").all();
    const recent = await db.prepare("SELECT id, sid, text, email, status, created AS date FROM corrections WHERE status <> 'open' ORDER BY id DESC LIMIT 30").all();
    const done = u.searchParams.get('all') === '1'
      ? (await db.prepare("SELECT id, sid, stars, text, name, status, COALESCE(updated, created) AS date FROM ratings WHERE status IN ('ok', 'rejected') AND text <> '' ORDER BY date DESC LIMIT 200").all()).results
      : [];
    const totals = await db.prepare("SELECT (SELECT COUNT(*) FROM ratings) AS ratings, (SELECT COUNT(*) FROM ratings WHERE status = 'ok' AND text <> '') AS comments, (SELECT COUNT(*) FROM votes) AS votes").first();
    return json({ comments: c.results, corrections: k.results, closed: recent.results, reviewed: done, totals });
  }
  if (request.method === 'GET' && route === 'admin/new') {
    const since = u.searchParams.get('since') || new Date(Date.now() - 864e5).toISOString();
    const c = await db.prepare("SELECT id, sid, stars, text, name, COALESCE(updated, created) AS date FROM ratings WHERE status = 'pending' AND COALESCE(updated, created) > ? ORDER BY date").bind(since).all();
    const k = await db.prepare('SELECT id, sid, text, email, created AS date FROM corrections WHERE created > ? ORDER BY id').bind(since).all();
    return json({ comments: c.results, corrections: k.results, now: now() });
  }
  const m = route.match(/^admin\/(comment|correction)\/(\d+)$/);
  if (request.method === 'POST' && m) {
    const { status } = await body(request);
    const allowed = m[1] === 'comment' ? ['ok', 'rejected', 'pending'] : ['open', 'done', 'rejected'];
    if (!allowed.includes(status)) return json({ error: 'estado no válido' }, 400);
    const table = m[1] === 'comment' ? 'ratings' : 'corrections';
    await db.prepare(`UPDATE ${table} SET status = ? WHERE id = ?`).bind(status, Number(m[2])).run();
    return json({ ok: true });
  }
  return json({ error: 'no encontrado' }, 404);
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  await schema(db);
  const route = (params.path || []).join('/');
  const m = request.method;
  try {
    if (Math.random() < 0.02) {
      const old = new Date(Date.now() - 7 * 864e5).toISOString();
      await db.batch(['ratings', 'votes', 'corrections'].map((t) => db.prepare(`UPDATE ${t} SET ip = '' WHERE created < ? AND ip <> ''`).bind(old)));
    }
    if (m === 'GET' && route === 'stats') return stats(db);
    if (m === 'GET' && route.startsWith('tramo/')) return tramoInfo(db, route.slice(6));
    if (m === 'GET' && route === 'mine') return mine(request, db);
    if (m === 'POST' && route === 'rate') return rate(request, env, db);
    if (m === 'POST' && route === 'vote') return vote(request, env, db);
    if (m === 'POST' && route === 'correction') return correction(request, env, db);
    if (route === 'admin' || route.startsWith('admin/')) {
      if (!isAdmin(request, env)) return json({ error: 'no autorizado' }, 401);
      return admin(request, db, route);
    }
    return json({ error: 'no encontrado' }, 404);
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
}
