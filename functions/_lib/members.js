/**
 * Invitaciones a los socios (/admin/socios/). Se cargan de la hoja de altas, sin DNI ni dirección, y cada uno recibe
 * un enlace personal: al aceptar guarda su passkey, y su email queda confirmado porque el enlace le ha llegado ahí.
 * Con el enlace para WhatsApp (shared) el email no queda confirmado, así que no se guarda en la cuenta. Los dos valen a la vez, hasta que se usa uno.
 *
 * socios.enc es el email cifrado (ligado a la fila) y se borra al aceptar: pasa a auth_emails. idx, su huella, se queda para
 * no invitarlo dos veces. tel, el teléfono cifrado, sirve para escribirle por WhatsApp desde las compras: se queda mientras siga en la lista. uid es la cuenta: hasta que acepta, una con estado «invited», que no puede entrar.
 */
import { memberSheetReview } from './member-sheet.js';
import { now, random, sha } from './auth.js';
import { accountId, contributionCounts } from './accounts.js';
import { claim } from './autor.js';
import { startMailPref } from './companeros-avisos.js';
import { cleanCredit } from './credits.js';
import { indexes, mask, normalizeEmail, open, seal } from './emails.js';
import { compose, inviteText, mailLang, sendMail } from './mail.js';
import { autoLink, ensureLinks, linksView, setFicha } from './links.js';
import { GOOGLE_COLUMNS, googleView, setGoogle, welcome } from './cuentas-google.js';
import { cancel, clear, planOf, runDue, schedule } from './invitaciones-programadas.js';
import { openPhone, phone, sealPhone } from './phones.js';
import { ensureReferences, setHonor } from './references.js';

export const INVITE_DAYS = 14;
/** Lo que no se acepta se borra a los 30 días de caducar; lo que no se llega a enviar, a los 90. */
const KEEP = { expired: 30 * 86400, unsent: 90 * 86400 };
export const BATCH = 20;

const ready = new WeakSet();
export async function ensureMembers(db) {
  if (ready.has(db)) return;
  await ensureReferences(db); await ensureLinks(db);
  await db.prepare('CREATE TABLE IF NOT EXISTS socios (id TEXT PRIMARY KEY, uid TEXT, name TEXT NOT NULL, number INTEGER, lang TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0, enc TEXT NOT NULL, idx TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, sent INTEGER, expires INTEGER, accepted INTEGER)').run();
  for (const c of ['tel TEXT', ...GOOGLE_COLUMNS]) try { await db.prepare(`ALTER TABLE socios ADD COLUMN ${c}`).run(); } catch { /* ya existe */ }
  ready.add(db);
}

const marks = (l) => l.map(() => '?').join(',');
const number = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 && n < 100000 ? n : null; };
const honor = (db, uid, t) => db.prepare("INSERT OR IGNORE INTO ref_honors (uid, kind, created) VALUES (?, 'socio', ?)").bind(uid, new Date(t * 1000).toISOString());
/** Borra la cuenta preparada, solo si nadie la ha estrenado. */
const dropGhost = (db, uid) => [
  db.prepare("DELETE FROM auth_invites WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM auth_users WHERE id = ?1 AND status = 'invited' AND role = 'user')").bind(uid),
  db.prepare("DELETE FROM auth_users WHERE id = ? AND status = 'invited' AND role = 'user'").bind(uid),
];
const stateOf = (r, t) => (r.accepted ? 'accepted' : !r.sent ? 'new' : r.expires <= t ? 'expired' : 'sent');

export async function purgeMembers(db, t = now()) {
  if (!await db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'socios'").first()) return;
  const { results } = await db.prepare('SELECT id, uid FROM socios WHERE accepted IS NULL AND ((expires IS NOT NULL AND expires < ?) OR (expires IS NULL AND created < ?)) LIMIT 20').bind(t - KEEP.expired, t - KEEP.unsent).all();
  for (const r of results) await db.batch([...(r.uid ? dropGhost(db, r.uid) : []), db.prepare('DELETE FROM socios WHERE id = ?').bind(r.id)]);
}

/** Deja la fila aceptada en la cuenta uid. Si la cuenta no tiene email y nadie más usa este, pasa a ser el de recuperación. */
async function settle(db, env, row, uid, t, withEmail = true) {
  await claim(db, row.id, uid).catch((e) => console.error('propuestas asignadas:', e?.message)); // no debe impedir la entrada
  let fresh = false;
  const run = [db.prepare("UPDATE socios SET uid = ?, accepted = ?, enc = '' WHERE id = ?").bind(uid, t, row.id)];
  if (withEmail && row.enc) {
    const to = await open(env, row.enc, row.id), all = await indexes(env, to);
    if (!await db.prepare(`SELECT 1 AS x FROM auth_emails WHERE user_id = ? OR idx IN (${marks(all)})`).bind(uid, ...all).first()) {
      run.push(db.prepare('INSERT OR IGNORE INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, ?)').bind(uid, await seal(env, to, uid), all[0], t));
      fresh = true;
    }
  }
  if (row.paid) run.push(honor(db, uid, t));
  if (row.uid && row.uid !== uid) run.push(...dropGhost(db, row.uid));
  await db.batch(run);
  if (fresh) await startMailPref(db, uid, row.lang).catch((e) => console.error('avisos por email:', e?.message));
  await linkFichas(db);
}
/** Une la cuenta a su ficha de compañero si no hay dudas. Lo demás ya vale aunque esto falle. */
const linkFichas = (db) => autoLink(db).catch((e) => console.error('fichas:', e?.message));
const open1 = (db, uid) => db.prepare('SELECT * FROM socios WHERE uid = ? AND accepted IS NULL').bind(uid).first();
/** Tras guardar la passkey con su invitación. */
export async function memberJoined(db, env, uid, t, withEmail = true) {
  await ensureMembers(db);
  const row = await open1(db, uid);
  if (row) await settle(db, env, row, uid, t, withEmail);
}
/** Alguien con cuenta confirma por su lado el email de una invitación: se une a su cuenta. */
export async function memberConfirmed(db, env, uid, idx, t) {
  await ensureMembers(db);
  const row = await db.prepare(`SELECT * FROM socios WHERE idx IN (${marks(idx)}) AND accepted IS NULL`).bind(...idx).first();
  if (row) await settle(db, env, row, uid, t, false);
}
/**
 * Alguien ha demostrado, con un código, que es suyo el email de una invitación: estrena la cuenta preparada, sin necesitar el enlace.
 * → { uid }, { taken: true } si esa invitación ya se aceptó, o null si el email no es de ningún socio.
 */
export async function memberByEmail(db, env, idx, t) {
  await ensureMembers(db);
  const row = await db.prepare(`SELECT * FROM socios WHERE idx IN (${marks(idx)})`).bind(...idx).first();
  if (!row) return null;
  if (row.accepted) return { taken: true };
  const uid = row.uid || random(16);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO auth_users (id, name, role, status, created) VALUES (?, ?, 'user', 'invited', ?)").bind(uid, row.name, t),
    db.prepare("UPDATE auth_users SET status = 'active' WHERE id = ? AND role = 'user' AND status = 'invited'").bind(uid),
    db.prepare('DELETE FROM auth_invites WHERE user_id = ?').bind(uid), // los enlaces enviados ya no abren esta cuenta
  ]);
  await settle(db, env, row, uid, t, true);
  return { uid };
}
/** ¿Es una invitación de socio sin estrenar? → { name, email } */
export async function memberInvite(db, env, uid) {
  await ensureMembers(db);
  const row = await open1(db, uid);
  return row ? { row, email: mask(await open(env, row.enc, row.id)) } : null;
}
/** Une la invitación a la cuenta con la que ya se ha entrado. */
export const memberLink = (db, env, row, who, t, withEmail = true) => settle(db, env, row, who.id, t, withEmail && who.role === 'user');

const view = async (env, r, t) => ({
  id: r.id, name: r.name, number: r.number, lang: r.lang, paid: !!r.paid, state: stateOf(r, t), sent: r.sent, expires: r.expires, accepted: r.accepted, shared: !!r.shared,
  phone: r.tel ? await openPhone(env, r.tel, r.id).catch(() => '') : '',
  email: r.enc ? await open(env, r.enc, r.id).then(mask, () => '•••') : '',
  ...await googleView(env, r),
});

/** La cuenta de quien ya la tiene: { [uid]: { id, name, team, created, email, member, n } }. email: si tiene uno para recuperarla, nunca cuál. */
async function accountsOf(db) {
  const [{ results }, n] = await Promise.all([
    db.prepare(`SELECT u.id, u.name, u.role, u.created, EXISTS (SELECT 1 FROM auth_emails e WHERE e.user_id = u.id) AS email, EXISTS (SELECT 1 FROM ref_honors h WHERE h.uid = u.id AND h.kind IN ('socio', 'honor')) AS member
      FROM auth_users u WHERE u.status = 'active' AND u.id IN (SELECT uid FROM socios WHERE accepted IS NOT NULL)`).all(),
    contributionCounts(db),
  ]);
  return Object.fromEntries(results.map((u) => [u.id, { id: u.id, name: u.name, team: u.role !== 'user', created: u.created, email: !!u.email, member: !!u.member, n: n.get(accountId(u.id)) || 0 }]));
}

/** Lo que recibe por email. Si ya se le había invitado, dice que es un recordatorio. */
const letterFor = (row) => ({ name: row.name.split(' ')[0], again: !!row.sent });
/** Prepara el enlace personal y lo envía por email, o da el texto para WhatsApp (shared). → { ok } | { text, expires } | { account } | { error, status, code } */
async function invite(db, env, row, { shared = 0, origin, t, notify }) {
  const no = (error, status) => ({ error, status });
  const to = await open(env, row.enc, row.id), all = await indexes(env, to);
  const own = await db.prepare(`SELECT e.user_id FROM auth_emails e JOIN auth_users u ON u.id = e.user_id AND u.status = 'active' WHERE e.idx IN (${marks(all)})`).bind(...all).first();
  if (own) { await settle(db, env, row, own.user_id, t, false); return { account: true }; }
  const uid = row.uid || random(16), code = random(), hash = await sha(code), expires = t + INVITE_DAYS * 86400, url = `${origin}/mi/#socio=${code}`;
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO auth_users (id, name, role, status, created) VALUES (?, ?, 'user', 'invited', ?)").bind(uid, row.name, t),
    db.prepare('INSERT INTO auth_invites (hash, user_id, created, expires, recover, shared) VALUES (?, ?, ?, ?, 0, ?)').bind(hash, uid, t, expires, shared),
    db.prepare('UPDATE socios SET uid = ? WHERE id = ?').bind(uid, row.id),
  ]);
  const r = shared ? 'sent' : await sendMail(db, env, { kind: 'invite', to, who: all[0], lang: row.lang, url, data: letterFor(row), t, notify });
  if (r !== 'sent') { // el enlace anterior, si lo había, sigue valiendo
    await db.prepare('DELETE FROM auth_invites WHERE hash = ?').bind(hash).run();
    return r === 'full' ? { ...no('Hoy no se pueden enviar más emails. Sigue mañana.', 429), code: 'full' }
      : r === 'address' ? no('Ya se le han enviado varias invitaciones en las últimas 24 horas.', 429) : no('No se ha podido enviar. Prueba dentro de un rato.', 502);
  }
  await db.batch([
    db.prepare('DELETE FROM auth_invites WHERE user_id = ? AND hash <> ? AND shared = ?').bind(uid, hash, shared), // solo sustituye al del mismo tipo
    db.prepare('UPDATE socios SET sent = ?, expires = ? WHERE id = ?').bind(t, expires, row.id),
  ]);
  return shared ? { text: inviteText(row.lang, url, letterFor(row).name), expires } : { ok: true };
}
/** Las invitaciones programadas que ya tocan. */
export async function sendDue(db, env, notify, t = now()) {
  await ensureMembers(db);
  return runDue(db, { t, notify, send: async (row, origin) => { const r = await invite(db, env, row, { origin, t, notify }); return r.error ? r : r.account ? 'had' : 'sent'; } });
}

/** → { data, status } o { error, status } */
export async function members({ request, env, db, path: [id, action], body, notify }) {
  const m = request.method, t = now(), no = (error, status = 400) => ({ error, status });
  await ensureMembers(db);
  if (id === 'hoja' && !action && m === 'GET') {
    try { return { data: await memberSheetReview(db, env) }; }
    catch { return no('No se pudo leer la revisión de altas.', 503); }
  }
  if (!id && m === 'GET') {
    await purgeMembers(db, t);
    const { results } = await db.prepare('SELECT s.*, EXISTS (SELECT 1 FROM auth_invites i WHERE i.user_id = s.uid AND i.shared = 1 AND i.used IS NULL AND i.expires > ?) AS shared FROM socios s ORDER BY number IS NULL, number, name').bind(t).all(), acc = results.some((r) => r.accepted) ? await accountsOf(db) : {};
    const links = await linksView(db);
    const people = await Promise.all(results.map(async (r) => {
      const account = (r.accepted && acc[r.uid]) || null, ficha = account && links.of(r.uid);
      return { ...await view(env, r, t), account, ficha, maybe: ficha ? [] : links.hits(r.name) }; // maybe: fichas libres con su nombre
    }));
    return { data: { people, fichas: links.fichas, others: links.others, days: INVITE_DAYS, plan: await planOf(db) } };
  }
  if (!id && m === 'POST') {
    const list = Array.isArray(body.people) ? body.people : [];
    if (!list.length || list.length > BATCH) return no(`De 1 a ${BATCH} personas por envío.`);
    const out = [], good = [];
    for (const p of list) {
      const name = cleanCredit(p?.name), to = normalizeEmail(p?.email);
      if (!name || !to) { out.push({ name: String(p?.name || '').slice(0, 60), result: name ? 'email' : 'name' }); continue; }
      const all = await indexes(env, to);
      if (good.some((g) => g.all[0] === all[0])) { out.push({ name, result: 'repeated' }); continue; }
      good.push({ name, to, all, tel: phone(p.phone), number: number(p.number), paid: p.paid === true ? 1 : 0, lang: mailLang(p.lang) });
    }
    if (good.length) {
      const idx = good.flatMap((g) => g.all);
      const [had, accounts] = await Promise.all([
        db.prepare(`SELECT id, idx, tel FROM socios WHERE idx IN (${marks(idx)})`).bind(...idx).all(),
        db.prepare(`SELECT e.idx, e.user_id FROM auth_emails e JOIN auth_users u ON u.id = e.user_id AND u.status = 'active' WHERE e.idx IN (${marks(idx)})`).bind(...idx).all(),
      ]);
      const run = [];
      for (const g of good) {
        const old = had.results.find((x) => g.all.includes(x.idx));
        if (old) { // ya estaba: solo se le añade el teléfono, si no lo tenía
          if (g.tel && !old.tel) run.push(db.prepare('UPDATE socios SET tel = ? WHERE id = ?').bind(await sealPhone(env, g.tel, old.id), old.id));
          out.push({ name: g.name, result: g.tel && !old.tel ? 'phone' : 'exists' }); continue;
        }
        const uid = accounts.results.find((x) => g.all.includes(x.idx))?.user_id || null, rid = random(12);
        run.push(db.prepare('INSERT INTO socios (id, uid, name, number, lang, paid, enc, idx, created, accepted, tel) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(rid, uid, g.name, g.number, g.lang, g.paid, uid ? '' : await seal(env, g.to, rid), g.all[0], t, uid ? t : null, g.tel ? await sealPhone(env, g.tel, rid) : null));
        if (uid && g.paid) run.push(honor(db, uid, t));
        out.push({ name: g.name, result: uid ? 'account' : 'added' });
      }
      if (run.length) { await db.batch(run); await linkFichas(db); }
    }
    return { data: { results: out }, status: 201 };
  }
  if (id === 'enlace' && m === 'PUT') {
    if (!action || !(body.companion === null || typeof body.companion === 'string')) return no('Elige una ficha.');
    const r = await setFicha(db, action, body.companion);
    return r.error ? r : { data: r };
  }
  if (id === 'google' && !action && m === 'PUT') return setGoogle(db, env, body.accounts);
  if (id === 'programado' && !action) {
    if (m === 'POST') return schedule(db, body, new URL(request.url).origin, t);
    if (m === 'DELETE') return cancel(db);
    if (m === 'PUT') return clear(db);
  }
  const row = id && await db.prepare('SELECT * FROM socios WHERE id = ?').bind(id).first();
  if (!row) return no('Esa persona ya no está en la lista.', 404);
  const letter = (url) => compose('invite', row.lang, url, letterFor(row));

  // Lo mismo que se enviaría, con un enlace que no abre nada. No envía ni crea la cuenta.
  if (m === 'GET' && action === 'preview') {
    if (row.accepted) return no('Ya ha aceptado.', 409);
    const x = letter(`${new URL(request.url).origin}/mi/`);
    return { data: { to: mask(await open(env, row.enc, row.id)), subject: x.Subject, html: x.HTMLPart } };
  }
  if (m === 'POST' && (action === 'send' || action === 'link')) {
    if (row.accepted) return no('Ya ha aceptado.', 409);
    const r = await invite(db, env, row, { shared: action === 'link' ? 1 : 0, origin: new URL(request.url).origin, t, notify });
    if (r.account) return { data: { ok: true, account: true } };
    return r.error ? r : { data: r.text ? { text: r.text, expires: r.expires } : { ok: true } };
  }
  if (m === 'POST' && action === 'welcome') return welcome(db, env, row, { via: body.via, origin: new URL(request.url).origin, t, notify });
  if (m === 'DELETE' && action === 'help') { await db.prepare('UPDATE socios SET ghelp = NULL WHERE id = ?').bind(id).run(); return { data: { ok: true } }; }
  if (m === 'PUT' && !action) {
    const name = 'name' in body ? cleanCredit(body.name) : row.name, paid = 'paid' in body ? (body.paid === true ? 1 : 0) : row.paid;
    const lang = 'lang' in body ? mailLang(body.lang) : row.lang, num = 'number' in body ? number(body.number) : row.number;
    if (!name) return no('Pon un nombre, sin enlaces ni teléfonos.');
    if ('email' in body) {
      if (row.accepted) return no('Ya ha aceptado: su email lo cambia desde su cuenta.', 409);
      const to = normalizeEmail(body.email);
      if (!to) return no('Revisa el email: parece que no está bien escrito.');
      const all = await indexes(env, to);
      if (await db.prepare(`SELECT 1 AS x FROM socios WHERE id <> ? AND idx IN (${marks(all)})`).bind(id, ...all).first()) return no('Ese email ya es de otra persona de la lista.', 409);
      // El enlace que se envió a la otra dirección deja de valer.
      await db.batch([...(row.uid ? dropGhost(db, row.uid) : []), db.prepare('UPDATE socios SET enc = ?, idx = ?, uid = NULL, sent = NULL, expires = NULL WHERE id = ?').bind(await seal(env, to, id), all[0], id)]);
    }
    if ('phone' in body) {
      const tel = phone(body.phone);
      if (body.phone && !tel) return no('Revisa el teléfono. Si no es de España, pon el prefijo con +.');
      await db.prepare('UPDATE socios SET tel = ? WHERE id = ?').bind(tel ? await sealPhone(env, tel, id) : null, id).run();
    }
    await db.prepare('UPDATE socios SET name = ?, number = ?, lang = ?, paid = ? WHERE id = ?').bind(name, num, lang, paid, id).run();
    if (row.accepted && row.uid && paid !== row.paid) await setHonor(db, row.uid, 'socio', !!paid, new Date(t * 1000).toISOString());
    return { data: { ok: true } };
  }
  if (m === 'DELETE' && !action) {
    await db.batch([...(row.uid ? dropGhost(db, row.uid) : []), db.prepare('DELETE FROM socios WHERE id = ?').bind(id)]);
    return { data: { ok: true } };
  }
  return no('no encontrado', 404);
}
