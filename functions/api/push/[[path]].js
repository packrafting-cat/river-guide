/**
 * The River Guide · avisos de rutas nuevas (Web Push) con Cloudflare Pages Functions + D1.
 *
 * Rutas:
 *   GET  /api/push/key          → clave pública VAPID (se genera y guarda en D1 la primera vez)
 *   POST /api/push/subscribe    → guarda una suscripción { subscription } → { ok, gotas } gotas ganadas, la primera vez con cuenta
 *   POST /api/push/unsubscribe  → borra una suscripción { endpoint }
 *   GET  /api/push/latest       → aviso a mostrar (?endpoint=… primero los dirigidos a ese dispositivo)
 *   POST /api/push/state        → { endpoint } → { subscribed, general, kinds[], admin, follows[] }
 *   POST /api/push/prefs        → { endpoint, general, kinds[] } qué tipos de push recibe este dispositivo
 *   POST /api/push/follow       → { endpoint, sid, on, flow? } seguir / dejar de seguir un tramo;
 *                                  flow = true/false activa o quita el aviso por caudal (54) de ese tramo
 *   POST /api/push/flow-alerts  → (GitHub Actions, OIDC) mira el caudal de los tramos con aviso por caudal y
 *                                  prepara el mensaje de los que acaban de entrar «en su punto».
 *                                  Devuelve { alerts: [{ sid, messageId, title }] }; ?dry=1 no guarda nada.
 *   POST /api/push/digest       → resumen diario de lo que espera revisión. Lo puede pedir cualquiera: solo sale una
 *                                  vez al día, a los dispositivos de administración, y la respuesta no dice qué hay
 *   GET  /api/push/admin        → { devices } cuántos dispositivos del equipo reciben avisos (zona «avisos»)
 *   POST /api/push/admin        → { endpoint } marca el dispositivo de alguien del equipo (zona «avisos»)
 *   POST /api/push/notify       → envía un aviso. Solo GitHub Actions del repo, con token OIDC.
 *                                  Cuerpo: { message: {title, body, url}, topic? } o { messageId, cursor, topic? }.
 *                                  Con topic (id de tramo) solo llega a quien sigue ese tramo;
 *                                  con topic y flow: true, solo a quien tiene además el aviso por caudal.
 *                                  Con history: true, el aviso general queda además en la campana de todo el mundo.
 *                                  Envía por lotes (límite de subpeticiones) y devuelve { next }.
 *
 * Los avisos van sin contenido cifrado: el push solo «despierta» al service worker, que pide
 * /api/push/latest y muestra la notificación. Así no hace falta cifrar cada mensaje.
 *
 * Configuración en Cloudflare Pages: un binding D1 llamado DB. Nada más (sin secretos).
 */

import { enc, fromB64u, schema, vapid, saveMessage, pushTo } from '../../_lib/push.js';
import { allowed, deny, whoami } from '../../_lib/auth.js';
import { flowAlerts, flowNow } from '../../_lib/flow-alerts.js';
import { sendDigest } from '../../_lib/digest.js';
import { PUSH_KINDS, deviceId, kindsOf, record, wantKind } from '../../_lib/avisos.js';
import { followAll, followHere, followed } from '../../_lib/guardado.js';
import { rewardPush } from '../../_lib/activity.js';
import { addNews } from '../../_lib/mensajes.js';

const OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
const OIDC_AUDIENCE = 'river-guide-notify';
const REPO = 'packrafting-cat/river-guide';
const BATCH = 20; // subpeticiones por invocación (el plan gratuito permite 50)

// ------------------------------------------------------------------ utilidades
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
/** Verifica el token OIDC de GitHub Actions (firma RS256, emisor, audiencia y repositorio). */
async function verifyGitHub(request, env) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return 'sin token';
  const header = JSON.parse(new TextDecoder().decode(fromB64u(h)));
  const claims = JSON.parse(new TextDecoder().decode(fromB64u(p)));
  const issuer = env.OIDC_ISSUER || OIDC_ISSUER;
  const jwks = await (await fetch(env.OIDC_JWKS_URL || `${issuer}/.well-known/jwks`)).json();
  const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== 'RS256') return 'clave desconocida';
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64u(s), enc.encode(`${h}.${p}`));
  if (!ok) return 'firma no válida';
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== issuer) return 'emisor no válido';
  if (claims.aud !== OIDC_AUDIENCE) return 'audiencia no válida';
  if (claims.repository !== (env.NOTIFY_REPO || REPO)) return 'repositorio no autorizado';
  if (!claims.exp || claims.exp < now - 60) return 'token caducado';
  return null;
}

// ------------------------------------------------------------------ rutas
async function subscribe(request, env, db) {
  const { subscription, general = true } = await request.json();
  const ep = subscription && subscription.endpoint;
  if (!ep || !/^https:\/\//.test(ep) || ep.length > 1000) return json({ error: 'suscripción no válida' }, 400);
  // Solo se guarda la dirección técnica de aviso del navegador (y sus claves), sin datos personales.
  // general = false solo al crearla (seguir un tramo sin apuntarse a los avisos de tramos nuevos);
  // si ya existía, «general = true» la apunta también a los avisos generales.
  await db.prepare('INSERT INTO subs (endpoint, keys, created, general) VALUES (?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET keys = excluded.keys, general = MAX(subs.general, excluded.general)')
    .bind(ep, JSON.stringify(subscription.keys || {}), new Date().toISOString(), general ? 1 : 0).run();
  const who = await whoami(request, env);
  // Con cuenta, este dispositivo empieza ya con los tramos que se siguen en los demás.
  if (who?.id && env.EMAIL_SECRET) await followHere(db, env, who.id, ep).catch((e) => console.error('guardado:', e?.message));
  return json({ ok: true, gotas: await rewardPush(db, who, ep) });
}

async function unsubscribe(request, db) {
  const { endpoint, generalOnly } = await request.json();
  if (!endpoint) return json({ ok: true });
  if (generalOnly) {
    // Deja de recibir avisos de tramos nuevos, pero mantiene los tramos que sigue.
    const f = await db.prepare('SELECT COUNT(*) AS n FROM follows WHERE endpoint = ?').bind(endpoint).first();
    const p = await db.prepare('SELECT COUNT(*) AS n FROM proposal_subs WHERE endpoint = ?').bind(endpoint).first();
    const c = await db.prepare('SELECT COUNT(*) AS n FROM community_notice_subs WHERE endpoint = ?').bind(endpoint).first();
    if (f.n || p.n || c.n) { await db.prepare('UPDATE subs SET general = 0 WHERE endpoint = ?').bind(endpoint).run(); return json({ ok: true }); }
  }
  await db.batch([db.prepare('DELETE FROM subs WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM follows WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM proposal_subs WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM community_notice_subs WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM inbox WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM avisos WHERE cid = ?').bind(deviceId(endpoint))]);
  return json({ ok: true });
}

async function state(request, env, db) {
  const { endpoint } = await request.json(), who = await whoami(request, env);
  // La lista de la cuenta manda. Si no se puede leer, la de este dispositivo.
  const own = who?.id && env.EMAIL_SECRET ? await (endpoint ? followHere(db, env, who.id, endpoint) : Promise.resolve()).then(() => followed(db, env, who.id)).catch((e) => { console.error('guardado:', e?.message); return null; }) : null;
  const sub = endpoint ? await db.prepare('SELECT general, admin, kinds FROM subs WHERE endpoint = ?').bind(endpoint).first() : null;
  const { results } = endpoint ? await db.prepare('SELECT sid, flow FROM follows WHERE endpoint = ?').bind(endpoint).all() : { results: [] };
  const p = endpoint ? await db.prepare('SELECT COUNT(*) AS n FROM proposal_subs WHERE endpoint = ?').bind(endpoint).first() : null;
  const c = endpoint ? await db.prepare('SELECT COUNT(*) AS n FROM community_notice_subs WHERE endpoint = ?').bind(endpoint).first() : null;
  return json({ proposalCount: p?.n || 0, communityNoticeCount: c?.n || 0, subscribed: !!sub, general: !!(sub && sub.general), kinds: sub ? kindsOf(sub.kinds) : [], admin: !!(sub && sub.admin), follows: results.map((r) => r.sid), flowFollows: results.filter((r) => r.flow).map((r) => r.sid), ...(own ? { ...own, account: true } : {}) });
}

async function prefs(request, env, db) {
  const { endpoint, general, kinds } = await request.json();
  if (!endpoint || typeof general !== 'boolean' || !Array.isArray(kinds)) return json({ error: 'datos no válidos' }, 400);
  const r = await db.prepare('UPDATE subs SET general = ?, kinds = ? WHERE endpoint = ?').bind(general ? 1 : 0, PUSH_KINDS.filter((k) => kinds.includes(k)).join(','), endpoint).run();
  // Los de compras, compañeros y quedadas van a la cuenta: se une ya, sin esperar a la próxima vez que se mire la campana.
  const uid = (kinds.includes('compras') || kinds.includes('companeros') || kinds.includes('quedadas')) && (await whoami(request, env))?.id;
  if (uid) await db.prepare('UPDATE subs SET uid = ? WHERE endpoint = ?').bind(uid, endpoint).run();
  return r.meta.changes ? json({ ok: true }) : json({ error: 'primero hay que activar los avisos en este dispositivo' }, 400);
}

async function follow(request, env, db) {
  const { endpoint, sid, on, flow } = await request.json(), who = await whoami(request, env), uid = env.EMAIL_SECRET && who?.id;
  if ((!endpoint && (on || !uid)) || !/^[a-z0-9-]{1,140}$/.test(String(sid || ''))) return json({ error: 'datos no válidos' }, 400);
  if (!endpoint) { await followAll(db, env, uid, sid, false); return json({ ok: true, following: false, flow: false }); }
  const sub = await db.prepare('SELECT 1 FROM subs WHERE endpoint = ?').bind(endpoint).first();
  // Antes de cambiar nada, lo que este dispositivo ya seguía pasa a la cuenta.
  // Si la cuenta falla, seguir el tramo en este dispositivo tiene que funcionar igual; se igualan en la próxima visita.
  const late = (e) => console.error('guardado:', e?.message);
  if (sub && uid) await followHere(db, env, uid, endpoint).catch(late);
  if (!sub) return json({ error: 'primero hay que activar los avisos en este dispositivo' }, 400);
  if (on) {
    const n = (await db.prepare('SELECT COUNT(*) AS n FROM follows WHERE endpoint = ?').bind(endpoint).first()).n;
    if (n >= 200) return json({ error: 'demasiados tramos seguidos' }, 400);
    await db.prepare('INSERT OR IGNORE INTO follows (endpoint, sid, created) VALUES (?, ?, ?)').bind(endpoint, sid, new Date().toISOString()).run();
    await wantKind(db, endpoint, 'tramos');
    // Sin «flow» en la petición, el aviso por caudal se queda como estaba.
    if (typeof flow === 'boolean') await db.prepare('UPDATE follows SET flow = ? WHERE endpoint = ? AND sid = ?').bind(flow ? 1 : 0, endpoint, sid).run();
  } else {
    await db.prepare('DELETE FROM follows WHERE endpoint = ? AND sid = ?').bind(endpoint, sid).run();
  }
  if (uid) await followAll(db, env, uid, sid, !!on, flow).catch(late);
  // Al activar el aviso por caudal, cómo está el tramo ahora mismo (para decirlo en la ficha).
  let now = null;
  if (on && flow === true) now = await flowNow(db, env, request, sid).catch(() => null);
  return json({ ok: true, following: !!on, flow: !!on && flow === true, ...(now ? { now } : {}) });
}

/** Marca este dispositivo como el del administrador (recibe avisos de correcciones y comentarios). */
async function adminDevice(request, env, db) {
  const no = await deny(request, env, 'avisos');
  if (no) return no;
  const who = await allowed(request, env, 'avisos');
  const { endpoint, on = true } = await request.json();
  const r = await db.prepare('UPDATE subs SET admin = ?, admin_user = ? WHERE endpoint = ?').bind(on ? 1 : 0, on ? who.id : null, endpoint || '').run();
  if (!r.meta.changes) return json({ error: 'activa primero los avisos en este dispositivo' }, 400);
  return json({ ok: true, admin: !!on });
}

async function latest(request, db) {
  const endpoint = new URL(request.url).searchParams.get('endpoint');
  if (endpoint) {
    // Primero los avisos dirigidos a este dispositivo (de los últimos 3 días), del más antiguo al más nuevo.
    const since = new Date(Date.now() - 3 * 864e5).toISOString();
    const row = await db.prepare('SELECT rowid AS rid, mid FROM inbox WHERE endpoint = ? AND created > ? ORDER BY rowid LIMIT 1').bind(endpoint, since).first();
    if (row) {
      await db.prepare('DELETE FROM inbox WHERE rowid = ?').bind(row.rid).run();
      const m = await db.prepare("SELECT id, title, body, url, COALESCE(ref, (SELECT 'a' || mid FROM avisos WHERE mid = messages.id LIMIT 1)) AS ref FROM messages WHERE id = ?").bind(row.mid).first();
      if (m) return json(m);
    }
  }
  const m = await db.prepare('SELECT id, title, body, url, ref FROM messages WHERE id = (SELECT v FROM config WHERE k = \'general\')').first().catch(() => null); // Nunca entregar como aviso general un mensaje dirigido a otro dispositivo.
  return json(m || { title: 'The River Guide', body: 'Hay novedades en la guía de ríos de Packrafting.cat', url: '/' });
}

async function notify(request, env, db) {
  const err = await verifyGitHub(request, env);
  if (err) return json({ error: `no autorizado: ${err}` }, 401);
  const body = await request.json();
  // topic: id de tramo → solo los dispositivos que lo siguen (aviso dirigido); sin topic → aviso general.
  const topic = body.topic && /^[a-z0-9-]{1,140}$/.test(body.topic) ? body.topic : null;
  let messageId = body.messageId;
  if (body.message) {
    const ref = !topic && body.history === true ? `m${await addNews(db, body.message)}` : null;
    messageId = await saveMessage(db, { ...body.message, ref });
    if (!topic) await db.prepare("INSERT INTO config (k, v) VALUES ('general', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(String(messageId)).run();
  }
  const cursor = body.cursor || '';
  const onlyFlow = topic && body.flow === true ? ' AND flow = 1' : '';
  const { results } = topic
    ? await db.prepare(`SELECT f.endpoint, s.kinds, s.uid FROM follows f LEFT JOIN subs s ON s.endpoint = f.endpoint WHERE f.sid = ?${onlyFlow} AND f.endpoint > ? ORDER BY f.endpoint LIMIT ?`).bind(topic, cursor, BATCH).all()
    : await db.prepare('SELECT endpoint FROM subs WHERE general = 1 AND endpoint > ? ORDER BY endpoint LIMIT ?').bind(cursor, BATCH).all();
  // A la campana va siempre; el push, solo a quien no ha apagado ese tipo.
  if (topic) await record(db, results.map((x) => (x.uid ? `u:${x.uid}` : deviceId(x.endpoint))), messageId, 'tramos');
  const wanted = topic ? results.filter((x) => kindsOf(x.kinds).includes('tramos')) : results;
  const r = await pushTo(db, wanted.map((x) => x.endpoint), messageId, { targeted: !!topic });
  const next = results.length === BATCH ? results[results.length - 1].endpoint : null;
  const total = topic
    ? (await db.prepare(`SELECT COUNT(*) AS n FROM follows WHERE sid = ?${onlyFlow}`).bind(topic).first()).n
    : (await db.prepare('SELECT COUNT(*) AS n FROM subs WHERE general = 1').first()).n;
  return json({ messageId, ...r, next, total });
}

export async function onRequest(context) {
  const { request, env, params } = context;
  if (!env.DB) return json({ error: 'Falta el binding D1 «DB» en Cloudflare Pages' }, 503);
  const db = env.DB;
  await schema(db);
  const route = (params.path || []).join('/');
  const m = request.method;
  try {
    if (m === 'GET' && route === 'key') return json({ publicKey: (await vapid(db)).publicKey });
    if (m === 'GET' && route === 'latest') return latest(request, db);
    if (m === 'POST' && route === 'subscribe') return subscribe(request, env, db);
    if (m === 'POST' && route === 'unsubscribe') return unsubscribe(request, db);
    if (m === 'POST' && route === 'state') return state(request, env, db);
    if (m === 'POST' && route === 'prefs') return prefs(request, env, db);
    if (m === 'POST' && route === 'follow') return follow(request, env, db);
    if (m === 'POST' && route === 'admin') return adminDevice(request, env, db);
    if (m === 'GET' && route === 'admin') return await deny(request, env, 'avisos') || json({ devices: (await db.prepare('SELECT COUNT(*) AS n FROM subs WHERE admin = 1').first()).n });
    if (m === 'POST' && route === 'notify') return notify(request, env, db);
    if (m === 'POST' && route === 'flow-alerts') {
      const err = await verifyGitHub(request, env);
      if (err) return json({ error: `no autorizado: ${err}` }, 401);
      return json(await flowAlerts(db, env, request));
    }
    if (m === 'POST' && route === 'digest') { await sendDigest(db); return json({ ok: true }); }
    if (m === 'GET' && route === 'status') return json({ ok: true, subscribers: (await db.prepare('SELECT COUNT(*) AS n FROM subs').first()).n });
    return json({ error: 'no encontrado' }, 404);
  } catch (e) {
    // Los fallos de la base de datos (p. ej. el tope diario de escrituras) llegan en inglés: a la persona, un texto claro.
    const text = String(e?.message || e);
    if (/D1_ERROR/.test(text)) { console.error('avisos:', text); return json({ error: 'No se ha podido completar. Inténtalo más tarde.' }, 503); }
    return json({ error: text }, 500);
  }
}

