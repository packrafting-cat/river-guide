/**
 * Participar en el calendario (/calendario-2027/). Solo socios y equipo.
 *   GET    /api/calfotos                → { fotos, pedido, pago, cierre }
 *   PUT    /api/calfotos/voto/<id>      { si }
 *   PUT    /api/calfotos/pie/<id>       { pie } vacío lo quita
 *   POST   /api/calfotos/propias        { fotos: [{ src, w, h, t, mes }], tipo, album, autor, permiso: true }
 *   DELETE /api/calfotos/propias/<id>   la retira quien la propuso, también con el plazo cerrado
 *   PUT    /api/calfotos/pedido         { entrega, paisajes, packrafters, encuentro }
 * Equipo (zona «calendario»):
 *   GET    /api/calfotos/equipo         → { fotos con votos y quién las propuso, pies }
 *   POST   /api/calfotos/equipo         { fotos, tipo, album, autor, estado } estado «si»: ya aceptadas; si no, por revisar
 *   PUT    /api/calfotos/equipo         { ids, estado?, mes?, tipo?, autor?, pie?, antes? }
 * Pedidos y forma de pago (zona «compras»):
 *   GET    /api/calfotos/pedidos · PUT { uid, entregado } · PUT { pago }
 */
import { allowed, deny, whoami } from '../../_lib/auth.js';
import { anadirFotos, cambiarFotos, ensureCalFotos, entregar, guardarPago, guardarPedido, pedidos, proponerPie, retirar, vistaEquipo, vistaSocio, votar } from '../../_lib/cal-fotos.js';
import { today } from '../../_lib/mensajes.js';
import { isMember } from '../../_lib/references.js';
import { CIERRE, PEDIDOS, leerPedido, texto } from '../../../public/js/calendario-fotos-modelo.js';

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
  if (que === 'equipo' || que === 'pedidos') {
    const no = await deny(request, env, que === 'equipo' ? 'calendario' : 'compras');
    if (no) return no;
    if (id !== undefined) return json({ error: 'no encontrado' }, 404);
    await ensureCalFotos(db);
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

  const who = await whoami(request, env);
  if (!who?.id) return json({ error: 'Entra en tu cuenta.', code: 'entrar' }, 401);
  if (!await isMember(db, who.id) && !await allowed(request, env, 'calendario')) return json({ error: 'Esta página es para socios de Packrafting.cat.', code: 'socio' }, 403);
  await ensureCalFotos(db);
  const hoy = today(), n = /^\d{1,9}$/.test(id || '') ? Number(id) : null;
  if (extra !== undefined) return json({ error: 'no encontrado' }, 404);
  if (m === 'GET' && !que) return json({ ...await vistaSocio(db, who.id), cierre: { votos: hoy <= CIERRE, pedidos: hoy <= PEDIDOS } });
  if (m === 'DELETE' && que === 'propias' && n) return dar(await retirar(db, who.id, n));
  if (m === 'PUT' && que === 'pedido' && !id) {
    if (hoy > PEDIDOS) return json({ error: 'El pedido conjunto ya está cerrado. Escríbenos y miramos si queda alguno.' }, 409);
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
  return dar(await anadirFotos(db, b.fotos, { tipo: b.tipo, album: b.album, autor: b.autor, uid: who.id }));
}
