/**
 * Fotos candidatas del calendario, votos, pies propuestos y pedidos de los socios (D1). Nada de esto va al repositorio, que es público.
 * Una foto propuesta por un socio no la ve nadie más hasta que el equipo la acepta.
 */
import { accountId } from './accounts.js';
import { record } from './avisos.js';
import { notifyAdmins, saveMessage, schema } from './push.js';
import { LH3, esAlbum, faltas, leerPagina, visibles } from '../../public/admin/calendario/paginas.js';
import { MAX, MESES, TIPOS, mesDe, talla, texto } from '../../public/js/calendario-fotos-modelo.js';

const ready = new WeakSet();
export async function ensureCalFotos(db) {
  if (ready.has(db)) return;
  await db.batch([
    // t: cuándo se hizo · antes: «2026» si ya salió en ese calendario · estado: nueva, si, no · uid: quién la propuso (vacío: el equipo).
    db.prepare("CREATE TABLE IF NOT EXISTS cal_fotos (id INTEGER PRIMARY KEY AUTOINCREMENT, src TEXT NOT NULL UNIQUE, w INTEGER NOT NULL, h INTEGER NOT NULL, t INTEGER, mes INTEGER NOT NULL, tipo TEXT NOT NULL, album TEXT NOT NULL DEFAULT '', autor TEXT NOT NULL DEFAULT '', pie TEXT NOT NULL DEFAULT '', antes TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL, uid TEXT, created TEXT NOT NULL)"),
    db.prepare('CREATE TABLE IF NOT EXISTS cal_votos (foto INTEGER NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (foto, uid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS cal_pies (foto INTEGER NOT NULL, uid TEXT NOT NULL, texto TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY (foto, uid))'),
    db.prepare("CREATE TABLE IF NOT EXISTS cal_pedidos (uid TEXT PRIMARY KEY, paisajes INTEGER NOT NULL, packrafters INTEGER NOT NULL, entrega TEXT NOT NULL, encuentro TEXT NOT NULL DEFAULT '', entregado TEXT, updated TEXT NOT NULL)"),
    // El personalizado de cada socio: solo lo ve esa persona.
    db.prepare('CREATE TABLE IF NOT EXISTS cal_mio (uid TEXT PRIMARY KEY, data TEXT NOT NULL, v INTEGER NOT NULL, updated TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS cal_ajustes (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
  ]);
  // vista: qué se ve en la foto, para el equipo (la escribe la IA, _lib/describir.js, o una persona). La columna llegó después que la tabla.
  await db.prepare("ALTER TABLE cal_fotos ADD COLUMN vista TEXT NOT NULL DEFAULT ''").run().catch((e) => { if (!/duplicate column/i.test(String(e?.message || e))) throw e; });
  ready.add(db);
}
/** Al borrar la cuenta: fuera votos, pies, pedido y lo que no se llegó a aceptar. Las fotos aceptadas quedan sin nada que las una a la persona. */
export const calFotosOnDelete = ['DELETE FROM cal_votos WHERE uid = ?', 'DELETE FROM cal_pies WHERE uid = ?', 'DELETE FROM cal_pedidos WHERE uid = ?', 'DELETE FROM cal_mio WHERE uid = ?', "DELETE FROM cal_fotos WHERE uid = ? AND estado <> 'si'", 'UPDATE cal_fotos SET uid = NULL WHERE uid = ?'];

const ajuste = async (db, k) => (await db.prepare('SELECT v FROM cal_ajustes WHERE k = ?').bind(k).first())?.v || '';
/** Lo que ve un socio: las aceptadas y las suyas. Sin álbum, sin quién las propuso y sin cuántos votos llevan. */
export async function vistaSocio(db, uid) {
  const [f, mio, pago, antes, ...hechos] = await Promise.all([
    db.prepare(`SELECT f.id, f.src, f.w, f.h, f.mes, f.tipo, f.autor, f.pie, f.antes, f.estado, f.uid IS NOT NULL AND f.uid = ?1 AS mia, v.uid IS NOT NULL AS voto, COALESCE(p.texto, '') AS mipie
      FROM cal_fotos f LEFT JOIN cal_votos v ON v.foto = f.id AND v.uid = ?1 LEFT JOIN cal_pies p ON p.foto = f.id AND p.uid = ?1
      WHERE f.estado = 'si' OR f.uid = ?1 ORDER BY f.antes <> '', f.id`).bind(uid).all(),
    db.prepare('SELECT paisajes, packrafters, entrega, encuentro, entregado FROM cal_pedidos WHERE uid = ?').bind(uid).first(), ajuste(db, 'pago'), anteriores(db), ...Object.keys(TIPOS).map((t) => ajuste(db, `acabado:${t}`)),
  ]);
  return { fotos: f.results, pedido: mio || null, pago, anteriores: antes, acabados: Object.keys(TIPOS).filter((_, i) => hechos[i]) };
}
/** Las láminas de otros años, para verlas al votar: { 2026: { paisajes: { mes: src } } }, con 0 = portada. Solo en la D1. */
export async function anteriores(db) { return JSON.parse(await ajuste(db, 'anteriores') || '{}'); }
export async function guardarAnteriores(db, b) {
  const l = {};
  for (const [a, tipos] of Object.entries(b || {})) for (const [t, meses] of Object.entries(tipos || {})) for (const [m, src] of Object.entries(meses || {})) {
    if (!/^20\d\d$/.test(a) || !Object.hasOwn(TIPOS, t) || !/^(\d|1[0-2])$/.test(m) || typeof src !== 'string' || !LH3.test(src)) return { error: 'Hay una lámina que no vale.' };
    ((l[a] ??= {})[t] ??= {})[m] = src;
  }
  await db.prepare("INSERT INTO cal_ajustes (k, v) VALUES ('anteriores', ?1) ON CONFLICT (k) DO UPDATE SET v = ?1").bind(JSON.stringify(l)).run();
  return { ok: true };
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
  const f = await db.prepare('DELETE FROM cal_fotos WHERE id = ? AND uid = ? RETURNING src').bind(id, uid).first();
  if (!f) return { error: 'Esta foto ya no está.', status: 404 };
  await db.batch(['cal_votos', 'cal_pies'].map((t) => db.prepare(`DELETE FROM ${t} WHERE foto = ?`).bind(id)));
  const fuera = await quitarDeAcabados(db, f.src);
  if (fuera.length) await notifyAdmins(db, { title: '📅 Hay que cambiar una foto del calendario', body: `Han retirado una foto de ${fuera.map((t) => TIPOS[t]).join(' y ')}. Los socios no lo ven hasta que la cambiéis y lo deis por acabado.`, url: '/admin/calendario/' }).catch(() => {});
  return { ok: true, src: f.src };
}
/** La ha borrado desde «Mis fotos»: también deja de ser candidata. */
export async function retirarSrc(db, uid, src) {
  await ensureCalFotos(db);
  const f = await db.prepare('SELECT id FROM cal_fotos WHERE src = ? AND uid = ?').bind(src, uid).first();
  if (f) await retirar(db, uid, f.id);
}
export async function guardarPedido(db, uid, p) {
  const r = await db.prepare(`INSERT INTO cal_pedidos (uid, paisajes, packrafters, entrega, encuentro, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
    ON CONFLICT (uid) DO UPDATE SET paisajes = ?2, packrafters = ?3, entrega = ?4, encuentro = ?5, updated = ?6 WHERE entregado IS NULL`).bind(uid, p.paisajes, p.packrafters, p.entrega, p.encuentro, new Date().toISOString()).run();
  return r.meta.changes ? { ok: true } : { error: 'Ya consta como entregado. Si no es así, avísanos.', status: 409 };
}

// ------------------------------------------------------------- equipo
export async function vistaEquipo(db) {
  const [f, p] = await Promise.all([
    db.prepare('SELECT f.id, f.src, f.w, f.h, f.t, f.mes, f.tipo, f.album, f.autor, f.pie, f.vista, f.antes, f.estado, u.name AS de, f.uid IS NOT NULL AS socio, (SELECT COUNT(*) FROM cal_votos v WHERE v.foto = f.id) AS votos FROM cal_fotos f LEFT JOIN auth_users u ON u.id = f.uid ORDER BY votos DESC, f.antes <> \'\', f.id').all(),
    db.prepare('SELECT p.foto, p.texto, u.name AS de FROM cal_pies p LEFT JOIN auth_users u ON u.id = p.uid ORDER BY p.created').all(),
  ]);
  return { fotos: f.results, pies: p.results };
}
/** Cambia varias fotos a la vez: { estado, mes, tipo, autor, pie, vista, antes }, solo lo que venga. */
export async function cambiarFotos(db, ids, b) {
  const l = (Array.isArray(ids) ? ids : []).filter((x) => Number.isInteger(x) && x > 0).slice(0, 400), set = [], v = [];
  const poner = (k, x) => { set.push(`${k} = ?`); v.push(x); };
  if (['nueva', 'si', 'no'].includes(b.estado)) poner('estado', b.estado);
  if (Number.isInteger(b.mes) && b.mes >= 0 && b.mes <= 12) poner('mes', b.mes);
  if (Object.hasOwn(TIPOS, b.tipo || '')) poner('tipo', b.tipo);
  if (typeof b.autor === 'string') poner('autor', texto(b.autor, MAX.autor));
  if (typeof b.pie === 'string') poner('pie', texto(b.pie, MAX.pie));
  if (typeof b.vista === 'string') poner('vista', texto(b.vista, MAX.vista));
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

// ------------------------------------------------------------- calendarios acabados y personalizados
/** Copia de un calendario común tal como se da por acabado: láminas, eventos y festivos. No cambia aunque luego se mueva una fecha. */
export async function acabado(db, tipo) { const v = await ajuste(db, `acabado:${tipo}`); return v ? JSON.parse(v) : null; }
export async function acabar(db, tipo, b) {
  const paginas = {};
  for (let m = 0; m <= 12; m++) {
    const { pagina, error } = leerPagina(b.paginas?.[m]);
    if (error) return { error };
    if (faltas(pagina, []).length) return { error: `Falta algo en ${m ? MESES[m - 1].toLowerCase() : 'la portada'}.` };
    // El álbum es privado de quien lo compartió: a los socios solo les llega la foto.
    paginas[m] = { ...pagina, fotos: visibles(pagina).map(({ album: _, ...f }) => f) };
  }
  if (!Array.isArray(b.eventos) || b.eventos.length > 1000 || !b.festivos || typeof b.festivos !== 'object') return { error: 'Faltan los eventos o los festivos.' };
  const eventos = b.eventos.map((e) => Object.fromEntries(['id', 'name', 'country', 'start', 'end', 'status', 'featured', 'type', 'discipline', 'own'].map((k) => [k, e?.[k] ?? null])));
  const at = new Date().toISOString();
  await db.prepare('INSERT INTO cal_ajustes (k, v) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET v = ?2').bind(`acabado:${tipo}`, JSON.stringify({ at, paginas, eventos, festivos: b.festivos })).run();
  return { ok: true, at };
}
export async function reabrir(db, tipo) { await db.prepare('DELETE FROM cal_ajustes WHERE k = ?').bind(`acabado:${tipo}`).run(); return { ok: true, at: null }; }
/** Alguien retira una foto que ya estaba en un calendario acabado: se deja de ofrecer hasta que el equipo la cambie. → los que se han quitado */
export async function quitarDeAcabados(db, src) {
  const fuera = [];
  for (const t of Object.keys(TIPOS)) if (Object.values((await acabado(db, t))?.paginas || {}).some((p) => p.fotos.some((f) => f.src === src))) { await reabrir(db, t); fuera.push(t); }
  return fuera;
}
export async function leerPropio(db, uid) { const r = await db.prepare('SELECT data, v FROM cal_mio WHERE uid = ?').bind(uid).first(); return r ? { ...JSON.parse(r.data), v: r.v } : null; }
/** v: la versión que tenía delante (0: ninguna), por si lo tiene abierto en dos dispositivos. */
export async function guardarPropio(db, uid, mio, v) {
  const data = JSON.stringify(mio), at = new Date().toISOString();
  const r = v ? await db.prepare('UPDATE cal_mio SET data = ?, v = v + 1, updated = ? WHERE uid = ? AND v = ?').bind(data, at, uid, v).run() : await db.prepare('INSERT OR IGNORE INTO cal_mio (uid, data, v, updated) VALUES (?, ?, 1, ?)').bind(uid, data, at).run();
  return r.meta.changes ? { v: v + 1 } : { error: 'Lo has cambiado en otro dispositivo. Recarga la página para ver lo último.', status: 409 };
}
export async function borrarPropio(db, uid) { await db.prepare('DELETE FROM cal_mio WHERE uid = ?').bind(uid).run(); return { ok: true }; }

// ------------------------------------------------------------- avisar a los socios
/** Van solo a la campana de las cuentas de socio, y cada uno se envía una vez. Los mensajes flotantes los vería todo el mundo. */
const AVISOS = {
  votar: { title: '📅 El calendario 2027 lo hacemos entre todos', body: 'Vota las fotos, propón las tuyas y cuéntanos quién sale, hasta el 6 de enero. El tuyo lo puedes pedir hasta el 7.', url: '/calendario-2027/' },
  acabado: { title: '📅 Ya está el calendario 2027', body: 'Descárgalo tal cual o hazte el tuyo, con tus fotos y tus fechas.', url: '/calendario-2027/mio/' },
};
const socios = async (db) => (await db.prepare("SELECT DISTINCT r.uid FROM ref_honors r JOIN auth_users u ON u.id = r.uid AND u.status = 'active' WHERE r.kind IN ('socio', 'honor')").all().catch(() => ({ results: [] }))).results.map((r) => r.uid);
export async function verAvisos(db) {
  const [l, v, a] = await Promise.all([socios(db), ajuste(db, 'aviso:votar'), ajuste(db, 'aviso:acabado')]);
  return { socios: l.length, votar: v || null, acabado: a || null, textos: AVISOS };
}
export async function avisar(db, clase, abierto) {
  if (!Object.hasOwn(AVISOS, clase || '')) return { error: 'Ese aviso no existe.' };
  if (clase === 'votar' && !abierto) return { error: 'El plazo para votar ya ha terminado.' };
  if (clase === 'votar' && !await db.prepare("SELECT 1 AS x FROM cal_fotos WHERE estado = 'si' LIMIT 1").first()) return { error: 'Todavía no hay fotos aceptadas: los socios no tendrían nada que votar.' };
  if (clase === 'acabado' && !(await Promise.all(Object.keys(TIPOS).map((t) => ajuste(db, `acabado:${t}`)))).some(Boolean)) return { error: 'Todavía no hay ningún calendario acabado.' };
  const l = await socios(db);
  if (!l.length) return { error: 'No hay ninguna cuenta de socio.' };
  // Primero se reserva: si dos personas pulsan a la vez, sale una sola vez.
  const at = new Date().toISOString(), r = await db.prepare('INSERT OR IGNORE INTO cal_ajustes (k, v) VALUES (?, ?)').bind(`aviso:${clase}`, at).run();
  if (!r.meta.changes) return { error: 'Este aviso ya se envió.', status: 409 };
  try { await schema(db); const mid = await saveMessage(db, AVISOS[clase]); await record(db, l.map(accountId), mid, 'calendario'); } catch (e) { await db.prepare('DELETE FROM cal_ajustes WHERE k = ?').bind(`aviso:${clase}`).run(); throw e; }
  return { ok: true, socios: l.length, at };
}
