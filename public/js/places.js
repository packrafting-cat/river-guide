// Páginas por país y región (backlog 56): /paises/<país>/ y /paises/<país>/<región>/.
// Lo usan el generador (scripts/section-pages.mjs) y el navegador (mapa y /guia/), así que las
// rutas salen siempre iguales.
import { zonesOf, countriesOfZone, inZone, zoneHasPage } from './zonas.js';
const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

/** Ruta de la página de un país o de una región de ese país. Sin país, vacía. */
export function placePath(country, region) {
  const c = slug(country);
  if (!c) return '';
  const r = slug(region);
  return r ? `/paises/${c}/${r}/` : `/paises/${c}/`;
}

/** Enlace al mapa completo con solo los tramos importados de un país: de RiverMap o, con 'wwguide', de whitewater.guide. */
export const importedMapHref = (country, source = 'rivermap', region = '') => `/?${new URLSearchParams({ ...(country ? { pais: country } : {}), ...(region ? { region } : {}), fuente: source })}`;

/** Enlace al mapa completo filtrado por país y región (lo de siempre). */
export function placeMapHref(country, region) {
  const p = new URLSearchParams();
  if (country) p.set('pais', country);
  if (region) p.set('region', region);
  return `/?${p}`;
}

// ---- Países en los que cuenta un tramo (88). `cs` / `countries` los deduce scripts/countries.mjs.
const PARENT = { catalunya: 'España', escocia: 'Reino Unido' };
const isBorder = (c) => /[-–\/]/.test(c || '');
const same = (a, b) => slug(a).replace(/^cataluna$/, 'catalunya') === slug(b).replace(/^cataluna$/, 'catalunya');

/** Países donde sale un tramo, primero el que contiene al otro: España y Catalunya. «Suiza-Francia» → Suiza y Francia. */
export function countryList(country, countries) {
  const all = countries?.length ? countries : country ? [country] : [];
  const parts = all.length > 1 ? all.filter((c) => !isBorder(c)) : all;
  return [...parts].sort((a, b) => (PARENT[slug(a)] ? 1 : 0) - (PARENT[slug(b)] ? 1 : 0));
}
/** Países que llevan la región del tramo. En un río frontera no se sabe de cuál es: se deja en el de la hoja. */
export function regionCountries(country, countries, region) {
  if (!region || !country) return [];
  return isBorder(country) ? [country] : countryList(country, countries).filter((c) => !PARENT[slug(c)] || !same(c, region));
}
/** Zonas de un tramo en cada uno de sus países: [[país, zona]]. Un tramo sale en todas, pero es siempre el mismo. */
export function placesOf(s) {
  const country = s.c ?? s.country, countries = s.cs ?? s.countries, all = [...new Set([country, ...(countries || [])].filter(Boolean))];
  return zonesOf(s).flatMap((z) => (countriesOfZone(z, all) || regionCountries(country, countries, z)).map((c) => [c, z]));
}
/** Página del lugar con el que se filtra el mapa: { name, href } o null. `list`: tramos del índice.
 *  La región solo tiene página en los países a los que pertenece; si el elegido no es uno de ellos, vale la del país. */
export function filterPlace(list, country, region) {
  const here = list.filter((s) => !country || countryListAll(s).includes(country));
  const own = region ? here.filter((x) => !x.f && inZone(x, region)) : []; // f: importado, sin página de zona
  const owners = new Map();
  for (const s of own) for (const [c, z] of placesOf(s)) if (z === region) owners.set(c, [...(owners.get(c) || []), s]);
  const owner = [...owners].find(([c, l]) => (!country || c === country) && zoneHasPage(region, l))?.[0];
  if (owner) return { name: region, href: placePath(owner, region) };
  return country && here.length ? { name: country, href: placePath(country) } : null;
}
const countryListAll = (s) => [s.c, ...(s.cs || [])];
/** ¿La región es en realidad uno de sus países? («Cataluña» en un tramo de Catalunya): no hace falta repetirla. */
export const regionIsCountry = (region, list) => list.some((c) => PARENT[slug(c)] && same(c, region));
/** Catalunya y Escocia: sus páginas de región repiten las de España y Reino Unido. */
export const isInnerCountry = (c) => !!PARENT[slug(c)];
/** País con el que se agrupa un río: el mismo río no se parte en España y Catalunya. */
export const mainCountry = (country, countries) => (PARENT[slug(country)] && countryList(country, countries)[0]) || country || '';

/** Nombre de río → su página, /rios/<slug>/. Un nombre es un río, como en el índice: así se cuentan en toda la guía. */
export const riverSlugOf = (name) => slug(name) || 'rio';
export const countRivers = (names) => new Set(names.filter(Boolean).map(riverSlugOf)).size;
/** Tramos importados de RiverMap por país: Map(país → { n, rivers }), de más a menos tramos. Acepta el índice y las fichas. */
export function importedByCountry(list) {
  return importedBy(list, (s) => countryList(s.c ?? s.country, s.cs ?? s.countries));
}
/** Lo mismo por zona: la clave es la dirección de su página. */
export const importedByZone = (list) => importedBy(list, (s) => placesOf(s).map(([c, z]) => placePath(c, z)));
function importedBy(list, keys) {
  const m = new Map();
  for (const s of list) for (const c of keys(s)) {
    if (!m.has(c)) m.set(c, { n: 0, names: [] });
    const x = m.get(c);
    x.n++; x.names.push(s.r ?? s.river);
  }
  return new Map([...m].map(([c, x]) => [c, { n: x.n, rivers: countRivers(x.names) }]).sort((a, b) => b[1].n - a[1].n));
}
