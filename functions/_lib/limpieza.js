/**
 * Limpieza de datos personales con plazo. La lanza POST /api/mensajes/enviar (mensajes-programados.yml, cada 15 minutos);
 * aquí se hace como mucho una vez cada 6 horas. /privacidad/ dice estos plazos: si cambian, se cambian los dos.
 */
import { ensureActivity } from './activity.js';
import { tidyMeets } from './quedadas.js';
import { tidyNews } from './companeros-avisos.js';
import { limpiarEscudo } from './escudo.js';
import { tidyAltas } from './estuve.js';
import { ensureRedes, sweepRedes } from './redes.js';

const HOUR = 3600e3, EVERY = 6 * HOUR;
/** Se borra medio día antes de la semana prometida, para que el rato entre limpiezas no la pase. */
const IP_AGE = 6.5 * 24 * HOUR;
/** Tablas con la huella de la IP en «ip» y la fecha de envío en «created». */
export const IP_TABLES = ['ratings', 'votes', 'corrections', 'companion_proposals', 'descents', 'cover_proposals', 'hazards', 'comments', 'fotos', 'rio_paladas'];

/** → true si ha tocado limpiar. Un fallo en una tabla no deja las demás sin limpiar. */
export async function sweep(db, now = Date.now()) {
  await db.prepare('CREATE TABLE IF NOT EXISTS limpieza (id INTEGER PRIMARY KEY CHECK (id = 1), at INTEGER NOT NULL)').run();
  const turn = await db.prepare('INSERT INTO limpieza (id, at) VALUES (1, ?1) ON CONFLICT(id) DO UPDATE SET at = ?1 WHERE at <= ?2').bind(now, now - EVERY).run();
  if (!turn.meta.changes) return false;
  await ensureActivity(db);
  const { results } = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  const has = new Set(results.map((x) => x.name)), old = new Date(now - IP_AGE).toISOString();
  const run = (table, q, ...v) => (has.has(table) ? db.prepare(q).bind(...v).run().catch((e) => console.error(`limpieza ${table}:`, e?.message)) : null);
  for (const t of IP_TABLES) await run(t, `UPDATE ${t} SET ip = '' WHERE ip <> '' AND created < ?`, old);
  await run('proposals', 'UPDATE proposals SET iph = NULL WHERE iph IS NOT NULL AND created < ?', old);
  await run('preguntas', 'DELETE FROM preguntas WHERE created < ?', new Date(now - 365 * 24 * HOUR).toISOString());
  await run('home_invites', 'DELETE FROM home_invites WHERE choice IS NULL AND created < ?', new Date(now - 365 * 24 * HOUR).toISOString());
  await run('fotos', "DELETE FROM fotos WHERE estado = 'subiendo' AND created < ?", new Date(now - 2 * 24 * HOUR).toISOString());
  await run('ai_use', 'DELETE FROM ai_use WHERE ts < ?', now - 24 * HOUR);
  // Lo contado de quien lo ha desactivado (por si algo llegó mientras lo desactivaba).
  for (const t of ['act_views', 'act_days']) await run(t, `DELETE FROM ${t} WHERE uid IN (SELECT uid FROM act_people WHERE off = 1)`);
  await limpiarEscudo(db, now).catch((e) => console.error('limpieza escudo:', e?.message));
  await tidyMeets(db).catch((e) => console.error('limpieza quedadas:', e?.message));
  await tidyNews(db, now).catch((e) => console.error('limpieza avisos a compañeros:', e?.message));
  await tidyAltas(db, now).catch((e) => console.error('limpieza altas a medias:', e?.message));
  await ensureRedes(db).then(() => sweepRedes(db, now)).catch((e) => console.error('limpieza redes:', e?.message));
  return true;
}
