/** Láminas del calendario en papel (D1, tabla laminas): una fila por mes de cada versión («tipo» lleva su clave: paisajes, paisajes~2…). El repositorio es público, así que las fotos y los pies solo están aquí. */
import { LH3 } from '../../public/admin/calendario/paginas.js';

const ready = new WeakSet();
export async function ensureLaminas(db) {
  if (ready.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS laminas (anyo INTEGER NOT NULL, tipo TEXT NOT NULL, mes INTEGER NOT NULL, data TEXT NOT NULL, v INTEGER NOT NULL, updated TEXT NOT NULL, PRIMARY KEY (anyo, tipo, mes))').run();
  ready.add(db);
}
export async function leerLaminas(db, anyo, tipo) {
  await ensureLaminas(db);
  const { results } = await db.prepare('SELECT mes, data, v FROM laminas WHERE anyo = ? AND tipo = ?').bind(anyo, tipo).all();
  return Object.fromEntries(results.map((r) => [r.mes, { ...JSON.parse(r.data), v: r.v }]));
}
/** v: la versión que tenía delante quien guarda (0: ninguna). Si otra persona la ha cambiado mientras tanto, no se pisa. → { v } o { choque } */
export async function guardarLamina(db, anyo, tipo, mes, pagina, v) {
  await ensureLaminas(db);
  const data = JSON.stringify(pagina), at = new Date().toISOString();
  const r = v
    ? await db.prepare('UPDATE laminas SET data = ?, v = v + 1, updated = ? WHERE anyo = ? AND tipo = ? AND mes = ? AND v = ?').bind(data, at, anyo, tipo, mes, v).run()
    : await db.prepare('INSERT OR IGNORE INTO laminas (anyo, tipo, mes, data, v, updated) VALUES (?, ?, ?, ?, 1, ?)').bind(anyo, tipo, mes, data, at).run();
  return r.meta.changes ? { v: v + 1 } : { choque: true };
}

const MAX = 40e6;
/** Google Fotos no deja que el navegador lea sus imágenes: para el PDF se traen por aquí, en JPEG. No es un proxy abierto. */
export async function traerFoto(u, ancho) {
  const w = Number(ancho);
  if (!LH3.test(u || '') || !Number.isInteger(w) || w < 100 || w > 16000) return { error: 'Foto no válida.', status: 400 };
  let r;
  try { r = await fetch(`${u}=w${w}-rj`, { redirect: 'manual' }); } catch { return { error: 'No se ha podido abrir la foto.', status: 502 }; }
  if (!r.ok || (r.headers.get('content-type') || '').split(';')[0] !== 'image/jpeg') return { error: 'No se ha podido abrir la foto. Puede que ya no esté en el álbum.', status: 502 };
  if (Number(r.headers.get('content-length')) > MAX) return { error: 'La foto pesa demasiado.', status: 413 };
  return { body: r.body };
}
