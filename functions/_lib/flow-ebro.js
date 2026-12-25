// Histórico diario guardado en la guía: ficheros estáticos por estación. SAIH Ebro (scripts/saih-ebro-historico.mjs) y
// Júcar, Cantábrico y Tajo (Anuario de Aforos, scripts/anuario-aforos-historico.mjs; Cantábrico, además, scripts/sai-cantabrico-historico.mjs).
/** 20261223 → milisegundos UTC de las 00:00 de ese día. */
export const ebroTime = (d) => Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100);

const ID = { 'augas-galicia': /^\d{5,6}$/, 'saih-ebro': /^[A-Z]\d{3}$/, 'saih-jucar': /^\d{3,6}$/, 'saih-cantabrico': /^\d{4}$/, 'saih-tajo': /^(?:AR\d{2}|\d{5})$/ };
/** Días de una estación: [[AAAAMMDD, q, qmin, qmax, h, hmin, hmax], …]; [] si no hay fichero. */
export async function savedDays(env, src, id) {
  if (!Object.hasOwn(ID, src) || !ID[src].test(id)) return [];
  const r = await env.ASSETS.fetch(new URL(`https://assets.local/data/caudal-historico/${src}/${id}.json`));
  // Pages contesta con la portada (HTML) si el fichero no existe.
  if (!r.ok || !/json/.test(r.headers.get('content-type') || '')) return [];
  const j = await r.json();
  return Array.isArray(j.days) ? j.days : [];
}
export const ebroDays = (env, id) => savedDays(env, 'saih-ebro', id);
