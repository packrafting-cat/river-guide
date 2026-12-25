/**
 * SAIH Ebro a través de la API de RiverMap (clave concedida el 24/12/2026). El servidor del SAIH no contesta a Cloudflare;
 * RiverMap sí lo lee y nos deja usar sus lecturas. Documentación: https://api.rivermap.org/
 *
 * Los datos son del SAIH Ebro: se cita al SAIH, no a RiverMap (lo piden ellos).
 * Ritmo acordado: unas 20 estaciones, una o dos veces por hora. Por eso cada estación se lee como mucho cada 30 min.
 *
 * La clave (RIVERMAP_API_KEY, secreto de Cloudflare Pages) va en una cabecera, nunca en la dirección. Ningún error lleva
 * el mensaje original ni la respuesta: los errores se guardan en D1 y salen en /api/flow/status.
 */
const API = 'https://api.rivermap.org/v2/stations';
const HOUR = 36e5, WINDOW = 6 * HOUR; // la API da 6 horas como mucho por consulta
export const EBRO_TTL = 30 * 60e3;

/** Estación del SAIH → UUID en RiverMap. Los mismos que scripts/rivermap-stations.json (lo comprueba la prueba). */
export const EBRO_UUID = {
  A017: '2edb807b-23fb-4f2d-be52-16268c7c9abe', // Cinca en Fraga
  A040: '6971bf95-9d38-42a3-8008-f244aca96d26', // Ara en Boltaña
  A047: 'a7432404-72ac-4903-bb14-64008a10bd72', // Isábena en Capella
  A059: 'e4e28ac5-f076-4fbd-8920-f27a3a490764', // Gállego en Santa Eulalia
  A061: 'b86579ce-f2e7-4509-a899-964b4600043a', // Aragón Subordán en Javierregay
  A062: 'e6f53b75-11df-4645-918d-34b2925c9a0e', // Veral en Biniés
  A064: '29403a7b-f21b-440e-9508-0bc89b514e4c', // Salazar en Aspurz
  A070: '24055238-23ce-415e-b498-d72215606a74', // Urederra en Eraul
  A102: '5fd6831b-d1c1-4cf1-bb8d-23aab046a3d1', // Noguera Pallaresa en Collegats
  A172: 'eb5c3c93-a76c-4720-bff3-da41da4c946b', // Cinca en Lafortunada
  A258: '51b126dd-bd83-4161-ac35-893292e01fb2', // Ésera en Campo
};
export const hasEbro = (id) => Object.hasOwn(EBRO_UUID, id);
const keyOf = (env) => String(env?.RIVERMAP_API_KEY || '').trim();
/** ¿Puede leerla nuestro servidor? Sin clave o sin UUID, la ficha sigue como antes (navegador e histórico). */
export const ebroReady = (id, env) => hasEbro(id) && !!keyOf(env);

/** milisegundos → «AAAAMMDDHHmm» en UTC. */
export const stamp = (t) => new Date(t).toISOString().slice(0, 16).replace(/\D/g, '');

/** { cm: [{ ts, v }], m3s: [{ ts, v }] } → [{ t, q, h }], con el nivel en metros. */
export function toPoints(readings) {
  const m = new Map();
  const add = (list, on, k) => {
    for (const { ts, v } of Array.isArray(list) ? list : []) {
      if (!Number.isFinite(ts) || typeof v !== 'number' || !Number.isFinite(v) || (on === 'q' && v < 0)) continue;
      const t = ts * 1000, p = m.get(t) || { t, q: null, h: null };
      p[on] = Math.round(v * k * 1000) / 1000;
      m.set(t, p);
    }
  };
  add(readings?.m3s, 'q', 1);
  add(readings?.cm, 'h', 0.01);
  return [...m.values()].sort((a, b) => a.t - b.t);
}

async function ask(path, key) {
  let r;
  try {
    r = await fetch(`${API}${path}`, {
      headers: { accept: 'application/json', 'x-key': key, 'user-agent': 'TheRiverGuide/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat; info@packrafting.cat)' },
      redirect: 'manual', signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'RiverMap no responde (20 s)' : 'RiverMap: no se ha podido conectar');
  }
  if (r.status === 401 || r.status === 403) throw new Error(`RiverMap: clave no aceptada (HTTP ${r.status})`);
  if (r.status === 429) throw new Error('RiverMap: demasiadas consultas seguidas (HTTP 429)');
  if (!r.ok) throw new Error(`RiverMap: HTTP ${r.status}`);
  let j = null;
  try { j = await r.json(); } catch { /* sin detalle: el mensaje original puede traer parte de la respuesta */ }
  if (!j || typeof j !== 'object') throw new Error('RiverMap: respuesta no válida');
  return j;
}
async function read(uuid, key, from, to) {
  const { readings } = await ask(`/${uuid}/readings?from=${stamp(from)}&to=${stamp(to)}`, key);
  if (!readings || typeof readings !== 'object') throw new Error('RiverMap: respuesta no válida');
  return toPoints(readings);
}
const needKey = (env) => { const key = keyOf(env); if (!key) throw new Error('Falta la clave de RiverMap (RIVERMAP_API_KEY)'); return key; };
/** Estaciones activas, con sus fuentes. */
export const readList = (env) => ask('', needKey(env));
/** Última lectura de cada estación de `mine` en los últimos `mins` minutos, en una sola consulta: Map(uuid → { q, tq, h, th }). */
export async function readAll(env, mins, mine) {
  const { readings } = await ask(`/readings?from=${mins}`, needKey(env));
  if (!readings || typeof readings !== 'object') throw new Error('RiverMap: respuesta no válida');
  const out = new Map(), top = Date.now() + HOUR;
  for (const [k, x] of Object.entries(readings)) {
    const id = k.toLowerCase();
    if (!Object.hasOwn(mine, id)) continue;
    const p = { q: null, tq: null, h: null, th: null };
    for (const y of toPoints({ m3s: x?.m3s?.slice?.(-3), cm: x?.cm?.slice?.(-3) })) {
      if (y.t > top) continue;
      if (y.q != null) { p.q = y.q; p.tq = y.t; }
      if (y.h != null) { p.h = y.h; p.th = y.t; }
    }
    if (p.tq || p.th) out.set(id, p);
  }
  return out;
}

/** Lecturas desde `since`, con 12 h como mucho (dos consultas): cubre los huecos del recolector sin agotar el límite de la API. */
export async function ebroFetch(id, since, env) {
  if (!hasEbro(id)) throw new Error(`RiverMap: la estación ${id} no está emparejada`);
  return uuidFetch(EBRO_UUID[id], since, env);
}
/** Lo mismo con el UUID de la estación en RiverMap. `max`: horas que se recuperan como mucho; cada 6 h son una consulta. */
export async function uuidFetch(uuid, since, env, max = 12) {
  const key = needKey(env), now = Date.now(), from = Math.max(since || 0, now - max * HOUR);
  const points = await read(uuid, key, Math.max(from, now - WINDOW), now), old = [];
  for (let to = now - WINDOW; to > from; to -= WINDOW) old.unshift([Math.max(from, to - WINDOW), to]);
  // Si falla una parte antigua, lo demás vale igual.
  const parts = await Promise.all(old.map(([a, b]) => read(uuid, key, a, b).catch(() => [])));
  return { points: [...parts.flat(), ...points] };
}
