/**
 * The River Guide · avisos de rutas nuevas (Web Push) con Cloudflare Pages Functions + D1.
 *
 * Rutas:
 *   GET  /api/push/key          → clave pública VAPID (se genera y guarda en D1 la primera vez)
 *   POST /api/push/subscribe    → guarda una suscripción { subscription }
 *   POST /api/push/unsubscribe  → borra una suscripción { endpoint }
 *   GET  /api/push/latest       → último aviso (lo lee el service worker al recibir el push)
 *   POST /api/push/notify       → envía un aviso. Solo GitHub Actions del repo, con token OIDC.
 *                                  Cuerpo: { message: {title, body, url} } o { messageId, cursor }.
 *                                  Envía por lotes (límite de subpeticiones) y devuelve { next }.
 *
 * Los avisos van sin contenido cifrado: el push solo «despierta» al service worker, que pide
 * /api/push/latest y muestra la notificación. Así no hace falta cifrar cada mensaje.
 *
 * Configuración en Cloudflare Pages: un binding D1 llamado DB. Nada más (sin secretos).
 */

const SUBJECT = 'https://kayak-whitewater-river-guide.packrafting.cat';
const OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
const OIDC_AUDIENCE = 'river-guide-notify';
const REPO = 'packrafting-cat/river-guide';
const BATCH = 40; // subpeticiones por invocación (el plan gratuito permite 50)

// ------------------------------------------------------------------ utilidades
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const b64uJson = (o) => b64u(enc.encode(JSON.stringify(o)));

let schemaReady = false;
async function schema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, keys TEXT, created TEXT, ua TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT, title TEXT, body TEXT, url TEXT)'),
  ]);
  schemaReady = true;
}

/** Claves VAPID: se crean una sola vez y quedan en D1 (la privada nunca sale de aquí). */
async function vapid(db) {
  const row = await db.prepare("SELECT v FROM config WHERE k = 'vapid'").first();
  if (row) return JSON.parse(row.v);
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const v = {
    publicKey: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)),
    privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
  await db.prepare("INSERT OR IGNORE INTO config (k, v) VALUES ('vapid', ?)").bind(JSON.stringify(v)).run();
  // Si otra petición se adelantó, nos quedamos con la que quedó guardada.
  return JSON.parse((await db.prepare("SELECT v FROM config WHERE k = 'vapid'").first()).v);
}

async function vapidHeader(v, endpoint) {
  const aud = new URL(endpoint).origin;
  const unsigned = `${b64uJson({ typ: 'JWT', alg: 'ES256' })}.${b64uJson({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })}`;
  const key = await crypto.subtle.importKey('jwk', v.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${v.publicKey}`;
}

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
async function subscribe(request, db) {
  const { subscription } = await request.json();
  const ep = subscription && subscription.endpoint;
  if (!ep || !/^https:\/\//.test(ep) || ep.length > 1000) return json({ error: 'suscripción no válida' }, 400);
  // Solo se guarda la dirección técnica de aviso del navegador (y sus claves), sin datos personales.
  await db.prepare('INSERT INTO subs (endpoint, keys, created) VALUES (?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET keys = excluded.keys')
    .bind(ep, JSON.stringify(subscription.keys || {}), new Date().toISOString()).run();
  return json({ ok: true });
}

async function unsubscribe(request, db) {
  const { endpoint } = await request.json();
  if (endpoint) await db.prepare('DELETE FROM subs WHERE endpoint = ?').bind(endpoint).run();
  return json({ ok: true });
}

async function latest(db) {
  const m = await db.prepare('SELECT id, title, body, url FROM messages ORDER BY id DESC LIMIT 1').first();
  return json(m || { title: 'The River Guide', body: 'Hay novedades en la guía de ríos de Packrafting.cat', url: '/' });
}

async function notify(request, env, db) {
  const err = await verifyGitHub(request, env);
  if (err) return json({ error: `no autorizado: ${err}` }, 401);
  const body = await request.json();
  let messageId = body.messageId;
  if (body.message) {
    const m = body.message;
    const r = await db.prepare('INSERT INTO messages (created, title, body, url) VALUES (?, ?, ?, ?) RETURNING id')
      .bind(new Date().toISOString(), String(m.title || '').slice(0, 120), String(m.body || '').slice(0, 300), String(m.url || '/').slice(0, 300)).first();
    messageId = r.id;
  }
  const cursor = body.cursor || '';
  const { results } = await db.prepare('SELECT endpoint FROM subs WHERE endpoint > ? ORDER BY endpoint LIMIT ?').bind(cursor, BATCH).all();
  const v = await vapid(db);
  let sent = 0, gone = 0, failed = 0;
  await Promise.all(results.map(async ({ endpoint }) => {
    try {
      const r = await fetch(endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'normal', Authorization: await vapidHeader(v, endpoint) } });
      if (r.status === 404 || r.status === 410) { gone++; await db.prepare('DELETE FROM subs WHERE endpoint = ?').bind(endpoint).run(); }
      else if (r.ok) sent++;
      else failed++;
    } catch { failed++; }
  }));
  const next = results.length === BATCH ? results[results.length - 1].endpoint : null;
  const total = (await db.prepare('SELECT COUNT(*) AS n FROM subs').first()).n;
  return json({ messageId, sent, gone, failed, next, total });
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
    if (m === 'GET' && route === 'latest') return latest(db);
    if (m === 'POST' && route === 'subscribe') return subscribe(request, db);
    if (m === 'POST' && route === 'unsubscribe') return unsubscribe(request, db);
    if (m === 'POST' && route === 'notify') return notify(request, env, db);
    if (m === 'GET' && route === 'status') return json({ ok: true, subscribers: (await db.prepare('SELECT COUNT(*) AS n FROM subs').first()).n });
    return json({ error: 'no encontrado' }, 404);
  } catch (e) {
    return json({ error: String(e && e.message || e) }, 500);
  }
}
