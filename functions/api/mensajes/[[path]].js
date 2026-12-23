/**
 * Mensajes destacados de la web (novedades, eventos y avisos importantes). Datos en D1 (tabla mensajes).
 *
 *   GET    /api/mensajes         → público: { messages } publicados y ya empezados, del último año, del más nuevo al más antiguo (90)
 *   GET    /api/mensajes/admin   → todos, también borradores y programados
 *   POST   /api/mensajes         → crea
 *   PUT    /api/mensajes/<id>    → guarda el mensaje entero
 *   DELETE /api/mensajes/<id>
 *   POST   /api/mensajes/<id>/push → envía el siguiente lote por push (zona «push»). { sent, done }; se repite hasta done
 *   POST   /api/mensajes/mios    → { endpoint?, cid? } → { account, read, items }: lo leído en la cuenta y el historial personal
 *   POST   /api/mensajes/leidos  → { ids, endpoint?, cid? } los apunta como leídos (números: generales; «a…»: personales)
 * Salvo la lista pública y lo leído de cada uno, todo necesita la zona «mensajes» (_lib/auth.js).
 */
import { deny, whoami } from '../../_lib/auth.js';
import { browserId } from '../../_lib/accounts.js';
import { PUSH_KINDS, deviceId, markSeen, mine } from '../../_lib/avisos.js';
import { ensureMensajes, today } from '../../_lib/mensajes.js';
import { pushTo, saveMessage, schema } from '../../_lib/push.js';
import { KINDS, LANGS, LIMITS, isLive, quiet, safeUrl } from '../../../public/js/mensajes-modelo.js';

const json = (data, status = 200, cache = 'no-store') => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
});
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
/** Sin push_cursor: es la dirección de avisos de alguien. */
const parse = ({ push_mid, push_cursor, push_done, push_sent, ...row }) => ({ ...row, tr: JSON.parse(row.tr || '{}'), push: push_mid ? { done: push_done, sent: push_sent || 0 } : null });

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

const BATCH = 20; // subpeticiones por llamada, como en /api/push/notify
/** Un lote. El punto por el que va se guarda antes de enviar: si se corta, se sigue sin repetir a nadie. */
async function sendPush(db, id) {
  await schema(db);
  const m = await db.prepare('SELECT * FROM mensajes WHERE id = ?').bind(id).first();
  if (!m) return json({ error: 'El mensaje ya no existe.' }, 404);
  if (m.push_done) return json({ error: 'Este mensaje ya se envió por push.' }, 409);
  if (!PUSH_KINDS.includes(m.kind)) return json({ error: 'Las correcciones no se envían por push.' }, 400);
  if (m.status !== 'published' || !isLive(m, today())) return json({ error: 'Solo se envían por push los mensajes que ya se ven en la web.' }, 400);
  const { results } = await db.prepare("SELECT endpoint FROM subs WHERE endpoint > ? AND instr(',' || kinds || ',', ?) > 0 ORDER BY endpoint LIMIT ?").bind(m.push_cursor || '', `,${m.kind},`, BATCH).all();
  if (!results.length && m.push_cursor == null) return json({ error: 'Nadie ha activado todavía este tipo de push.' }, 400);
  const done = results.length < BATCH, mid = m.push_mid || await saveMessage(db, { title: m.title, body: m.body, url: m.url || '/', ref: `m${id}` });
  const claim = await db.prepare('UPDATE mensajes SET push_mid = ?, push_cursor = ?, push_done = ? WHERE id = ? AND push_done IS NULL AND push_cursor IS ? RETURNING id')
    .bind(mid, results.at(-1)?.endpoint ?? m.push_cursor, done ? new Date().toISOString() : null, id, m.push_cursor).first();
  if (!claim) return json({ error: 'Ya se está enviando desde otra ventana.' }, 409);
  const r = await pushTo(db, results.map((x) => x.endpoint), mid, { targeted: true });
  const total = await db.prepare('UPDATE mensajes SET push_sent = COALESCE(push_sent, 0) + ? WHERE id = ? RETURNING push_sent').bind(r.sent, id).first();
  return json({ sent: total.push_sent, done });
}

export async function onRequest({ request, env, params }) {
  const db = env.DB, path = params.path || [], key = path[0] || '', method = request.method;
  const open = method === 'GET' && !path.length, own = path.length === 1 && ['mios', 'leidos'].includes(key), sending = path.length === 2 && path[1] === 'push';
  if (!open && !own) { const no = await deny(request, env, sending ? 'push' : 'mensajes'); if (no) return no; }
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (path.length > 1 && !sending) return json({ error: 'no existe' }, 404);
  await ensureMensajes(db);

  if (own) {
    if (method !== 'POST') return json({ error: 'no existe' }, 404);
    await schema(db);
    const b = await request.json().catch(() => null) || {}, who = await whoami(request, env), uid = who?.id || null;
    const endpoint = typeof b.endpoint === 'string' && b.endpoint.startsWith('https://') && b.endpoint.length <= 1000 ? b.endpoint : '';
    // La cuenta sale de la sesión. El identificador del navegador y la dirección de avisos son secretos de ese navegador.
    const owners = [uid && `u:${uid}`, await browserId(b.cid), endpoint && deviceId(endpoint)].filter(Boolean);
    if (key === 'mios') {
      // Con cuenta, lo de los tramos seguidos en este dispositivo pasa a verse en todos los suyos.
      if (endpoint) await db.prepare('UPDATE subs SET uid = ?1 WHERE endpoint = ?2 AND uid IS NOT ?1').bind(uid, endpoint).run();
      const read = uid ? (await db.prepare('SELECT mid FROM mensajes_leidos WHERE uid = ? ORDER BY mid DESC LIMIT 300').bind(uid).all()).results.map((r) => r.mid) : [];
      return json({ account: !!uid, read, items: await mine(db, owners) });
    }
    const ids = (Array.isArray(b.ids) ? b.ids : []).slice(0, 180);
    // Solo mensajes que existen: nadie puede llenar la tabla con números inventados. D1 admite 100 valores por consulta.
    const general = ids.filter(Number.isSafeInteger).slice(0, 90);
    if (uid && general.length) await db.prepare(`INSERT OR IGNORE INTO mensajes_leidos (uid, mid) SELECT ?, id FROM mensajes WHERE id IN (${general.map(() => '?').join(', ')})`).bind(uid, ...general).run();
    await markSeen(db, owners, ids.filter((x) => /^a\d{1,12}$/.test(x)).map((x) => Number(x.slice(1))).slice(0, 90));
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
    await schema(db);
    // Cuántos dispositivos han elegido cada tipo de push.
    const subs = (await db.prepare('SELECT kinds, COUNT(*) AS n FROM subs WHERE kinds IS NOT NULL GROUP BY kinds').all()).results, audience = {};
    for (const s of subs) for (const k of s.kinds.split(',')) audience[k] = (audience[k] || 0) + s.n;
    return json({ today: today(), messages: results.map(parse), audience });
  }
  const id = /^\d{1,9}$/.test(key) ? Number(key) : null;
  if (sending) return method === 'POST' && id ? sendPush(db, id) : json({ error: 'no existe' }, 404);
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
