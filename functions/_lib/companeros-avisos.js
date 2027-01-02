/**
 * «Te han apuntado en un descenso» (Sergi, 27/12/2026): a quien sale como compañero en un descenso y tiene cuenta enlazada con su ficha
 * (_lib/links.js). Siempre a la campana (tipo «companeros»), por push si ha elegido ese tipo y por email si lo tiene encendido.
 *
 * Se apunta en comp_news cuando el descenso ya vale: al aprobarlo en /admin/comunidad/ (también el de una ruta nueva) o al llegar en una
 * fila de la hoja. Nunca al enviarlo: así nadie puede usar el formulario para escribir a otras personas. Sale unos minutos después, de
 * 9 a 21 h de España, todo lo de una persona junto. Lo llaman las visitas y mensajes-programados.yml (functions/api/mensajes/).
 *
 * El email va encendido para todos y se quita en «Mi guía» (Sergi, 27/12/2026): solo mail_avisos.companion = 0 lo apaga. Sin fila es alguien
 * que dio su email cuando se decía que era solo para recuperar la cuenta: el primero que recibe explica el cambio.
 */
import { accountId } from './accounts.js';
import { kindsOf, record } from './avisos.js';
import { nameKey } from './descents.js';
import { EMAIL_TABLES, indexes, open as openEmail } from './emails.js';
import { ensureLinks, roster } from './links.js';
import { MAIL_TABLES, dayText, mailLang, mailReady, sendMail } from './mail.js';
import { notifyAdmins, pushTo, saveMessage, schema } from './push.js';

export const KIND = 'companeros';
const KIND_MAIL = 'companion';
const WAIT = 10 * 6e4; // por si se añaden varios seguidos
const PEOPLE = 2; // por llamada: D1 limita las consultas de cada petición
const MAX_MAILS = 40; // al día, para dejar sitio a los de confirmar y recuperar cuentas
const MAX_ROWS = 300; // más de golpe es una reordenación de la hoja, no descensos nuevos
const quietly = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { console.error('avisos a compañeros:', e?.message); return null; } };

const ready = new WeakSet();
export async function ensureNews(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS comp_news (uid TEXT NOT NULL, day TEXT NOT NULL, rk TEXT NOT NULL, sk TEXT NOT NULL, river TEXT NOT NULL, section TEXT NOT NULL, sid TEXT, who TEXT, did INTEGER, fresh INTEGER NOT NULL DEFAULT 0, mail INTEGER NOT NULL DEFAULT 1, at INTEGER NOT NULL, told INTEGER, PRIMARY KEY (uid, day, rk, sk))'),
    db.prepare('CREATE TABLE IF NOT EXISTS mail_avisos (uid TEXT PRIMARY KEY, companion INTEGER NOT NULL, lang TEXT NOT NULL)'),
  ]);
  ready.add(db);
}
export const newsOnDelete = ['DELETE FROM comp_news WHERE uid = ?', 'DELETE FROM mail_avisos WHERE uid = ?'];
/** Lo ya avisado se recuerda un año, para no repetirlo si el mismo descenso llega después por la hoja. */
export const tidyNews = async (db, now = Date.now()) => { await ensureNews(db); await db.prepare('DELETE FROM comp_news WHERE at < ?').bind(now - 365 * 864e5).run(); };

/** El email de una cuenta: encendido mientras no lo quite. */
export async function mailPref(db, uid) {
  await ensureNews(db);
  const r = await db.prepare('SELECT companion FROM mail_avisos WHERE uid = ?').bind(uid).first();
  return !r || !!r.companion;
}
export async function setMailPref(db, uid, on, lang) {
  await ensureNews(db);
  await db.prepare('INSERT INTO mail_avisos (uid, companion, lang) VALUES (?1, ?2, ?3) ON CONFLICT(uid) DO UPDATE SET companion = ?2, lang = ?3').bind(uid, on ? 1 : 0, mailLang(lang)).run();
}
/** Al confirmar un email. No cambia lo que ya se hubiera elegido. */
export async function startMailPref(db, uid, lang) {
  await ensureNews(db);
  await db.prepare('INSERT OR IGNORE INTO mail_avisos (uid, companion, lang) VALUES (?, 1, ?)').bind(uid, mailLang(lang)).run();
}

/** list: [{ companion, day, river, section, sid, who, did, fresh, mail }] · skip(cuenta): a quién no. sheet: si ya hay algo de ese río y ese día, no se repite. */
async function enqueue(db, list, skip, sheet = false) {
  await ensureNews(db); await ensureLinks(db);
  const { results } = await db.prepare("SELECT f.uid, f.companion, u.role FROM account_fichas f JOIN auth_users u ON u.id = f.uid AND u.status = 'active' WHERE f.companion IS NOT NULL").all();
  const owner = new Map(results.filter((x) => !skip(x)).map((x) => [x.companion, x.uid]));
  const rows = list.filter((x) => owner.has(x.companion)).map((x) => ({ ...x, uid: owner.get(x.companion), rk: nameKey(x.river), sk: nameKey(x.section) }));
  if (!rows.length) return 0;
  const v = (k) => `json_extract(j.value, '$.${k}')`;
  const r = await db.prepare(`INSERT OR IGNORE INTO comp_news (uid, day, rk, sk, river, section, sid, who, did, fresh, mail, at)
    SELECT ${['uid', 'day', 'rk', 'sk', 'river', 'section', 'sid', 'who', 'did', 'fresh', 'mail'].map(v).join(', ')}, ?2 FROM json_each(?1) j
    ${sheet ? `WHERE NOT EXISTS (SELECT 1 FROM comp_news n WHERE n.uid = ${v('uid')} AND n.day = ${v('day')} AND n.rk = ${v('rk')} AND n.did IS NOT NULL)` : 'WHERE 1'}`)
    .bind(JSON.stringify(rows.map((x) => ({ ...x, fresh: x.fresh ? 1 : 0, mail: x.mail === false ? 0 : 1 }))), Date.now()).run();
  return r.meta.changes;
}

/** Descenso aprobado. x: su fila en «descents» · s: { r, s } del tramo. No avisa a quien lo ha enviado. */
export const descentApproved = quietly(async (db, x, s) => {
  const names = JSON.parse(x.companions || '[]').map(nameKey);
  if (!names.length || !s) return 0;
  const { list } = await roster(db), sent = nameKey(x.credit), extra = JSON.parse(x.data || '{}');
  const is = (c, k) => !!k && [c.name, ...(Array.isArray(c.variants) ? c.variants : [])].some((n) => nameKey(n) === k);
  const ids = new Set();
  for (const k of names) { const hits = list.filter((c) => is(c, k)); if (hits.length === 1 && !is(hits[0], sent)) ids.add(hits[0].id); } // un nombre que vale para dos personas no avisa a ninguna
  return enqueue(db, [...ids].map((companion) => ({ companion, day: x.date || `d${x.id}`, river: s.r || '', section: s.s || '', sid: x.sid, who: x.credit || '', did: x.id, fresh: !!extra.proposal })), (u) => accountId(u.uid) === x.cid);
});
/** Si se retira antes de que salga el aviso, no sale. */
export const descentWithdrawn = quietly(async (db, id) => { await ensureNews(db); await db.prepare('DELETE FROM comp_news WHERE did = ? AND told IS NULL').bind(id).run(); });

const madrid = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(d);
/** Los descensos de la hoja con alguien apuntado. Las visitas y lo planificado no cuentan hasta que llega el día. */
function pairs(data) {
  const day = madrid(new Date(data.updated)), out = new Map();
  for (const r of data.rows) if (r.d?.length === 10 && r.d <= day && !r.v) for (const c of r.ids || []) out.set([c, r.d, nameKey(r.r), nameKey(r.s)].join('|'), { ...r, companion: c, near: [c, r.d, nameKey(r.r)].join('|'), river: `${c}|${nameKey(r.r)}` });
  return out;
}
/** Parejas descenso-compañero nuevas entre dos sincronizaciones. Corregir la fecha o el nombre de un tramo no es un descenso nuevo. */
export function newInSheet(before, after) {
  if (!before?.rows?.length || !before.updated) return []; // la primera vez, todo parecería nuevo
  const old = pairs(before), now = pairs(after), near = new Set([...old.values()].map((x) => x.near)), gone = new Map();
  for (const [k, x] of old) if (!now.has(k)) gone.set(x.river, (gone.get(x.river) || 0) + 1);
  const out = [];
  for (const [k, x] of now) {
    if (old.has(k) || near.has(x.near)) continue;
    if (gone.get(x.river)) { gone.set(x.river, gone.get(x.river) - 1); continue; }
    out.push(x);
  }
  return out;
}
/** La hoja la lleva el responsable: a él no se le avisa. De un descenso de hace más de un año no sale email, solo campana y push. */
export const sheetSynced = quietly(async (db, before, after) => {
  const list = newInSheet(before && JSON.parse(before), after), old = madrid(new Date(Date.now() - 365 * 864e5));
  if (!list.length) return 0;
  if (list.length > MAX_ROWS) { console.error(`avisos a compañeros: ${list.length} de golpe en la hoja; no se avisa`); return 0; }
  return enqueue(db, list.map((x) => ({ companion: x.companion, day: x.d, river: x.r || '', section: x.s || '', sid: x.id, who: '', mail: x.d >= old })), (u) => u.role === 'owner', true);
});

const dayOf = (r) => (/^\d/.test(r.day) ? r.day : '');
const place = (r) => [r.river, r.section].filter(Boolean).join(' · ');
/** El aviso de la campana y del push. */
export function newsText(rows) {
  const [r] = rows, n = rows.length;
  if (n === 1) return { title: r.fresh ? '🛶 Te han apuntado en un tramo nuevo' : '🛶 Te han apuntado en un descenso', body: `${[place(r), dayText(dayOf(r), 'es')].filter(Boolean).join(', ')}.${r.who ? ` Lo ha añadido ${r.who}.` : ''}`, url: r.sid ? `/?t=${encodeURIComponent(r.sid)}` : '/mi/' };
  const more = n - 3;
  return { title: `🛶 Te han apuntado en ${n} descensos`, body: `${rows.slice(0, 3).map(place).join(' / ')}${more > 0 ? ` y ${more} más` : ''}.`, url: '/mi/' };
}

/** Un email a una cuenta, si tiene dirección y no ha quitado «cuando me apunten en un descenso o una quedada». kind: «companion» o «meetadd», cada uno con su tope al día. */
export async function mailPerson(db, env, uid, kind, url, origin, data) {
  await ensureNews(db);
  const pref = mailReady(env) && await db.prepare('SELECT u.name, m.lang, m.uid IS NULL AS first FROM auth_users u LEFT JOIN mail_avisos m ON m.uid = u.id WHERE u.id = ? AND COALESCE(m.companion, 1) = 1').bind(uid).first();
  if (!pref) return 'no';
  for (const q of [...EMAIL_TABLES, ...MAIL_TABLES]) await db.prepare(q).run();
  const saved = await db.prepare('SELECT enc FROM auth_emails WHERE user_id = ?').bind(uid).first();
  if (!saved) return 'no';
  const t = Math.floor(Date.now() / 1000);
  if ((await db.prepare("SELECT COUNT(*) AS n FROM mail_log WHERE kind = ? AND at >= ?").bind(kind, t - (t % 86400)).first()).n >= MAX_MAILS) return 'full';
  const to = await openEmail(env, saved.enc, uid), [who] = await indexes(env, to);
  // Sin idioma guardado, el de la lista de socios.
  const lang = pref.lang || (await db.prepare('SELECT lang FROM socios WHERE uid = ? LIMIT 1').bind(uid).first().catch(() => null))?.lang;
  const r = await sendMail(db, env, { kind, to, who, lang, url: origin + url, t, notify: (m) => notifyAdmins(db, m),
    data: { name: pref.name, ...data, prefs: `${origin}/mi/#cuenta`, first: !!pref.first } });
  if (r === 'sent' && pref.first) await startMailPref(db, uid, lang);
  return r;
}
const hour = (d) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(d));

/**
 * Puntual (lo pide Sergi, 27/12/2026): el descenso en grupo del Lor de ese día se aprobó antes de existir estos avisos. Se apunta como los
 * demás; repetirlo no duplica nada, y quien enlace su cuenta el 28 también lo recibe. Se puede borrar desde el 29/12/2026.
 */
export const LOR = { sid: 'lor-tramo-bajo-iv-continuado-confluencia-rio-sil', day: '2026-12-27', until: Date.parse('2026-12-28T23:00:00Z'), r: 'Lor', s: 'Tramo Bajo (IV continuado) - Confluencia rio Sil' };
async function lateLor(db, now) {
  if (+now >= LOR.until) return;
  const { results } = await db.prepare("SELECT * FROM descents WHERE sid = ? AND date = ? AND status = 'ok' AND json_array_length(companions) > 1").bind(LOR.sid, LOR.day).all().catch(() => ({ results: [] }));
  for (const x of results) await descentApproved(db, x, LOR);
}

/** Avisa a las primeras personas que esperan. → ¿puede quedar alguien más? */
export const newsTick = quietly(async (db, env, origin, now = new Date()) => {
  await lateLor(db, now);
  if (hour(now) < 9 || hour(now) >= 21) return false;
  await ensureNews(db);
  const { results } = await db.prepare('SELECT uid FROM comp_news WHERE told IS NULL GROUP BY uid HAVING MIN(at) <= ? ORDER BY MIN(at) LIMIT ?').bind(+now - WAIT, PEOPLE).all();
  if (!results.length) return false;
  await schema(db);
  for (const { uid } of results) {
    // Se marcan al leerlos: si dos procesos coinciden, solo avisa uno, y si algo falla no se repite sin fin.
    const rows = (await db.prepare('UPDATE comp_news SET told = ? WHERE uid = ? AND told IS NULL RETURNING *').bind(+now, uid).all()).results.sort((a, b) => dayOf(b).localeCompare(dayOf(a)));
    if (!rows.length) continue;
    const m = newsText(rows);
    try {
      const mid = await saveMessage(db, m);
      await record(db, [accountId(uid)], mid, KIND);
      const subs = (await db.prepare('SELECT endpoint, kinds FROM subs WHERE uid = ? LIMIT 5').bind(uid).all()).results;
      await pushTo(db, subs.filter((s) => kindsOf(s.kinds).includes(KIND)).map((s) => s.endpoint), mid, { targeted: true });
    } catch (e) { console.error('avisos a compañeros:', e?.message); }
    const mail = rows.filter((r) => r.mail);
    if (mail.length) await mailPerson(db, env, uid, KIND_MAIL, m.url, origin, { trips: mail.map((r) => ({ place: place(r), day: dayOf(r), who: r.who, fresh: !!r.fresh })) }).catch((e) => console.error('email a compañero:', e?.name));
  }
  return true;
});
const looked = new WeakMap();
/** Con las visitas, como mucho una vez cada cinco minutos por servidor. */
export async function newsVisit(db, env, origin, now = new Date()) {
  if (now - (looked.get(db) || 0) < 3e5) return;
  looked.set(db, +now);
  await newsTick(db, env, origin, now);
}
