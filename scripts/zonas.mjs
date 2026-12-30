/**
 * Zonas de cada tramo según dónde empieza y dónde acaba: comunidad, provincia (o región y departamento) y zonas que no son
 * oficiales, como Pirineos. Los nombres y cómo se anidan, en public/js/zonas.js; los límites, en limites-provincias.json
 * (España: IGN, vía es-atlas; Francia: IGN Admin Express, vía france-geojson; simplificados a unos 200 m)
 * y en limites-mundo.json (Italia: ISTAT, vía openpolis, CC BY; Suiza: swisstopo, vía swiss-maps; Estados Unidos: Census Bureau, vía us-atlas;
 * los demás: Natural Earth 1:10m, dominio público, con errores de alrededor de 1 km).
 * Lo escrito en la hoja («Región 1» y «Región 2») añade zonas, nunca quita.
 */
import { readFileSync } from 'node:fs';
import { zoneCountry, zoneInfo, readZone, zonesMadeOf } from '../public/js/zonas.js';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const LIM = read('./limites-provincias.json'), WORLD = read('./limites-mundo.json');
/** En limites-mundo.json cada contorno es [lon, lat, Δlon, Δlat…] en milésimas de grado, para que ocupe menos. */
const unpack = (l) => { const r = []; for (let i = 0, x = 0, y = 0; i < l.length; i += 2) r.push([(x += l[i]) / 1000, (y += l[i + 1]) / 1000]); return r; };
/** Un río frontera es de los dos lados: margen de unos 600 m alrededor del embarque y del desembarque. */
const NEAR = 0.0055;

// Contornos aproximados, [lat, lon]. `with`: además, la provincia tiene que ser una de estas.
// `Nombre|País`: otro trozo de la misma zona, que solo vale en esos países.
const SHAPES = {
  'Alpes|Italia|Suiza|Austria|Alemania|Eslovenia': [[43.75, 7.4], [44.05, 8.0], [44.39, 7.6], [44.88, 7.4], [45.07, 7.5], [45.47, 7.9], [45.6, 8.15], [45.76, 8.6], [45.83, 9.4], [45.68, 9.8], [45.56, 10.3], [45.5, 11.0], [45.76, 11.75], [45.98, 12.3], [46.15, 12.7], [46.2, 13.2], [46.08, 13.45], [45.95, 13.65], [46.0, 14.05], [46.22, 14.4], [46.22, 14.65], [46.35, 15.1], [46.5, 15.6], [47.0, 15.3], [47.3, 15.9], [47.8, 16.1], [48.1, 16.1], [48.1, 15.6], [48.0, 14.4], [47.95, 13.8], [47.85, 13.0], [47.8, 12.1], [47.8, 11.5], [47.7, 11.2], [47.7, 10.3], [47.55, 9.7], [47.35, 9.35], [47.2, 8.85], [47.1, 8.4], [46.85, 7.6], [46.7, 7.15], [46.5, 6.85], [46.3, 6.7], [45.9, 6.7], [45.0, 6.4], [44.2, 6.6]],
  Dolomitas: [[46.9, 11.7], [46.75, 12.5], [46.3, 12.5], [46.0, 12.2], [45.95, 11.7], [46.2, 11.3], [46.5, 11.35], [46.75, 11.6]],
  Apeninos: [[44.35, 8.3], [44.65, 8.8], [44.85, 9.5], [44.6, 10.3], [44.4, 11.1], [44.15, 11.9], [43.8, 12.5], [43.3, 13.1], [42.6, 13.7], [42.0, 14.4], [41.5, 14.9], [41.0, 15.6], [40.5, 16.1], [39.8, 16.3], [39.0, 16.6], [38.0, 16.2], [38.0, 15.7], [39.3, 15.9], [40.0, 15.5], [40.6, 14.7], [41.3, 13.9], [41.9, 13.0], [42.6, 12.6], [43.3, 12.0], [43.7, 11.5], [43.9, 10.7], [44.0, 10.1], [44.3, 9.3], [44.35, 8.7]],
  'Alpes Julianos': [[46.55, 13.3], [46.5, 14.05], [46.25, 14.15], [46.1, 13.95], [46.1, 13.45], [46.25, 13.25]],
  Highlands: [[56.0, -4.85], [56.2, -4.2], [56.45, -3.7], [56.7, -3.1], [56.9, -2.5], [57.1, -2.4], [57.4, -2.9], [57.6, -3.4], [57.7, -3.8], [58.7, -2.9], [58.8, -5.2], [57.8, -7.7], [56.5, -7.5], [55.2, -6.0], [55.2, -5.4]],
  'Lake District': [[54.75, -3.4], [54.72, -2.9], [54.6, -2.75], [54.35, -2.75], [54.2, -2.9], [54.2, -3.4], [54.45, -3.6]],
  Snowdonia: [[53.3, -3.85], [53.2, -4.2], [52.95, -4.3], [52.7, -4.15], [52.55, -4.1], [52.6, -3.6], [52.9, -3.5], [53.15, -3.7]],
  Tatras: [[49.35, 19.6], [49.35, 20.4], [49.05, 20.4], [48.95, 19.7], [49.1, 19.4]],
  Durmitor: [[43.4, 18.75], [43.4, 19.3], [43.1, 19.5], [42.95, 19.3], [43.0, 18.9]],
  'Gran Cañón': [[36.95, -111.5], [36.6, -111.4], [35.9, -111.6], [35.6, -113.9], [36.3, -114.1], [36.5, -112.5]],
  Pirineos: [[43.42, -1.8], [43.3, -1.2], [43.22, -0.5], [43.13, 0.1], [43.12, 0.8], [43.05, 1.5], [42.95, 2.2], [42.75, 2.7], [42.6, 3.2], [42.2, 3.3], [42.1, 2.8], [42.02, 2.2], [41.98, 1.6], [41.86, 1.1], [41.86, 0.6], [42.05, 0.1], [42.2, -0.4], [42.3, -0.9], [42.55, -1.3], [42.75, -1.6], [43.1, -1.9]],
  Alpes: [[46.45, 6.1], [46.45, 7.1], [45.9, 7.1], [44.2, 7.8], [43.65, 7.6], [43.6, 6.6], [43.65, 5.9], [44.1, 5.2], [44.6, 5.05], [45.2, 5.4], [45.7, 5.7]],
  Ecrins: [[45.1, 6.0], [45.12, 6.4], [45.02, 6.6], [44.75, 6.68], [44.52, 6.55], [44.52, 6.2], [44.68, 5.95], [44.9, 5.85]],
  Queyras: [[44.88, 6.65], [44.88, 7.1], [44.6, 7.1], [44.58, 6.65]],
  Cevennes: [[44.6, 3.4], [44.6, 4.05], [44.25, 4.15], [43.95, 3.9], [43.9, 3.45], [44.15, 3.3]],
  'País Vasco francés': [[43.6, -1.8], [43.55, -1.3], [43.4, -0.95], [43.2, -0.75], [42.95, -0.75], [42.95, -1.45], [43.3, -1.8]],
  'Picos de Europa': [[43.35, -5.2], [43.38, -4.6], [43.2, -4.45], [43.0, -4.6], [43.0, -5.15]],
  'Sierra de Gredos': [[40.5, -5.8], [40.5, -4.7], [40.3, -4.6], [40.1, -5.0], [40.05, -5.8], [40.2, -6.0]],
  'Las Merindades': [[43.2, -4.0], [43.2, -3.0], [42.8, -3.0], [42.7, -3.3], [42.7, -3.95]],
  'Terres de l’Ebre': [[41.3, 0.1], [41.3, 0.7], [41.05, 0.9], [40.5, 0.95], [40.5, 0.1]],
};
const ONLY = { 'Las Merindades': ['Burgos'], 'Terres de l’Ebre': ['Tarragona'], 'País Vasco francés': ['Pyrénées-Atlantiques'] };

const inside = (x, y, r) => { // r: [[x, y]…]
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = r[i], [d, e] = r[j];
    if ((b > y) !== (e > y) && x < (d - a) * (y - b) / (e - b) + a) c = !c;
  }
  return c;
};
const box = (r) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))];
const RINGS = {}; // cada país se prepara la primera vez que hace falta
const ringsOf = (c) => RINGS[c] ||= Object.entries(LIM[c] || WORLD[c] || {}).flatMap(([name, rings]) => rings.map((x) => { const r = LIM[c] ? x : unpack(x); return { name, r, b: box(r) }; }));
const provinces = (country, [lat, lon]) => ringsOf(country).filter(({ r, b }) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3] && inside(lon, lat, r)).map((x) => x.name);
const around = ([lat, lon], d) => [[lat, lon], [lat + d, lon], [lat - d, lon], [lat, lon + d * 1.35], [lat, lon - d * 1.35]];
/** Provincias de un punto. En el mar y en los montes comunales sin municipio (La Rioja, Navarra) no hay ninguna: vale la más cercana, hasta unos 10 km. */
function provincesNear(country, p) {
  for (let d = NEAR; d < 0.1; d *= 2) {
    const at = [...new Set(around(p, d).flatMap((q) => provinces(country, q)))];
    if (at.length) return at;
  }
  return [];
}

/**
 * Zonas de un tramo, de la principal a las demás: { zones, main } o null si su país aún no las tiene.
 * `main` es la que se enseña cuando solo cabe una: la de la hoja o, si no dice ninguna útil, la comunidad del embarque.
 */
export function zonesAt({ country, start, end, region, area }) {
  const cs = [...new Set([country, ...String(country || '').split(/\s*[-–/]\s*/)].map(zoneCountry).filter(Boolean))];
  if (!cs.length) return null;
  const written = [], found = [];
  for (const c of cs) {
    written.push(...(readZone(c, region) || []));
    found.push(...(readZone(c, area) || []));
    for (const p of [start, end].filter(Boolean)) {
      const at = provincesNear(c, p).sort((a, b) => provinces(c, p).includes(b) - provinces(c, p).includes(a));
      found.push(...at);
      for (const [key, shape] of Object.entries(SHAPES)) {
        const [z, ...only] = key.split('|');
        if (zoneInfo(z).in.includes(c) && (only.length ? only.includes(c) : !(z === 'Alpes' && c !== 'Francia')) && at.length && inside(p[1], p[0], shape.map(([y, x]) => [x, y])) && (!ONLY[z] || ONLY[z].some((o) => at.includes(o)))) found.push(z);
      }
    }
  }
  found.push(...zonesMadeOf([...written, ...found]).filter((z) => cs.some((c) => zoneInfo(z).in.includes(c))));
  const all = [...new Set([...written, ...found].flatMap((z) => [zoneInfo(z)?.parent, z]).filter(Boolean))];
  const known = region && !cs.some((c) => readZone(c, region)); // un nombre que no conocemos se respeta tal cual
  const main = known ? region : written[0] || all.find((z) => zoneInfo(z).kind === 'comunidad') || null;
  return { zones: known ? [region, ...all] : all, main };
}

/** Pone `zones` y el nombre bueno de `region` en una ficha. Se puede repetir: da siempre lo mismo. */
export function applyZones(s) {
  const z = zonesAt(s);
  if (z) { s.region = z.main; s.zones = z.zones; } else delete s.zones;
  return s;
}
/** Para los índices: solo si añade algo a la región, que en los importados (`rg: false`) no va. */
export const indexZones = (s, { rg = true } = {}) => (s.zones?.length && !(rg && s.zones.length === 1 && s.zones[0] === s.region) ? { z: s.zones } : {});
