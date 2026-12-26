/**
 * Calendario en papel (/admin/calendario/). Todo necesita la zona «calendario» (_lib/auth.js).
 *
 * <tipo> es la clave de una versión: paisajes, packrafters, paisajes~2… o de una opción de mes: paisajes_2…
 *   GET /api/laminas/<año>/<tipo>        → { paginas: { <mes>: { forma, fotos, pie, permiso, v } } } (mes 0: portada)
 *   PUT /api/laminas/<año>/<tipo>/<mes>  → { pagina, v }: guarda una lámina. { v }, o 409 si otra persona la ha cambiado
 *   GET /api/laminas/foto?u=&w=          → la foto de Google Fotos en JPEG, para montar el PDF
 */
import { deny } from '../../_lib/auth.js';
import { guardarLamina, leerLaminas, traerFoto } from '../../_lib/laminas.js';
import { existeVersion } from '../../_lib/cal-fotos.js';
import { esClave, esOpcion } from '../../../public/js/calendario-fotos-modelo.js';
import { ANYOS, leerPagina } from '../../../public/admin/calendario/paginas.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function onRequest({ request, env, params }) {
  if (!env.DB) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  const no = await deny(request, env, 'calendario');
  if (no) return no;
  const [a, tipo, m, extra] = params.path || [], metodo = request.method;
  if (a === 'foto' && !tipo && metodo === 'GET') {
    const q = new URL(request.url).searchParams, r = await traerFoto(q.get('u'), q.get('w'));
    return r.error ? json({ error: r.error }, r.status) : new Response(r.body, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=3600' } });
  }
  const anyo = Number(a);
  if (!ANYOS.includes(anyo) || !(esClave(tipo) || esOpcion(tipo)) || extra !== undefined) return json({ error: 'no encontrado' }, 404);
  if (!esOpcion(tipo) && !await existeVersion(env.DB, tipo)) return json({ error: 'Esta versión ya no existe.' }, 404);
  if (metodo === 'GET' && m === undefined) return json({ paginas: await leerLaminas(env.DB, anyo, tipo) });
  if (metodo !== 'PUT') return json({ error: 'método no permitido' }, 405);
  if (!/^(\d|1[0-2])$/.test(m || '')) return json({ error: 'no encontrado' }, 404);
  const text = await request.text();
  if (text.length > 20_000) return json({ error: 'demasiado grande' }, 413);
  let b;
  try { b = JSON.parse(text); } catch { return json({ error: 'JSON no válido' }, 400); }
  const { pagina, error } = leerPagina(b?.pagina);
  if (error) return json({ error }, 400);
  const r = await guardarLamina(env.DB, anyo, tipo, Number(m), pagina, Number.isInteger(b.v) && b.v > 0 ? b.v : 0);
  return r.choque ? json({ error: 'Otra persona ha cambiado esta lámina mientras tanto.' }, 409) : json(r);
}
