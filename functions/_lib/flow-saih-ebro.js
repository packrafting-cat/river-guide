/**
 * SAIH Ebro: su servidor no contesta a Cloudflare, así que las lecturas salen del Observatorio GOTA del Ministerio (flow-gota.js).
 * RiverMap (flow-rivermap.js, 11 estaciones) queda de reserva: solo se consulta si GOTA falla o no trae caudal y nivel recientes.
 */
import { gotaFetch, gotaStation } from './flow-gota.js';
import { ebroFetch, ebroReady } from './flow-rivermap.js';
import { merge } from './flow-store.js';

const SRC = 'saih-ebro', RECENT = 3 * 36e5;
const gota = gotaFetch(SRC);

/** ¿Puede leerla nuestro servidor por alguna de las dos vías? */
export const saihEbroReady = (id, env) => !!gotaStation(SRC, id) || ebroReady(id, env);

export async function saihEbroFetch(id, since, env) {
  let points = [], error = null;
  try { ({ points } = await gota(id, since)); } catch (e) { error = e; }
  const recent = (k) => points.some((p) => p[k] != null && p.t > Date.now() - RECENT);
  if (ebroReady(id, env) && !(recent('q') && recent('h'))) {
    try {
      // A una misma hora manda GOTA; RiverMap rellena lo que falta.
      points = merge((await ebroFetch(id, since, env)).points, points);
      error = null;
    } catch (e) {
      if (error) error = new Error(`${error.message} · ${e.message}`);
    }
  }
  if (error) throw error;
  return { points };
}
