/**
 * Fotos candidatas del calendario, votos, pies propuestos y pedidos de los socios (D1). Nada de esto va al repositorio, que es público.
 * Una foto propuesta por un socio no la ve nadie más hasta que el equipo la acepta.
 */
import { accountId } from './accounts.js';
import { record } from './avisos.js';
import { notifyAdmins, saveMessage, schema } from './push.js';
import { LH3, esAlbum, faltas, leerPagina, visibles } from '../../public/admin/calendario/paginas.js';
import { ensureLaminas, leerLaminas } from './laminas.js';
import { MAX, MAX_VERSIONES, MESES, NOMBRE_VERSION, TIPOS, esClave, esOpcion, largo, mesDe, numeroDe, numeroOpcion, talla, texto, tipoDe } from '../../public/js/calendario-fotos-modelo.js';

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
    // Versiones de cada calendario. La primera («paisajes») existe siempre: solo tiene fila si le han puesto nombre.
    db.prepare("CREATE TABLE IF NOT EXISTS cal_versiones (clave TEXT PRIMARY KEY, nombre TEXT NOT NULL DEFAULT '', created TEXT NOT NULL)"),
  ]);
  // vista: qué se ve en la foto, para el equipo (la escribe la IA, _lib/describir.js, o una persona). La columna llegó después que la tabla.
  // versiones: qué versión pide de cada calendario, en JSON.
  for (const c of ["cal_fotos ADD COLUMN vista TEXT NOT NULL DEFAULT ''", "cal_pedidos ADD COLUMN versiones TEXT NOT NULL DEFAULT '{}'"]) await db.prepare(`ALTER TABLE ${c}`).run().catch((e) => { if (!/duplicate column/i.test(String(e?.message || e))) throw e; });
  ready.add(db);
}
/** Al borrar la cuenta: fuera votos, pies, pedido y lo que no se llegó a aceptar. Las fotos aceptadas quedan sin nada que las una a la persona. */
export const calFotosOnDelete = ['DELETE FROM cal_votos WHERE uid = ?', 'DELETE FROM cal_pies WHERE uid = ?', 'DELETE FROM cal_pedidos WHERE uid = ?', 'DELETE FROM cal_mio WHERE uid = ?', "DELETE FROM cal_fotos WHERE uid = ? AND estado <> 'si'", 'UPDATE cal_fotos SET uid = NULL WHERE uid = ?'];

const ajuste = async (db, k) => (await db.prepare('SELECT v FROM cal_ajustes WHERE k = ?').bind(k).first())?.v || '';
/** Lo que ve un socio: las aceptadas y las suyas. Sin álbum, sin quién las propuso y sin cuántos votos llevan. */
export async function vistaSocio(db, uid) {
  const [f, mio, pago, antes, ofrecidas] = await Promise.all([
    db.prepare(`SELECT f.id, f.src, f.w, f.h, f.mes, f.tipo, f.autor, f.pie, f.antes, f.estado, f.uid IS NOT NULL AND f.uid = ?1 AS mia, v.uid IS NOT NULL AS voto, COALESCE(p.texto, '') AS mipie
      FROM cal_fotos f LEFT JOIN cal_votos v ON v.foto = f.id AND v.uid = ?1 LEFT JOIN cal_pies p ON p.foto = f.id AND p.uid = ?1
      WHERE f.estado = 'si' OR f.uid = ?1 ORDER BY f.antes <> '', f.id`).bind(uid).all(),
    db.prepare('SELECT paisajes, packrafters, entrega, encuentro, entregado, versiones FROM cal_pedidos WHERE uid = ?').bind(uid).first(), ajuste(db, 'pago'), anteriores(db), acabadas(db),
  ]);
  return { fotos: f.results, pedido: mio ? { ...mio, versiones: JSON.parse(mio.versiones) } : null, pago, anteriores: antes, acabados: ofrecidas.map(({ clave, nombre, portada }) => ({ clave, nombre, portada })) };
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
  if (fuera.length) await notifyAdmins(db, { title: '📅 Hay que cambiar una foto del calendario', body: `Han retirado una foto de ${fuera.join(' y ')}. Los socios no lo ven hasta que cambiéis la foto y lo volváis a ofrecer.`, url: '/admin/calendario/' }).catch(() => {});
  return { ok: true, src: f.src };
}
/** La ha borrado desde «Mis fotos»: también deja de ser candidata. */
export async function retirarSrc(db, uid, src) {
  await ensureCalFotos(db);
  const f = await db.prepare('SELECT id FROM cal_fotos WHERE src = ? AND uid = ?').bind(src, uid).first();
  if (f) await retirar(db, uid, f.id);
}
export async function guardarPedido(db, uid, p) {
  for (const [t, c] of Object.entries(p.versiones)) if (!await existeVersion(db, c)) return { error: `Esa versión de ${TIPOS[t]} ya no está. Recarga la página y elige otra.` };
  const r = await db.prepare(`INSERT INTO cal_pedidos (uid, paisajes, packrafters, entrega, encuentro, updated, versiones) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
    ON CONFLICT (uid) DO UPDATE SET paisajes = ?2, packrafters = ?3, entrega = ?4, encuentro = ?5, updated = ?6, versiones = ?7 WHERE entregado IS NULL`).bind(uid, p.paisajes, p.packrafters, p.entrega, p.encuentro, new Date().toISOString(), JSON.stringify(p.versiones)).run();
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
  const [l, pago, v] = await Promise.all([db.prepare('SELECT p.uid, u.name AS de, p.paisajes, p.packrafters, p.versiones, p.entrega, p.encuentro, p.entregado, p.updated FROM cal_pedidos p LEFT JOIN auth_users u ON u.id = p.uid ORDER BY p.entregado IS NOT NULL, u.name COLLATE NOCASE').all(), ajuste(db, 'pago'), versiones(db)]);
  return { pedidos: l.results.map((p) => ({ ...p, versiones: JSON.parse(p.versiones) })), pago, versiones: v };
}
export async function entregar(db, uid, si) {
  const r = await db.prepare('UPDATE cal_pedidos SET entregado = ? WHERE uid = ?').bind(si ? new Date().toISOString().slice(0, 10) : null, String(uid || '')).run();
  return r.meta.changes ? { ok: true } : { error: 'Ese pedido ya no está.', status: 404 };
}
/** El álbum de favoritas de «Fotos por descensos». Va en la D1 y no en el código, que es público. */
export async function galeria(db) { return { u: await ajuste(db, 'galeria') }; }
export async function guardarGaleria(db, v) {
  const u = String(v ?? '').trim();
  if (!esAlbum(u)) return { error: 'Pega un enlace de Google Fotos para compartir.' };
  await db.prepare("INSERT INTO cal_ajustes (k, v) VALUES ('galeria', ?1) ON CONFLICT (k) DO UPDATE SET v = ?1").bind(u).run();
  return { u };
}
export async function guardarPago(db, v) {
  const t = String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, 600);
  await db.prepare("INSERT INTO cal_ajustes (k, v) VALUES ('pago', ?1) ON CONFLICT (k) DO UPDATE SET v = ?1").bind(t).run();
  return { ok: true };
}

// ------------------------------------------------------------- versiones
const orden = (a, b) => Object.keys(TIPOS).indexOf(tipoDe(a.clave)) - Object.keys(TIPOS).indexOf(tipoDe(b.clave)) || numeroDe(a.clave) - numeroDe(b.clave);
/** Todas, para el equipo → [{ clave, nombre, acabado: fecha o null }]. */
export async function versiones(db) {
  await ensureCalFotos(db);
  const [{ results }, l] = await Promise.all([db.prepare('SELECT clave, nombre FROM cal_versiones').all(), acabadas(db)]);
  const base = Object.keys(TIPOS).filter((t) => !results.some((v) => v.clave === t)).map((clave) => ({ clave, nombre: '' }));
  return [...base, ...results].map((v) => ({ ...v, acabado: l.find((x) => x.clave === v.clave)?.at || null })).sort(orden);
}
export async function existeVersion(db, clave) {
  if (!esClave(clave)) return false;
  if (Object.hasOwn(TIPOS, clave)) return true;
  await ensureCalFotos(db);
  return !!await db.prepare('SELECT 1 AS x FROM cal_versiones WHERE clave = ?').bind(clave).first();
}
/** Una versión nueva: con las láminas de otra del mismo calendario (desde) o vacía. */
export async function crearVersion(db, { tipo, nombre, desde }) {
  const n = texto(nombre, NOMBRE_VERSION);
  if (!Object.hasOwn(TIPOS, tipo || '')) return { error: 'Elige de qué calendario es.' };
  if (!n) return { error: 'Ponle un nombre: es lo que verán los socios al escoger.' };
  if (desde && (!await existeVersion(db, desde) || tipoDe(desde) !== tipo)) return { error: 'La versión de la que partes ya no existe.' };
  await ensureLaminas(db);
  const at = new Date().toISOString();
  for (let i = 2; i <= MAX_VERSIONES; i++) {
    const clave = `${tipo}~${i}`, crea = db.prepare('INSERT OR IGNORE INTO cal_versiones (clave, nombre, created) VALUES (?, ?, ?)').bind(clave, n, at);
    if (!(await crea.run()).meta.changes) continue; // ese número ya está cogido
    if (desde) await db.prepare('INSERT OR REPLACE INTO laminas (anyo, tipo, mes, data, v, updated) SELECT anyo, ?1, mes, data, 1, ?2 FROM laminas WHERE tipo = ?3').bind(clave, at, desde).run();
    return { ok: true, clave };
  }
  return { error: `Como mucho, ${MAX_VERSIONES} versiones de cada calendario. Borra alguna para hacer otra.`, status: 409 };
}
export async function nombrarVersion(db, clave, nombre) {
  const n = texto(nombre, NOMBRE_VERSION);
  if (!await existeVersion(db, clave)) return { error: 'Esta versión ya no existe.', status: 404 };
  if (!n && !Object.hasOwn(TIPOS, clave)) return { error: 'Ponle un nombre: es lo que verán los socios al escoger.' };
  await db.prepare('INSERT INTO cal_versiones (clave, nombre, created) VALUES (?1, ?2, ?3) ON CONFLICT (clave) DO UPDATE SET nombre = ?2').bind(clave, n, new Date().toISOString()).run();
  return { ok: true };
}
/** Borra una versión con sus láminas. No, si los socios la están viendo o alguien ya la ha escogido. La primera se queda siempre. */
export async function borrarVersion(db, clave) {
  if (Object.hasOwn(TIPOS, clave)) return { error: 'La primera versión no se puede borrar.' };
  if (!await existeVersion(db, clave)) return { error: 'Esta versión ya no existe.', status: 404 };
  if (await ajuste(db, `acabado:${clave}`)) return { error: 'Los socios la están viendo. Quítasela antes en «Montar láminas».', status: 409 };
  const n = await db.prepare("SELECT (SELECT COUNT(*) FROM cal_mio WHERE json_extract(data, '$.tipo') = ?1) + (SELECT COUNT(*) FROM cal_pedidos WHERE json_extract(versiones, '$.' || ?2) = ?1) AS n").bind(clave, tipoDe(clave)).first();
  if (n.n) return { error: 'Ya hay socios que la han escogido: si la borras, se quedan sin ella.', status: 409 };
  await ensureLaminas(db);
  await db.batch([db.prepare('DELETE FROM laminas WHERE tipo = ?').bind(clave), db.prepare('DELETE FROM cal_versiones WHERE clave = ?').bind(clave)]);
  return { ok: true };
}

// ------------------------------------------------------------- otras láminas para un mes
// La lámina que prepara el equipo está en «laminas»; la copia que ven los socios, en cal_ajustes («opcion:paisajes_2:3»).
const kOpcion = (clave, mes) => `opcion:${clave}:${mes}`;
/** Para el equipo → [{ clave, mes, acabada: fecha o null }] */
export async function opciones(db, anyo) {
  await ensureLaminas(db);
  const { results } = await db.prepare("SELECT l.tipo AS clave, l.mes, json_extract(a.v, '$.at') AS acabada FROM laminas l LEFT JOIN cal_ajustes a ON a.k = 'opcion:' || l.tipo || ':' || l.mes WHERE l.anyo = ? AND instr(l.tipo, '_') > 0 ORDER BY l.tipo, l.mes").bind(anyo).all();
  return results.filter((o) => esOpcion(o.clave));
}
/** Las que pueden escoger los socios → [{ clave, mes, pagina }] */
export async function ofrecidas(db) {
  const { results } = await db.prepare("SELECT k, v FROM cal_ajustes WHERE k LIKE 'opcion:%' ORDER BY k").all();
  return results.map(({ k, v }) => { const [, clave, mes] = k.split(':'); return { clave, mes: Number(mes), pagina: JSON.parse(v).pagina }; }).filter((o) => esOpcion(o.clave));
}
export async function ofrecer(db, anyo, clave, mes, si) {
  if (!si) { await db.prepare('DELETE FROM cal_ajustes WHERE k = ?').bind(kOpcion(clave, mes)).run(); return { ok: true, at: null }; }
  const { v: _, ...x } = (await leerLaminas(db, anyo, clave))[mes] || {}, { pagina, error } = leerPagina(x);
  if (error) return { error: 'Esta lámina todavía está vacía.' };
  const f = faltas(pagina, []);
  if (f.length) return { error: `Todavía no se puede. Le falta: ${f.join(', ')}. El pie y el permiso se ponen en «Montar láminas».` };
  const at = new Date().toISOString();
  await db.prepare('INSERT INTO cal_ajustes (k, v) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET v = ?2').bind(kOpcion(clave, mes), JSON.stringify({ at, pagina: sinAlbum(pagina) })).run();
  return { ok: true, at };
}
/** Quien ya la había escogido se queda con su copia. */
export async function borrarOpcion(db, anyo, clave, mes) {
  await ensureLaminas(db);
  await db.batch([db.prepare('DELETE FROM laminas WHERE anyo = ? AND tipo = ? AND mes = ?').bind(anyo, clave, mes), db.prepare('DELETE FROM cal_ajustes WHERE k = ?').bind(kOpcion(clave, mes))]);
  return { ok: true };
}

// ------------------------------------------------------------- calendarios acabados y personalizados
/** El álbum es privado de quien lo compartió: a los socios solo les llega la foto. */
const sinAlbum = (pagina) => ({ ...pagina, fotos: visibles(pagina).map(({ album: _, ...f }) => f) });
/** Las versiones que ven los socios → [{ clave, nombre, at, portada: src }], en orden. */
export async function acabadas(db) {
  const { results } = await db.prepare("SELECT substr(a.k, 9) AS clave, COALESCE(v.nombre, '') AS nombre, json_extract(a.v, '$.at') AS at, json_extract(a.v, '$.paginas.0.fotos[0].src') AS portada FROM cal_ajustes a LEFT JOIN cal_versiones v ON v.clave = substr(a.k, 9) WHERE a.k LIKE 'acabado:%'").all();
  return results.filter((x) => esClave(x.clave)).sort(orden);
}
/** Lo mismo, con las láminas, los eventos y los festivos de cada una, para verlas y personalizarlas. */
export async function acabadosEnteros(db) {
  return Object.fromEntries(await Promise.all((await acabadas(db)).map(async ({ clave, nombre }) => [clave, { ...await acabado(db, clave), nombre }])));
}
/** Copia de un calendario común tal como se da por acabado: láminas, eventos y festivos. No cambia aunque luego se mueva una fecha. */
export async function acabado(db, tipo) { const v = await ajuste(db, `acabado:${tipo}`); return v ? JSON.parse(v) : null; }
export async function acabar(db, tipo, b) {
  if (!await existeVersion(db, tipo)) return { error: 'Esta versión ya no existe.', status: 404 };
  const paginas = {};
  for (let m = 0; m <= 12; m++) {
    const { pagina, error } = leerPagina(b.paginas?.[m]);
    if (error) return { error };
    if (faltas(pagina, []).length) return { error: `Falta algo en ${m ? MESES[m - 1].toLowerCase() : 'la portada'}.` };
    paginas[m] = sinAlbum(pagina);
  }
  if (!Array.isArray(b.eventos) || b.eventos.length > 1000 || !b.festivos || typeof b.festivos !== 'object') return { error: 'Faltan los eventos o los festivos.' };
  const eventos = b.eventos.map((e) => Object.fromEntries(['id', 'name', 'country', 'start', 'end', 'status', 'featured', 'type', 'discipline', 'own'].map((k) => [k, e?.[k] ?? null])));
  const at = new Date().toISOString();
  await db.prepare('INSERT INTO cal_ajustes (k, v) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET v = ?2').bind(`acabado:${tipo}`, JSON.stringify({ at, paginas, eventos, festivos: b.festivos })).run();
  return { ok: true, at };
}
export async function reabrir(db, tipo) { await db.prepare('DELETE FROM cal_ajustes WHERE k = ?').bind(`acabado:${tipo}`).run(); return { ok: true, at: null }; }
/** Alguien retira una foto que ya estaba en un calendario acabado: se deja de ofrecer hasta que el equipo la cambie. → los nombres de los que se han quitado */
export async function quitarDeAcabados(db, src) {
  const fuera = [], l = await acabadas(db);
  for (const x of l) if (Object.values((await acabado(db, x.clave))?.paginas || {}).some((p) => p.fotos.some((f) => f.src === src))) { await reabrir(db, x.clave); fuera.push(largo(x, l)); }
  for (const o of await ofrecidas(db)) if (o.pagina.fotos.some((f) => f.src === src)) { await ofrecer(db, 0, o.clave, o.mes, false); fuera.push(`la opción ${numeroOpcion(o.clave)} de ${o.mes ? MESES[o.mes - 1].toLowerCase() : 'portada'} de ${TIPOS[tipoDe(o.clave)]}`); }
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
  votar: { title: '📅 El calendario 2027 lo hacemos entre todos', body: 'Vota las fotos, propón las tuyas y cuéntanos quién sale, hasta el 6 de enero. El tuyo lo puedes pedir cuando quieras.', url: '/calendario-2027/' },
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
  if (clase === 'acabado' && !(await acabadas(db)).length) return { error: 'Todavía no hay ningún calendario acabado.' };
  const l = await socios(db);
  if (!l.length) return { error: 'No hay ninguna cuenta de socio.' };
  // Primero se reserva: si dos personas pulsan a la vez, sale una sola vez.
  const at = new Date().toISOString(), r = await db.prepare('INSERT OR IGNORE INTO cal_ajustes (k, v) VALUES (?, ?)').bind(`aviso:${clase}`, at).run();
  if (!r.meta.changes) return { error: 'Este aviso ya se envió.', status: 409 };
  try { await schema(db); const mid = await saveMessage(db, AVISOS[clase]); await record(db, l.map(accountId), mid, 'calendario'); } catch (e) { await db.prepare('DELETE FROM cal_ajustes WHERE k = ?').bind(`aviso:${clase}`).run(); throw e; }
  return { ok: true, socios: l.length, at };
}
