/**
 * Mensajes destacados de la web (novedades, eventos y avisos importantes). Datos en D1 (tabla mensajes).
 *
 *   GET    /api/mensajes         → público: { messages } publicados y ya empezados, del último año, del más nuevo al más antiguo (90)
 *   GET    /api/mensajes/admin   → todos, también borradores y programados
 *   POST   /api/mensajes         → crea
 *   PUT    /api/mensajes/<id>    → guarda el mensaje entero
 *   DELETE /api/mensajes/<id>
 *   POST   /api/mensajes/<id>/push → envía el siguiente lote por push (zona «push»). { sent, done }; se repite hasta done
 *   POST   /api/mensajes/<id>/reactivar → vuelve a flotar y a contar como sin leer, también para quien ya lo cerró. { message }
 *   POST   /api/mensajes/<id>/redes → { net, done }: apunta (o quita) que ya está publicado en esa red. { message }
 *   POST   /api/mensajes/<id>/lista → { net, text, img, langs, words, move }: deja guardado lo de esa red. { message }
 *   GET    /api/mensajes/listas  → lo que está listo y sin publicar, con la dirección directa de cada imagen (para programarlo en Metricool)
 *   POST   /api/mensajes/enviar  → abierto: envía el siguiente lote de los programados por push que ya han empezado
 *                                y, cuando no queda ninguno, los avisos de compras conjuntas que tocan y la limpieza de datos (_lib/limpieza.js). { pending }
 *   POST   /api/mensajes/imagen  → guarda un JPEG (?original=1: la foto sin recortar). { id }
 *   GET    /api/mensajes/imagen/<id> → la recortada es pública; la original («s…»), no
 *   POST   /api/mensajes/mios    → { endpoint?, cid? } → { account, read, items }: lo leído en la cuenta y el historial personal
 *   POST   /api/mensajes/leidos  → { ids, endpoint?, cid? } los apunta como leídos (números: generales; «a…»: personales)
 * Salvo la lista pública y lo leído de cada uno, todo necesita la zona «mensajes» (_lib/auth.js).
 */
import { rewardPush, seenDay } from '../../_lib/activity.js';
import { allowed, deny, whoami } from '../../_lib/auth.js';
import { browserId } from '../../_lib/accounts.js';
import { PUSH_KINDS, deviceId, markSeen, mine } from '../../_lib/avisos.js';
import { buyTick, buyVisit } from '../../_lib/compras-avisos.js';
import { remindTick } from '../../_lib/estuve.js';
import { meetTick } from '../../_lib/quedadas-avisos.js';
import { noticeTick } from '../../_lib/avisos-equipo.js';
import { newsTick, newsVisit } from '../../_lib/companeros-avisos.js';
import { askTick, askVisit } from '../../_lib/fotos-pedir.js';
import { tuyasTick, tuyasVisit } from '../../_lib/fotos-tuyas.js';
import { redesTick } from '../../_lib/redes.js';
import { sweep } from '../../_lib/limpieza.js';
import { ensureMensajes, stamp, today } from '../../_lib/mensajes.js';
import { getImg, hasImg, isImg, saveImg, sweepImgs } from '../../_lib/mensajes-img.js';
import { pushTo, saveMessage, schema } from '../../_lib/push.js';
import { NETS, TONGUES, lengthOf, netUrl } from '../../../public/admin/mensajes/redes-modelo.js';
import { KINDS, LANGS, LIMITS, SHAPES, bodyError, isLive, plain, quiet, safeUrl } from '../../../public/js/mensajes-modelo.js';

const json = (data, status = 200, cache = 'no-store') => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
});
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
/** Sin push_cursor: es la dirección de avisos de alguien. */
const parse = ({ push_mid, push_cursor, push_done, push_sent, push_auto, ...row }) => ({ ...row, hour: row.hour || '', rev: row.rev || 0, redes: JSON.parse(row.redes || '{}'), crop: row.crop ? JSON.parse(row.crop) : null, autopush: !!push_auto, tr: JSON.parse(row.tr || '{}'), push: push_mid ? { done: push_done, sent: push_sent || 0 } : null });

/** Lo que hay listo para redes, por mensaje → { 4: { instagram: { text, img, … } } }. */
async function ready(db, id) {
  const { results } = await db.prepare(`SELECT * FROM mensajes_redes${id ? ' WHERE mid = ?' : ''}`).bind(...(id ? [id] : [])).all(), all = {};
  for (const r of results) (all[r.mid] ||= {})[r.net] = { text: r.text, img: r.img, link: r.link, updated: r.updated, ...JSON.parse(r.data) };
  return all;
}
/** Valida lo que llega del formulario → { m } o { error }. */
function read(b) {
  const m = { kind: b.kind, mode: b.mode, status: b.status, starts: String(b.starts ?? ''), hour: String(b.hour ?? ''), ends: String(b.ends ?? '') };
  for (const k of ['title', 'body', 'cta', 'alt']) m[k] = clean(b[k], LIMITS[k]);
  if (!m.title) return { error: 'Falta el título.' };
  const wrong = bodyError(m.body);
  if (wrong) return { error: wrong };
  if (!Object.hasOwn(KINDS, m.kind) || !['flotante', 'lista'].includes(m.mode) || !['draft', 'published'].includes(m.status)) return { error: 'Hay una opción no válida.' };
  if (!isDay(m.starts) || !isDay(m.ends)) return { error: 'Revisa las fechas.' };
  if (m.hour && !/^([01]\d|2[0-3]):[0-5]\d$/.test(m.hour)) return { error: 'Revisa la hora.' };
  if (m.ends < m.starts) return { error: 'La fecha de fin es anterior a la de inicio.' };
  const raw = clean(b.url, LIMITS.url);
  m.url = raw && safeUrl(raw);
  if (raw && !m.url) return { error: 'El enlace debe empezar por https:// o por / si es una página de la guía.' };
  // La imagen va con su original y su recorte, para poder cambiarlo después.
  const c = b.crop, unit = (n) => Number.isFinite(n) && n >= 0 && n <= 1;
  m.img = m.img_src = m.crop = '';
  if (b.img) {
    if (!isImg(b.img) || b.img[0] === 's' || !isImg(b.img_src) || b.img_src[0] !== 's' || !c || !Object.hasOwn(SHAPES, c.r) || !unit(c.x) || !unit(c.y) || !(c.z >= 1 && c.z <= 4)) return { error: 'La imagen no es válida.' };
    Object.assign(m, { img: b.img, img_src: b.img_src, crop: JSON.stringify({ r: c.r, x: c.x, y: c.y, z: c.z }) });
  } else m.alt = '';
  const tr = {};
  for (const l of LANGS) {
    const t = {};
    for (const k of ['title', 'body', 'cta']) { const v = clean(b.tr?.[l]?.[k], LIMITS[k]); if (v) t[k] = v; }
    const bad = bodyError(t.body);
    if (bad) return { error: `Traducción (${l}): ${bad}` };
    if (Object.keys(t).length) tr[l] = t;
  }
  if (quiet(m.kind)) m.mode = 'lista';
  m.tr = JSON.stringify(tr);
  return { m };
}
const COLS = ['kind', 'mode', 'status', 'starts', 'hour', 'ends', 'title', 'body', 'url', 'cta', 'tr', 'img', 'img_src', 'crop', 'alt'];

const BATCH = 20; // subpeticiones por llamada, como en /api/push/notify
/** Un lote. El punto por el que va se guarda antes de enviar: si se corta, se sigue sin repetir a nadie. */
async function sendPush(db, id, auto) {
  await schema(db);
  const m = await db.prepare('SELECT * FROM mensajes WHERE id = ?').bind(id).first();
  if (!m) return json({ error: 'El mensaje ya no existe.' }, 404);
  if (m.push_done) return json({ error: 'Este mensaje ya se envió por push.' }, 409);
  if (!PUSH_KINDS.includes(m.kind)) return json({ error: 'Las correcciones no se envían por push.' }, 400);
  if (m.status !== 'published' || !isLive(m, stamp())) return json({ error: 'Solo se envían por push los mensajes que ya se ven en la web.' }, 400);
  const { results } = await db.prepare("SELECT endpoint FROM subs WHERE endpoint > ? AND instr(',' || kinds || ',', ?) > 0 ORDER BY endpoint LIMIT ?").bind(m.push_cursor || '', `,${m.kind},`, BATCH).all();
  if (!results.length && m.push_cursor == null && auto) { // programado, y a su hora nadie tenía ese tipo activado
    await db.prepare('UPDATE mensajes SET push_done = ? WHERE id = ? AND push_cursor IS NULL').bind(new Date().toISOString(), id).run();
    return json({ sent: 0, done: true });
  }
  if (!results.length && m.push_cursor == null) return json({ error: 'Nadie ha activado todavía este tipo de push.' }, 400);
  const done = results.length < BATCH, mid = m.push_mid || await saveMessage(db, { title: m.title, body: plain(m.body), url: m.url || '/', ref: `m${id}` });
  const claim = await db.prepare("UPDATE mensajes SET push_mid = ?, push_cursor = ?, push_done = ? WHERE id = ? AND status = 'published' AND push_done IS NULL AND push_cursor IS ? RETURNING id")
    .bind(mid, results.at(-1)?.endpoint ?? m.push_cursor, done ? new Date().toISOString() : null, id, m.push_cursor).first();
  if (!claim) return json({ sent: m.push_sent || 0, done: false }); // otro proceso se ha quedado este lote: se sigue con el siguiente
  const r = await pushTo(db, results.map((x) => x.endpoint), mid, { targeted: true });
  const total = await db.prepare('UPDATE mensajes SET push_sent = COALESCE(push_sent, 0) + ? WHERE id = ? RETURNING push_sent').bind(r.sent, id).first();
  return json({ sent: total.push_sent, done });
}

/** El siguiente lote de lo programado que ya ha empezado. → ¿había algo? */
async function sendDue(db) {
  const now = stamp();
  const m = await db.prepare("SELECT id FROM mensajes WHERE push_auto = 1 AND push_done IS NULL AND status = 'published' AND starts || 'T' || COALESCE(NULLIF(hour, ''), '00:00') <= ? AND ends >= ? ORDER BY id LIMIT 1").bind(now, now.slice(0, 10)).first();
  if (!m) return false;
  await sendPush(db, m.id, true);
  return true;
}

export async function onRequest({ request, env, params, waitUntil }) {
  const db = env.DB, path = params.path || [], key = path[0] || '', method = request.method;
  if (key === 'imagen' && path[1]) path[1] = path[1].replace(/\.jpg$/, ''); // Metricool pide que la dirección acabe como un archivo
  const image = key === 'imagen' && path.length <= 2, cut = method === 'GET' && image && isImg(path[1] || '') && path[1][0] !== 's';
  const due = method === 'POST' && path.length === 1 && key === 'enviar';
  const open = method === 'GET' && !path.length, own = path.length === 1 && ['mios', 'leidos'].includes(key), sending = path.length === 2 && path[1] === 'push', again = path.length === 2 && path[1] === 'reactivar', nets = path.length === 2 && path[1] === 'redes', list = path.length === 2 && path[1] === 'lista';
  if (!open && !own && !cut && !due) { const no = await deny(request, env, sending ? 'push' : 'mensajes'); if (no) return no; }
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (path.length > 1 && !sending && !again && !nets && !list && !image) return json({ error: 'no existe' }, 404);
  await ensureMensajes(db);

  if (image) {
    if (method === 'POST' && path.length === 1) { const q = new URL(request.url).searchParams, r = await saveImg(db, request, q.has('original'), q.has('red')); return json(r, r.error ? 400 : 201); }
    const data = method === 'GET' && isImg(path[1] || '') && await getImg(db, path[1]);
    // El nombre sale del contenido: no cambia nunca.
    return data ? new Response(data, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': cut ? 'public, max-age=31536000, immutable' : 'private, no-store' } }) : json({ error: 'no existe' }, 404);
  }
  if (due) { await noticeTick(db).catch((e) => console.error('avisos al equipo:', e?.message)); const pending = await sendDue(db) || await redesTick(db, env).catch((e) => { console.error('redes:', e?.message); return false; }) || await newsTick(db, env, new URL(request.url).origin) || !!await meetTick(db) || await remindTick(db, env, new URL(request.url).origin) || await askTick(db, env, new URL(request.url).origin) || await tuyasTick(db, env, new URL(request.url).origin); if (!pending) { await buyTick(db); await sweep(db).catch((e) => console.error('limpieza:', e?.message)); } return json({ pending }); }
  if (own) {
    if (method !== 'POST') return json({ error: 'no existe' }, 404);
    await schema(db);
    const b = await request.json().catch(() => null) || {}, who = await whoami(request, env), uid = who?.id || null;
    const endpoint = typeof b.endpoint === 'string' && b.endpoint.startsWith('https://') && b.endpoint.length <= 1000 ? b.endpoint : '';
    // La cuenta sale de la sesión. El identificador del navegador y la dirección de avisos son secretos de ese navegador.
    const owners = [uid && `u:${uid}`, await browserId(b.cid), endpoint && deviceId(endpoint)].filter(Boolean);
    if (key === 'mios') {
      // Con cuenta, lo de los tramos seguidos en este dispositivo pasa a verse en todos los suyos.
      if (endpoint) await db.prepare('UPDATE subs SET uid = ?1 WHERE endpoint = ?2 AND uid IS NOT ?1').bind(uid, endpoint).run().catch((e) => console.error('campana:', e?.message));
      // La campana pregunta en cada visita: sirve para saber que hoy ha entrado, y para quien activó los push antes de tener cuenta.
      if (uid) await Promise.all([seenDay(db, uid), rewardPush(db, who, endpoint)]).catch((e) => console.error('actividad:', e?.message));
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
    const now = stamp(), day = now.slice(0, 10);
    // Los push programados y los avisos de compras salen con la primera visita que llega a su hora (y, sin visitas, con mensajes-programados.yml).
    waitUntil?.(sendDue(db).catch((e) => console.log('push programado:', e.message)).then(() => buyVisit(db)).then(() => newsVisit(db, env, new URL(request.url).origin)).then(() => askVisit(db, env, new URL(request.url).origin)).then(() => tuyasVisit(db, env, new URL(request.url).origin)));
    const { results } = await db.prepare("SELECT * FROM mensajes WHERE status = 'published' AND starts || 'T' || COALESCE(NULLIF(hour, ''), '00:00') <= ? AND ends >= date(?, '-1 year') ORDER BY starts DESC, hour DESC, id DESC LIMIT 90").bind(now, day).all();
    // Cinco minutos en el navegador: lo pide cada página que se abre.
    return json({ messages: results.map(parse).map((m) => ({ id: m.id, kind: m.kind, title: m.title, body: m.body, url: m.url, cta: m.cta, tr: m.tr, date: m.starts, live: isLive(m, now), pop: m.mode === 'flotante', ...(m.rev && { rev: m.rev }), ...(m.img && { img: { src: `/api/mensajes/imagen/${m.img}`, r: m.crop.r, alt: m.alt } }) })) }, 200, 'public, max-age=300');
  }
  if (method === 'GET' && key === 'admin') {
    const { results } = await db.prepare('SELECT * FROM mensajes ORDER BY starts DESC, hour DESC, id DESC').all();
    await schema(db);
    const listas = await ready(db);
    // Cuántos dispositivos han elegido cada tipo de push.
    const subs = (await db.prepare('SELECT kinds, COUNT(*) AS n FROM subs WHERE kinds IS NOT NULL GROUP BY kinds').all()).results, audience = {};
    for (const s of subs) for (const k of s.kinds.split(',')) audience[k] = (audience[k] || 0) + s.n;
    return json({ today: today(), now: stamp(), messages: results.map((r) => ({ ...parse(r), listas: listas[r.id] || {} })), audience });
  }
  if (method === 'GET' && key === 'listas') {
    const { results } = await db.prepare("SELECT r.*, m.title, m.redes FROM mensajes_redes r JOIN mensajes m ON m.id = r.mid ORDER BY r.updated DESC").all(), site = new URL(request.url).origin;
    return json({ ready: results.filter((r) => !JSON.parse(r.redes || '{}')[r.net]).map((r) => ({ id: r.mid, title: r.title, net: r.net, text: r.text, link: r.link, image: `${site}/api/mensajes/imagen/${r.img}.jpg`, updated: r.updated })) });
  }
  const id = /^\d{1,9}$/.test(key) ? Number(key) : null;
  if (sending) return method === 'POST' && id ? sendPush(db, id) : json({ error: 'no existe' }, 404);
  if (list) {
    if (method !== 'POST' || !id) return json({ error: 'no existe' }, 404);
    const b = await request.json().catch(() => null) || {}, m = await db.prepare('SELECT * FROM mensajes WHERE id = ?').bind(id).first();
    if (!m) return json({ error: 'El mensaje ya no existe.' }, 404);
    if (!Object.hasOwn(NETS, b.net)) return json({ error: 'Esa red no está en la lista.' }, 400);
    const text = b.net === 'historia' ? '' : clean(b.text, 9000), langs = (Array.isArray(b.langs) ? b.langs : []).filter((l, i, a) => Object.hasOwn(TONGUES, l) && a.indexOf(l) === i);
    if (b.net !== 'historia' && !text) return json({ error: 'Falta el texto.' }, 400);
    if (text && lengthOf(b.net, text) > NETS[b.net].max) return json({ error: `El texto es demasiado largo para ${NETS[b.net].name}.` }, 400);
    if (!langs.length) return json({ error: 'Elige un idioma.' }, 400);
    if (!isImg(b.img) || b.img[0] === 's' || !await hasImg(db, b.img)) return json({ error: 'La imagen no se ha guardado. Vuelve a intentarlo.' }, 400);
    const near = (n, lo, hi, or) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : or), data = { langs, words: !!b.words, move: { x: near(b.move?.x, -1, 1, 0), y: near(b.move?.y, -1, 1, 0), z: near(b.move?.z, 1, 3, 1) } };
    await db.prepare('INSERT OR REPLACE INTO mensajes_redes (mid, net, text, img, link, data, by, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, b.net, text, b.img, netUrl(parse(m), b.net, langs[0]), JSON.stringify(data), (await whoami(request, env))?.name || '', new Date().toISOString()).run();
    await sweepImgs(db);
    return json({ message: { ...parse(m), listas: (await ready(db, id))[id] } });
  }
  if (nets) {
    if (method !== 'POST' || !id) return json({ error: 'no existe' }, 404);
    const b = await request.json().catch(() => null) || {};
    if (!Object.hasOwn(NETS, b.net)) return json({ error: 'Esa red no está en la lista.' }, 400);
    // En una sola orden: dos personas pueden marcar redes distintas a la vez.
    const r = b.done
      ? await db.prepare("UPDATE mensajes SET redes = json_set(COALESCE(redes, '{}'), '$.' || ?, ?) WHERE id = ? RETURNING *").bind(b.net, today(), id).first()
      : await db.prepare("UPDATE mensajes SET redes = json_remove(COALESCE(redes, '{}'), '$.' || ?) WHERE id = ? RETURNING *").bind(b.net, id).first();
    return r ? json({ message: { ...parse(r), listas: (await ready(db, id))[id] || {} } }) : json({ error: 'El mensaje ya no existe.' }, 404);
  }
  if (again) {
    if (method !== 'POST' || !id) return json({ error: 'no existe' }, 404);
    const m = await db.prepare('SELECT * FROM mensajes WHERE id = ?').bind(id).first();
    if (!m) return json({ error: 'El mensaje ya no existe.' }, 404);
    if (m.status !== 'published' || m.mode !== 'flotante' || !isLive(m, stamp())) return json({ error: 'Solo se reactivan los mensajes que están flotando. Si ya ha terminado, cambia antes la fecha de fin.' }, 400);
    const r = await db.prepare('UPDATE mensajes SET rev = COALESCE(rev, 0) + 1 WHERE id = ? RETURNING *').bind(id).first();
    await db.prepare('DELETE FROM mensajes_leidos WHERE mid = ?').bind(id).run();
    return json({ message: parse(r) });
  }
  if (method === 'DELETE' && id) {
    const r = await db.prepare('DELETE FROM mensajes WHERE id = ? RETURNING id').bind(id).first();
    await db.prepare('DELETE FROM mensajes_redes WHERE mid = ?').bind(id).run();
    await sweepImgs(db);
    return r ? json({ ok: true }) : json({ error: 'El mensaje ya no existe.' }, 404);
  }
  if ((method === 'POST' && !key) || (method === 'PUT' && id)) {
    const b = await request.json().catch(() => null) || {}, { m, error } = read(b), owner = await allowed(request, env, 'push');
    if (error) return json({ error }, 400);
    if (m.img && !(await hasImg(db, m.img) && await hasImg(db, m.img_src))) return json({ error: 'La imagen no se ha guardado. Vuelve a elegirla.' }, 400);
    const old = id && await db.prepare('SELECT status, push_auto, push_mid, push_done FROM mensajes WHERE id = ?').bind(id).first();
    // Lo que va a salir por push lo ha aprobado el responsable: un editor puede retirarlo, pero no cambiarlo.
    if (!owner && (b.push === true || (old?.push_auto && !old.push_done && old.status === 'published' && m.status === 'published'))) return json({ error: 'Este mensaje sale por push y solo lo puede cambiar el responsable. Puedes retirarlo.' }, 403);
    m.push_auto = 0;
    if (old?.push_mid) m.push_auto = m.status === 'published' ? old.push_auto : 0; // ya ha empezado a salir
    else if (b.push === true) {
      if (quiet(m.kind)) return json({ error: 'Las correcciones no se envían por push.' }, 400);
      if (m.status === 'published' && m.ends < today()) return json({ error: 'Este mensaje ya ha terminado: cambia la fecha de fin para enviarlo por push.' }, 400);
      if (m.status === 'published' && m.starts > today() && !m.hour) return json({ error: 'Pon la hora: sin ella, el push saldría a medianoche.' }, 400);
      m.push_auto = 1;
    }
    const at = new Date().toISOString(), by = (await whoami(request, env)).name, cols = [...COLS, 'push_auto'], v = cols.map((c) => m[c]);
    const r = id
      ? await db.prepare(`UPDATE mensajes SET ${cols.map((c) => `${c} = ?`).join(', ')}, by = ?, updated = ? WHERE id = ? RETURNING *`).bind(...v, by, at, id).first()
      : await db.prepare(`INSERT INTO mensajes (${cols.join(', ')}, by, created, updated) VALUES (${cols.map(() => '?').join(', ')}, ?, ?, ?) RETURNING *`).bind(...v, by, at, at).first();
    await sweepImgs(db);
    return r ? json({ message: parse(r) }, id ? 200 : 201) : json({ error: 'El mensaje ya no existe.' }, 404);
  }
  return json({ error: 'no existe' }, 404);
}
