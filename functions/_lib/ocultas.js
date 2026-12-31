/**
 * Fotos que no se enseñan en la app (foto_top.oculta, «No mostrar en la app» en /admin/favoritas/): fuera de los álbumes que lee la guía
 * (/api/album), de las galerías de los tramos (/api/picks) y de las subidas a un tramo (/api/fotos). No borra nada, y se puede deshacer.
 * La misma foto en otro álbum tiene otra dirección: también se reconoce por hora y medidas.
 */
const memo = new WeakMap(), RATO = 6e4, NADA = () => false;
/** → es(foto): ¿está oculta? foto: { src | u, t?, w?, h? }. Sin base de datos, o si falla, no esconde nada. */
export async function ocultas(db) {
  if (!db) return NADA;
  const m = memo.get(db); if (m && Date.now() - m.at < RATO) return m.es;
  const l = (await db.prepare('SELECT src, t, w, h FROM foto_top WHERE oculta = 1').all().catch(() => ({ results: [] }))).results;
  const srcs = new Set(l.map((x) => x.src)), horas = new Set(l.filter((x) => x.t != null).map((x) => `${x.t}|${x.w}|${x.h}`));
  const es = l.length ? (f) => srcs.has(f.src || f.u) || (f.t != null && horas.has(`${f.t}|${f.w}|${f.h}`)) : NADA;
  memo.set(db, { at: Date.now(), es }); return es;
}
/** Para el visor, por si el navegador tiene guardada la galería: solo el final de cada dirección, que no sirve para abrir la foto. */
export const clavesOcultas = async (db) => ({ k: (await db.prepare('SELECT src FROM foto_top WHERE oculta = 1').all().catch(() => ({ results: [] }))).results.map((x) => x.src.slice(-14)) });
export const olvidarOcultas = (db) => memo.delete(db);
