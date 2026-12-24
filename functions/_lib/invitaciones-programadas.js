/**
 * Enviar invitaciones a socios a una hora (/admin/socios/ → «Programar envío»). Lo confirma una persona responsable con su
 * passkey; después no hace falta que nadie esté delante. Las pide el Worker flow-cron, cada 3 minutos, al llamar a
 * /api/flow/refresh: si hay invitaciones a su hora, esa llamada las envía en vez de leer caudales.
 *
 * socios_prog: una fila por persona, sin nombre ni email. state: 'wait' en espera · 'going' enviándose (si se queda así, no se
 * sabe si salió) · 'sent' · 'had' ya tenía cuenta · 'failed', con el motivo en note · 'late', no se envió a tiempo.
 */
import { now } from './auth.js';

/** Personas por llamada: cada invitación hace unas 12 consultas y el plan gratuito de D1 admite 50 por petición. */
export const PER_RUN = 2;
/** Si a las 3 horas no se ha podido enviar, no se envía a deshora. */
export const LATE = 3 * 3600;
const MAX_AHEAD = 30 * 86400, MAX = 100;

export const ensurePlan = (db) => db.prepare('CREATE TABLE IF NOT EXISTS socios_prog (socio TEXT PRIMARY KEY, at INTEGER NOT NULL, origin TEXT NOT NULL, state TEXT NOT NULL, note TEXT)').run();

/** → { at, people: [{ id, state, note }] }, o null */
export async function planOf(db) {
  await ensurePlan(db);
  const { results } = await db.prepare('SELECT socio AS id, at, state, note FROM socios_prog').all();
  return results.length ? { at: results[0].at, people: results.map(({ id, state, note }) => ({ id, state, note })) } : null;
}
/** Un «going» que se quedó a medias no cuenta: no debe impedir programar otro. */
const pending = (plan) => !!plan?.people.some((p) => p.state === 'wait');

/** Programa el envío. Sustituye al resultado del anterior, pero no a uno que siga en marcha. */
export async function schedule(db, { ids, at }, origin, t = now()) {
  const no = (error, status = 400) => ({ error, status }), list = Array.isArray(ids) ? [...new Set(ids)] : [];
  if (!list.length || list.length > MAX || list.some((x) => typeof x !== 'string')) return no('Marca a quién se lo quieres enviar.');
  if (!Number.isInteger(at) || at < t + 60 || at > t + MAX_AHEAD) return no('Elige una hora futura, de aquí a 30 días.');
  if (pending(await planOf(db))) return no('Ya hay un envío programado. Cancélalo antes de preparar otro.', 409);
  const { results } = await db.prepare('SELECT id FROM socios WHERE accepted IS NULL').all(), open = new Set(results.map((r) => r.id));
  const good = list.filter((id) => open.has(id));
  if (!good.length) return no('Ya han aceptado todos.', 409);
  // Una sola instrucción: el tope de consultas por petición no depende de cuántas personas sean.
  await db.batch([
    db.prepare('DELETE FROM socios_prog'),
    db.prepare("INSERT INTO socios_prog (socio, at, origin, state) SELECT value, ?, ?, 'wait' FROM json_each(?)").bind(at, origin, JSON.stringify(good)),
  ]);
  return { data: { ok: true, n: good.length, at } };
}

/** Cancela lo que aún no ha salido. Lo ya enviado se queda para poder verlo. */
export async function cancel(db) {
  await ensurePlan(db);
  const r = await db.prepare("DELETE FROM socios_prog WHERE state = 'wait'").run();
  return { data: { ok: true, n: r.meta.changes } };
}
/** Quita de la pantalla el resultado de un envío terminado. */
export async function clear(db) {
  if (pending(await planOf(db))) return { error: 'El envío no ha terminado.', status: 409 };
  await db.prepare('DELETE FROM socios_prog').run();
  return { data: { ok: true } };
}

/** ¿Toca enviar? Se pregunta cada 3 minutos: una sola lectura. La tabla no existe hasta que se programa algo. */
export const due = (db, t = now()) => db.prepare("SELECT 1 AS x FROM socios_prog WHERE state = 'wait' AND at <= ? LIMIT 1").bind(t).first().then((r) => !!r, () => false);

/** Envía las siguientes. send(row, origin) → 'sent' | 'had' | { error }. → cuántas ha tratado */
export async function runDue(db, { send, notify, t = now() }) {
  await db.prepare("UPDATE socios_prog SET state = 'late' WHERE state = 'wait' AND at < ?").bind(t - LATE).run();
  const { results } = await db.prepare("SELECT socio, origin FROM socios_prog WHERE state = 'wait' AND at <= ? ORDER BY rowid LIMIT ?").bind(t, PER_RUN).all();
  let n = 0;
  for (const { socio, origin } of results) {
    // Se aparta antes de enviar: si dos llamadas coinciden, o una se corta, nadie lo recibe dos veces.
    if (!(await db.prepare("UPDATE socios_prog SET state = 'going' WHERE socio = ? AND state = 'wait'").bind(socio).run()).meta.changes) continue;
    let state = 'failed', note = null;
    const row = await db.prepare('SELECT * FROM socios WHERE id = ?').bind(socio).first();
    if (!row) note = 'Ya no está en la lista.';
    else if (row.accepted) state = 'had';
    else try { const r = await send(row, origin); if (typeof r === 'string') state = r; else note = r.error; } catch (e) { console.error('invitación programada:', e?.message); note = 'No se ha podido enviar.'; }
    await db.prepare('UPDATE socios_prog SET state = ?, note = ? WHERE socio = ?').bind(state, note, socio).run();
    n++;
  }
  const left = await db.prepare("SELECT SUM(state IN ('wait', 'going')) AS left, SUM(state = 'sent') AS sent, SUM(state IN ('failed', 'late')) AS bad FROM socios_prog").first();
  if (!left.left && notify) await notify({ title: 'Invitaciones a socios', body: `${left.sent || 0} ${left.sent === 1 ? 'enviada' : 'enviadas'}.${left.bad ? ` Sin enviar: ${left.bad}.` : ''}`, url: '/admin/socios/' }).catch(() => {});
  return n;
}
