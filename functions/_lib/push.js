/** Utilidades compartidas de Web Push (VAPID) y esquema de las tablas de avisos en D1. */
export const SUBJECT = 'https://kayak-whitewater-river-guide.packrafting.cat';
export const enc = new TextEncoder();
export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const b64uJson = (o) => b64u(enc.encode(JSON.stringify(o)));

const ready = new WeakSet();
export async function schema(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS subs (endpoint TEXT PRIMARY KEY, keys TEXT, created TEXT, ua TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT, title TEXT, body TEXT, url TEXT)'),
    // Avisos dirigidos a un dispositivo concreto (seguir un tramo, avisos para el administrador).
    db.prepare('CREATE TABLE IF NOT EXISTS inbox (endpoint TEXT, mid INTEGER, created TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS community_notice_subs (cid TEXT NOT NULL, endpoint TEXT NOT NULL, PRIMARY KEY (cid, endpoint))'),
    db.prepare('CREATE INDEX IF NOT EXISTS community_notice_endpoint ON community_notice_subs(endpoint)'),
    db.prepare('CREATE TABLE IF NOT EXISTS proposal_subs (proposal_id INTEGER, endpoint TEXT, PRIMARY KEY (proposal_id, endpoint))'),
    // Historial personal de la campana (_lib/avisos.js).
    db.prepare('CREATE TABLE IF NOT EXISTS avisos (cid TEXT NOT NULL, mid INTEGER NOT NULL, kind TEXT NOT NULL, created TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (cid, mid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS follows (endpoint TEXT, sid TEXT, created TEXT, PRIMARY KEY (endpoint, sid))'),
  ]);
  // subs.kinds: tipos de push elegidos (_lib/avisos.js) · subs.uid: cuenta que usa ese dispositivo · messages.ref: mensaje de la campana.
  // general = 0: el dispositivo solo sigue tramos concretos (no recibe los avisos de tramos nuevos).
  // follows.flow = 1: además de los cambios de la ficha, avisar cuando el tramo «está en su punto» (54).
  // flow_alerts: último estado de caudal visto por tramo y cuándo se avisó por última vez.
  await db.prepare('CREATE TABLE IF NOT EXISTS flow_alerts (sid TEXT PRIMARY KEY, level TEXT, t INTEGER, notified INTEGER)').run();
  for (const sql of ['ALTER TABLE subs ADD COLUMN general INTEGER DEFAULT 1', 'ALTER TABLE subs ADD COLUMN admin INTEGER DEFAULT 0', 'ALTER TABLE subs ADD COLUMN admin_user TEXT', 'ALTER TABLE follows ADD COLUMN flow INTEGER DEFAULT 0', 'ALTER TABLE subs ADD COLUMN kinds TEXT', 'ALTER TABLE subs ADD COLUMN uid TEXT', 'ALTER TABLE messages ADD COLUMN ref TEXT']) {
    try { await db.prepare(sql).run(); } catch { /* ya existe */ }
  }
  ready.add(db);
}

/** Claves VAPID: se crean una sola vez y quedan en D1 (la privada nunca sale de aquí). */
export async function vapid(db) {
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

export async function vapidHeader(v, endpoint) {
  const aud = new URL(endpoint).origin;
  const unsigned = `${b64uJson({ typ: 'JWT', alg: 'ES256' })}.${b64uJson({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })}`;
  const key = await crypto.subtle.importKey('jwk', v.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${v.publicKey}`;
}


/** Guarda un mensaje y devuelve su id. */
export async function saveMessage(db, m) {
  const r = await db.prepare('INSERT INTO messages (created, title, body, url, ref) VALUES (?, ?, ?, ?, ?) RETURNING id')
    .bind(new Date().toISOString(), String(m.title || '').slice(0, 120), String(m.body || '').slice(0, 300), String(m.url || '/').slice(0, 300), m.ref || null).first();
  return r.id;
}

/** Envía un push «vacío» a cada dirección; si targeted, deja el mensaje en su buzón. */
export async function pushTo(db, endpoints, mid, { targeted = false } = {}) {
  const v = await vapid(db);
  let sent = 0, gone = 0, failed = 0;
  await Promise.all(endpoints.map(async (endpoint) => {
    try {
      if (targeted) await db.prepare('INSERT INTO inbox (endpoint, mid, created) VALUES (?, ?, ?)').bind(endpoint, mid, new Date().toISOString()).run();
      const r = await fetch(endpoint, { method: 'POST', headers: { TTL: '86400', Urgency: 'normal', Authorization: await vapidHeader(v, endpoint) } });
      if (r.status === 404 || r.status === 410) {
        gone++;
        await db.batch([db.prepare('DELETE FROM subs WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM follows WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM proposal_subs WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM community_notice_subs WHERE endpoint = ?').bind(endpoint), db.prepare('DELETE FROM inbox WHERE endpoint = ?').bind(endpoint), db.prepare("DELETE FROM avisos WHERE cid = 'e:' || ?").bind(endpoint)]);
      } else if (r.ok) sent++;
      else failed++;
    } catch { failed++; }
  }));
  return { sent, gone, failed };
}

/** Aviso a los dispositivos marcados como administrador. */
export async function notifyAdmins(db, m) {
  await schema(db);
  const { results } = await db.prepare('SELECT endpoint FROM subs WHERE admin = 1 LIMIT 20').all();
  if (!results.length) return { sent: 0 };
  const mid = await saveMessage(db, m);
  return pushTo(db, results.map((r) => r.endpoint), mid, { targeted: true });
}


