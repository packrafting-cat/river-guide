/**
 * Pasar un descenso a la cuenta de quien lo hizo, cuando lo ha enviado otra persona en su nombre (Sergi, 1/1/2027).
 * Las gotas y las insignias van con él, sin tocarlas: «awards» no guarda de quién es, se sabe por el «cid» del descenso (_lib/awards.js).
 *
 * Solo a alguien que consta en ese descenso y tiene su ficha enlazada con una cuenta activa: nadie recibe lo que no ha bajado.
 * descents.moved: el «cid» con que llegó, para poder deshacerlo.
 */
import { accountId } from './accounts.js';
import { ensureDescents, nameKey } from './descents.js';
import { ensureLinks, ownerOf, roster } from './links.js';

const MAX = 25;
const no = (error, status) => ({ error, status });
const ready = new WeakSet();
async function ensure(db) {
  if (ready.has(db)) return;
  await ensureDescents(db); await ensureLinks(db);
  try { await db.prepare('ALTER TABLE descents ADD COLUMN moved TEXT').run(); } catch { /* ya existe */ }
  ready.add(db);
}

/** ids: hasta 25, todos o ninguno. ficha: id de compañero, o null para devolverlos a quien los envió. → { n } cambiados, o { error, status } */
export async function moveDescents(db, { ids, ficha } = {}) {
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX || !ids.every((x) => Number.isInteger(x) && x > 0) || (ficha !== null && (typeof ficha !== 'string' || !ficha))) return no('Datos no válidos.', 400);
  await ensure(db);
  const list = [...new Set(ids)];
  const { results: rows } = await db.prepare(`SELECT id, cid, moved, companions FROM descents WHERE id IN (${list.map(() => '?').join(', ')})`).bind(...list).all();
  if (rows.length !== list.length) return no('Alguno de esos descensos no existe.', 404);
  let to = null;
  if (ficha !== null) {
    const people = (await roster(db)).list, who = people.find((c) => c.id === ficha);
    if (!who) return no('Esa ficha no existe.', 404);
    // Un nombre que vale para dos fichas no demuestra quién es.
    const is = (c, k) => [c.name, ...(Array.isArray(c.variants) ? c.variants : [])].some((n) => nameKey(n) === k);
    const went = (r) => JSON.parse(r.companions || '[]').map(nameKey).some((k) => is(who, k) && people.filter((c) => is(c, k)).length === 1);
    const out = rows.filter((r) => !went(r)).map((r) => r.id);
    if (out.length) return no(`${who.name} no consta en: ${out.join(', ')}.`, 409);
    const uid = await ownerOf(db, ficha);
    if (!uid) return no(`La ficha de ${who.name} no está enlazada con ninguna cuenta.`, 409);
    to = accountId(uid);
  }
  const todo = rows.filter((r) => (to ? r.cid !== to : r.moved));
  const run = todo.map((r) => {
    const first = r.moved || r.cid, cid = to || r.moved;
    return db.prepare('UPDATE descents SET cid = ?, moved = ? WHERE id = ? AND cid IS ? AND moved IS ?').bind(cid, cid === first ? null : first, r.id, r.cid, r.moved);
  });
  const done = run.length ? await db.batch(run) : [];
  const n = done.reduce((t, r) => t + r.meta.changes, 0);
  return n === todo.length ? { n } : no(`Solo han cambiado ${n} de ${todo.length}: alguien los acaba de tocar. Repítelo.`, 409);
}
