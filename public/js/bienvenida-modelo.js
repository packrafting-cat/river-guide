// Bienvenida: cuándo sale la guía de inicio y qué ríos se enseñan de ejemplo. Sin DOM: lo usan la web y las pruebas.

/**
 * Sale sola en el mapa y en la portada. Quien llega a un tramo, un país o una búsqueda concreta no se interrumpe. Las capas,
 * la fuente y los demás filtros sí se admiten: el mapa los escribe en su dirección y el navegador la recuerda así.
 */
const CONCRETE = ['t', 'exp', 'q', 'pais', 'region', 'cuenca', 'leido'];
export const isEntry = (u) => /^(\/(en|ca|fr|it|pl))?\/(guia\/)?$/.test(u.pathname) && !u.hash && !CONCRETE.some((k) => u.searchParams.has(k));
/** ?bienvenida=1 abre las fichas directamente: sirve para compartir el enlace. */
export const asksWelcome = (u) => u.searchParams.get('bienvenida') === '1';
export const asksTour = (u) => u.searchParams.get('tour') === '1';

/**
 * Hasta tres ríos en su nivel ideal ahora, para la segunda ficha. Solo tramos revisados y hasta clase III: es lo primero
 * que ve alguien de quien no sabemos el nivel. Primero los de España y los más fáciles, y cada río una vez.
 */
export function examples(index, levels, max = 3) {
  const rivers = new Set();
  return index.filter((s) => s.ok && s.t === 'river' && s.g1 && s.g1 <= 3 && levels?.[s.id]?.l === 'good')
    .sort((a, b) => (b.c === 'España') - (a.c === 'España') || a.g1 - b.g1 || a.r.localeCompare(b.r, 'es'))
    .filter((s) => !rivers.has(s.r) && rivers.add(s.r)).slice(0, max);
}
/**
 * La guía de inicio sale sola en un dispositivo nuevo. Si se deja a medias sin cerrarla (se recarga o se va), vuelve a salir otro día, tres como mucho.
 * saved: lo guardado en «rg-bienvenida» («1» = ya está; «1:2026-12-24» = ha salido una vez, ese día). Devuelve lo que hay
 * que guardar al enseñarla, o null si no toca. Quien ya la vio antes de este cambio tiene «1» y no la vuelve a ver.
 */
export function inviteAgain(saved, today) {
  if (!saved) return `1:${today}`;
  const m = /^([1-3]):(.+)$/.exec(saved);
  return m && Number(m[1]) < 3 && m[2] !== today ? `${Number(m[1]) + 1}:${today}` : null;
}
/** Capas puestas ahora, sin RiverMap, que va aparte: manda la dirección del mapa, luego lo último que se vio y luego los ajustes. */
export function currentLayers(url, saved, settings) {
  const v = url ?? (saved || settings.join(','));
  return v === 'ninguna' ? [] : v.split(',').filter((l) => l && l !== 'rivermap');
}
/**
 * Quien llega nuevo al mapa ve las capas de entrada aunque la dirección traiga otras: el navegador completa la última que
 * recuerda (también en incógnito), y esa no la ha elegido esta persona. saved: «rg-capa»; seen: «rg-bienvenida».
 */
export const ignoreUrlLayers = (u, saved, seen) => isEntry(u) && saved === null && seen !== '1';
/** Pone o quita una capa y respeta las demás, también las que no salen en la ficha. null si no quedaría ningún río a la vista. */
export function toggleLayer(layers, id, on) {
  const next = layers.filter((l) => l !== id).concat(on ? [id] : []);
  return ['puntos', 'trazados', 'caudales'].some((l) => next.includes(l)) ? next : null;
}
/** Alias que se propone a partir del email: lo que va antes de la @, sin la etiqueta «+algo». */
export const aliasOf = (email) => email.split('@')[0].split('+')[0] || undefined;
/** Tramos con lectura reciente de su propio medidor. */
export const liveCount = (levels) => Object.values(levels || {}).filter((v) => !['stale', 'reference', 'none'].includes(v.l)).length;
/** Por dónde seguir en la guía de inicio: { n }, o null si no hay nada guardado o no vale. */
export function resumeStep(saved) {
  const m = /^guia:(\d)$/.exec(saved ?? '');
  return m ? { n: Number(m[1]) } : null;
}
