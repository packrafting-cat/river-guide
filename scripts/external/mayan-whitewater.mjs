/**
 * Tramos de Mayan Whitewater (sur de México y Centroamérica) para la capa del mapa.
 *
 *   node scripts/external/mayan-whitewater.mjs              → descarga el KML y escribe public/data/mayan/
 *   node scripts/external/mayan-whitewater.mjs --kml=f.kml  → lo mismo con un KML ya descargado
 *   node scripts/external/mayan-whitewater.mjs --kml=f.kml --out=/tmp/x  → prueba, fuera del repositorio
 *
 * El repositorio y la web son públicos y los datos tienen autor (© mayanwhitewater.com): sin «publicar»: true en
 * mayan-whitewater.json no se escribe nada en public/. Ese fichero dice también qué tramos ya están en la guía.
 *
 * Salida, pensada para que el mapa no pese más en Europa:
 *   tramos.json    todos los puntos, sin trazado (para el buscador, los filtros y los círculos)
 *   t/<zona>.json  trazados por zonas de 2° × 2°: el mapa pide cada una cuando entra en la vista
 */
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const KML_URL = 'https://www.mayanwhitewater.com/geoxml/MayanWhiteWater.kml';
export const SOURCE = { id: 'mayan-whitewater', name: 'Mayan Whitewater', url: 'https://www.mayanwhitewater.com/' };
export const ZONE = 2; // grados
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };
const BY_CODE = { MX: 'México', BZ: 'Belice', GT: 'Guatemala', HN: 'Honduras', ES: 'El Salvador', NI: 'Nicaragua', NIC: 'Nicaragua' };
const BY_PATH = [[/\/chi?apas\//i, 'México'], [/\/belize\//i, 'Belice'], [/\/guate/i, 'Guatemala'], [/\/honduras\//i, 'Honduras'], [/\/salvador\//i, 'El Salvador'], [/\/nicaragua\//i, 'Nicaragua']];

const text = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const tag = (s, t) => s.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`))?.[1] ?? '';
const coords = (s) => s.trim().split(/\s+/).map((c) => c.split(',').map(Number)).filter((c) => c.length > 1 && Math.abs(c[1]) <= 90 && Math.abs(c[0]) <= 180)
  .map(([lon, lat]) => [+lat.toFixed(5), +lon.toFixed(5)]);
export const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function km([a, b], [c, d]) {
  const r = Math.PI / 180, x = (d - b) * r * Math.cos(((a + c) / 2) * r), y = (c - a) * r;
  return Math.hypot(x, y) * 6371;
}
const lengthOf = (l) => l.slice(1).reduce((t, p, i) => t + km(l[i], p), 0);

/** Marcas del KML con la ruta de carpetas en la que están. */
export function placemarks(kml) {
  const out = [], stack = [];
  const re = /<Folder\b[^>]*>|<\/Folder>|<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/g;
  for (let m; (m = re.exec(kml));) {
    if (m[0].startsWith('</F')) stack.pop();
    else if (m[0].startsWith('<F')) {
      // El nombre de la carpeta va antes de su primer hijo.
      const head = kml.slice(re.lastIndex).split(/<Folder\b|<\/Folder>|<Placemark\b/, 1)[0];
      stack.push(text(tag(head, 'name')));
    } else {
      out.push({ path: [...stack], name: text(tag(m[1], 'name')), desc: text(tag(m[1], 'description')),
        point: coords(tag(tag(m[1], 'Point'), 'coordinates'))[0] || null, line: coords(tag(tag(m[1], 'LineString'), 'coordinates')) });
    }
  }
  return out;
}
const gradeOf = (p) => p.path.join(' ').match(/class (VI|IV|V|I{1,3})\b/)?.[1] || '';
/** Enlace a su página, solo si es de su web: un KML ajeno no decide a qué otra web enlazamos. */
function pageOf(desc) {
  const u = desc.match(/https?:\/\/(?:www\.)?mayanwhitewater\.com\/(rivers\/[^\s"'<>)]+\.html)/i)?.[1];
  return u ? `https://www.mayanwhitewater.com/${u.replace('/chipas/', '/chiapas/')}` : null; // errata del original
}
/** «Jataté, upper middle valley» → río y tramo. */
export function splitName(n) {
  const [, r, s] = n.match(/^([^,]+?)\s*,\s*(.+)$/) || [null, n, ''];
  return [r, s.replace(/^./, (c) => c.toUpperCase())];
}
const slug = (s) => norm(s).replace(/ /g, '-').slice(0, 60);
export const zoneOf = ([lat, lon]) => `${Math.floor(lat / ZONE) * ZONE}_${Math.floor(lon / ZONE) * ZONE}`;

/** KML → tramos con su punto y, si se puede emparejar sin dudas, su trazado. No dice si el punto es el embarque: no se da por hecho. */
export function sections(kml, { repetidos: same = {}, paises = {} } = {}) {
  const all = placemarks(kml);
  const lines = all.filter((p) => p.line.length > 1 && p.path.some((x) => /^tracelines$/i.test(x)));
  const free = new Set(lines), seen = new Map(), out = [], stats = { sinPunto: 0, repetidos: 0, sinTrazado: 0, trazados: 0 };
  const near = (p, l) => Math.min(km(p.point, l.line[0]), km(p.point, l.line.at(-1)));
  const runs = [];
  for (const p of all) {
    if (!p.path.some((x) => /^rivers /i.test(x)) || p.line.length) continue;
    if (!p.point || !p.name) { stats.sinPunto++; continue; }
    // El KML repite algún tramo con el mismo nombre en el mismo sitio.
    if (runs.some((o) => norm(o.name) === norm(p.name) && km(o.point, p.point) < 1)) { stats.repetidos++; continue; }
    runs.push(p);
  }
  // 1) Mismo nombre y un extremo cerca del punto: hay ríos con el mismo nombre en países distintos.
  // 2) Con lo que queda, mismo río y misma clase, y el extremo casi en el punto, si solo hay un candidato.
  const river = (n) => norm(splitName(n)[0].replace(/\(.*/, ''));
  const take = (test) => { for (const p of runs) if (!p.trace) { const c = [...free].filter((l) => test(p, l)).sort((a, b) => near(p, a) - near(p, b)); if (c.length === 1 || (c.length && norm(c[0].name) === norm(p.name))) { p.trace = c[0]; free.delete(c[0]); } } };
  take((p, l) => norm(l.name) === norm(p.name) && near(p, l) < 3);
  take((p, l) => river(l.name) === river(p.name) && gradeOf(l) === gradeOf(p) && near(p, l) < 1);
  for (const p of runs) {
    const g = gradeOf(p), page = pageOf(p.desc), t = p.trace;
    const code = t?.path.at(-1).match(/-([A-Z]{2,3})$/)?.[1];
    let c = BY_CODE[code] || BY_PATH.find(([re]) => re.test(p.desc))?.[1] || '';
    let id = `mw-${slug(p.name)}`;
    const n = (seen.get(id) || 0) + 1; seen.set(id, n);
    if (n > 1) id += `-${n}`;
    c = paises[id] || c;
    if (same[id]) { stats.repetidos++; continue; }
    const line = t?.line;
    if (line) stats.trazados++; else stats.sinTrazado++;
    const [r, s] = splitName(p.name);
    out.push({ id, r, s, c, t: 'river', g, g0: ROMAN[g] || null, g1: ROMAN[g] || null, p: p.point, ...(line ? { k: Math.round(lengthOf(line)) || 1, line } : {}), ...(page ? { u: page } : {}) });
  }
  return { list: out, stats: { ...stats, tramos: out.length, trazadosSueltos: free.size } };
}
/** Cada trazado va entero en todas las zonas que toca: así no se corta al borde. */
export function zones(list) {
  const z = {};
  for (const s of list) if (s.line) for (const k of new Set([s.p, ...s.line].map(zoneOf))) (z[k] ||= {})[s.id] = s.line;
  return z;
}
export async function write(dir, list) {
  await rm(path.join(dir, 't'), { recursive: true, force: true });
  await mkdir(path.join(dir, 't'), { recursive: true });
  const z = zones(list), keys = Object.keys(z).sort();
  await writeFile(path.join(dir, 'tramos.json'), `${JSON.stringify({ source: SOURCE, zone: ZONE, zones: keys, sections: list.map(({ line, ...s }) => s) })}\n`);
  for (const k of keys) await writeFile(path.join(dir, 't', `${k}.json`), `${JSON.stringify(z[k])}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
  const conf = JSON.parse(await readFile(path.join(here, 'mayan-whitewater.json'), 'utf8'));
  const pub = path.resolve(here, '../../public'), out = path.resolve(arg('out') || path.join(pub, 'data/mayan'));
  if (conf.publicar !== true && (out === pub || out.startsWith(pub + path.sep))) {
    console.log('Mayan Whitewater: sin permiso para publicar («publicar» en scripts/external/mayan-whitewater.json). No se escribe nada.');
  } else {
    let kml;
    if (arg('kml')) kml = await readFile(arg('kml'), 'utf8');
    else {
      const r = await fetch(KML_URL, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw Error(`KML de Mayan Whitewater: HTTP ${r.status}`);
      kml = await r.text();
    }
    const { list, stats } = sections(kml, conf);
    if (!list.length) throw Error('El KML no trae tramos: ha cambiado el formato. No se toca lo publicado.');
    await write(out, list);
    console.log('Mayan Whitewater:', JSON.stringify(stats));
  }
}
