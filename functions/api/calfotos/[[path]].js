/**
 * Participar en el calendario (/calendario-2027/). Solo socios y equipo.
 *   GET    /api/calfotos                → { fotos, pedido, pago, anteriores, cierre }
 *   PUT    /api/calfotos/voto/<id>      { si }
 *   PUT    /api/calfotos/pie/<id>       { pie } vacío lo quita
 *   POST   /api/calfotos/propias        { fotos: [{ src, w, h, t, mes }], tipo, album, autor, permiso: true } · o { subidas: [ids de /api/fotos], mes?, tipo, autor, permiso }
 *   DELETE /api/calfotos/propias/<id>   la retira quien la propuso, también con el plazo cerrado
 *   PUT    /api/calfotos/pedido         { entrega, paisajes, packrafters, encuentro, versiones: { tipo: clave } }
 *   GET    /api/calfotos/mio            → { acabados: { clave: { nombre, paginas, eventos, festivos, at } }, opciones: [{ clave, mes, pagina }], mio } · PUT { …, v } · DELETE
 *   GET    /api/calfotos/foto?u=&w=     la foto en JPEG, para montar el PDF
 * Equipo (zona «calendario»):
 *   GET    /api/calfotos/acabado        → { paisajes: fecha o null, … } · PUT …/<clave> { paginas, eventos, festivos } · DELETE …/<clave>
 *   GET    /api/calfotos/opciones       → { opciones: [{ clave, mes, acabada }] } otras láminas de un mes · PUT …/<clave>/<mes> { ofrecer } · DELETE …/<clave>/<mes>
 *   GET    /api/calfotos/versiones      → { versiones: [{ clave, nombre, acabado }] } · POST { tipo, nombre, desde? } copia o vacía · PUT { clave, nombre } · DELETE …/<clave>
 *   GET    /api/calfotos/equipo         → { fotos con votos y quién las propuso, pies }
 *   POST   /api/calfotos/equipo         { fotos, tipo, album, autor, estado } estado «si»: ya aceptadas; si no, por revisar
 *   PUT    /api/calfotos/equipo         { ids, estado?, mes?, tipo?, autor?, pie?, vista?, antes? }
 *   GET    /api/calfotos/anteriores     → { 2026: { paisajes: { mes: src } } } láminas de otros años, que ven los socios · PUT lo mismo, entero
 *   GET    /api/calfotos/galeria        → { u } el álbum de favoritas de «Fotos por descensos» · PUT { u }
 *   GET    /api/calfotos/foton          → { fotos } la lista Top, marcada desde cualquier visor (public/js/foton.js) · PUT { src, si, w?, h?, t?, album?, donde?, pagina? }
 *   GET    /api/calfotos/seleccion      → { fotos: [{ src, nivel, quien… }], cals, dias: [{ dia, n }] ya revisados } lo elegido en /admin/favoritas/ · PUT { fotos: [{ src, w, h, t?, album?, donde?, mes? }] hasta 40, nivel?: -1 descartada, 0, 1 favorita, 2 top, 3 imprescindible, quien?: [nombres], barcos?: [marcas], defecto?: 'borrosa', 'otro' o '', oculta?: true no se enseña en la app, listas?: [álbumes propios], cal?: tipo o '' } · PUT { dia, revisado, n? } un día entero
 *   POST   /api/calfotos/muestras       { u: [hasta 12 fotos] } → sus copias pequeñas en JPEG, seguidas; lo que ocupa cada una, en la cabecera x-tallas (0: no se ha podido)
 *   GET    /api/calfotos/personas       → { personas: [{ name, also?, socio? }] } para «De quién es la foto». «socio», solo para responsables
 *   POST   /api/calfotos/describir      { id, otra? } → { vista } la IA describe lo que se ve; otra: true cambia la que ya hay
 * Pedidos y forma de pago (zona «compras»):
 *   GET    /api/calfotos/pedidos · PUT { uid, entregado } · PUT { pago }
 *   GET    /api/calfotos/avisos → { socios, votar, acabado, textos } · POST { clase } lo deja en la campana de las cuentas de socio, una sola vez
 */
import { allowed, deny, whoami } from '../../_lib/auth.js';
import { acabadosEnteros, acabar, anadirFotos, anteriores, avisar, borrarPropio, borrarVersion, cambiarFotos, crearVersion, ensureCalFotos, entregar, galeria, guardarAnteriores, guardarGaleria, guardarPago, guardarPedido, guardarPropio, leerPropio, nombrarVersion, borrarOpcion, ofrecer, ofrecidas, opciones, pedidos, proponerPie, reabrir, retirar, verAvisos, versiones, vistaEquipo, vistaSocio, votar } from '../../_lib/cal-fotos.js';
import { people } from '../../_lib/autor.js';
import { describir } from '../../_lib/describir.js';
import { traerFoto } from '../../_lib/laminas.js';
import { today } from '../../_lib/mensajes.js';
import { isMember } from '../../_lib/references.js';
import { accountId } from '../../_lib/accounts.js';
import { dejarDeCompartir, ensureFotos, paraCalendario } from '../../_lib/fotos.js';
import { elegirFotos, fotones, marcarFoton, revisarDia, seleccion } from '../../_lib/foton.js';
import { leerMio } from '../../../public/js/calendario-mio-modelo.js';
import { ANYO, CIERRE, esClave, esOpcion, leerPedido, texto } from '../../../public/js/calendario-fotos-modelo.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const dar = (r) => (r.error ? json({ error: r.error }, r.status || 400) : json(r));

export async function onRequest({ request, env, params }) {
  const db = env.DB, [que = '', id, extra] = params.path || [], m = request.method;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  let b = {};
  if (m === 'POST' || m === 'PUT') {
    const t = await request.text();
    if (t.length > 300_000) return json({ error: 'demasiado grande' }, 413);
    try { b = JSON.parse(t) || {}; } catch { return json({ error: 'JSON no válido' }, 400); }
  }
  if (que === 'equipo' || que === 'pedidos' || que === 'avisos') {
    const no = await deny(request, env, que === 'equipo' ? 'calendario' : 'compras');
    if (no) return no;
    if (id !== undefined) return json({ error: 'no encontrado' }, 404);
    await ensureCalFotos(db);
    if (que === 'avisos') return m === 'GET' ? json(await verAvisos(db)) : m === 'POST' ? dar(await avisar(db, b.clase, today() <= CIERRE)) : json({ error: 'método no permitido' }, 405);
    if (que === 'equipo') {
      if (m === 'GET') return json(await vistaEquipo(db));
      if (m === 'POST') return dar(await anadirFotos(db, b.fotos, { tipo: b.tipo, album: b.album, autor: b.autor, estado: b.estado === 'si' ? 'si' : 'nueva' }));
      if (m === 'PUT') return dar(await cambiarFotos(db, b.ids, b));
    } else {
      if (m === 'GET') return json(await pedidos(db));
      if (m === 'PUT') return dar(typeof b.pago === 'string' ? await guardarPago(db, b.pago) : await entregar(db, b.uid, !!b.entregado));
    }
    return json({ error: 'método no permitido' }, 405);
  }

  if (que === 'personas' || que === 'describir') {
    const no = await deny(request, env, 'calendario');
    if (no) return no;
    if (id !== undefined) return json({ error: 'no encontrado' }, 404);
    if (m !== (que === 'personas' ? 'GET' : 'POST')) return json({ error: 'método no permitido' }, 405);
    if (que === 'describir') { await ensureCalFotos(db); return dar(await describir(env, db, b.id, b.otra === true)); }
    const boss = await allowed(request, env, 'accesos');
    return json({ personas: (await people(db)).map((p) => ({ name: p.name, ...(p.also ? { also: p.also } : {}), ...(boss && p.socio ? { socio: true } : {}) })) });
  }

  if (que === 'anteriores') {
    const no = await deny(request, env, 'calendario');
    if (no) return no;
    if (id !== undefined) return json({ error: 'no encontrado' }, 404);
    await ensureCalFotos(db);
    return m === 'GET' ? json(await anteriores(db)) : m === 'PUT' ? dar(await guardarAnteriores(db, b)) : json({ error: 'método no permitido' }, 405);
  }

  if (que === 'foton') {
    const no = await deny(request, env, 'calendario');
    if (no) return no;
    if (id !== undefined) return json({ error: 'no encontrado' }, 404);
    return m === 'GET' ? json(await fotones(db)) : m === 'PUT' ? dar(await marcarFoton(db, b)) : json({ error: 'método no permitido' }, 405);
  }

  if (que === 'seleccion' || que === 'muestras') {
    const no = await deny(request, env, 'calendario');
    if (no) return no;
    if (id !== undefined) return json({ error: 'no encontrado' }, 404);
    if (que === 'seleccion') return m === 'GET' ? json(await seleccion(db)) : m === 'PUT' ? dar(await (b.dia === undefined ? elegirFotos : revisarDia)(db, b)) : json({ error: 'método no permitido' }, 405);
    if (m !== 'POST') return json({ error: 'método no permitido' }, 405);
    // Varias por petición: cada una cuenta para el límite diario de Cloudflare.
    if (!Array.isArray(b.u) || !b.u.length || b.u.length > 12) return json({ error: 'De 1 a 12 fotos.' }, 400);
    const l = await Promise.all(b.u.map(async (u) => { const r = await traerFoto(u, 640); return r.error ? new ArrayBuffer(0) : new Response(r.body).arrayBuffer().catch(() => new ArrayBuffer(0)); }));
    return new Response(new Blob(l), { headers: { 'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'x-tallas': l.map((x) => x.byteLength).join(',') } });
  }

  if (que === 'galeria') {
    const no = await deny(request, env, 'calendario');
    if (no) return no;
    if (id !== undefined) return json({ error: 'no encontrado' }, 404);
    await ensureCalFotos(db);
    return m === 'GET' ? json(await galeria(db)) : m === 'PUT' ? dar(await guardarGaleria(db, b.u)) : json({ error: 'método no permitido' }, 405);
  }

  if (que === 'opciones') {
    const no = await deny(request, env, 'calendario');
    if (no) return no;
    await ensureCalFotos(db);
    if (id === undefined) return m === 'GET' ? json({ opciones: await opciones(db, ANYO) }) : json({ error: 'método no permitido' }, 405);
    if (!esOpcion(id) || !/^(\d|1[0-2])$/.test(extra || '') || params.path.length > 3) return json({ error: 'no encontrado' }, 404);
    return m === 'PUT' ? dar(await ofrecer(db, ANYO, id, Number(extra), b.ofrecer === true)) : m === 'DELETE' ? dar(await borrarOpcion(db, ANYO, id, Number(extra))) : json({ error: 'método no permitido' }, 405);
  }

  if (que === 'versiones') {
    const no = await deny(request, env, 'calendario');
    if (no) return no;
    if (extra !== undefined || (id !== undefined && m !== 'DELETE')) return json({ error: 'no encontrado' }, 404);
    await ensureCalFotos(db);
    if (m === 'GET') return json({ versiones: await versiones(db) });
    if (m === 'POST') return dar(await crearVersion(db, b));
    if (m === 'PUT') return dar(await nombrarVersion(db, b.clave, b.nombre));
    if (m === 'DELETE') return dar(await borrarVersion(db, id || ''));
    return json({ error: 'método no permitido' }, 405);
  }

  if (que === 'acabado') {
    const no = await deny(request, env, 'calendario');
    if (no) return no;
    await ensureCalFotos(db);
    if (m === 'GET' && id === undefined) return json(Object.fromEntries((await versiones(db)).map((v) => [v.clave, v.acabado])));
    if (!esClave(id) || extra !== undefined) return json({ error: 'no encontrado' }, 404);
    return m === 'PUT' ? dar(await acabar(db, id, b)) : m === 'DELETE' ? dar(await reabrir(db, id)) : json({ error: 'método no permitido' }, 405);
  }

  const who = await whoami(request, env);
  if (!who?.id) return json({ error: 'Entra en tu cuenta.', code: 'entrar' }, 401);
  if (!await isMember(db, who.id) && !await allowed(request, env, 'calendario')) return json({ error: 'Esta página es para socios de Packrafting.cat.', code: 'socio' }, 403);
  await ensureCalFotos(db);
  const hoy = today(), n = /^\d{1,9}$/.test(id || '') ? Number(id) : null;
  if (extra !== undefined) return json({ error: 'no encontrado' }, 404);
  if (m === 'GET' && !que) return json({ ...await vistaSocio(db, who.id), cierre: { votos: hoy <= CIERRE, pedidos: true } });
  if (m === 'DELETE' && que === 'propias' && n) {
    const r = await retirar(db, who.id, n);
    if (r.src) await dejarDeCompartir(db, env, accountId(who.id), r.src).catch((e) => console.error('fotos:', e.message));
    return dar(r.error ? r : { ok: true });
  }
  if (que === 'foto' && m === 'GET' && !id) {
    const q = new URL(request.url).searchParams, r = await traerFoto(q.get('u'), q.get('w'));
    return r.error ? json({ error: r.error }, r.status) : new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=3600' } });
  }
  if (que === 'mio' && !id) {
    if (m === 'GET') return json({ acabados: await acabadosEnteros(db), opciones: await ofrecidas(db), mio: await leerPropio(db, who.id) });
    if (m === 'DELETE') return dar(await borrarPropio(db, who.id));
    if (m === 'PUT') { const { mio: x, error } = leerMio(b); return error ? json({ error }, 400) : dar(await guardarPropio(db, who.id, x, Number.isInteger(b.v) && b.v > 0 ? b.v : 0)); }
  }
  if (m === 'PUT' && que === 'pedido' && !id) {
    const { pedido, error } = leerPedido(b);
    return error ? json({ error }, 400) : dar(await guardarPedido(db, who.id, pedido));
  }
  const mio = (m === 'PUT' && n && ['voto', 'pie'].includes(que)) || (m === 'POST' && que === 'propias' && !id);
  if (!mio) return json({ error: 'no encontrado' }, 404);
  if (hoy > CIERRE) return json({ error: 'El plazo para participar ya ha terminado. ¡Gracias!' }, 409);
  if (que === 'voto') return dar(await votar(db, who.id, n, !!b.si));
  if (que === 'pie') return dar(await proponerPie(db, who.id, n, b.pie));
  if (b.permiso !== true) return json({ error: 'Confirma que tienes permiso para usar las fotos.' }, 400);
  if (!texto(b.autor, 60)) return json({ error: 'Di de quién son las fotos.' }, 400);
  // subidas: ids de las que acaba de subir a la guía · fotos: elegidas de un álbum de Google Fotos.
  if (b.subidas) { await ensureFotos(db); const m1 = Number.isInteger(b.mes) ? { mes: b.mes } : {}; b.fotos = (await paraCalendario(db, accountId(who.id), b.subidas)).map((f) => ({ ...f, ...m1 })); b.album = ''; }
  return dar(await anadirFotos(db, b.fotos, { tipo: b.tipo, album: b.album, autor: b.autor, uid: who.id }));
}
