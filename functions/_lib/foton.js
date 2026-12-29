/** La lista Top del equipo («Fotón», public/js/foton.js): fotos marcadas desde cualquier visor. No guarda quién la marcó. */
import { LH3, esAlbum } from '../../public/admin/calendario/paginas.js';
import { texto } from '../../public/js/calendario-fotos-modelo.js';
import { fechaExif } from '../../public/js/fotos-modelo.js';
import { ensureFotos } from './fotos.js';

const ready = new WeakSet();
export async function ensureFoton(db) {
  if (ready.has(db)) return;
  await ensureFotos(db);
  await db.prepare("CREATE TABLE IF NOT EXISTS foto_top (src TEXT PRIMARY KEY, w INTEGER NOT NULL, h INTEGER NOT NULL, t INTEGER, album TEXT NOT NULL DEFAULT '', donde TEXT NOT NULL DEFAULT '', pagina TEXT NOT NULL DEFAULT '', created TEXT NOT NULL)").run();
  ready.add(db);
}
/** Las subidas a la guía solo cuentan mientras sigan compartidas: si quien la subió la quita o la esconde, sale de la lista. */
const VIVA = "(instr(s.src, '/d/') = 0 OR EXISTS (SELECT 1 FROM fotos f WHERE f.web = substr(s.src, instr(s.src, '/d/') + 3) AND f.estado = 'ok' AND f.vis = 'si'))";
export async function fotones(db) {
  await ensureFoton(db);
  return { fotos: (await db.prepare(`SELECT s.src, s.w, s.h, s.t, s.album, s.donde, s.pagina FROM foto_top s WHERE ${VIVA} ORDER BY s.created DESC LIMIT 2000`).all()).results };
}
/** Medidas de un JPEG por sus primeros bytes → { w, h } o null. */
export function medidasJpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let p = 2; p + 9 < b.length;) {
    if (b[p] !== 0xff) return null;
    const m = b[p + 1];
    if (m === 0xff) { p++; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b[p + 5] * 256 + b[p + 6], w: b[p + 7] * 256 + b[p + 8] };
    if (m === 0xda) return null;
    p += 2 + b[p + 2] * 256 + b[p + 3];
  }
  return null;
}
/** Medidas de la original y su fecha, si la lleva. Solo lee el principio del archivo. */
async function medir(src) {
  const r = await fetch(`${src}=w16000-rj`, { redirect: 'manual' }).catch(() => null);
  if (!r?.ok || !r.body) return null;
  const lector = r.body.getReader(); let b = new Uint8Array();
  try {
    while (b.length < 1_000_000) {
      const { done, value } = await lector.read(); if (done) break;
      const x = new Uint8Array(b.length + value.length); x.set(b); x.set(value, b.length); b = x;
      const m = medidasJpeg(b); if (m) return { ...m, t: fechaExif(b) };
    }
  } catch { /* cortada */ } finally { lector.cancel().catch(() => {}); }
  return null;
}
const lado = (n) => Number.isInteger(n) && n > 0 && n <= 30000;
export async function marcarFoton(db, b) {
  const src = String(b.src || '');
  if (!LH3.test(src)) return { error: 'Solo se pueden guardar fotos de Google Fotos o subidas a la guía.' };
  await ensureFoton(db);
  if (b.si !== true) { await db.prepare('DELETE FROM foto_top WHERE src = ?').bind(src).run(); return { ok: true, si: false }; }
  const m = lado(b.w) && lado(b.h) ? { w: b.w, h: b.h, t: b.t } : await medir(src);
  if (!m) return { error: 'No se ha podido abrir la foto. Prueba otra vez.', status: 502 };
  await db.prepare('INSERT OR IGNORE INTO foto_top (src, w, h, t, album, donde, pagina, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(src, m.w, m.h, Number.isInteger(m.t) ? m.t : null, esAlbum(b.album) ? b.album : '', texto(b.donde, 120), /^\/[\w./-]{0,200}$/.test(b.pagina || '') ? b.pagina : '', new Date().toISOString()).run();
  return { ok: true, si: true };
}
