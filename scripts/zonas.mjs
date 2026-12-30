/**
 * Zonas de cada tramo según dónde empieza y dónde acaba: comunidad, provincia (o región y departamento) y zonas que no son
 * oficiales, como Pirineos. Los nombres y cómo se anidan, en public/js/zonas.js; los límites, en limites-provincias.json
 * (España: IGN, vía es-atlas; Francia: IGN Admin Express, vía france-geojson; simplificados a unos 200 m).
 * Lo escrito en la hoja («Región 1» y «Región 2») añade zonas, nunca quita.
 */
import { readFileSync } from 'node:fs';
import { zoneCountry, zoneInfo, readZone } from '../public/js/zonas.js';

const LIM = JSON.parse(readFileSync(new URL('./limites-provincias.json', import.meta.url), 'utf8'));
/** Un río frontera es de los dos lados: margen de unos 600 m alrededor del embarque y del desembarque. */
const NEAR = 0.0055;

// Contornos aproximados, [lat, lon]. `with`: además, la provincia tiene que ser una de estas.
const SHAPES = {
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
const RINGS = Object.fromEntries(Object.entries(LIM).map(([c, l]) => [c, Object.entries(l).flatMap(([name, rings]) => rings.map((r) => ({ name, r, b: box(r) })))]));
const provinces = (country, [lat, lon]) => RINGS[country].filter(({ r, b }) => lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3] && inside(lon, lat, r)).map((x) => x.name);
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
      for (const [z, shape] of Object.entries(SHAPES)) {
        if (zoneInfo(z).in.includes(c) && at.length && inside(p[1], p[0], shape.map(([y, x]) => [x, y])) && (!ONLY[z] || ONLY[z].some((o) => at.includes(o)))) found.push(z);
      }
    }
  }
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
