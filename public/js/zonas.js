// Zonas de un tramo: cada tramo existe una vez y pertenece a varias a la vez (comunidad, provincia y zonas como Pirineos).
// La sincronización (scripts/zonas.mjs) las deduce de la posición y las guarda en `z` (índice) y `zones` (fichas).
// Aquí están los nombres, cómo se anidan y las otras formas de escribirlos: lo usan el generador y el navegador.
// España y Francia están aquí; los demás países con cinco tramos o más, en zonas-mundo.js. En el resto vale la «Región 1» de la hoja.
import { WORLD } from './zonas-mundo.js';
const TOP = 'comunidad', PROV = 'provincia', ZONA = 'zona';

// Comunidad o región → sus provincias o departamentos. Las comunidades de una sola provincia no la repiten.
const TREE = {
  España: {
    Andalucía: ['Almería', 'Cádiz', 'Córdoba', 'Granada', 'Huelva', 'Jaén', 'Málaga', 'Sevilla'],
    Aragón: ['Huesca', 'Teruel', 'Zaragoza'],
    Asturias: [], Cantabria: [], 'La Rioja': [], Madrid: [], Navarra: [], 'Región de Murcia': [], 'Islas Baleares': [],
    Canarias: ['Las Palmas', 'Santa Cruz de Tenerife'],
    'Castilla-La Mancha': ['Albacete', 'Ciudad Real', 'Cuenca', 'Guadalajara', 'Toledo'],
    'Castilla y León': ['Ávila', 'Burgos', 'León', 'Palencia', 'Salamanca', 'Segovia', 'Soria', 'Valladolid', 'Zamora'],
    Cataluña: ['Barcelona', 'Girona', 'Lleida', 'Tarragona'],
    'Comunitat Valenciana': ['Alicante', 'Castellón', 'Valencia'],
    Extremadura: ['Badajoz', 'Cáceres'],
    Galicia: ['A Coruña', 'Lugo', 'Ourense', 'Pontevedra'],
    'País Vasco': ['Álava', 'Bizkaia', 'Gipuzkoa'],
  },
  Francia: {
    'Auvernia-Ródano-Alpes': ['Ain', 'Allier', 'Ardèche', 'Cantal', 'Drôme', 'Isère', 'Loire', 'Haute-Loire', 'Puy-de-Dôme', 'Rhône', 'Savoie', 'Haute-Savoie'],
    'Borgoña-Franco Condado': ["Côte-d'Or", 'Doubs', 'Jura', 'Nièvre', 'Haute-Saône', 'Saône-et-Loire', 'Yonne', 'Territoire de Belfort'],
    Bretaña: ["Côtes-d'Armor", 'Finistère', 'Ille-et-Vilaine', 'Morbihan'],
    'Centro-Valle del Loira': ['Cher', 'Eure-et-Loir', 'Indre', 'Indre-et-Loire', 'Loir-et-Cher', 'Loiret'],
    Córcega: ['Corse-du-Sud', 'Haute-Corse'],
    'Gran Este': ['Ardennes', 'Aube', 'Marne', 'Haute-Marne', 'Meurthe-et-Moselle', 'Meuse', 'Moselle', 'Bas-Rhin', 'Haut-Rhin', 'Vosges'],
    'Altos de Francia': ['Aisne', 'Nord', 'Oise', 'Pas-de-Calais', 'Somme'],
    'Isla de Francia': ['Paris', 'Seine-et-Marne', 'Yvelines', 'Essonne', 'Hauts-de-Seine', 'Seine-Saint-Denis', 'Val-de-Marne', "Val-d'Oise"],
    Normandía: ['Calvados', 'Eure', 'Manche', 'Orne', 'Seine-Maritime'],
    'Nueva Aquitania': ['Charente', 'Charente-Maritime', 'Corrèze', 'Creuse', 'Dordogne', 'Gironde', 'Landes', 'Lot-et-Garonne', 'Pyrénées-Atlantiques', 'Deux-Sèvres', 'Vienne', 'Haute-Vienne'],
    Occitania: ['Ariège', 'Aude', 'Aveyron', 'Gard', 'Haute-Garonne', 'Gers', 'Hérault', 'Lot', 'Lozère', 'Hautes-Pyrénées', 'Pyrénées-Orientales', 'Tarn', 'Tarn-et-Garonne'],
    'Países del Loira': ['Loire-Atlantique', 'Maine-et-Loire', 'Mayenne', 'Sarthe', 'Vendée'],
    'Provenza-Alpes-Costa Azul': ['Alpes-de-Haute-Provence', 'Hautes-Alpes', 'Alpes Marítimos', 'Bouches-du-Rhône', 'Var', 'Vaucluse'],
  },
};
const TITLES = { España: ['Comunidades autónomas', 'Provincias'], Francia: ['Regiones', 'Departamentos'] };
const SUFFIX = / \([^)]+\)$/; // «Córdoba (Argentina)»: en la hoja y en los enlaces vale también «Córdoba»
for (const [country, [titles, units]] of Object.entries(WORLD)) {
  TITLES[country] = titles;
  TREE[country] = typeof units === 'string' ? Object.fromEntries(units.split('|').map((n) => [n, []])) : Object.fromEntries(Object.entries(units).map(([n, l]) => [n, l ? l.split('|') : []]));
}
/** Zonas que no son oficiales: pueden cruzar provincias y países. `cat`: también salen en la página de Catalunya; `sco`, en la de Escocia.
 *  `of`: la forman estas provincias o regiones enteras; las demás tienen su contorno en scripts/zonas.mjs o solo salen si lo dice la hoja. */
const ZONES = {
  Pirineos: { in: ['España', 'Francia'], cat: true }, 'Terres de l’Ebre': { in: ['España'], cat: true },
  'Picos de Europa': { in: ['España'] }, 'Sierra de Gredos': { in: ['España'] }, 'Las Merindades': { in: ['España'] }, 'La Franja': { in: ['España'] },
  Alpes: { in: ['Francia', 'Italia', 'Suiza', 'Austria', 'Alemania', 'Eslovenia'] }, Ecrins: { in: ['Francia'] }, Queyras: { in: ['Francia'] }, Cevennes: { in: ['Francia'] }, 'País Vasco francés': { in: ['Francia'] },
  Dolomitas: { in: ['Italia'] }, Apeninos: { in: ['Italia'] }, 'Alpes Julianos': { in: ['Eslovenia', 'Italia'] }, Triglav: { in: ['Eslovenia'] }, 'Lago Bled': { in: ['Eslovenia'] },
  Highlands: { in: ['Reino Unido'], sco: true }, 'Lake District': { in: ['Reino Unido'] }, Snowdonia: { in: ['Reino Unido'] },
  Tatras: { in: ['Eslovaquia', 'Polonia'] }, Durmitor: { in: ['Montenegro'] }, Tzoumerka: { in: ['Grecia'] }, Theth: { in: ['Albania'] }, Vjosa: { in: ['Albania'] },
  'Parque Nacional del Una': { in: ['Bosnia y Herzegovina'] }, 'Bosanska Krajina': { in: ['Bosnia y Herzegovina'] }, 'Bosnia Central': { in: ['Bosnia y Herzegovina'] }, 'Bosnia Oriental': { in: ['Bosnia y Herzegovina'] }, Herzegovina: { in: ['Bosnia y Herzegovina'] },
  Oulanka: { in: ['Finlandia'] }, Abisko: { in: ['Suecia'] }, Hälsingland: { in: ['Suecia'] }, Kosterhavet: { in: ['Suecia'] }, Tresticklan: { in: ['Suecia'] },
  'Cáucaso Norte': { in: ['Rusia'], of: ['Adigueya', 'Krasnodar', 'Karacháyevo-Cherkesia', 'Kabardino-Balkaria', 'Osetia del Norte', 'Ingusetia', 'Chechenia', 'Daguestán'] },
  Himalaya: { in: ['India', 'Nepal'], of: ['Uttarakhand', 'Himachal Pradesh', 'Jammu y Cachemira', 'Ladakh', 'Sikkim', 'Arunachal Pradesh', 'Gandaki', 'Bagmati'] },
  Patagonia: { in: ['Argentina', 'Chile'], of: ['Neuquén', 'Río Negro', 'Chubut', 'Santa Cruz', 'Tierra del Fuego', 'Los Lagos', 'Aysén', 'Magallanes'] },
  'Isla Norte': { in: ['Nueva Zelanda'], of: ['Northland', 'Auckland', 'Waikato', 'Bay of Plenty', 'Gisborne', "Hawke's Bay", 'Taranaki', 'Manawatū-Whanganui', 'Wellington'] },
  'Isla Sur': { in: ['Nueva Zelanda'], of: ['Tasman', 'Nelson', 'Marlborough', 'West Coast', 'Canterbury', 'Otago', 'Southland'] },
  'Atlas Medio': { in: ['Marruecos'] }, 'Gran Cañón': { in: ['Estados Unidos'] },
};
/** Otras formas de escribirlas en la hoja o en enlaces antiguos. Una lista vacía no es una zona: vale la posición del tramo. */
const ALIAS = {
  España: {
    Catalunya: ['Cataluña'], Gerona: ['Girona'], Lérida: ['Lleida'], 'Pirineos Lleida': ['Lleida', 'Pirineos'], 'Castellón de la Plana': ['Castellón'],
    'Comunidad Valenciana': ['Comunitat Valenciana'], 'Montes Calros': ['Cantabria'], Murcia: ['Región de Murcia'], Coruña: ['A Coruña'], Orense: ['Ourense'],
    Norte: [], Ebro: [], Slalom: [], España: [],
  },
  Francia: {
    Occitanie: ['Occitania'], 'Sud de Francia': [], 'Pirineos franceses': ['Pirineos'], 'Pirineos centrales': ['Pirineos'], 'Pirineo Frances': ['Pirineos'],
    'Alpes Franceses': ['Alpes'], 'Ecrins - Alpes Franceses': ['Ecrins'], 'Ecrins. Alps Franceses': ['Ecrins'], 'Ecrins. Alpes Franceses': ['Ecrins'],
    'Departamento Herault': ['Hérault'], 'Var Department': ['Var'], 'Departamento de Var': ['Var'], Avignon: ['Vaucluse'], 'Afluente Ardecheº': ['Ardèche'],
    'Auvergne-Rhône-Alpes': ['Auvernia-Ródano-Alpes'], "Provence-Alpes-Côte d'Azur": ['Provenza-Alpes-Costa Azul'], 'Nouvelle-Aquitaine': ['Nueva Aquitania'],
    Vezere: [], Francia: [],
  },
  Italia: { 'Alpes Italianos': ['Alpes'], 'Apenins Toscano-Emilians': ['Apeninos'] },
  Austria: { 'Tirol Austriaco': [] }, Suiza: { Suiza: [] },
  'Reino Unido': { Nottingham: ['Nottinghamshire'] },
  Finlandia: { 'Oulanka NP': ['Oulanka'] }, Noruega: { Bakka: [], 'Cerca parque atracciones': [] },
  Suecia: { 'Abisko National Park': ['Abisko'], 'Kosterhavet NAtional Park': ['Kosterhavet'], 'Tresticklans National Park': ['Tresticklan'] },
  Albania: { 'Sud de Albania': ['Vjosa'], 'Parque Nacional de Theth': ['Theth'], 'Valle del Cem i Selcës': [] },
  'Bosnia y Herzegovina': { Bihac: ['Una-Sana'], 'Parque nacional río Una': ['Parque Nacional del Una'] },
  Croacia: { Mrežnica: [], Split: ['Split-Dalmacia'] },
  Montenegro: { 'Parque Nacional Durmitor': ['Durmitor'], 'Scepan Polje': [] },
  Grecia: { Epirus: ['Epiro'], 'Tzourmerka NP': ['Tzoumerka'] },
  Georgia: {
    Acharisaghmarti: [], 'Bukistsikhe / Chokhatauri': [], 'Chakhati / Kobuleti': [], 'Zeda Chkhutuneti': [], 'Mukhuri / Chkhorotsqu': [], 'Nokalakevi / Senaki': [],
    'Racha / Imereti': ['Racha-Lechkhumi y Kvemo Svaneti', 'Imereti'], 'Racha National Park': ['Racha-Lechkhumi y Kvemo Svaneti'], 'Racha-Lechkhumi y Kvemo Svaneti / Imereti': ['Racha-Lechkhumi y Kvemo Svaneti', 'Imereti'],
  },
  India: { 'Nueva Delhi': [] },
  'Estados Unidos': { 'Coconino County, Arizona': ['Arizona'], 'Yavapai County': ['Arizona'] },
};
/** Páginas antiguas de nombres que no son una zona → la que más se le parece ('' = la del país). */
const GONE = { España: { Norte: '', Ebro: 'Tarragona' }, Francia: { 'Sud de Francia': 'Occitania', Vezere: 'Nueva Aquitania', Francia: '' },
  Austria: { 'Tirol Austriaco': 'Tirol' }, Suiza: { Suiza: '' }, Noruega: { Bakka: '', 'Cerca parque atracciones': '' }, Albania: { 'Valle del Cem i Selcës': 'Shkodër' },
  Croacia: { Mrežnica: 'Karlovac' }, Montenegro: { 'Scepan Polje': 'Durmitor' }, India: { 'Nueva Delhi': 'Uttarakhand' },
  Georgia: { Acharisaghmarti: 'Adjara', 'Chakhati / Kobuleti': 'Adjara', 'Zeda Chkhutuneti': 'Adjara', 'Bukistsikhe / Chokhatauri': '', 'Mukhuri / Chkhorotsqu': 'Samegrelo-Zemo Svaneti', 'Nokalakevi / Senaki': 'Samegrelo-Zemo Svaneti' },
};
/** Catalunya y Escocia son países dentro de otro: qué comunidad son y qué marca llevan las zonas que también salen en su página. */
const INNER = { catalunya: { in: 'España', top: 'Cataluña', mark: 'cat' }, escocia: { in: 'Reino Unido', top: 'Escocia', mark: 'sco' } };
const inner = (c) => INNER[zoneKey(c)];

export const zoneKey = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const INFO = new Map(), NAMES = {};
for (const [country, tops] of Object.entries(TREE)) {
  NAMES[country] = new Map();
  for (const [top, provs] of Object.entries(tops)) {
    INFO.set(top, { name: top, kind: TOP, in: [country], parent: null });
    for (const p of provs) INFO.set(p, { name: p, kind: PROV, in: [country], parent: top });
    for (const n of [...provs, top]) NAMES[country].set(zoneKey(n), [n]).set(zoneKey(n.replace(SUFFIX, '')), [n]);
  }
}
for (const [name, z] of Object.entries(ZONES)) {
  INFO.set(name, { name, kind: ZONA, parent: null, ...z });
  for (const c of z.in) NAMES[c].set(zoneKey(name), [name]);
}
for (const [country, l] of Object.entries(ALIAS)) for (const [n, to] of Object.entries(l)) NAMES[country].set(zoneKey(n), to);

/** { name, kind: 'comunidad' | 'provincia' | 'zona', in: países, parent } o null si no está en la lista. */
export const zoneInfo = (name) => INFO.get(name) || null;
/** Países que ya tienen zonas. Catalunya va dentro de España y Escocia, del Reino Unido. */
export const zoneCountry = (c) => inner(c)?.in || (Object.hasOwn(NAMES, c ?? '') ? c : null);
/** Zonas formadas por provincias o regiones enteras («Patagonia») a las que llegan estas. */
export const zonesMadeOf = (names) => Object.keys(ZONES).filter((z) => ZONES[z].of?.some((n) => names.includes(n)));
/** Lo escrito en la hoja o en un enlace → sus zonas. `null`: no se conoce ese nombre; `[]`: no es una zona («Norte»). */
export function readZone(country, text) {
  if (!text) return [];
  const c = zoneCountry(country);
  return c ? NAMES[c].get(zoneKey(text)) || null : null;
}
/** El nombre de ahora de una región guardada o enlazada con el de antes («Occitanie» → «Occitania»). */
export function currentZone(text, country = '') {
  const at = zoneCountry(country);
  if (!text || (INFO.has(text) && (!at || INFO.get(text).in.includes(at)))) return text || '';
  for (const c of at ? [at] : Object.keys(NAMES)) {
    const z = readZone(c, text), to = z?.[0] || Object.entries(GONE[c] || {}).find(([n]) => zoneKey(n) === zoneKey(text))?.[1];
    if (to) return to;
  }
  return text;
}
/** «Cuenca» y «Mayo» son también palabras de la guía: la provincia y el condado no se traducen. */
export const noTr = (name) => (name === 'Cuenca' || name === 'Mayo' ? ' translate="no"' : '');
/** Todas las zonas de un tramo, del índice o de una ficha. */
export const zonesOf = (s) => s.z || s.zones || [s.rg ?? s.region].filter(Boolean);
export const inZone = (s, name) => zonesOf(s).includes(name);

/** Países, de los del tramo, en los que sale una zona suya: en Catalunya, sus provincias y las zonas que la cruzan. */
export function countriesOfZone(name, countries) {
  const z = INFO.get(name);
  if (!z) return null;
  return countries.filter((c) => { const i = inner(c); return i ? z.parent === i.top || z[i.mark] : z.in.includes(c); });
}
/** ¿Tiene página? Con dos tramos nuestros o más, o si es el lugar principal de uno. `list`: tramos nuestros de la zona. */
export const zoneHasPage = (name, list) => list.length > 1 || list.some((s) => (s.rg ?? s.region) === name);

/** Cómo se llama cada nivel en un país, en el orden en que se enseñan. */
export const levelNames = (country) => { const l = TITLES[zoneCountry(country)]; return l ? [[TOP, l[0]], ...(l[1] ? [[PROV, l[1]]] : []), [ZONA, 'Zonas']] : []; };
/** Reparte una lista en niveles: [[título, elementos]]. Lo que no se conoce va al final, como «Regiones». */
export function byLevel(list, nameOf = (x) => x, country = '') {
  const names = levelNames(country), of = (k) => list.filter((x) => (INFO.get(nameOf(x))?.kind || '') === k);
  const all = names.length ? names : [[TOP, 'Regiones'], [PROV, 'Provincias y departamentos'], [ZONA, 'Zonas']];
  return [...all.map(([k, t]) => [t, of(k)]), [of(TOP).length ? 'Otras regiones' : 'Regiones', of('')]].filter(([, l]) => l.length);
}
/** Orden para leerlas en una ficha: cada comunidad con sus provincias y, al final, las zonas. */
export function zoneTrail(s, countries = []) {
  const all = zonesOf(s), skip = countries.map((c) => inner(c)?.top), kind = (n) => INFO.get(n)?.kind;
  const tops = all.filter((n) => kind(n) === TOP).map((t) => [...(skip.includes(t) ? [] : [t]), ...all.filter((n) => INFO.get(n)?.parent === t)]);
  return [...tops, ...all.filter((n) => !kind(n) || kind(n) === ZONA).map((n) => [n])].filter((l) => l.length);
}
/** Redirecciones de las páginas que cambian de nombre: [[dirección antigua, nueva]]. */
export function zoneRedirects(path) {
  const out = [];
  for (const [country, l] of Object.entries(ALIAS)) for (const n of Object.keys(l)) {
    const to = l[n][0] ?? GONE[country]?.[n];
    if (to === undefined || zoneKey(n) === zoneKey(to)) continue;
    out.push([path(country, n), path(country, to)]);
  }
  // Las que colgaban de otro país: Catalunya y el río frontera de Galicia.
  return [...out, [path('Catalunya', 'Ebro'), path('Catalunya', 'Tarragona')], [path('España-Portugal', 'Galicia'), path('España', 'Galicia')], [path('Suiza-Francia', 'Suiza'), path('Suiza', '')],
    [path('Escocia', 'Escocia'), path('Escocia', '')]];
}
/** Para una lista corta: sin las provincias, si están las comunidades en las que van. */
export const mainZones = (list, nameOf = (x) => x) => { const names = new Set(list.map(nameOf)); return list.filter((x) => !names.has(INFO.get(nameOf(x))?.parent)); };
/** Para elegir zona sin haber elegido país: [[país, zonas]], con las provincias solo dentro de su país. `keep`: la que está elegida. */
export function byCountry(list, nameOf = (x) => x, keep = '') {
  const m = new Map(), all = list.filter((x) => INFO.get(nameOf(x))?.kind !== PROV || nameOf(x) === keep);
  for (const x of all) {
    const z = INFO.get(nameOf(x)), t = !z ? 'Otras regiones' : z.in.length > 1 ? 'Zonas de varios países' : z.in[0];
    m.set(t, [...(m.get(t) || []), x]);
  }
  const last = (t) => (t === 'Otras regiones' ? 2 : t === 'Zonas de varios países' ? 1 : 0);
  return [...m].sort((a, b) => last(a[0]) - last(b[0]) || a[0].localeCompare(b[0], 'es'));
}
