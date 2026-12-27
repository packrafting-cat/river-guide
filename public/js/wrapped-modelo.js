// Wrapped: el resumen del año de cada compañero (/wrapped/). Solo cuentas, sin DOM: lo prueba scripts/wrapped.test.mjs.
// Los datos no se editan aquí: salen de /data/calendar.json, igual que en /estadisticas/. Si algo falla, se corrige el descenso.
import { nOf, kmOf, isDay, countriesOf } from './cifras.js';
import { isInnerCountry, countryList } from './places.js';

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const sum = (list, f) => Math.round(list.reduce((a, e) => a + f(e), 0) * 100) / 100;
/** Descensos de la fila para esta persona: quien iba bajó al menos una vez. */
const times = (e) => Math.max(1, nOf(e));

/** País → código de su bandera (img/banderas/<código>.png). Catalunya y Escocia llevan la suya. */
export const FLAGS = { Albania: 'al', Alemania: 'de', Andorra: 'ad', Argentina: 'ar', Australia: 'au', Austria: 'at', Bélgica: 'be', Bolivia: 'bo', 'Bosnia y Herzegovina': 'ba', Brasil: 'br', Bulgaria: 'bg', Canadá: 'ca', Catalunya: 'es-ct', Chequia: 'cz', Chile: 'cl', Colombia: 'co', 'Costa Rica': 'cr', Croacia: 'hr', Dinamarca: 'dk', Ecuador: 'ec', Egipto: 'eg', Escocia: 'gb-sct', Eslovaquia: 'sk', Eslovenia: 'si', España: 'es', 'Estados Unidos': 'us', Finlandia: 'fi', Francia: 'fr', Gales: 'gb-wls', Georgia: 'ge', Grecia: 'gr', Hungría: 'hu', India: 'in', Indonesia: 'id', Irlanda: 'ie', Islandia: 'is', Italia: 'it', Kenia: 'ke', Kosovo: 'xk', Luxemburgo: 'lu', 'Macedonia del Norte': 'mk', Marruecos: 'ma', México: 'mx', Montenegro: 'me', Nepal: 'np', Noruega: 'no', 'Nueva Zelanda': 'nz', Omán: 'om', 'Países Bajos': 'nl', Perú: 'pe', Polonia: 'pl', Portugal: 'pt', 'Reino Unido': 'gb', Rumanía: 'ro', Serbia: 'rs', Sudáfrica: 'za', Suecia: 'se', Suiza: 'ch', Turquía: 'tr', Uganda: 'ug', Zambia: 'zm' };
const CONTINENTS = { África: ['Egipto', 'Kenia', 'Marruecos', 'Sudáfrica', 'Uganda', 'Zambia'], América: ['Argentina', 'Bolivia', 'Brasil', 'Canadá', 'Chile', 'Colombia', 'Costa Rica', 'Ecuador', 'Estados Unidos', 'México', 'Perú'], Asia: ['India', 'Indonesia', 'Nepal', 'Omán'], Oceanía: ['Australia', 'Nueva Zelanda'] };
export const continentOf = (c) => Object.keys(CONTINENTS).find((k) => CONTINENTS[k].includes(c)) || 'Europa';

/** Comunidad autónoma de una fila de España: en la hoja la región puede ser la provincia. */
const SPAIN = [['Andalucía', /andaluc|granada|jaen|malaga|cadiz|sevilla|cordoba|almeria|huelva/], ['Aragón', /aragon|huesca|zaragoza|teruel/], ['Asturias', /asturias/], ['Cantabria', /cantabria/], ['Castilla-La Mancha', /mancha|cuenca|guadalajara|toledo|albacete|ciudad real/], ['Castilla y León', /castilla y leon|^leon|burgos|avila|segovia|soria|zamora|salamanca|palencia|valladolid/], ['Comunitat Valenciana', /valencia|castellon|alicante|alacant/], ['Extremadura', /extremadura|caceres|badajoz/], ['Galicia', /galicia|lugo|ourense|orense|pontevedra|coruna/], ['La Rioja', /rioja/], ['Madrid', /madrid/], ['Murcia', /murcia/], ['Navarra', /navarra/], ['País Vasco', /pais vasco|euskadi|gipuzkoa|bizkaia|alava|araba/]];
const CATALAN = /catal|lleida|lerida|girona|gerona|tarragona|barcelona/;
export function communityOf(e) {
  const cs = countryList(e.c, countriesOf(e)), rg = plain(e.rg);
  if (cs.includes('Catalunya') || (cs.includes('España') && CATALAN.test(rg))) return 'Catalunya';
  return cs.includes('España') ? (SPAIN.find(([, re]) => re.test(rg)) || [''])[0] : '';
}
/** Países de una fila. España lleva todo lo suyo, también Catalunya, que además sale aparte; igual el Reino Unido y Escocia. En un río frontera, los dos países. */
export function placesOf(e) {
  const cs = countryList(e.c, countriesOf(e));
  return communityOf(e) === 'Catalunya' && !cs.includes('Catalunya') ? [...cs, 'Catalunya'] : cs;
}
/** Lo mismo con el nombre más cercano: Catalunya y no España. */
const nearest = (e) => { const cs = placesOf(e), inner = cs.filter(isInnerCountry); return inner.length ? inner : cs; };

/** Filas en las que ha remado. Quien lleva el registro va en todas las suyas, menos en las que aporta la comunidad. */
export const rowsOf = (cal, c) => cal.filter((e) => !e.v && ((c.owner && !e.cm) || (e.p || []).includes(c.id)));
export const yearsOf = (rows) => [...new Set(rows.map((e) => e.d.slice(0, 4)))].sort().reverse();
/** Año que se propone: el que acaba (desde octubre) o el que acaba de acabar; si no remó, el último con descensos. */
export function defaultYear(years, now = new Date()) {
  const y = String(now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1);
  return years.includes(y) ? y : years[0] || y;
}

function group(rows, keysOf) {
  const m = new Map();
  for (const e of rows) {
    const keys = keysOf(e), share = keys.filter((k) => !isInnerCountry(k)).length || 1; // en un río frontera, los km se reparten entre los dos países
    for (const k of keys) {
      if (!m.has(k)) m.set(k, { name: k, km: 0, n: 0, rows: [] });
      const g = m.get(k); g.km += kmOf(e) / share; g.n += times(e); g.rows.push(e);
    }
  }
  return [...m.values()].sort((a, b) => b.km - a.km || b.n - a.n || isInnerCountry(a.name) - isInnerCountry(b.name) || a.name.localeCompare(b.name, 'es'));
}
const totals = (rows) => ({ km: sum(rows, kmOf), n: sum(rows, times), days: new Set(rows.map((e) => e.d).filter(isDay)).size, rivers: new Set(rows.map((e) => plain(e.r))).size });
const month = (d) => Number(d.slice(5, 7)) - 1;

/** Aventuras: las expediciones en las que ha estado y, para completar, los ríos de más km. De enero a diciembre. */
function adventures(rows, expeditions, year, max = 5) {
  const used = new Set(), out = [];
  for (const x of expeditions.filter((x) => x.status === 'hecha' && x.start && x.end).sort((a, b) => a.start.localeCompare(b.start))) {
    const ids = new Set((x.sections || []).map((s) => s.id));
    const mine = rows.filter((e) => !used.has(e) && e.d >= x.start && e.d <= x.end && (ids.has(e.id) || countriesOf(e).some((c) => x.countries.includes(c))));
    if (!mine.length) continue;
    mine.forEach((e) => used.add(e));
    out.push({ id: x.id, trip: true, name: x.name.split(':')[0].replace(new RegExp(`\\s*\\b${year}\\b`), '').replace(/^Salida de club$/, x.name.split(':')[1]?.trim() || '').trim(), rows: mine, km: sum(mine, kmOf) });
  }
  out.sort((a, b) => b.km - a.km).splice(max);
  for (const g of group(rows.filter((e) => !used.has(e)), (e) => [e.r])) { if (out.length >= max) break; out.push({ id: `rio-${plain(g.name).replace(/[^a-z0-9]+/g, '-')}`, trip: false, name: g.name, rows: g.rows, km: g.km }); }
  return out.map((a) => {
    const ds = a.rows.map((e) => e.d).sort(), rivers = group(a.rows, (e) => [e.r]).map((g) => g.name);
    return { ...a, from: month(ds[0]), to: month(ds.at(-1)), first: ds[0], rivers: a.trip ? rivers : [], places: group(a.rows, nearest).map((g) => g.name), days: new Set(ds).size };
  }).sort((a, b) => a.first.localeCompare(b.first));
}

/** Personalidades. Ninguna premia la dificultad, el caudal ni la velocidad (como en los podios). La primera que cumple es la propuesta. */
export const PERSONAS = [
  { id: 'estreno', name: 'La primera temporada', text: 'Este ha sido el año de los estrenos: primeros ríos, primeras risas y muchas ganas de más.', when: (w) => w.debut },
  { id: 'explorador', name: 'Espíritu explorador', text: 'No te conformas con repetir tus ríos favoritos. Buscas nuevos cañones, nuevos países y nuevas aventuras.', when: (w) => w.places.length >= 5 },
  { id: 'todoelano', name: 'Alma de cuatro estaciones', text: 'Llueva, nieve o haga sol, siempre hay un buen motivo para ponerse el traje seco.', when: (w) => w.active >= 9 },
  { id: 'fiel', name: 'Corazón de río', text: 'Tienes un río y lo sabes. Lo conoces piedra a piedra y siempre encuentras una excusa para volver.', when: (w) => w.n >= 4 && w.top[0].n / w.n >= 0.35 },
  { id: 'coleccion', name: 'Coleccionista de ríos', text: 'Casi nunca bajas dos veces el mismo. Tu mapa está lleno de puntos y aún queda sitio.', when: (w) => w.rivers >= 5 && w.rivers / w.n >= 0.6 },
  { id: 'fondo', name: 'De largo recorrido', text: 'Lo tuyo son los días enteros en el agua: comer en la orilla y que el río no se acabe.', when: (w) => w.days >= 3 && w.km / w.days >= 14 },
  { id: 'grupo', name: 'Alma de grupo', text: 'Un río se disfruta más en compañía. Contigo siempre hay más barcos en el agua y alguien esperando en el remanso.', when: (w) => w.crew.length + w.others >= 8 },
  { id: 'esencia', name: 'Pura esencia de río', text: 'Pocos o muchos kilómetros, da igual. Cuando estás en el agua, no querrías estar en ningún otro sitio.', when: () => true },
];

/** Todo lo que cuentan las láminas de una persona en un año. null si no remó. */
export function wrapped(cal, person, people, expeditions, year) {
  const all = rowsOf(cal, person), rows = all.filter((e) => e.d.startsWith(`${year}-`)).sort((a, b) => a.d.localeCompare(b.d));
  if (!rows.length) return null;
  const t = totals(rows), months = Array(12).fill(0);
  for (const e of rows) months[month(e.d)] += kmOf(e);
  const places = group(rows, placesOf), byId = new Map(people.map((p) => [p.id, p])), owner = people.find((p) => p.owner), crew = new Map(), outside = [];
  for (const e of rows) {
    const p = new Set(e.p || []);
    if (owner && !e.cm && nOf(e)) p.add(owner.id);
    for (const id of p) if (id !== person.id && byId.has(id)) { if (!crew.has(id)) crew.set(id, new Set()); crew.get(id).add(e.d); }
    outside.push(e.po || 0);
  }
  const first = all.map((e) => e.d).sort()[0], ever = totals(all), roster = (k) => Number(person[k]) || 0;
  const perYear = yearsOf(all).reverse().map((y) => ({ y, km: sum(all.filter((e) => e.d.startsWith(y)), kmOf) }));
  const w = {
    person: { id: person.id, name: person.name, avatar: person.avatar || null, socio: !!(person.socio || person.role === 'socio') }, year, rows, ...t, months,
    active: new Set(rows.map((e) => month(e.d))).size, debut: first.startsWith(year), places,
    continents: new Set(places.map((p) => continentOf(p.name))).size,
    abroad: t.km ? 1 - (places.find((p) => p.name === 'España')?.km || 0) / t.km : 0,
    communities: group(rows, (e) => [communityOf(e)].filter(Boolean)).map((g) => g.name),
    adventures: adventures(rows, expeditions, year), top: group(rows, (e) => [e.r]),
    crew: [...crew].map(([id, d]) => ({ id, name: byId.get(id).name, days: d.size })).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, 'es')),
    others: Math.max(0, ...outside),
    // Lo de siempre no baja de lo que dice su ficha: allí cuentan también descensos sin día exacto.
    ever: { km: Math.max(ever.km, roster('km')), n: Math.max(ever.n, roster('descents')), days: Math.max(ever.days, roster('days')), rivers: Math.max(ever.rivers, roster('rivers')), places: group(all, placesOf).length, since: [first, person.first].filter(Boolean).sort()[0].slice(0, 4), years: perYear },
  };
  w.personas = PERSONAS.filter((p) => p.when(w)).map((p) => p.id);
  return w;
}

/** Láminas que se proponen. Las que no tienen qué contar no salen. */
export const SLIDES = [
  { id: 'portada', label: 'Portada', photos: () => 1 },
  { id: 'lugares', label: 'Países y regiones', photos: () => 0, when: (w) => w.n >= 2 },
  { id: 'meses', label: 'Mes a mes', photos: () => 0, when: (w) => w.active >= 2 },
  { id: 'aventuras', label: 'Aventuras', photos: (w) => w.adventures.length, when: (w) => w.adventures.length >= 2 },
  { id: 'rios', label: 'Tus ríos', photos: () => 1, when: (w) => w.top.length >= 3 },
  { id: 'equipo', label: 'Compañeros', photos: () => 0, when: (w) => w.crew.length >= 1 },
  { id: 'persona', label: 'Personalidad', photos: () => 1 },
  { id: 'siempre', label: 'Desde el principio', photos: () => 0, when: (w) => w.ever.years.length >= 2 },
];
export const slidesFor = (w) => SLIDES.filter((s) => !s.when || s.when(w));

const fmt = (n, d = 0) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('es-ES', { maximumFractionDigits: d });
/** Titular que se propone en cada lámina. Se puede cambiar; las cifras, no. */
export function titleOf(id, w) {
  return { portada: w.active >= 9 ? 'Este año no he parado de remar' : `Mi ${w.year} en el río`,
    lugares: w.abroad >= 0.15 ? 'Mi año más viajero' : 'Los ríos de casa', meses: w.active === 12 ? 'No existe la temporada baja' : 'Mi año, mes a mes',
    aventuras: `Mis aventuras de ${w.year}`, rios: `Mis ríos de ${w.year}`, equipo: 'Con quién he remado', persona: 'Mi personalidad fluvial', siempre: 'Y lo que llevamos' }[id];
}
export const shareText = (w, url) => `Mi ${w.year} en el río: ${fmt(w.km)} km, ${fmt(w.n)} ${w.n === 1 ? 'descenso' : 'descensos'} y ${fmt(w.rivers)} ${w.rivers === 1 ? 'río' : 'ríos'} con Packrafting.cat 🛶 ¿Y el tuyo? ${url}`;

/** Fotos propias que se proponen: las de los descensos de este año. Solo de los álbumes de la guía, nunca de otras webs. */
export const isOwnPhoto = (u) => /^https:\/\/lh3\.googleusercontent\.com\/pw\/[\w-]+$/.test(bare(u));
export const bare = (u) => String(u || '').replace(/=[^/=]*$/, '');
export function photosFor(rows) {
  const m = new Map();
  for (const e of [...rows].sort((a, b) => kmOf(b) - kmOf(a))) if (isOwnPhoto(e.im) && !m.has(bare(e.im))) m.set(bare(e.im), e);
  return [...m].map(([src, e]) => ({ src, d: e.d, r: e.r }));
}

/** Lo guardado en el navegador: solo diseño, textos y fotos. Lo que no se entienda se descarta. */
export function cleanDesign(x) {
  const o = x && typeof x === 'object' ? x : {}, map = (v, ok) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([k, y]) => /^[\w-]{1,80}$/.test(k) && ok(y)));
  const num = (n, a, b) => typeof n === 'number' && n >= a && n <= b;
  return {
    palette: typeof o.palette === 'string' ? o.palette : '', tint: o.tint === true, persona: PERSONAS.some((p) => p.id === o.persona) ? o.persona : '',
    titles: map(o.titles, (t) => typeof t === 'string' && t.length <= 40), hidden: Array.isArray(o.hidden) ? o.hidden.filter((h) => SLIDES.some((s) => s.id === h)) : [],
    photos: map(o.photos, (p) => p && isOwnPhoto(p.src) && num(p.x, 0, 1) && num(p.y, 0, 1) && num(p.z, 1, 3)),
  };
}
