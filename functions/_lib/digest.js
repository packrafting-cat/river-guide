/**
 * Resumen diario de lo que espera revisión: un aviso al día a los dispositivos de administración, y ninguno si no hay nada.
 * Lo piden los workflows de caudales y de la hoja, y el Worker flow-cron si está activado: el primero que llega a partir de
 * las 8 lo envía y los demás no hacen nada. Complementa los avisos que salen al llegar cada cosa.
 */
import { purgeMembers } from './members.js';
import { notifyAdmins, schema } from './push.js';

/** Horas de Madrid en las que se puede enviar. */
export const HOURS = [8, 21];
const REVIEW = '/admin/revision/', COMMUNITY = '/admin/comunidad/';
/** Por importancia. at: fecha de llegada · area: quién lo puede revisar (AREAS, en auth.js). */
const SOURCES = [
  { table: 'hazards', area: 'comunidad', where: "status IN ('open', 'rev')", at: 'created', one: 'aviso de peligro', many: 'avisos de peligro', url: REVIEW },
  { table: 'corrections', area: 'comunidad', where: "status = 'open'", at: 'created', one: 'corrección', many: 'correcciones', url: REVIEW },
  { table: 'corrections', area: 'comunidad', where: "status = 'accepted'", at: 'created', one: 'corrección aceptada sin aplicar', many: 'correcciones aceptadas sin aplicar', url: REVIEW },
  { table: 'proposals', area: 'propuestas', where: "status = 'pending'", at: 'created', one: 'propuesta de ruta', many: 'propuestas de ruta', url: REVIEW },
  { table: 'descents', area: 'comunidad', where: "status = 'open'", at: 'created', one: 'descenso', many: 'descensos', url: REVIEW },
  { table: 'ratings', area: 'comunidad', where: "status = 'pending' AND text <> ''", at: 'COALESCE(updated, created)', one: 'comentario', many: 'comentarios', url: REVIEW },
  { table: 'comments', area: 'comunidad', where: "status = 'pending'", at: 'created', one: 'comentario libre', many: 'comentarios libres', url: REVIEW },
  // Sin cuenta: se dan por buenos o se descartan juntos, por tramo.
  { table: 'ratings', area: 'comunidad', where: "status = 'pending' AND text = '' AND vale = 0", at: 'COALESCE(updated, created)', one: 'valoración sin cuenta', many: 'valoraciones sin cuenta', url: REVIEW },
  { table: 'votes', area: 'comunidad', where: 'vale = 0', at: 'created', one: 'voto sin cuenta', many: 'votos sin cuenta', url: REVIEW },
  { table: 'rio_paladas', area: 'comunidad', where: 'vale = 0', at: 'created', one: 'palada sin cuenta', many: 'paladas sin cuenta', url: REVIEW },
  // Hasta que alguien la confirma, una salida no se puede aprobar.
  { table: 'duck_outings', area: 'comunidad', where: "status = 'open' AND EXISTS (SELECT 1 FROM duck_people p WHERE p.outing = duck_outings.id)", at: 'created', one: 'salida acompañada', many: 'salidas acompañadas', url: REVIEW },
  { table: 'meets', area: 'comunidad', where: "status = 'pending' AND day >= date('now')", at: 'created', one: 'quedada propuesta', many: 'quedadas propuestas', url: '/quedadas/#revisar' },
  { table: 'cover_proposals', area: 'comunidad', where: "status = 'open'", at: 'created', one: 'foto', many: 'fotos', url: COMMUNITY },
  { table: 'fotos', area: 'fotos', where: "estado = 'rev' AND vis = 'si' AND ctx NOT LIKE 'persona:%'", at: 'created', one: 'foto subida', many: 'fotos subidas', url: '/admin/galeria/' },
  { table: 'companion_proposals', area: 'comunidad', where: "status = 'open'", at: 'created', one: 'cambio de perfil', many: 'cambios de perfil', url: COMMUNITY },
  { table: 'gift_orders', area: 'regalos', where: "status = 'open'", at: 'created', one: 'regalo por preparar', many: 'regalos por preparar', url: '/admin/regalos/' },
  { table: 'buys', area: 'compras', where: "status = 'proposed'", at: 'created', one: 'compra conjunta por validar', many: 'compras conjuntas por validar', url: '/admin/compras/' },
];

/** → [{ one, many, url, n, oldest }], solo lo que tiene algo pendiente. */
export async function pendingWork(db) {
  const { results } = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  const names = new Set(results.map((x) => x.name)), out = [];
  for (const s of SOURCES) {
    if (!names.has(s.table)) continue; // las tablas se crean al usarse por primera vez
    const r = await db.prepare(`SELECT COUNT(*) AS n, MIN(${s.at}) AS oldest FROM ${s.table} WHERE ${s.where}`).first().catch((e) => { console.error(`pendiente ${s.table}:`, e?.message); return null; }); // una columna que aún no está
    if (r?.n) out.push({ ...s, n: r.n, oldest: r.oldest });
  }
  return out;
}

export function digestMessage(work, now = Date.now()) {
  const total = work.reduce((n, x) => n + x.n, 0);
  const days = Math.max(0, ...work.map((x) => Math.floor((now - Date.parse(x.oldest)) / 864e5) || 0));
  const list = work.map((x) => `${x.n} ${x.n === 1 ? x.one : x.many}`);
  const text = list.length > 1 ? `${list.slice(0, -1).join(', ')} y ${list.at(-1)}` : list[0];
  return {
    title: total === 1 ? '📋 1 cosa pendiente de ti' : `📋 ${total} cosas pendientes de ti`,
    body: `${text}.${days ? ` ${total === 1 ? 'Espera' : 'La más antigua espera'} desde hace ${days} ${days === 1 ? 'día' : 'días'}.` : ''}`,
    url: work[0].url,
  };
}

const madrid = (now) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
};

/** → { result: 'hora' | 'hecho' | 'nada' | 'enviado' | 'sin-dispositivos' | 'fallo' }. */
export async function sendDigest(db, now = Date.now(), notify = notifyAdmins) {
  const { day, hour } = madrid(now);
  if (hour < HOURS[0] || hour >= HOURS[1]) return { result: 'hora' };
  await schema(db);
  if ((await db.prepare("SELECT v FROM config WHERE k = 'digest'").first())?.v >= day) return { result: 'hecho' };
  // Se aparta el día antes de enviar: si dos peticiones coinciden, solo sigue una.
  const mine = await db.prepare("INSERT INTO config (k, v) VALUES ('digest', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE config.v < excluded.v").bind(day).run();
  if (!mine.meta.changes) return { result: 'hecho' };
  const retry = () => db.prepare("UPDATE config SET v = '' WHERE k = 'digest' AND v = ?").bind(day).run();
  await purgeMembers(db, Math.floor(now / 1000)).catch((e) => console.error('socios:', e?.message));
  try {
    const work = await pendingWork(db);
    if (!work.length) return { result: 'nada' };
    const r = await notify(db, digestMessage(work, now));
    if (r.sent) return { result: 'enviado' };
    if (!r.failed) return { result: 'sin-dispositivos' };
    await retry();
    return { result: 'fallo' };
  } catch (e) { await retry(); throw e; }
}
