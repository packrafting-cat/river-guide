// TEMPORAL, solo para la vista previa de la rama: ¿llega Cloudflare al Observatorio GOTA? Se borra antes de publicar.
import { GOTA, gotaFetch } from '../_lib/flow-gota.js';
export async function onRequestGet() {
  const out = {}, f = gotaFetch('saih-jucar');
  for (const id of Object.keys(GOTA['saih-jucar'])) {
    const t0 = Date.now();
    try { const { points } = await f(id, Date.now() - 3 * 36e5); out[id] = { n: points.length, last: points.at(-1), ms: Date.now() - t0 }; }
    catch (e) { out[id] = { error: e.message, ms: Date.now() - t0 }; }
  }
  return Response.json(out, { headers: { 'cache-control': 'no-store' } });
}
