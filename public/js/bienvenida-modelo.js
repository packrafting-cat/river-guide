// Bienvenida: cuándo sale la invitación y qué ríos se enseñan de ejemplo. Sin DOM: lo usan la web y las pruebas.

/** Solo en el mapa y sin nada en la dirección: quien llega a un tramo o a una búsqueda concreta no se interrumpe. */
export const isPlainMap = (u) => /^(\/(en|ca|fr|it|pl))?\/$/.test(u.pathname) && !u.search && !u.hash;
/** ?bienvenida=1 abre las fichas directamente: sirve para compartir el enlace. */
export const asksWelcome = (u) => u.searchParams.get('bienvenida') === '1';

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
/** Tramos con lectura reciente de su propio medidor. */
export const liveCount = (levels) => Object.values(levels || {}).filter((v) => !['stale', 'reference', 'none'].includes(v.l)).length;
/** Ficha guardada por la que seguir (0…total-1), o null si no hay ninguna o no vale. */
export const resumeStep = (saved, total) => (/^\d$/.test(saved ?? '') && Number(saved) < total ? Number(saved) : null);
