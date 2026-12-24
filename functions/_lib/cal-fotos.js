/**
 * Fotos candidatas del calendario, votos, pies propuestos y pedidos de los socios (D1). Nada de esto va al repositorio, que es público.
 * Una foto propuesta por un socio no la ve nadie más hasta que el equipo la acepta.
 */
import { LH3, esAlbum } from '../../public/admin/calendario/paginas.js';
import { MAX, TIPOS, mesDe, talla, texto } from '../../public/js/calendario-fotos-modelo.js';

const ready = new WeakSet();
export async function ensureCalFotos(db) {
  if (ready.has(db)) return;
  await db.batch([
    // t: cuándo se hizo · antes: «2026» si ya salió en ese calendario · estado: nueva, si, no · uid: quién la propuso (vacío: el equipo).
    db.prepare("CREATE TABLE IF NOT EXISTS cal_fotos (id INTEGER PRIMARY KEY AUTOINCREMENT, src TEXT NOT NULL UNIQUE, w INTEGER NOT NULL, h INTEGER NOT NULL, t INTEGER, mes INTEGER NOT NULL, tipo TEXT NOT NULL, album TEXT NOT NULL DEFAULT '', autor TEXT NOT NULL DEFAULT '', pie TEXT NOT NULL DEFAULT '', antes TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL, uid TEXT, created TEXT NOT NULL)"),
    db.prepare('CREATE TABLE IF NOT EXISTS cal_votos (foto INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (foto, uid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS cal_pies (foto INTEGER NOT NULL, uid TEXT NOT NULL, texto TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (foto, uid))'),
    db.prepare("CREATE TABLE IF NOT EXISTS cal_pedidos (uid TEXT PRIMARY KEY, paisajes INTEGER NOT NULL, packrafters INTEGER NOT NULL, entrega TEXT NOT NULL, encuentro TEXT NOT NULL DEFAULT '', entregado TEXT, updated TEXT NOT NULL)"),
    db.prepare('CREATE TABLE IF NOT EXISTS cal_ajustes (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
  ]);
  ready.add(db);
}
/** Al borrar la cuenta: fuera votos, pies, pedido y lo que no se llegó a aceptar. Las fotos aceptadas quedan sin nada que las una a la persona. */
export const calFotosOnDelete = ['DELETE FROM cal_votos WHERE uid = ?', 'DELETE FROM cal_pies WHERE uid = ?', 'DELETE FROM cal_pedidos WHERE uid = ?', "DELETE FROM cal_fotos WHERE uid = ? AND estado <> 'si'", 'UPDATE cal_fotos SET uid = NULL WHERE uid = ?'];

const ajuste = async (db, k) => (await db.prepare('SELECT v FROM cal_ajustes WHERE k = ?').bind(k).first())?.v || '';
/** Lo que ve un socio: las aceptadas y las suyas. Sin álbum, sin quién las propuso y sin cuántos votos llevan. */
export async function vistaSocio(db, uid) {
  const [f, mio, pago] = await Promise.all([
    db.prepare(`SELECT f.id, f.src, f.w, f.h, f.mes, f.tipo, f.autor, f.pie, f.antes, f.estado, f.uid IS NOT NULL AND f.uid = ?1 AS mia, v.uid IS NOT NULL AS voto, COALESCE(p.texto, '') AS mipie
      FROM cal_fotos f LEFT JOIN cal_votos v ON v.foto = f.id AND v.uid = ?1 LEFT JOIN cal_pies p ON p.foto = f.id AND p.uid = ?1
      WHERE f.estado = 'si' OR f.uid = ?1 ORDER BY f.antes <> '', f.id`).bind(uid).all(),
    db.prepare('SELECT paisajes, packrafters, entrega, encuentro, entregado FROM cal_pedidos WHERE uid = ?').bind(uid).first(), ajuste(db, 'pago'),
  ]);
  return { fotos: f.results, pedido: mio || null, pago };
}
export async function votar(db, uid, foto, si) {
  if (!si) { await db.prepare('DELETE FROM cal_votos WHERE foto = ? AND uid = ?').bind(foto, uid).run(); return { ok: true }; }
  await db.prepare("INSERT OR IGNORE INTO cal_votos (foto, uid) SELECT id, ?2 FROM cal_fotos WHERE id = ?1 AND estado = 'si'").bind(foto, uid).run();
  return await db.prepare('SELECT 1 AS x FROM cal_votos WHERE foto = ? AND uid = ?').bind(foto, uid).first() ? { ok: true } : { error: 'Esta foto ya no está.', status: 404 };
}
export async function proponerPie(db, uid, foto, v) {
  const t = texto(v, MAX.pie);
  if (!t) { await db.prepare('DELETE FROM cal_pies WHERE foto = ? AND uid = ?').bind(foto, uid).run(); return { ok: true }; }
  const r = await db.prepare("INSERT INTO cal_pies (foto, uid, texto, created) SELECT id, ?2, ?3, ?4 FROM cal_fotos WHERE id = ?1 AND (estado = 'si' OR uid = ?2) ON CONFLICT (foto, uid) DO UPDATE SET texto = excluded.texto, created = excluded.created").bind(foto, uid, t, new Date().toISOString()).run();
  return r.meta.changes ? { ok: true } : { error: 'Esta foto ya no está.', status: 404 };
}

/** Una foto que llega del navegador → limpia, o null. */
function leerFoto(x, mes) {
  const w = Number(x?.w), h = Number(x?.h), t = Number.isFinite(x?.t) ? Math.round(x.t) : null, m = Number.isInteger(x?.mes) ? x.mes : mes || mesDe(t);
  if (typeof x?.src !== 'string' || !LH3.test(x.src) || !(w > 0 && w < 30000 && h > 0 && h < 30000) || !(m >= 0 && m <= 12) || talla({ w, h }) === 'no') return null;
  return { src: x.src, w: Math.round(w), h: Math.round(h), t, mes: m, antes: /^20\d\d$/.test(x.antes || '') ? x.antes : '' };
}
/** Añade fotos. La misma foto en dos álbumes tiene dirección distinta: se reconoce por hora y medidas. uid: la propone un socio y espera revisión. → { nuevas, repetidas, fuera } */
export async function anadirFotos(db, lista, { tipo, album, autor, uid = null, estado = uid ? 'nueva' : 'si' }) {
  if (!Object.hasOwn(TIPOS, tipo || '')) return { error: 'Elige para qué calendario son.' };
  if (!Array.isArray(lista) || !lista.length || lista.length > 400) return { error: 'No hay fotos que añadir.' };
  const l = lista.map((x) => leerFoto(x)).filter(Boolean), at = new Date().toISOString(), a = esAlbum(album) ? String(album).trim() : '', quien = texto(autor, MAX.autor);
  let nuevas = 0;
  for (let i = 0; i < l.length; i += 40) {
    const r = await db.batch(l.slice(i, i + 40).map((f) => db.prepare(`INSERT OR IGNORE INTO cal_fotos (src, w, h, t, mes, tipo, album, autor, antes, estado, uid, created)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12 WHERE NOT EXISTS (SELECT 1 FROM cal_fotos WHERE t IS NOT NULL AND t = ?4 AND w = ?2 AND h = ?3)${uid ? ` AND (SELECT COUNT(*) FROM cal_fotos WHERE uid = ?11) < ${MAX.propias}` : ''}`)
      .bind(f.src, f.w, f.h, f.t, f.mes, tipo, a, quien, uid ? '' : f.antes, estado, uid, at)));
    nuevas += r.reduce((n, x) => n + x.meta.changes, 0);
  }
  return { nuevas, repetidas: l.length - nuevas, fuera: lista.length - l.length };
}
/** Un socio retira una foto suya, también si ya estaba aceptada: retirar el permiso siempre se puede. */
export async function retirar(db, uid, id) {
  const r = await db.prepare('DELETE FROM cal_fotos WHERE id = ? AND uid = ?').bind(id, uid).run();
  if (r.meta.changes) await db.batch(['cal_votos', 'cal_pies'].map((t) => db.prepare(`DELETE FROM ${t} WHERE foto = ?`).bind(id)));
  return r.meta.changes ? { ok: true } : { error: 'Esta foto ya no está.', status: 404 };
}
export async function guardarPedido(db, uid, p) {
  const r = await db.prepare(`INSERT INTO cal_pedidos (uid, paisajes, packrafters, entrega, encuentro, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
    ON CONFLICT (uid) DO UPDATE SET paisajes = ?2, packrafters = ?3, entrega = ?4, encuentro = ?5, updated = ?6 WHERE entregado IS NULL`).bind(uid, p.paisajes, p.packrafters, p.entrega, p.encuentro, new Date().toISOString()).run();
  return r.meta.changes ? { ok: true } : { error: 'Ya consta como entregado. Si no es así, avísanos.', status: 409 };
}

// ------------------------------------------------------------- equipo
export async function vistaEquipo(db) {
  const [f, p] = await Promise.all([
    db.prepare('SELECT f.id, f.src, f.w, f.h, f.t, f.mes, f.tipo, f.album, f.autor, f.pie, f.antes, f.estado, u.name AS de, f.uid IS NOT NULL AS socio, (SELECT COUNT(*) FROM cal_votos v WHERE v.foto = f.id) AS votos FROM cal_fotos f LEFT JOIN auth_users u ON u.id = f.uid ORDER BY votos DESC, f.antes <> \'\', f.id').all(),
    db.prepare('SELECT p.foto, p.texto, u.name AS de FROM cal_pies p LEFT JOIN auth_users u ON u.id = p.uid ORDER BY p.created').all(),
  ]);
  return { fotos: f.results, pies: p.results };
}
/** Cambia varias fotos a la vez: { estado, mes, tipo, autor, pie, antes }, solo lo que venga. */
export async function cambiarFotos(db, ids, b) {
  const l = (Array.isArray(ids) ? ids : []).filter((x) => Number.isInteger(x) && x > 0).slice(0, 400), set = [], v = [];
  const poner = (k, x) => { set.push(`${k} = ?`); v.push(x); };
  if (['nueva', 'si', 'no'].includes(b.estado)) poner('estado', b.estado);
  if (Number.isInteger(b.mes) && b.mes >= 0 && b.mes <= 12) poner('mes', b.mes);
  if (Object.hasOwn(TIPOS, b.tipo || '')) poner('tipo', b.tipo);
  if (typeof b.autor === 'string') poner('autor', texto(b.autor, MAX.autor));
  if (typeof b.pie === 'string') poner('pie', texto(b.pie, MAX.pie));
  if (typeof b.antes === 'string' && /^(20\d\d)?$/.test(b.antes)) poner('antes', b.antes);
  if (!l.length || !set.length) return { error: 'No hay nada que cambiar.' };
  for (let i = 0; i < l.length; i += 40) await db.batch(l.slice(i, i + 40).map((id) => db.prepare(`UPDATE cal_fotos SET ${set.join(', ')} WHERE id = ?`).bind(...v, id)));
  return { ok: true };
}
export async function pedidos(db) {
  const [l, pago] = await Promise.all([db.prepare('SELECT p.uid, u.name AS de, p.paisajes, p.packrafters, p.entrega, p.encuentro, p.entregado, p.updated FROM cal_pedidos p LEFT JOIN auth_users u ON u.id = p.uid ORDER BY p.entregado IS NOT NULL, u.name COLLATE NOCASE').all(), ajuste(db, 'pago')]);
  return { pedidos: l.results, pago };
}
export async function entregar(db, uid, si) {
  const r = await db.prepare('UPDATE cal_pedidos SET entregado = ? WHERE uid = ?').bind(si ? new Date().toISOString().slice(0, 10) : null, String(uid || '')).run();
  return r.meta.changes ? { ok: true } : { error: 'Ese pedido ya no está.', status: 404 };
}
export async function guardarPago(db, v) {
  const t = String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, 600);
  await db.prepare("INSERT INTO cal_ajustes (k, v) VALUES ('pago', ?1) ON CONFLICT (k) DO UPDATE SET v = ?1").bind(t).run();
  return { ok: true };
}
