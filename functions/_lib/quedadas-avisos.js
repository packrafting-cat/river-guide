/**
 * Avisos de las quedadas (tipo «quedadas»). Una quedada nueva va a la campana de todas las cuentas y, por push, a los dispositivos
 * que lo han elegido: por lotes, porque Cloudflare limita las llamadas de cada petición. Lo demás, solo a quien le toca.
 * Una incidencia al avisar nunca deshace lo que se estaba guardando.
 */
import { accountId } from './accounts.js';
import { KEEP_DAYS, kindsOf, record } from './avisos.js';
import { mailPerson } from './companeros-avisos.js';
import { noticeNew } from './avisos-equipo.js';
import { blocksOf, ensureMeets, peopleOf } from './quedadas.js';
import { pushTo, saveMessage, schema } from './push.js';
import { GRADES, longDay, plusDays, titleOf, todayIn } from '../../public/js/quedadas-modelo.js';

const BATCH = 20, KIND = 'quedadas';
const quietly = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { console.error('avisos de quedadas:', e?.message); return null; } };
const dayTime = (m) => `${longDay(m.day)}${m.time ? `, ${m.time}` : ''}`;
export const meetPath = (id) => `/quedadas/?q=${id}`;

/** A unas cuentas concretas. */
async function send(db, uids, m) {
  await schema(db);
  const list = [...new Set(uids.filter(Boolean))].slice(0, 90);
  if (!list.length) return;
  const mid = await saveMessage(db, m);
  await record(db, list.map(accountId), mid, KIND);
  const { results } = await db.prepare(`SELECT endpoint, kinds FROM subs WHERE uid IN (${list.map(() => '?')})`).bind(...list).all();
  await pushTo(db, results.filter((s) => kindsOf(s.kinds).includes(KIND)).map((s) => s.endpoint).slice(0, BATCH), mid, { targeted: true });
}

/** Quedada nueva: campana de todas las cuentas activas, menos la de quien convoca, y el primer lote de push. */
export const tellNew = quietly(async (db, m, by, today = todayIn()) => {
  await schema(db);
  const mid = await saveMessage(db, { title: `🛶 ${titleOf(m, today)}`, body: `${m.section} · ${dayTime(m)}. ${m.who === 'socios' ? 'Para socios.' : 'Abierta a cualquiera con cuenta.'} Convoca ${by}.`, url: meetPath(m.id) });
  const at = new Date().toISOString();
  await db.batch([
    db.prepare('DELETE FROM avisos WHERE created < ?').bind(new Date(Date.now() - KEEP_DAYS * 864e5).toISOString()),
    db.prepare("INSERT OR IGNORE INTO avisos (cid, mid, kind, created, seen) SELECT 'u:' || id, ?1, ?2, ?3, 0 FROM auth_users WHERE status = 'active' AND id <> ?4 AND id NOT IN (SELECT uid FROM meet_blocks WHERE other = ?4 UNION SELECT other FROM meet_blocks WHERE uid = ?4)").bind(mid, KIND, at, m.uid),
    db.prepare('UPDATE meets SET push_mid = ? WHERE id = ?').bind(mid, m.id),
  ]);
  await pushSome(db, m.id);
});
/** Un lote. El punto por el que va se guarda antes de enviar: si se corta, se sigue sin repetir a nadie. → ¿queda más? */
async function pushSome(db, id) {
  const m = await db.prepare('SELECT * FROM meets WHERE id = ? AND push_mid IS NOT NULL AND push_done IS NULL').bind(id).first();
  if (!m) return false;
  const end = () => db.prepare('UPDATE meets SET push_done = ? WHERE id = ?').bind(new Date().toISOString(), id).run();
  if (!['open', 'sure'].includes(m.status) || m.day < todayIn()) { await end(); return false; }
  const { results } = await db.prepare("SELECT endpoint, uid FROM subs WHERE endpoint > ? AND instr(',' || kinds || ',', ?) > 0 ORDER BY endpoint LIMIT ?").bind(m.push_cursor || '', `,${KIND},`, BATCH).all();
  const done = results.length < BATCH;
  const mine = await db.prepare('UPDATE meets SET push_cursor = ?, push_done = ? WHERE id = ? AND push_done IS NULL AND push_cursor IS ? RETURNING id').bind(results.at(-1)?.endpoint ?? m.push_cursor, done ? new Date().toISOString() : null, id, m.push_cursor).first();
  if (!mine) return !done; // otro proceso se ha quedado este lote
  const { away } = await blocksOf(db, m.uid);
  await pushTo(db, results.filter((x) => x.uid !== m.uid && !away.has(x.uid)).map((x) => x.endpoint), m.push_mid, { targeted: true });
  return !done;
}

const going = async (db, m) => (await peopleOf(db, [m.id]))[m.id].filter((p) => !p.out);
const about = (m) => `${m.river} · ${m.section}, ${longDay(m.day)}`;
/** Alguien se apunta o se borra: a quien convoca. */
export const tellLead = quietly((db, m, name, what) => send(db, [m.uid], { title: `🛶 ${name} ${{ yes: 'se apunta', maybe: 'quizás va', off: 'ya no va' }[what]}`, body: about(m), url: meetPath(m.id) }));
/** Propuesta de alguien que no es socio: al equipo al llegar, y a quien la propuso al revisarla. */
export const tellTeam = quietly((db, m, name, what = 'new') => noticeNew(db, { title: what === 'new' ? `🛶 Quedada por revisar · ${m.river}` : `🛶 Cambios en una quedada publicada · ${m.river}`, body: `${m.section} · ${dayTime(m)}. ${what === 'new' ? 'Propone' : 'La cambia'} ${name}.`, url: meetPath(m.id) }));
export const tellReviewed = quietly((db, m, ok, note = '') => send(db, [m.uid], ok ? { title: '✅ Tu quedada ya está publicada', body: `${about(m)}. Compártela para que se apunte gente.`, url: meetPath(m.id) }
  : { title: '🛶 No hemos publicado tu quedada', body: `${about(m)}.${note ? ` ${note}` : ' Si tienes dudas, escríbenos.'}`, url: '/quedadas/' }));
export const tellOut = quietly((db, m, uid) => send(db, [uid], { title: '🛶 No puedes ir a esta quedada', body: `Quien convoca ha dicho que esta vez no: ${about(m)}. Hay más quedadas en la guía.`, url: '/quedadas/' }));
/** Quien convoca o el equipo (by) añade a alguien (p): a esa persona, campana, push y email (Sergi, 2/1/2027); si lo hace el equipo, también se le dice a quien convoca. */
export async function tellAdded(db, env, m, p, by, origin) {
  const who = by.name || 'El equipo', url = meetPath(m.id);
  await quietly(send)(db, [p.uid], { title: '🛶 Te han añadido a una quedada', body: `${m.river} · ${m.section}, ${dayTime(m)}.${m.level ? ` Nivel mínimo: grado ${GRADES[m.level]}.` : ''} Te añade ${who}. Si no puedes ir, dilo en la quedada.`, url });
  if (by.id !== m.uid) await quietly(send)(db, [m.uid], { title: `🛶 ${who} ha añadido a ${p.name}`, body: about(m), url });
  await quietly(mailPerson)(db, env, p.uid, 'meetadd', url, origin, { trips: [{ place: `${m.river} · ${m.section}`, day: m.day, time: m.time, who: who, level: GRADES[m.level] }] });
}
/** Cambios que afectan a quien va: día, hora, sitio o estado. by: quien lo cambia. */
export const tellChange = quietly(async (db, m, what, by) => {
  const title = { cancelled: '❌ Quedada cancelada', sure: '✅ La quedada sale seguro', open: '🛶 La quedada vuelve a buscar gente', moved: '🕑 Cambia la quedada' }[what];
  await send(db, (await going(db, m)).map((p) => p.uid).filter((x) => x !== by), { title, body: what === 'moved' ? `${m.river} · ${m.section}: ${dayTime(m)}. Mira el punto de encuentro.` : about(m), url: meetPath(m.id) });
});
export const tellCame = quietly((db, m, uids) => send(db, uids, { title: `¿Qué tal fue? ${m.river}`, body: 'Apunta tu descenso y sube tus fotos: el tramo y el día ya están puestos.', url: meetPath(m.id) }));
export const tellMatch = quietly((db, uids, w) => send(db, uids, { title: '🙋 Coincides con más gente que quiere remar', body: `${w.zone}. Mira quién y qué días, y convoca una quedada.`, url: '/quedadas/#ganas' }));

/**
 * Lo que toca según la hora; lo llama /api/mensajes/enviar cada 15 minutos. Una cosa por llamada. → ¿queda más?
 * Push a medias; la víspera desde las 18 h, recordatorio a quien va; al día siguiente desde las 10 h, preguntar quién fue.
 */
export const meetTick = quietly(async (db, now = new Date()) => {
  await ensureMeets(db); await schema(db);
  const today = todayIn(now), hour = Number(now.toLocaleTimeString('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).slice(0, 2));
  const half = await db.prepare('SELECT id FROM meets WHERE push_mid IS NOT NULL AND push_done IS NULL ORDER BY id LIMIT 1').first();
  if (half) { await pushSome(db, half.id); return true; }
  if (hour >= 18 && hour < 22) {
    const m = await db.prepare("UPDATE meets SET reminded = 1 WHERE id = (SELECT id FROM meets WHERE status IN ('open', 'sure') AND reminded = 0 AND day = ? ORDER BY id LIMIT 1) RETURNING *").bind(plusDays(today, 1)).first();
    if (m) { await send(db, (await going(db, m)).map((p) => p.uid), { title: `🛶 ${titleOf(m, today)}`, body: `${m.time ? `A las ${m.time}. ` : ''}${m.status === 'sure' ? 'Sale seguro.' : 'Todavía se busca gente.'} Mira el caudal y el punto de encuentro antes de salir.`, url: meetPath(m.id) }); return true; }
  }
  if (hour >= 10 && hour < 22) {
    const m = await db.prepare("UPDATE meets SET asked = 1 WHERE id = (SELECT id FROM meets WHERE status IN ('open', 'sure') AND asked = 0 AND day < ? AND day >= ? AND uid <> '' ORDER BY id LIMIT 1) RETURNING *").bind(today, plusDays(today, -7)).first();
    if (m) { await send(db, [m.uid], { title: '¿Quién fue al río?', body: `Confirma quién fue y repartimos las gotas: ${about(m)}.`, url: meetPath(m.id) }); return true; }
  }
  return false;
});
