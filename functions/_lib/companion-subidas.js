/**
 * Fotos subidas desde la guía para la ficha de un compañero (tabla fotos, ctx «persona:<id>»). No se comparten hasta que se
 * aprueba la propuesta, y dejan de estarlo al salir de la ficha. Lo que se elige con un enlace no pasa por aquí.
 */
import { ensureFotos, fotoDePersona, soltar } from './fotos.js';

/** Las que acaba de subir esa misma persona o navegador, en el orden en que las eligió. → [{ foto, url }] */
export async function subidasPara(db, quien, companion, ids) {
  await ensureFotos(db);
  const l = [...new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string'))].slice(0, 6);
  return (await Promise.all(l.map((id) => fotoDePersona(db, id, { quien, companion })))).filter(Boolean);
}
const direcciones = (s) => [s?.avatar, ...(s?.gallery || [])].flatMap((p) => (p ? [p.url, p.original] : [])).filter(Boolean);
/** Las que estaban en la selección y ya no están dejan de compartirse. */
export async function soltarViejas(db, env, antes, ahora) {
  const quedan = new Set(direcciones(ahora));
  for (const u of new Set(direcciones(antes))) if (!quedan.has(u)) await soltar(db, env, u);
}
/** La ha quitado su dueño desde «Mis fotos»: fuera de la ficha y de las propuestas pendientes. */
export async function quitarDePersona(db, companion, url, foto) {
  const key = `photo:${companion}`, no = () => ({ results: [] });
  for (const p of (await db.prepare("SELECT id, payload FROM companion_proposals WHERE companion = ? AND status = 'open'").bind(companion).all().catch(no)).results) {
    if (JSON.parse(p.payload).foto === foto) await db.prepare("UPDATE companion_proposals SET status = 'rejected', updated = ? WHERE id = ? AND status = 'open'").bind(new Date().toISOString(), p.id).run();
  }
  for (let i = 0; i < 3; i++) { // por si el equipo la está cambiando a la vez
    const r = await db.prepare('SELECT body FROM companions_admin WHERE key = ?').bind(key).first().catch(() => null);
    if (!r) return;
    const s = JSON.parse(r.body), out = { ...s };
    if (s.avatar && [s.avatar.url, s.avatar.original].includes(url)) out.avatar = null;
    if (Array.isArray(s.gallery)) out.gallery = s.gallery.filter((p) => p.url !== url);
    const body = JSON.stringify(out);
    if (body === r.body || (await db.prepare('UPDATE companions_admin SET body = ?, updated = ? WHERE key = ? AND body = ?').bind(body, new Date().toISOString(), key, r.body).run()).meta.changes) return;
  }
}
