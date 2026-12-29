/**
 * «¿Tienes fotos de este descenso?» (Sergi, 29/12/2026): los lunes, a quien sale en un descenso sin fotos y tiene cuenta enlazada con su ficha
 * (_lib/links.js). A la campana, por push si tiene encendido lo de sus descensos («companeros») y por email si no lo ha quitado.
 *
 * Un solo aviso por persona y semana, con los descensos más recientes primero. Cada descenso se pregunta como mucho TIMES veces y deja de
 * preguntarse en cuanto alguien pone un álbum o sube una foto, aunque esté por revisar. Lo llaman las visitas y mensajes-programados.yml
 * (functions/api/mensajes/): GitHub se salta muchas horas y solo con él algún lunes se quedaría sin avisos.
 */
import { accountId } from './accounts.js';
import { kindsOf, record } from './avisos.js';
import { KIND } from './companeros-avisos.js';
import { EMAIL_TABLES, indexes, open as openEmail } from './emails.js';
import { ensureLinks } from './links.js';
import { MAIL_TABLES, dayText, mailLang, mailReady, sendMail } from './mail.js';
import { notifyAdmins, pushTo, saveMessage, schema } from './push.js';
import { outings } from '../../public/js/el-rio-modelo.js';

export const TIMES = 3, EACH = 5;
const HOURS = [10, 21], PEOPLE = 2, MAX_MAILS = 40;

export async function ensureAsk(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS foto_pide (uid TEXT NOT NULL, post TEXT NOT NULL, n INTEGER NOT NULL, week TEXT NOT NULL, PRIMARY KEY (uid, post))'),
    db.prepare('CREATE TABLE IF NOT EXISTS foto_semana (uid TEXT PRIMARY KEY, week TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS mail_fotos (uid TEXT PRIMARY KEY, yes INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS mail_avisos (uid TEXT PRIMARY KEY, companion INTEGER NOT NULL, lang TEXT NOT NULL)'),
  ]);
}
export const askOnDelete = ['foto_pide', 'foto_semana', 'mail_fotos'];
const PREF = 'COALESCE((SELECT yes FROM mail_fotos WHERE uid = ?1), (SELECT companion FROM mail_avisos WHERE uid = ?1), 1)';
/** El email de las fotos. Quien no ha elegido sigue lo que eligió para «me apuntan en un descenso». */
export async function askPref(db, uid) { await ensureAsk(db); return !!(await db.prepare(`SELECT ${PREF} AS yes`).bind(uid).first()).yes; }
export async function setAskPref(db, uid, on) { await ensureAsk(db); await db.prepare('INSERT INTO mail_fotos (uid, yes) VALUES (?1, ?2) ON CONFLICT(uid) DO UPDATE SET yes = ?2').bind(uid, on ? 1 : 0).run(); }

const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
/**
 * Descensos sin álbum, del más reciente al más antiguo → [{ id, d, place, who, url, ctx }]. Las fotos van a la salida del Remanso; si no sale
 * en él (ni el tramo tiene foto), a la ficha del tramo. Sin tramo en la guía no hay dónde ponerlas y no se pregunta.
 */
export function without(cal, people) {
  const posts = outings(cal, people), shown = new Set(posts.map((o) => o.id)), known = new Set(people.map((p) => p.id)), owner = people.find((p) => p.owner)?.id, out = new Map();
  for (const o of posts) if (!o.albums.length) out.set(o.id, { id: o.id, d: o.d, place: o.rivers[0], who: o.who, url: `/remanso/?${new URLSearchParams({ salida: o.id, fotos: 1 })}`, ctx: `descenso:${o.id}` });
  const rows = cal.filter((e) => !e.v && /^\d{4}-\d{2}-\d{2}$/.test(e.d)), key = (e) => `${e.d}-${slug(e.r)}`, album = new Set(rows.filter((e) => e.f?.length).map(key));
  for (const e of rows) {
    const id = key(e); if (shown.has(id) || album.has(id) || !e.id) continue;
    const x = out.get(id) || { id, d: e.d, place: e.r, who: [], url: `/?t=${encodeURIComponent(e.id)}`, ctx: `tramo:${e.id}` };
    x.who = [...new Set([...x.who, ...(owner && !e.cm && e.n ? [owner] : []), ...(e.p || [])])].filter((p) => known.has(p)); out.set(id, x);
  }
  return [...out.values()].filter((x) => x.who.length).sort((a, b) => b.d.localeCompare(a.d) || a.id.localeCompare(b.id));
}

const madrid = (now) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(now).map((x) => [x.type, x.value]));

/** El aviso de la campana y del push. */
export function askText(list) {
  const n = list.length;
  return n === 1
    ? { title: '📷 ¿Tienes fotos de este descenso?', body: `${list[0].place}, ${dayText(list[0].d, 'es')}. Aún no tiene ninguna.`, url: list[0].url }
    : { title: `📷 ¿Tienes fotos de estos ${n} descensos?`, body: `${list.map((x) => `${x.place}, ${dayText(x.d, 'es')}`).join(' / ')}.`, url: list[0].url };
}
async function mailTo(db, env, uid, list, origin) {
  if (!mailReady(env)) return;
  const u = await db.prepare(`SELECT name, (SELECT lang FROM mail_avisos WHERE uid = ?1) AS lang, ${PREF} AS yes FROM auth_users WHERE id = ?1`).bind(uid).first();
  if (!u?.yes) return;
  for (const q of [...EMAIL_TABLES, ...MAIL_TABLES]) await db.prepare(q).run();
  const saved = await db.prepare('SELECT enc FROM auth_emails WHERE user_id = ?').bind(uid).first(), t = Math.floor(Date.now() / 1000);
  if (!saved || (await db.prepare("SELECT COUNT(*) AS n FROM mail_log WHERE kind = 'askphotos' AND at >= ?").bind(t - (t % 86400)).first()).n >= MAX_MAILS) return;
  const to = await openEmail(env, saved.enc, uid), [who] = await indexes(env, to), lang = mailLang(u.lang || (await db.prepare('SELECT lang FROM socios WHERE uid = ? LIMIT 1').bind(uid).first().catch(() => null))?.lang);
  await sendMail(db, env, { kind: 'askphotos', to, who, lang, url: origin + list[0].url, t, notify: (m) => notifyAdmins(db, m), data: { name: u.name, trips: list.map((x) => ({ place: x.place, day: x.d, url: origin + x.url })), prefs: `${origin}/mi/#cuenta` } });
}

/** Pregunta a las primeras personas que faltan esta semana. → ¿puede quedar alguien más? */
export async function askTick(db, env, origin, now = new Date()) {
  const p = madrid(now), week = `${p.year}-${p.month}-${p.day}`;
  if (p.weekday !== 'Mon' || p.hour < HOURS[0] || p.hour >= HOURS[1]) return false;
  try {
    await schema(db); await ensureAsk(db); await ensureLinks(db);
    if ((await db.prepare("SELECT v FROM config WHERE k = 'pedir-fotos'").first())?.v === week) return false;
    const { results } = await db.prepare("SELECT f.uid, f.companion FROM account_fichas f JOIN auth_users u ON u.id = f.uid AND u.status = 'active' WHERE f.companion IS NOT NULL AND NOT EXISTS (SELECT 1 FROM foto_semana s WHERE s.uid = f.uid AND s.week = ?) ORDER BY f.uid LIMIT ?").bind(week, PEOPLE).all();
    if (!results.length) { await db.prepare("INSERT INTO config (k, v) VALUES ('pedir-fotos', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(week).run(); return false; }
    const [cal, people] = await Promise.all(['calendar', 'companeros'].map((f) => env.ASSETS.fetch(new URL(`https://assets.local/data/${f}.json`)).then((r) => r.json())));
    // Una foto ya enviada cuenta aunque esté por revisar; en la ficha de un tramo, solo la de esa persona: puede ser de otro día.
    const sent = (await db.prepare("SELECT DISTINCT ctx, CASE WHEN ctx LIKE 'tramo:%' THEN quien ELSE '' END AS quien FROM fotos WHERE estado IN ('ok', 'rev') AND (ctx LIKE 'descenso:%' OR ctx LIKE 'tramo:%')").all().catch(() => ({ results: [] }))).results;
    // Un álbum enviado en un descenso por revisar también cuenta.
    const albums = (await db.prepare("SELECT DISTINCT sid, date FROM descents WHERE status <> 'rejected' AND json_array_length(albums) > 0").all().catch(() => ({ results: [] }))).results;
    const has = new Set(sent.map((x) => `${x.ctx}|${x.quien || ''}`)), waiting = new Set(albums.map((x) => `${x.sid}|${x.date}`)), done = new Set(cal.filter((e) => waiting.has(`${e.id}|${e.d}`)).map((e) => `${e.d}-${slug(e.r)}`));
    const all = without(cal, people).filter((x) => !done.has(x.id) && !has.has(`${x.ctx}|`));
    for (const { uid, companion } of results) {
      // Se aparta antes de enviar: si dos procesos coinciden, solo avisa uno, y si algo falla no se repite.
      if (!(await db.prepare('INSERT INTO foto_semana (uid, week) VALUES (?1, ?2) ON CONFLICT(uid) DO UPDATE SET week = ?2 WHERE week <> ?2').bind(uid, week).run()).meta.changes) continue;
      try {
        const asked = new Map((await db.prepare('SELECT post, n FROM foto_pide WHERE uid = ?').bind(uid).all()).results.map((x) => [x.post, x.n]));
        const list = all.filter((x) => x.who.includes(companion) && (asked.get(x.id) || 0) < TIMES && !has.has(`${x.ctx}|${accountId(uid)}`)).slice(0, EACH);
        if (!list.length) continue;
        await db.batch(list.map((x) => db.prepare('INSERT INTO foto_pide (uid, post, n, week) VALUES (?1, ?2, 1, ?3) ON CONFLICT(uid, post) DO UPDATE SET n = n + 1, week = ?3').bind(uid, x.id, week)));
        const mid = await saveMessage(db, askText(list));
        await record(db, [accountId(uid)], mid, KIND);
        const subs = (await db.prepare('SELECT endpoint, kinds FROM subs WHERE uid = ? LIMIT 5').bind(uid).all()).results;
        await pushTo(db, subs.filter((s) => kindsOf(s.kinds).includes(KIND)).map((s) => s.endpoint), mid, { targeted: true });
        await mailTo(db, env, uid, list, origin);
      } catch (e) { console.error('pedir fotos:', e?.message); }
    }
    return true;
  } catch (e) { console.error('pedir fotos:', e?.message); return false; }
}
const looked = new WeakMap();
/** Con las visitas del lunes, como mucho una vez cada cinco minutos por servidor. */
export async function askVisit(db, env, origin, now = new Date()) {
  if (now - (looked.get(db) || 0) < 3e5) return;
  looked.set(db, +now);
  await askTick(db, env, origin, now);
}
