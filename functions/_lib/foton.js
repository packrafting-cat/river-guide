/**
 * Las fotos elegidas por el equipo (/admin/favoritas/) y su lista Top («Fotón», public/js/foton.js: marcar una desde cualquier visor).
 * nivel: 1 favorita, 2 top, 3 imprescindible, 0 sin nivel, -1 descartada · quien: quién sale, puesto a mano · barcos: marcas de packraft que se ven · defecto: 'borrosa', 'otro' o '' · listas: álbumes propios, como Carnage · oculta: no se enseña en la app (_lib/ocultas.js). No guarda quién la marcó.
 */
import { LH3, esAlbum } from '../../public/admin/calendario/paginas.js';
import { TIPOS, mesDe, texto } from '../../public/js/calendario-fotos-modelo.js';
import { anadirFotos, ensureCalFotos } from './cal-fotos.js';
import { fechaExif } from '../../public/js/fotos-modelo.js';
import { ensureFotos } from './fotos.js';
import { olvidarOcultas } from './ocultas.js';

const ready = new WeakSet();
export async function ensureFoton(db) {
  if (ready.has(db)) return;
  await ensureFotos(db);
  await db.prepare("CREATE TABLE IF NOT EXISTS foto_top (src TEXT PRIMARY KEY, w INTEGER NOT NULL, h INTEGER NOT NULL, t INTEGER, album TEXT NOT NULL DEFAULT '', donde TEXT NOT NULL DEFAULT '', pagina TEXT NOT NULL DEFAULT '', created TEXT NOT NULL)").run();
  for (const c of ['nivel INTEGER NOT NULL DEFAULT 2', "quien TEXT NOT NULL DEFAULT '[]'", "barcos TEXT NOT NULL DEFAULT '[]'", "defecto TEXT NOT NULL DEFAULT ''", 'oculta INTEGER NOT NULL DEFAULT 0', "listas TEXT NOT NULL DEFAULT '[]'"]) await db.prepare(`ALTER TABLE foto_top ADD COLUMN ${c}`).run().catch((e) => { if (!/duplicate column/i.test(String(e?.message || e))) throw e; });
  await db.prepare('CREATE TABLE IF NOT EXISTS foto_dias (dia TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL)').run();
  ready.add(db);
}
/** Las subidas a la guía solo cuentan mientras sigan compartidas: si quien la subió la quita o la esconde, sale de la lista. */
export const VIVA = "(instr(s.src, '/d/') = 0 OR EXISTS (SELECT 1 FROM fotos f WHERE f.web = substr(s.src, instr(s.src, '/d/') + 3) AND f.estado = 'ok' AND f.vis = 'si'))";
/** Solo de Top para arriba: es la galería que ofrece el calendario. */
export async function fotones(db) {
  await ensureFoton(db);
  return { fotos: (await db.prepare(`SELECT s.src, s.w, s.h, s.t, s.album, s.donde, s.pagina FROM foto_top s WHERE s.nivel >= 2 AND ${VIVA} ORDER BY s.created DESC LIMIT 2000`).all()).results };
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
  if (b.si !== true) { await db.prepare('UPDATE foto_top SET nivel = 0 WHERE src = ? AND nivel >= 2').bind(src).run(); await limpiar(db); return { ok: true, si: false }; }
  const m = lado(b.w) && lado(b.h) ? { w: b.w, h: b.h, t: b.t } : await medir(src);
  if (!m) return { error: 'No se ha podido abrir la foto. Prueba otra vez.', status: 502 };
  await db.prepare('INSERT INTO foto_top (src, w, h, t, album, donde, pagina, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (src) DO UPDATE SET nivel = MAX(nivel, 2)')
    .bind(src, m.w, m.h, Number.isInteger(m.t) ? m.t : null, esAlbum(b.album) ? b.album : '', texto(b.donde, 120), /^\/[\w./-]{0,200}$/.test(b.pagina || '') ? b.pagina : '', new Date().toISOString()).run();
  return { ok: true, si: true };
}

// ------------------------------------------------------------- /admin/favoritas/
const limpiar = (db) => db.prepare("DELETE FROM foto_top WHERE nivel = 0 AND quien = '[]' AND barcos = '[]' AND defecto = '' AND oculta = 0 AND listas = '[]'").run();
export async function seleccion(db) {
  await ensureFoton(db); await ensureCalFotos(db);
  const [f, c, d] = await Promise.all([
    db.prepare(`SELECT s.src, s.w, s.h, s.t, s.album, s.donde, s.nivel, s.quien, s.barcos, s.defecto, s.oculta, s.listas FROM foto_top s WHERE ${VIVA} ORDER BY s.created DESC LIMIT 20000`).all(),
    db.prepare("SELECT src, w, h, t, album, mes, tipo, estado, uid IS NOT NULL AS socio FROM cal_fotos WHERE estado <> 'no'").all(),
    db.prepare('SELECT dia, n FROM foto_dias').all(),
  ]);
  return { fotos: f.results.map((x) => ({ ...x, quien: JSON.parse(x.quien), barcos: JSON.parse(x.barcos), listas: JSON.parse(x.listas) })), cals: c.results, dias: d.results };
}
/** Una foto solo puede ser candidata de un calendario. Lo que ya está aceptado o propuso un socio no se toca desde aquí. */
async function candidata(db, f, cal) {
  const c = await db.prepare('SELECT id, tipo, estado, uid FROM cal_fotos WHERE src = ?1 OR (?2 IS NOT NULL AND t = ?2 AND w = ?3 AND h = ?4) LIMIT 1').bind(f.src, f.t, f.w, f.h).first();
  if (c ? c.estado !== 'no' && c.tipo === cal : !cal) return null;
  if (!c) { const r = await anadirFotos(db, [f], { tipo: cal, album: f.album, estado: 'nueva' }); return r.error || (r.nuevas ? null : 'Es demasiado pequeña para imprimirla en el calendario.'); }
  if (!cal && c.estado === 'no') return null;
  if (c.estado === 'si' || c.uid) return 'Ya está aceptada o la propuso un socio. Cámbiala en «Candidatas».';
  await db.prepare('UPDATE cal_fotos SET estado = ?, tipo = ? WHERE id = ?').bind(cal ? 'nueva' : 'no', cal || c.tipo, c.id).run();
  return null;
}
/** Un día ya repasado: sale plegado en /admin/favoritas/. n: cuántas fotos tenía. */
export async function revisarDia(db, b) {
  if (!/^\d{4}-\d\d-\d\d$/.test(String(b.dia)) || typeof b.revisado !== 'boolean') return { error: 'Falta el día.' };
  await ensureFoton(db);
  if (!b.revisado) await db.prepare('DELETE FROM foto_dias WHERE dia = ?').bind(b.dia).run();
  else await db.prepare('INSERT INTO foto_dias (dia, n, created) VALUES (?1, ?2, ?3) ON CONFLICT (dia) DO UPDATE SET n = ?2').bind(b.dia, Number.isInteger(b.n) && b.n > 0 ? b.n : 0, new Date().toISOString()).run();
  return { ok: true };
}
/** { fotos: [{ src, w, h, t?, album?, donde?, mes? }], nivel?, quien?, barcos?, defecto?, oculta?, listas?, cal? }: solo cambia lo que venga. cal: 'packrafters', 'paisajes' o '' para quitarla. */
export async function elegirFotos(db, b) {
  const l = (Array.isArray(b.fotos) ? b.fotos : []).filter((f) => LH3.test(String(f?.src || '')) && lado(f.w) && lado(f.h)).map((f) => {
    const t = Number.isInteger(f.t) ? f.t : null;
    return { src: f.src, w: f.w, h: f.h, t, album: esAlbum(f.album) ? f.album : '', donde: texto(f.donde, 120), mes: Number.isInteger(f.mes) && f.mes >= 0 && f.mes <= 12 ? f.mes : mesDe(t) };
  });
  if (!l.length || l.length !== b.fotos.length || l.length > 40) return { error: 'Alguna foto no es válida.' };
  const nivel = b.nivel === undefined ? null : b.nivel, cal = b.cal;
  if (nivel !== null && ![-1, 0, 1, 2, 3].includes(nivel)) return { error: 'Ese nivel no existe.' };
  if (cal !== undefined && cal !== '' && !Object.hasOwn(TIPOS, cal)) return { error: 'Ese calendario no existe.' };
  if (b.quien !== undefined && !Array.isArray(b.quien)) return { error: 'Falta quién sale.' };
  if (b.barcos !== undefined && !Array.isArray(b.barcos)) return { error: 'Falta la marca del packraft.' };
  if (b.listas !== undefined && !Array.isArray(b.listas)) return { error: 'Falta el álbum.' };
  const lista = (l, largo, tope) => (l ? JSON.stringify([...new Set(l.map((n) => texto(n, largo)).filter(Boolean))].slice(0, tope)) : null), quien = lista(b.quien, 60, 30), barcos = lista(b.barcos, 40, 10), listas = lista(b.listas, 40, 10);
  if (b.defecto !== undefined && !['', 'borrosa', 'otro'].includes(b.defecto)) return { error: 'Ese defecto no existe.' };
  if (b.oculta !== undefined && typeof b.oculta !== 'boolean') return { error: 'Falta si se esconde.' };
  const defecto = b.defecto ?? null, oculta = b.oculta === undefined ? null : Number(b.oculta);
  if (nivel === null && quien === null && barcos === null && defecto === null && oculta === null && listas === null && cal === undefined) return { error: 'No hay nada que cambiar.' };
  await ensureFoton(db); await ensureCalFotos(db);
  if (cal !== undefined) for (const f of l) { const error = await candidata(db, f, cal); if (error) return { error, status: 409 }; }
  if (nivel !== null || quien !== null || barcos !== null || defecto !== null || oculta !== null || listas !== null) {
    const at = new Date().toISOString();
    await db.batch(l.map((f) => db.prepare("INSERT INTO foto_top (src, w, h, t, album, donde, created, nivel, quien, barcos, defecto, oculta, listas) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, COALESCE(?8, 0), COALESCE(?9, '[]'), COALESCE(?10, '[]'), COALESCE(?11, ''), COALESCE(?12, 0), COALESCE(?13, '[]')) ON CONFLICT (src) DO UPDATE SET nivel = COALESCE(?8, nivel), quien = COALESCE(?9, quien), barcos = COALESCE(?10, barcos), defecto = COALESCE(?11, defecto), oculta = COALESCE(?12, oculta), listas = COALESCE(?13, listas)")
      .bind(f.src, f.w, f.h, f.t, f.album, f.donde, at, nivel, quien, barcos, defecto, oculta, listas)));
    await limpiar(db); if (oculta !== null) olvidarOcultas(db);
  }
  return { ok: true };
}
