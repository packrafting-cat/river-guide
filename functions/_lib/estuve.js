/**
 * «Yo también estuve» (Remanso; Sergi, 28/12/2026): sumarse a una salida que ya está en la guía, casi sin escribir.
 *
 *   how: 'cuenta'  con sesión: basta un toque. El nombre es el de su ficha enlazada o, sin ella, el de la cuenta
 *        'lista'   sin sesión, ha elegido quién es entre las fichas públicas. Cualquiera puede tocar el nombre de otro: lo decide quien revisa
 *        'nombre'  sin sesión, ha escrito su nombre
 *
 * Es un descenso más («descents», con data.estuve = { post, sids, how, river }) y sigue el mismo camino: revisión en /admin/comunidad/, gotas y aviso al
 * aprobarlo. Una sola fila por salida aunque tenga varios tramos: así se revisa de una vez.
 *
 * Quien no tiene cuenta puede dejar su email para crearla (rio_altas). Si no la acaba, recibe un único recordatorio al día siguiente, con un enlace
 * para terminar y otro para borrar la dirección. Se guarda cifrada y se borra al acabar, al pedirlo o, como mucho, a las tres semanas.
 */
import { accountId, browserId, linkedRows } from './accounts.js';
import { random, sha, personName } from './auth.js';
import { startMailPref } from './companeros-avisos.js';
import { cleanCredit } from './credits.js';
import { ensureDescents, normalizeDescent } from './descents.js';
import { EMAIL_TABLES, indexes, normalizeEmail, open as openEmail, seal } from './emails.js';
import { fichaOf, roster } from './links.js';
import { MAIL_TABLES, dayText, mailLang, mailReady, sendMail, tryAllowed } from './mail.js';
import { ensureMembers, memberConfirmed } from './members.js';
import { noticeNew } from './avisos-equipo.js';
import { pasar } from './escudo.js';
import { notifyAdmins } from './push.js';

const HOUR = 36e5, DAY = 24 * HOUR;
export const LIMITS = { ipHour: 15, wait: DAY, link: 14 * DAY, keep: 21 * DAY, mailsDay: 20 };
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const fail = (error, status = 400, code) => ({ error, status, ...(code ? { code } : {}) });
const ipOf = (request) => request.headers.get('cf-connecting-ip') || '';

export async function ensureAltas(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS rio_altas (cid TEXT PRIMARY KEY, name TEXT NOT NULL, river TEXT NOT NULL, enc TEXT NOT NULL, lang TEXT NOT NULL, created INTEGER NOT NULL, sent INTEGER, tok TEXT UNIQUE)').run();
}
/** Se borra lo caducado. La llama la limpieza de cada seis horas. */
export async function tidyAltas(db, now = Date.now()) {
  await ensureAltas(db);
  await db.prepare('DELETE FROM rio_altas WHERE created < ? OR sent < ?').bind(now - LIMITS.keep, now - LIMITS.link).run();
}

/** o: la salida · people: fichas públicas · b: { person } o { name }. → { ok, name, how, mail } o { error, status, code } */
export async function join(db, env, request, { o, people, b, who }) {
  const sids = o.sections.map((s) => s.id);
  if (!sids.length) return fail('A esta salida le falta el tramo. Añade tu descenso desde la ficha del río.', 409);
  let name = '', person = '', how = 'cuenta';
  if (who?.id) {
    person = await fichaOf(db, who.id) || '';
    name = (person && (people.find((p) => p.id === person)?.name || (await roster(db)).list.find((c) => c.id === person)?.name)) || who.name || '';
    // «Palista 1234» es el nombre provisional de quien no puso ninguno: no dice quién es.
    if (!person && /^Palista \d{4}$/.test(name)) name = '';
  }
  if (!name && b.person) { const p = people.find((x) => x.id === b.person); if (!p) return fail('Esa ficha ya no está. Elige otra o escribe tu nombre.', 404); person = p.id; name = p.name; how = 'lista'; }
  if (!name && b.name !== undefined) { name = personName(cleanCredit(b.name)); how = 'nombre'; if (name.length < 2) return fail('Escribe tu nombre, sin enlaces ni teléfonos.', 400, 'nombre'); }
  if (!name) return fail('¿Quién eres?', 401, 'quien');
  if (person && o.who.includes(person)) return fail('Ya sales en esta salida.', 409, 'ya');
  const cid = who?.id ? accountId(who.id) : await browserId(b.cid);
  if (!cid) return fail('Falta el identificador.');
  await ensureDescents(db);
  const done = { ok: true, name, how, mail: !who?.id && mailReady(env) }, names = JSON.stringify([name]);
  if (await db.prepare("SELECT 1 AS x FROM descents WHERE cid = ? AND companions = ? AND json_extract(data, '$.estuve.post') = ? AND status <> 'rejected'").bind(cid, names, o.id).first()) return done;
  const raw = ipOf(request), ip = raw ? (await hex(`rg-ip:${raw}`)).slice(0, 24) : '', now = new Date();
  if (ip && (await db.prepare('SELECT COUNT(*) AS n FROM descents WHERE ip = ? AND created > ?').bind(ip, new Date(now - HOUR).toISOString()).first()).n >= LIMITS.ipHour) return fail('Muchos envíos seguidos. Prueba dentro de un rato.', 429);
  const stop = await pasar(request, env, db, 'texto', { cid });
  if (stop) return { stop };
  await db.prepare("INSERT INTO descents (sid, date, companions, albums, data, status, created, ip, cid) VALUES (?, ?, ?, '[]', ?, 'open', ?, ?, ?)")
    .bind(sids[0], o.d, names, JSON.stringify({ estuve: { post: o.id, sids, how, river: o.rivers.join(', ').slice(0, 80) } }), now.toISOString(), ip, cid).run();
  await noticeNew(db, { title: `Yo también estuve · ${o.rivers.join(', ')}`, body: `${name}, ${dayText(o.d, 'es')}`, url: '/admin/revision/' }).catch(() => {});
  return done;
}
/**
 * La entrevista del final: completa el descenso que se acaba de enviar, sin crear otro. Solo mientras está por revisar: así nada sale sin mirarlo.
 * b: { id, sid?, feel?, portage?, portages?, hazards?, notes? }. sid: de qué tramo habla, si la salida tuvo varios.
 */
export async function tell(db, { b, cid }) {
  await ensureDescents(db);
  const row = cid && await db.prepare("SELECT id, sid, date, data FROM descents WHERE cid = ? AND status = 'open' AND json_extract(data, '$.estuve.post') = ? ORDER BY id DESC LIMIT 1").bind(cid, String(b.id || '')).first();
  if (!row) return fail('Ese descenso ya está revisado.', 409, 'cerrado');
  const data = JSON.parse(row.data), { extra } = normalizeDescent({ date: row.date, feel: b.feel, portage: b.portage, portages: b.portages, hazards: b.hazards, notes: b.notes }, Date.now());
  await db.prepare("UPDATE descents SET sid = ?, data = ? WHERE id = ? AND status = 'open'").bind(data.estuve.sids.includes(b.sid) ? b.sid : row.sid, JSON.stringify({ ...data, ...extra }), row.id).run();
  return { ok: true };
}
/** Los tramos de una fila de «descents»: uno, o todos los de la salida. */
export const sidsOf = (sid, extra) => (Array.isArray(extra?.estuve?.sids) && extra.estuve.sids.length ? extra.estuve.sids : [sid]);
/** El aviso al aprobarlo, en lugar del general. */
export const approvedText = (row, s) => {
  const e = JSON.parse(row.data || '{}').estuve;
  return e ? { title: '🛶 ¡Apuntado! Ya constas en la salida', body: `${[s?.r, dayText(row.date, 'es')].filter(Boolean).join(', ')}. Se verá en la guía en la próxima actualización.`, url: `/remanso/?salida=${encodeURIComponent(e.post)}` } : {};
};

/** Deja el email para acabar la cuenta. Solo quien acaba de decir que estuvo en una salida, desde ese mismo navegador. */
export async function keepEmail(db, env, request, { b }) {
  if (!mailReady(env)) return fail('El email todavía no está disponible.', 503, 'mail');
  const to = normalizeEmail(b.email), cid = await browserId(b.cid);
  if (!to) return fail('Revisa el email: parece que no está bien escrito.');
  await ensureDescents(db); await ensureAltas(db);
  for (const q of MAIL_TABLES) await db.prepare(q).run();
  const row = cid && await db.prepare("SELECT companions, sid, data FROM descents WHERE cid = ? AND json_extract(data, '$.estuve.post') IS NOT NULL ORDER BY id DESC LIMIT 1").bind(cid).first();
  if (!row) return fail('Primero dinos en qué salida estuviste.', 409);
  const raw = ipOf(request);
  if (!await tryAllowed(db, raw ? (await sha(`rg-mail:${raw}`)).slice(0, 24) : '', Math.floor(Date.now() / 1000))) return fail('Demasiados intentos. Prueba dentro de una hora.', 429);
  const stop = await pasar(request, env, db, 'correo', { cid });
  if (stop) return { stop };
  // Si ya se le había escrito, se queda como estaba: un solo recordatorio por persona.
  await db.prepare('INSERT INTO rio_altas (cid, name, river, enc, lang, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(cid) DO UPDATE SET name = ?2, river = ?3, enc = ?4, lang = ?5 WHERE sent IS NULL')
    .bind(cid, JSON.parse(row.companions)[0] || '', JSON.parse(row.data).estuve.river || '', await seal(env, to, `alta:${cid}`), mailLang(b.lang), Date.now()).run();
  return { ok: true };
}

const find = async (db, token, now = Date.now()) => (typeof token === 'string' && /^[\w-]{43}$/.test(token) ? (await ensureAltas(db), db.prepare('SELECT * FROM rio_altas WHERE tok = ? AND sent > ?').bind(await sha(token), now - LIMITS.link).first()) : null);
const GONE = () => fail('Este enlace ya se ha usado o ha caducado. Puedes crear tu cuenta en «Mi guía».', 410, 'enlace');
/** De quién es el enlace del recordatorio, sin gastarlo. */
export async function peek(db, token) { const x = await find(db, token); return x ? { ok: true, name: x.name } : GONE(); }
/** Borra la dirección. Se pide con un botón: un antivirus que abra el enlace no la borra. */
export async function forget(db, token) { const x = await find(db, token); if (x) await db.prepare('DELETE FROM rio_altas WHERE cid = ?').bind(x.cid).run(); return { ok: true }; }

/**
 * La cuenta ya existe. Con el enlace del email, une a ella la salida (puede ser otro dispositivo) y su dirección, que queda confirmada al haber
 * llegado el enlace. Sin enlace, en el mismo navegador, solo borra lo guardado: el email se confirma como siempre, en /api/auth/email.
 */
export async function finish(db, env, { b, who }) {
  if (!who?.id) return fail('Entra con tu cuenta.', 401);
  await ensureAltas(db);
  if (b.token === undefined) { const cid = await browserId(b.cid); if (cid) await db.prepare('DELETE FROM rio_altas WHERE cid = ?').bind(cid).run(); return { ok: true }; }
  const x = await find(db, b.token);
  if (!x) return GONE();
  await linkedRows(db, x.cid, who.id);
  if (who.role === 'user') {
    for (const q of EMAIL_TABLES) await db.prepare(q).run();
    const t = Math.floor(Date.now() / 1000), to = await openEmail(env, x.enc, `alta:${x.cid}`), all = await indexes(env, to);
    const taken = await db.prepare(`SELECT 1 AS x FROM auth_emails WHERE user_id = ? OR idx IN (${all.map(() => '?')})`).bind(who.id, ...all).first();
    if (!taken && (await db.prepare('INSERT OR IGNORE INTO auth_emails (user_id, enc, idx, created) VALUES (?, ?, ?, ?)').bind(who.id, await seal(env, to, who.id), all[0], t).run()).meta.changes) {
      await startMailPref(db, who.id, x.lang);
      await ensureMembers(db).then(() => memberConfirmed(db, env, who.id, all, t)).catch((e) => console.error('socio:', e?.message));
    }
  }
  await db.prepare('DELETE FROM rio_altas WHERE cid = ?').bind(x.cid).run();
  return { ok: true };
}

const hourOf = (d) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(d));
/** Los recordatorios que tocan, de dos en dos y de 9 a 21 h. → ¿puede quedar alguno? */
export async function remindTick(db, env, origin, now = new Date()) {
  try {
    if (!mailReady(env) || hourOf(now) < 9 || hourOf(now) >= 21) return false;
    await ensureAltas(db);
    const { results } = await db.prepare('SELECT * FROM rio_altas WHERE sent IS NULL AND created <= ? ORDER BY created LIMIT 2').bind(+now - LIMITS.wait).all();
    if (!results.length) return false;
    for (const q of [...EMAIL_TABLES, ...MAIL_TABLES]) await db.prepare(q).run();
    const t = Math.floor(+now / 1000);
    for (const x of results) {
      if ((await db.prepare("SELECT COUNT(*) AS n FROM mail_log WHERE kind = 'alta' AND at >= ?").bind(t - (t % 86400)).first()).n >= LIMITS.mailsDay) return false;
      const token = random();
      // Se marca antes de enviar: si dos procesos coinciden, solo escribe uno.
      if (!(await db.prepare('UPDATE rio_altas SET sent = ?, tok = ? WHERE cid = ? AND sent IS NULL').bind(+now, await sha(token), x.cid).run()).meta.changes) continue;
      const drop = () => db.prepare('DELETE FROM rio_altas WHERE cid = ?').bind(x.cid).run();
      const to = await openEmail(env, x.enc, `alta:${x.cid}`).catch(() => ''), all = to ? await indexes(env, to) : [];
      // Quien ya tiene cuenta con ese email, o ya recibió uno desde otro navegador, no recibe nada.
      if (!to || await db.prepare(`SELECT 1 AS x FROM auth_emails WHERE idx IN (${all.map(() => '?')})`).bind(...all).first() || await db.prepare(`SELECT 1 AS x FROM mail_log WHERE kind = 'alta' AND failed = 0 AND who IN (${all.map(() => '?')})`).bind(...all).first()) { await drop(); continue; }
      const r = await sendMail(db, env, { kind: 'alta', to, who: all[0], lang: x.lang, url: `${origin}/remanso/#alta=${token}`, t, notify: (m) => notifyAdmins(db, m), data: { name: x.name, route: x.river, prefs: `${origin}/remanso/#baja=${token}` } });
      if (r === 'full') { await db.prepare('UPDATE rio_altas SET sent = NULL, tok = NULL WHERE cid = ?').bind(x.cid).run(); return false; }
      if (r !== 'sent') await drop(); // no se insiste
    }
    return true;
  } catch (e) { console.error('recordatorio de alta:', e?.message); return false; }
}
