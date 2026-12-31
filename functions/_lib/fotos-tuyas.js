/**
 * «Hay fotos nuevas tuyas» (Sergi, 31/12/2026): una vez al día, por la tarde, a quien alguien del equipo ha puesto en una foto en
 * /admin/favoritas/ (foto_top.quien) y tiene cuenta enlazada con su ficha (_lib/links.js). Todas las del día juntas: a la campana, por push
 * si tiene encendido lo de sus descensos («companeros») y por email si no lo ha quitado. Sin fotos nuevas, no se avisa.
 *
 * Quién sale lo pone siempre una persona; nunca se reconocen caras. Un nombre que vale para dos fichas no avisa a ninguna. Al responsable,
 * que es quien las marca, no se le avisa. Lo llaman las visitas y mensajes-programados.yml (functions/api/mensajes/).
 */
import { accountId } from './accounts.js';
import { kindsOf, record } from './avisos.js';
import { KIND, ensureNews, startMailPref } from './companeros-avisos.js';
import { nameKey } from './descents.js';
import { EMAIL_TABLES, indexes, open as openEmail } from './emails.js';
import { VIVA, ensureFoton } from './foton.js';
import { ensureLinks, fichaOf, roster } from './links.js';
import { MAIL_TABLES, dayText, mailLang, mailReady, sendMail } from './mail.js';
import { ocultas } from './ocultas.js';
import { notifyAdmins, pushTo, saveMessage, schema } from './push.js';

const HOURS = [19, 22], PEOPLE = 2, MAX_MAILS = 40, SHOWN = 3;
export const URL_MI = '/mi/#fotos-tuyas';
export async function ensureTuyas(db) {
  await ensureNews(db);
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS foto_tuya (uid TEXT NOT NULL, src TEXT NOT NULL, no INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, PRIMARY KEY (uid, src))'),
    db.prepare('CREATE TABLE IF NOT EXISTS foto_dia (uid TEXT PRIMARY KEY, day TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS mail_tuyas (uid TEXT PRIMARY KEY, yes INTEGER NOT NULL)'),
  ]);
}
export const tuyasOnDelete = ['foto_tuya', 'foto_dia', 'mail_tuyas'];
const PREF = 'COALESCE((SELECT yes FROM mail_tuyas WHERE uid = ?1), (SELECT companion FROM mail_avisos WHERE uid = ?1), 1)';
/** El email de sus fotos. Quien no ha elegido sigue lo que eligió para «me apuntan en un descenso». */
export async function tuyasPref(db, uid) { await ensureTuyas(db); return !!(await db.prepare(`SELECT ${PREF} AS yes`).bind(uid).first()).yes; }
export async function setTuyasPref(db, uid, on) { await ensureTuyas(db); await db.prepare('INSERT INTO mail_tuyas (uid, yes) VALUES (?1, ?2) ON CONFLICT(uid) DO UPDATE SET yes = ?2').bind(uid, on ? 1 : 0).run(); }

/** Nombre → ficha. Los que valen para dos personas no están. */
function porNombre(list) {
  const m = new Map();
  for (const c of list) for (const k of new Set([c.name, ...(Array.isArray(c.variants) ? c.variants : [])].map(nameKey).filter(Boolean))) m.set(k, m.has(k) && m.get(k) !== c.id ? null : c.id);
  return m;
}
/** Todas las fotos con alguien puesto, con las fichas de quien sale. Las descartadas y las escondidas de la app no se enseñan. */
async function conGente(db) {
  await ensureFoton(db); await ensureTuyas(db);
  const [{ results }, { list }, oculta] = await Promise.all([db.prepare(`SELECT s.src, s.w, s.h, s.t, s.donde, s.quien FROM foto_top s WHERE s.quien <> '[]' AND s.nivel <> -1 AND s.oculta = 0 AND ${VIVA} ORDER BY s.t DESC`).all(), roster(db), ocultas(db)]), de = porNombre(list);
  return results.filter((f) => !oculta(f)).map(({ quien, ...f }) => ({ ...f, ids: [...new Set(JSON.parse(quien).map((n) => de.get(nameKey(n))).filter(Boolean))] }));
}
/** Para «Mi guía»: las suyas, menos las que ha dicho que no son. */
export async function fotosDe(db, uid) {
  await ensureLinks(db); const id = await fichaOf(db, uid); if (!id) return { fotos: [] };
  const l = (await conGente(db)).filter((f) => f.ids.includes(id)), no = new Set((await db.prepare('SELECT src FROM foto_tuya WHERE uid = ? AND no = 1').bind(uid).all()).results.map((x) => x.src));
  return { fotos: l.filter((f) => !no.has(f.src)).map(({ ids, ...f }) => f) };
}
/** «No soy yo»: se quita su nombre de esa foto y no se le vuelve a enseñar. */
export async function noSoyYo(db, uid, src) {
  await ensureLinks(db); const id = await fichaOf(db, uid); await ensureFoton(db); await ensureTuyas(db);
  const f = id && await db.prepare('SELECT quien FROM foto_top WHERE src = ?').bind(String(src || '')).first(); if (!f) return { error: 'Esa foto ya no está.', status: 404 };
  const de = porNombre((await roster(db)).list), l = JSON.parse(f.quien), queda = l.filter((n) => de.get(nameKey(n)) !== id); if (queda.length === l.length) return { error: 'Esa foto ya no está.', status: 404 };
  await db.batch([
    db.prepare('UPDATE foto_top SET quien = ? WHERE src = ?').bind(JSON.stringify(queda), src),
    db.prepare('INSERT INTO foto_tuya (uid, src, no, at) VALUES (?, ?, 1, ?) ON CONFLICT(uid, src) DO UPDATE SET no = 1').bind(uid, src, new Date().toISOString()),
  ]);
  return { ok: true };
}

const fecha = (f) => (Number.isInteger(f.t) ? new Date(f.t).toISOString().slice(0, 10) : '');
/** Por sitio y día, en el orden en que llegan → [{ place, day, n }] */
export function agrupar(l) {
  const m = new Map();
  for (const f of l) { const day = fecha(f), k = `${f.donde}|${day}`, x = m.get(k) || { place: f.donde, day, n: 0 }; x.n++; m.set(k, x); }
  return [...m.values()];
}
/** El aviso de la campana y del push. */
export function textoTuyas(l) {
  const g = agrupar(l), sitios = g.map((x) => [x.place, dayText(x.day, 'es')].filter(Boolean).join(', ')).filter(Boolean), mas = sitios.length - SHOWN;
  return { title: l.length === 1 ? '📸 Hay una foto nueva tuya' : `📸 Hay ${l.length} fotos nuevas tuyas`, body: sitios.length ? `${sitios.slice(0, SHOWN).join(' / ')}${mas > 0 ? ` y ${mas} más` : ''}.` : 'Míralas en «Mi guía».', url: URL_MI };
}
async function mailTo(db, env, uid, l, origin) {
  if (!mailReady(env)) return;
  const u = await db.prepare(`SELECT name, (SELECT lang FROM mail_avisos WHERE uid = ?1) AS lang, NOT EXISTS (SELECT 1 FROM mail_avisos WHERE uid = ?1) AS first, ${PREF} AS yes FROM auth_users WHERE id = ?1`).bind(uid).first();
  if (!u?.yes) return;
  for (const q of [...EMAIL_TABLES, ...MAIL_TABLES]) await db.prepare(q).run();
  const saved = await db.prepare('SELECT enc FROM auth_emails WHERE user_id = ?').bind(uid).first(), t = Math.floor(Date.now() / 1000);
  if (!saved || (await db.prepare("SELECT COUNT(*) AS n FROM mail_log WHERE kind = 'yourphotos' AND at >= ?").bind(t - (t % 86400)).first()).n >= MAX_MAILS) return;
  const to = await openEmail(env, saved.enc, uid), [who] = await indexes(env, to), lang = mailLang(u.lang || (await db.prepare('SELECT lang FROM socios WHERE uid = ? LIMIT 1').bind(uid).first().catch(() => null))?.lang);
  const r = await sendMail(db, env, { kind: 'yourphotos', to, who, lang, url: origin + URL_MI, t, notify: (m) => notifyAdmins(db, m), data: { name: u.name, trips: agrupar(l), prefs: `${origin}/mi/#cuenta`, first: !!u.first } });
  if (r === 'sent' && u.first) await startMailPref(db, uid, lang);
}

const madrid = (now) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
/** Avisa a las primeras personas que faltan hoy. → ¿puede quedar alguien más? */
export async function tuyasTick(db, env, origin, now = new Date()) {
  const p = madrid(now), hoy = `${p.year}-${p.month}-${p.day}`;
  if (p.hour < HOURS[0] || p.hour >= HOURS[1]) return false;
  try {
    await schema(db);
    if ((await db.prepare("SELECT v FROM config WHERE k = 'fotos-tuyas'").first())?.v === hoy) return false;
    await ensureLinks(db); const fotos = await conGente(db);
    const [cuentas, sabidas] = await Promise.all([
      db.prepare("SELECT f.uid, f.companion FROM account_fichas f JOIN auth_users u ON u.id = f.uid AND u.status = 'active' AND u.role <> 'owner' WHERE f.companion IS NOT NULL AND NOT EXISTS (SELECT 1 FROM foto_dia d WHERE d.uid = f.uid AND d.day = ?) ORDER BY f.uid").bind(hoy).all(),
      db.prepare('SELECT uid, src FROM foto_tuya').all(),
    ]);
    const ya = new Set(sabidas.results.map((x) => `${x.uid}|${x.src}`)), tocan = cuentas.results.map((c) => ({ ...c, l: fotos.filter((f) => f.ids.includes(c.companion) && !ya.has(`${c.uid}|${f.src}`)) })).filter((c) => c.l.length);
    if (!tocan.length) { await db.prepare("INSERT INTO config (k, v) VALUES ('fotos-tuyas', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(hoy).run(); return false; }
    for (const { uid, l } of tocan.slice(0, PEOPLE)) {
      // Se aparta antes de enviar: si dos procesos coinciden, solo avisa uno, y si algo falla no se repite.
      if (!(await db.prepare('INSERT INTO foto_dia (uid, day) VALUES (?1, ?2) ON CONFLICT(uid) DO UPDATE SET day = ?2 WHERE day <> ?2').bind(uid, hoy).run()).meta.changes) continue;
      try {
        await db.prepare('INSERT OR IGNORE INTO foto_tuya (uid, src, no, at) SELECT ?1, j.value, 0, ?3 FROM json_each(?2) j').bind(uid, JSON.stringify(l.map((f) => f.src)), now.toISOString()).run();
        const mid = await saveMessage(db, textoTuyas(l));
        await record(db, [accountId(uid)], mid, KIND);
        const subs = (await db.prepare('SELECT endpoint, kinds FROM subs WHERE uid = ? LIMIT 5').bind(uid).all()).results;
        await pushTo(db, subs.filter((s) => kindsOf(s.kinds).includes(KIND)).map((s) => s.endpoint), mid, { targeted: true });
        await mailTo(db, env, uid, l, origin);
      } catch (e) { console.error('fotos tuyas:', e?.message); }
    }
    return true;
  } catch (e) { console.error('fotos tuyas:', e?.message); return false; }
}
const looked = new WeakMap();
/** Con las visitas, como mucho una vez cada cinco minutos por servidor. */
export async function tuyasVisit(db, env, origin, now = new Date()) {
  if (now - (looked.get(db) || 0) < 3e5) return;
  looked.set(db, +now); await tuyasTick(db, env, origin, now);
}
