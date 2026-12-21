// Páginas por país y región (backlog 56): /paises/<país>/ y /paises/<país>/<región>/.
// Lo usan el generador (scripts/section-pages.mjs) y el navegador (mapa y /guia/), así que las
// rutas salen siempre iguales.
const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

/** Ruta de la página de un país o de una región de ese país. Sin país, vacía. */
export function placePath(country, region) {
  const c = slug(country);
  if (!c) return '';
  const r = slug(region);
  return r ? `/paises/${c}/${r}/` : `/paises/${c}/`;
}

/** Enlace al mapa completo filtrado por país y región (lo de siempre). */
export function placeMapHref(country, region) {
  const p = new URLSearchParams();
  if (country) p.set('pais', country);
  if (region) p.set('region', region);
  return `/?${p}`;
}
