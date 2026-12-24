// Histórico diario del SAIH Ebro: ficheros estáticos por estación (scripts/saih-ebro-historico.mjs).
/** 20261223 → milisegundos UTC de las 00:00 de ese día. */
export const ebroTime = (d) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100);

/** Días de una estación: [[AAAAMMDD, q, qmin, qmax, h, hmin, hmax], …]; [] si no hay fichero. */
export async function ebroDays(env, id) {
  if (!/^[A-Z]\d{3}$/.test(id)) return [];
  const r = await env.ASSETS.fetch(new URL(`https://assets.local/data/caudal-historico/saih-ebro/${id}.json`));
  // Pages contesta con la portada (HTML) si el fichero no existe.
  if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) return [];
  const j = await r.json();
  return Array.isArray(j.days) ? j.days : [];
}
