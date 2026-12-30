/**
 * Avisos al equipo de lo que llega para revisar, sin que un aluvión se convierta en un aluvión de notificaciones.
 * El primero avisa al momento. Los que llegan después se cuentan y salen juntos en un resumen: el primero al cabo de una hora y, si no para,
 * cada vez más espaciados (2, 4, 8 horas). Los peligros van por su lado, para que nada los tape, y los
 * que han quedado en «Apartados» (sin comprobar que hay una persona, o pasado el tope), por otro: ahí puede haber un robot.
 */
import { digestMessage, pendingWork } from './digest.js';
import { notifyAdmins, schema } from './push.js';

const HOUR = 3600e3, MAX = 8 * HOUR;
export const APARTADOS = '/admin/revision/#held';
const LANES = { peligro: ['aviso de peligro más', 'avisos de peligro más'], apartado: ['aviso de peligro más', 'avisos de peligro más'], nuevo: ['envío más', 'envíos más'] };
const key = (lane) => `avisos-equipo:${lane}`;
const read = async (db, lane) => { const raw = (await db.prepare('SELECT v FROM config WHERE k = ?').bind(key(lane)).first())?.v ?? null; return { raw, at: 0, n: 0, gap: HOUR, ...(raw ? JSON.parse(raw) : {}) }; };
/** Solo guarda si nadie lo ha cambiado entre medias: así no salen dos avisos a la vez. */
const swap = async (db, lane, raw, next) => !!(await (raw === null
  ? db.prepare('INSERT OR IGNORE INTO config (k, v) VALUES (?, ?)').bind(key(lane), JSON.stringify(next))
  : db.prepare('UPDATE config SET v = ? WHERE k = ? AND v = ?').bind(JSON.stringify(next), key(lane), raw)).run()).meta.changes;

async function summary(db, lane, n, now) {
  if (lane === 'apartado') {
    const total = (await db.prepare("SELECT COUNT(*) AS n FROM apartados WHERE ruta = 'hazard'").first()).n;
    if (total) await notifyAdmins(db, { title: `⚠️ ${n} ${LANES[lane][n === 1 ? 0 : 1]} en «Apartados»`, body: `En total: ${total}. Sin comprobar si los envía una persona. No se ven en la guía.`, url: APARTADOS });
    return;
  }
  const [one, many] = LANES[lane], work = (await pendingWork(db)).filter((x) => lane !== 'peligro' || x.table === 'hazards');
  if (!work.length) return; // ya se ha revisado todo
  await notifyAdmins(db, { title: `${lane === 'peligro' ? '⚠️' : '📥'} ${n} ${n === 1 ? one : many} por revisar`, body: `En total: ${digestMessage(work, now).body}`, url: '/admin/revision/' });
}
export async function noticeNew(db, m, lane = 'nuevo', now = Date.now()) {
  await schema(db);
  for (let i = 0; i < 4; i++) {
    const s = await read(db, lane), free = now - s.at >= s.gap, { raw } = s;
    if (free && !s.n) { if (await swap(db, lane, raw, { at: now, n: 0, gap: HOUR })) { await notifyAdmins(db, m); return 'uno'; } }
    else if (free) { if (await swap(db, lane, raw, { at: now, n: 0, gap: Math.min(s.gap * 2, MAX) })) { await summary(db, lane, s.n + 1, now); return 'resumen'; } }
    else if (await swap(db, lane, raw, { at: s.at, n: s.n + 1, gap: s.gap })) return 'junto';
  }
  return 'junto';
}
/** Lo que quedó contado y ya toca. Lo llama POST /api/mensajes/enviar, cada 15 minutos. */
export async function noticeTick(db, now = Date.now()) {
  await schema(db);
  for (const lane of Object.keys(LANES)) {
    const s = await read(db, lane);
    if (s.n && now - s.at >= s.gap && await swap(db, lane, s.raw, { at: now, n: 0, gap: Math.min(s.gap * 2, MAX) })) await summary(db, lane, s.n, now);
  }
}
