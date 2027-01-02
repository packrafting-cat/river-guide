#!/usr/bin/env node
/**
 * The River Guide by Packrafting.cat — sincronización hoja de cálculo → JSON estático.
 *
 * Lee la pestaña «Rutas» de la hoja central y genera, dentro de public/data/:
 *   - index.json            → datos ligeros de TODOS los tramos (mapa, filtros, buscador)
 *   - sections/<id>.json    → ficha completa de cada tramo (se carga al abrirlo)
 *   - meta.json             → fecha de generación, recuentos y huella de cada ficha
 *
 * Solo se reescriben los ficheros cuyo contenido ha cambiado, y se borran las fichas
 * de tramos que ya no existen. Así cada commit contiene únicamente lo nuevo o modificado.
 *
 * IMPORTANTE (privacidad): solo pasan a la web los campos de la lista blanca de
 * buildSection(). Columnas como Persona, Compañeros, Notas, contactos, etc. nunca
 * salen de la hoja.
 *
 * Uso:
 *   node scripts/sync-sheet.mjs                       # lee la hoja con la API de Google
 *   node scripts/sync-sheet.mjs --csv ruta/Rutas.csv  # lee un CSV exportado (desarrollo)
 *   node scripts/sync-sheet.mjs --force               # ignora la comprobación de cambios
 *
 * Variables de entorno (modo API):
 *   GOOGLE_SERVICE_ACCOUNT_JSON  JSON de la clave de la cuenta de servicio (con acceso de lectura a la hoja)
 *   SHEET_ID                     ID de la hoja (por defecto, la hoja de rutas de Packrafting.cat)
 *   SHEET_RANGE                  Rango a leer (por defecto «Rutas»)
 */
import { grade, gradesOf } from './grades.mjs';
import { buildDashboardQuality, buildImportedDashboardQuality } from './dashboard-quality.mjs';
import { mergeCommunity } from './community-descents.mjs';
import { expeditionData, nestParts } from './expeditions.mjs';
import { createSign, createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { updateTracks, storedGpx, driveGpx } from './river-tracks.mjs';
import { autoRows, autoEnds, placeEnds, neededGpx } from './auto-coords.mjs';
import { buildAudit, refreshTrackAudit } from './audit.mjs';
import { isSlalom } from './slalom.mjs';
import { isCourse } from './canales-slalom.mjs';
import { resolveMapLinks } from './maplinks.mjs';
import { gaugeStation, gaugeStations, flowStationList, flowAlertList, applyGaugeReferences, applyRiverMapGauge, applyRiverMapStation, applyOwnRiverMap, riverMapGaugeMap } from './gauges.mjs';
import { suggestGauges } from './gauge-suggest.mjs';
import { suggestAcaGauges } from './gauge-suggest-aca.mjs';
import { suggestArsoGauges } from './gauge-suggest-arso.mjs';
import { countriesAt, countriesOf } from './countries.mjs';
import { applyZones, indexZones } from './zonas.mjs';
import { countRivers, countryList } from '../public/js/places.js';
import { gpsSplit as gpsSplitOf, sectionDuration, trackProfile, tracksLayerEntry } from './track-split.mjs';
import { writeGradientStats } from './gradients.mjs';
import { buildSitePages, pendingAnnouncements } from './site-pages.mjs';
import { syncEvents } from './sync-events.mjs';
import { pagePath, descentKey, riverSlug, zoneLines, NO_AUTHOR } from './section-pages.mjs';
import { buildRiverOrder } from './river-order.mjs';
import { estimateDuration, cleanTransport, cleanExtra } from '../public/js/tramo-info.js';
import { updateShuttle } from './lanzadera.mjs';
import { basinName } from '../public/js/basins.js';
import { riverMapLink } from '../public/js/rivermap-enlace.js';
import { parseCompanions, needsReview, companionIndex, applyPanel, nameKey, norm as normName } from './companions.mjs';
import { applyPoints, project, distKm } from './points.mjs';
import { fixEndNames } from './alt-points.mjs';
import { CHARACTER, CHARACTER_KEYS, addTags, cleanTags, tagIds } from '../public/js/caracter.js';
import { descentInfo, dropCopiedNotes } from './descent-info.mjs';
import { findIssues } from './sheet-issues.mjs';
import { citedBook, flowRanges, fromSheet } from './flow-ranges.mjs';
import { extractRange, matchRangeGauge, useRiverMapGauge } from './range-gauge.mjs';
import { asRutas, riverMapSection, RIVERMAP_SOURCE } from './rivermap-layer.mjs';
import { computedTracks, writeRiverMapTracksLayer } from './rivermap-cauces.mjs';
import { shortLinks, withRivers } from './enlaces-cortos.mjs';
import { chronicle, mergeChronicles, urlsIn, chronicleIndex } from './cronicas.mjs';
import { hasActionsOIDC, ingestGet, ingestPost, waitForIngest } from './ingest-oidc.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'data');
const SECTIONS = path.join(OUT, 'sections');
const TRACKS = path.join(OUT, 'tracks');
const CACHE = path.join(ROOT, 'data-cache');
// Resultados de las auditorías externas (scripts/external, Action «Auditorías externas»).
/** Croquis con anotaciones de cada tramo (scripts/croquis.json): los primeros de su galería. */
const CROQUIS = (() => { try { return JSON.parse(readFileSync(path.join(ROOT, 'scripts', 'croquis.json'), 'utf8')); } catch { return {}; } })();
const sketches = (id) => (Array.isArray(CROQUIS[id]) ? CROQUIS[id] : []).map((x) => ({ ...x, src: `${SITE}${x.src}` }));
/** Unidad de los rangos de RiverMap según su extracto oficial, para las filas en que la hoja no la dice. */
const RM_SECTIONS = (() => { try { return JSON.parse(readFileSync(path.join(ROOT, 'public', 'data', 'rivermap-candidatos.json'), 'utf8')).sections; } catch { return []; } })();
const RM_UNITS = new Map(RM_SECTIONS.filter((x) => x.flow?.units).map((x) => [String(x.id), x.flow.units]));
/** Medidor de cada rango de RiverMap: tramo → UUID de la estación → nombre y página oficial (scripts/range-gauge.mjs). */
const RM_BY_ID = new Map(RM_SECTIONS.filter((x) => x.station).map((x) => [String(x.id), x]));
const RM_STATION = new Map(RM_SECTIONS.filter((x) => x.station).map((x) => [String(x.id), x.station]));
const RM_GAUGES = JSON.parse(readFileSync(path.join(ROOT, 'scripts', 'rivermap-stations.json'), 'utf8')).estaciones;
const GAUGE_LOG = [];
/** Tramos con rangos de whitewater.guide o RiverApp que no se usan porque no se sabe su unidad. */
const DOUBTFUL = [];
const UNUSED = {}; // rangos de la hoja que la guía no usa (sin unidad o desordenados), para /caudales/
const readExt = (f) => { try { return JSON.parse(readFileSync(path.join(CACHE, 'external', f), 'utf8')); } catch { return null; } };
const EXT_EV = readExt('eauxvives.json');
const EXT_WW = readExt('wwguide.json');
const EXT_RA = readExt('riverapp.json');
const RA_RIVER = new Map((EXT_RA?.matches || []).filter((m) => m.conf === 'alta').flatMap((m) => m.ids.map((id) => [id, m.url])));
const EXT_TC = readExt('trailcode.json');
const TC_HIGH = new Map((EXT_TC?.v >= 3 ? EXT_TC.proposals : []).filter((p) => p.conf === 'alta').map((p) => [p.id, p.url]));
const WW_HIGH = new Map((EXT_WW?.proposals || []).filter((p) => p.conf === 'alta').map((p) => [p.id, p.url]));
const SITE = (process.env.SITE_URL || 'https://kayak-whitewater-river-guide.packrafting.cat').replace(/\/$/, '');

const SHEET_ID = process.env.SHEET_ID || '1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E';
const SHEET_RANGE = process.env.SHEET_RANGE || 'Rutas';

const args = process.argv.slice(2);
const csvPath = args.includes('--csv') ? args[args.indexOf('--csv') + 1] : null;
const force = args.includes('--force');
// Trazados por el cauce (Overpass): activados por defecto salvo en modo --csv; --tracks / --no-tracks lo fuerzan.
const doTracks = args.includes('--tracks') || (!csvPath && !args.includes('--no-tracks'));
const tracksMax = Number(process.env.TRACKS_MAX || 60);

// ---------------------------------------------------------------- utilidades

const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const clean = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

function slugify(s) {
  return clean(s)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Número con coma o punto decimal («43,388» o «43.388»). */
function num(v) {
  const s = clean(v).replace(/\s/g, '');
  if (!s) return null;
  // Con coma → formato español («1.234,5»); sin coma → punto decimal («43.388»).
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
}

const stars = (v) => {
  const s = clean(v);
  const c = (s.match(/⭐/g) || []).length;
  if (c) return c;
  const n = num(s);
  return n != null && n >= 0 && n <= 5 ? Math.round(n) : null;
};

const url = (v) => {
  const s = clean(v);
  if (!s) return null;
  const u = /^https?:\/\//i.test(s) ? s : (/^[\w-]+\.[\w.-]+\//.test(s) ? 'https://' + s : null);
  try { return u ? new URL(u).toString() : null; } catch { return null; }
};

function haversineKm(a, b) {
  const R = 6371, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function point(lat, lng) {
  const a = num(lat), b = num(lng);
  if (a == null || b == null) return null;
  if (Math.abs(a) > 90 || Math.abs(b) > 180 || (a === 0 && b === 0)) return null;
  return [Number(a.toFixed(6)), Number(b.toFixed(6))];
}

/**
 * Imágenes de Google Photos (lh3): pide el tamaño indicado. Con crop = true recorta al tamaño
 * exacto (tarjetas para redes); sin recorte encaja la foto entera dentro de w × h.
 */
export function lh3(u, w, h, crop = true) {
  if (!u || !/^https:\/\/lh3\.googleusercontent\.com\//.test(u)) return u;
  return u.replace(/=[^/=?]*(\?.*)?$/, `=w${w}-h${h}${crop ? '-p' : ''}-no-gm`);
}

/** «d/m/aaaa» → «aaaa-mm-dd». Devuelve null si la fecha no existe (p. ej. 31/2) o el año no es razonable. */
export function parseDate(v) {
  const m = clean(v).match(/^(\d{1,2})\/(\d{1,3})\/(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1990 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** Id numérico de una ruta de Wikiloc (columna wikiloc_id o el propio enlace). */
function wikilocId(idCol, link) {
  const a = clean(idCol);
  if (/^\d{4,}$/.test(a)) return a;
  const u = clean(link);
  return (u.match(/loc\.wiki\/t\/(\d+)/) || u.match(/[?&]id=(\d{4,})/) || u.match(/-(\d{4,})(?:[/?#]|$)/) || [])[1] || null;
}

/** Convierte un enlace de edición de Google My Maps en enlace de visualización. */
const myMapsViewer = (v) => {
  const u = url(v);
  if (!u) return null;
  const mid = (u.match(/[?&]mid=([\w-]+)/) || [])[1];
  return mid ? `https://www.google.com/maps/d/viewer?mid=${mid}` : u;
};

// ------------------------------------------------------------- lectura datos

function parseCSV(text) {
  const rows = []; let row = []; let field = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function googleToken() {
  // En GitHub Actions el token llega ya hecho mediante Workload Identity Federation (sin claves).
  if (process.env.GOOGLE_ACCESS_TOKEN) return process.env.GOOGLE_ACCESS_TOKEN;
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('Falta GOOGLE_ACCESS_TOKEN o GOOGLE_SERVICE_ACCOUNT_JSON (o usa --csv para desarrollo).');
  const key = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets.readonly https://www.googleapis.com/auth/drive.metadata.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now, exp: now + 3600,
  })}`;
  const sig = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  if (!res.ok) throw new Error(`Token de Google: ${res.status} ${await res.text()}`);
  return (await res.json()).access_token;
}

async function sheetModifiedTime(token) {
  try {
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${SHEET_ID}?fields=modifiedTime&supportsAllDrives=true`,
      { headers: { authorization: `Bearer ${token}` } });
    return r.ok ? (await r.json()).modifiedTime : null;
  } catch { return null; }
}

async function readSheet(token) {
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(SHEET_RANGE)}?valueRenderOption=FORMATTED_VALUE`,
    { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Sheets API: ${r.status} ${await r.text()}`);
  const values = (await r.json()).values;
  await addLinkColumn(token, values, 'KayakingSpain PDF', '__ksPdf');
  // Sitios de Google Maps de las columnas Inicio y Fin (solo para la auditoría de /admin/trazados/).
  await addLinkColumn(token, values, 'Vídeos', '__vid1');
  await addLinkColumn(token, values, 'Vídeos 2', '__vid2');
  await addLinkColumn(token, values, 'Vídeos 3', '__vid3');
  await addLinkColumn(token, values, 'Eaux Vives Topo', '__ev1');
  await addLinkColumn(token, values, 'Eaux Vives Topo 2', '__ev2');
  // Blogs de compañeros (scripts/cronicas.mjs).
  for (const [c, l] of BLOG_COLS) await addLinkColumn(token, values, c, l, true);
  await addLinkColumn(token, values, 'Inicio', '__inicioLink');
  await addLinkColumn(token, values, 'Fin', '__finLink');
  return values;
}

/** Columnas con artículos de otros blogs → columna virtual con el enlace de la celda. */
const BLOG_COLS = [['Blog1', '__blog1'], ['blog2', '__blog2'], ['blog3', '__blog3']];
/** Crónicas de la fila: solo de blogs conocidos y de quien tiene ficha pública. «Crónicas» admite un enlace por línea. */
function chroniclesOf(get) {
  const list = mergeChronicles(urlsIn([...BLOG_COLS.map(([, l]) => get(l)), get('Crónicas')].join('\n')).map(chronicle));
  const out = list.filter((c) => COMP.list.some((p) => p.id === c.a && p.publish));
  return out.length ? out : undefined;
}

const colLetter = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

/** Añade una columna virtual con el enlace (hipervínculo de la celda) de una columna de la hoja; con `all`, todos, uno por línea. */
async function addLinkColumn(token, values, name, as, all = false) {
  const ci = values[0].findIndex((h) => String(h).replace(/\s+/g, ' ').trim() === name);
  if (ci < 0) return;
  const L = colLetter(ci);
  try {
    const q = new URLSearchParams({ ranges: `${SHEET_RANGE}!${L}1:${L}`, fields: 'sheets.data.rowData.values(hyperlink,textFormatRuns.format.link.uri)' });
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}?${q}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) throw new Error(`${r.status}`);
    const rows = (await r.json()).sheets?.[0]?.data?.[0]?.rowData || [];
    values[0].push(as);
    let n = 0;
    for (let i = 1; i < values.length; i++) {
      const v = rows[i]?.values?.[0] || {};
      const link = v.hyperlink || (v.textFormatRuns || []).map((t) => t.format?.link?.uri).find(Boolean) || '';
      const every = all ? [...new Set([v.hyperlink, ...(v.textFormatRuns || []).map((t) => t.format?.link?.uri)].filter(Boolean))].join('\n') : '';
      const plain = /^https?:\/\//.test(String(values[i][ci] || '').trim()) ? String(values[i][ci]).trim() : '';
      const row = values[i];
      while (row.length < values[0].length - 1) row.push('');
      row.push(every || link || plain);
      if (link || plain) n++;
    }
    console.log(`Enlaces de «${name}»: ${n}.`);
  } catch (e) { console.log(`No se pudieron leer los enlaces de «${name}»:`, e.message); }
}

// ------------------------------------------------------ transformación datos

/**
 * River Guru (31): es la marca de kayakingspain.com (escuela de kayak del Pirineo); riverguru.es es la misma.
 * - «riverGuruUrl» → kayakingSpain, salvo la portada genérica de la guía (/info/guia-de-kayak), que no es del
 *   tramo: no se publica y sale en la auditoría para cambiarla por el artículo del tramo.
 * - «KayakingSpain PDF» → kayakingSpainPdf solo si es un PDF; si es un artículo, ocupa el lugar de kayakingSpain.
 */
const RG_GENERIC = /(kayakingspain\.com|riverguru\.es)\/info\/guia-de-kayak\/?$/i;
const riverGuruGeneric = [];
function riverGuruLinks(article, pdf) {
  let a = article && RG_GENERIC.test(article) ? null : article;
  let p = pdf;
  if (p && !/\.pdf(?:$|[?#])/i.test(p)) { if (!a) a = p; p = null; }
  return { kayakingSpain: a || null, kayakingSpainPdf: p || null, ...(article && RG_GENERIC.test(article) && !a ? { __rgGeneric: true } : {}) };
}

/** Valores admitidos en «Fuente de datos» (id de la pestaña «Fuentes»). Vacío = datos propios. */
const DATA_SOURCES = new Set(['mayan-whitewater', 'sup-embalses-rios', 'al-sur-del-pirineo', 'slalom-fernando-alonso', 'whitewater-guide']);

/** Cierre común de los tramos sacados de un libro: no los hemos comprobado; en el Tajo, además, hace falta declaración responsable. */
const BOOK_TITLE = { 'sup-embalses-rios': 'Rutas SUP en embalses y ríos', 'al-sur-del-pirineo': 'Al sur del Pirineo' };
const BOOK_NOTE = {
  'sup-embalses-rios': 'Aún no lo hemos comprobado en el río: si lo bajas, cuéntanoslo. En la cuenca del Tajo hay que presentar la declaración responsable de navegación y comprobar antes que el tramo está permitido.',
  'al-sur-del-pirineo': 'Aún no lo hemos comprobado en el río: si lo bajas, cuéntanoslo. Los datos son de un libro de 2013: antes de ir, comprueba si está permitido navegar y cómo está el río.',
  'whitewater-guide': 'Aún no lo hemos comprobado en el río: si lo bajas, cuéntanoslo. Los datos son de whitewater.guide: antes de ir, comprueba los accesos y si está permitido navegar.',
  'slalom-fernando-alonso': 'Aún no lo hemos comprobado: si lo conoces, cuéntanos cómo está. Los datos son de un mapa de 2021.',
};
const bookNote = (text, src) => { const n = BOOK_NOTE[(src || '').toLowerCase()]; return n ? [text, n].filter(Boolean).join(' ') : text; };

/** Lista blanca: lo único que se publica de cada fila. */
function buildSection(get, id, sourceRow, preview = false) {
  const pick = pickFor(id, sourceRow);
  const sheetImg = url(get('feature_image')) || url(get('featureImageUrl')) || '';
  const sheetIsPlaceholder = isPlaceholderImg(sheetImg);
  const start = point(get('Latitud_inicio'), get('Longitud_inicio'));
  // Sin embarque no hay sitio en el mapa, pero con Map = 1 tiene ficha y sale en el buscador, los índices, su río y su región (Sergi, 30/12/2026).
  if (!start && !preview && !(clean(get('Map')) === '1' && (clean(get('Río')) || clean(get('River'))) && (clean(get('Tramo')) || clean(get('Section'))))) return null;
  let end = start && point(get('LatitudFin'), get('LongitudFin'));
  // La hoja tiene filas donde LatitudFin repite la longitud: se descartan finales imposibles.
  // A más de 80 km en línea recta solo vale si los km del tramo dan para ello (travesías como el Utukok).
  if (end && (end[0] === end[1] || haversineKm(start, end) > Math.max(80, num(get('km')) || 0) || haversineKm(start, end) < 0.05)) end = null;

  const river = clean(get('Río')) || clean(get('River'));
  const section = clean(get('Tramo')) || clean(get('Section'));
  if (!river && !section) return null;

  const cat = clean(get('Categoría'));
  // «Packraft AT» = aguas tranquilas: si no hay otro grado, se considera grado I.
  let g = grade(get('river_class'), get('Categoría'), get('WW'), get('RiverApp Class'), get('Eaux Vives level'), get('Rivermap Level'), get('WW level'));
  const kind = get('Mar') === 's' ? 'sea' : get('Lake') === 's' ? 'lake' : 'river';
  // Aguas tranquilas («AT») solo en lagos, embalses y mar. Un río nunca es AT: su grado sale de las fuentes
  // (WW, RiverApp, Eaux-Vives, Rivermap) y, si ninguna lo da, es grado I, el más fácil de río.
  // «Kayak» o «Packraft AT» en Categoría dicen con qué se navega, no la dificultad.
  const flatwater = kind !== 'river';
  if (flatwater) g = { min: 1, max: 1, label: 'AT' };
  else if (!g && (/^kayak$/i.test(cat) || /\bAT\b/.test(cat) || /\bAT\b/.test(clean(get('river_class'))))) g = { min: 1, max: 1, label: 'I' };
  // Estado del artículo del blog (columna Publish): s = publicado, b = borrador, n = sin artículo.
  // Si hay enlace al blog pero Publish no es «s», se trata como borrador («en construcción»).
  const blogLink = url(get('blogURL'));
  const publishFlag = clean(get('Publish')).toLowerCase();
  const blogState = blogLink && /^https:\/\/blog\.packrafting\.cat\//.test(blogLink) ? (publishFlag === 's' ? 'published' : 'draft') : null;
  const published = blogState === 'published';
  // Crédito autorizado solo para esta ruta; no publica la ficha privada del socio.
  const routeAuthor = publishFlag === 's' ? clean(get('Autor público de ruta')) : '';
  const publicAsset = (header, ext) => {
    const expected = `${SITE}/data/gpx/${id}.${ext}`;
    return /^[a-z0-9-]+$/.test(id) && url(get(header)) === expected ? expected : null;
  };
  let externalGallery = [];
  if (routeAuthor) try {
    const list = JSON.parse(get('Galería Wikiloc') || '[]');
    if (Array.isArray(list)) externalGallery = list.filter(p => p && /^https:\/\/(?:s\d+\.wklcdn\.com|www\.wikiloc\.com)\/image_/.test(p.src || '') && /^https:\/\/www\.wikiloc\.com\/[^\s]+\/photo-\d+$/.test(p.url || '')).slice(0, 100).map(p => ({ src: p.src, url: p.url, caption: clean(p.caption), credit: clean(p.credit) || routeAuthor }));
  } catch {}
  const hasPost = !!blogState;
  // La elegida en el asistente manda si la hoja solo tiene el relleno; si no, la de la hoja (con artículo).
  const featureSrc = pick?.feature && (sheetIsPlaceholder || pick.force) ? pick.feature
    : (hasPost || routeAuthor) && !sheetIsPlaceholder ? sheetImg : null;
  // Sin foto real (falta, es el logo/miniatura de relleno o es de la web antigua) → null: la app pinta el logo.
  const year = (clean(get('Dia')).match(/(19|20)\d{2}/) || [])[0];

  // Rango de RiverMap: el de la hoja o, si la fila está enlazada y no lo trae, el de su extracto.
  const rmId = clean(get('Rivermap ID')) || String(get('riverMapUrl') || '').match(/[?&]inf=(\d+)/)?.[1] || '';
  const goodRange = clean(get('Rivermap Good Min')) && clean(get('Rivermap Good Max')) ? `${get('Rivermap Good Min')}-${get('Rivermap Good Max')}` : get('Good');
  const inSheet = [get('Rivermap Min'), goodRange, get('Rivermap Max')].some((v) => clean(v));
  const fromExtract = inSheet ? null : extractRange(RM_BY_ID.get(rmId), start, end);
  const [rmMin, rmGood, rmMax, rmUnit] = fromExtract || [get('Rivermap Min'), goodRange, get('Rivermap Max'), get('Rivermap Units')];
  const rmUnits = clean(rmUnit) || null;
  // Con un solo valor ideal: los límites que dé RiverMap (hoja o, si es el mismo valor, su extracto). Sin ellos, flowRanges calcula la zona.
  const rmFlow = RM_BY_ID.get(rmId)?.flow, rmOne = Number(String(rmGood ?? '').trim().replace(',', '.') || NaN);
  const rmBand = [get('Rivermap Good Min'), get('Rivermap Good Max')].some((v) => clean(v)) ? [get('Rivermap Good Min'), get('Rivermap Good Max')]
    : rmFlow && [rmFlow.mwMin, rmFlow.mw, rmFlow.mwMax].includes(rmOne) ? [rmFlow.mwMin, rmFlow.mwMax] : [];
  const flow = {
    gauge: clean(get('Medidor')) || null,
    gaugeUrl: url(String(get('medidorUrl') || '').split(/[\s|]+|,(?=\s*https?:)/).find((u) => /^https?:\/\//i.test(u))),
    min: clean(rmMin) || clean(get('Caudal\nMin')) || clean(get('Caudal Min')) || null,
    good: clean(get('Good')) || (fromExtract && clean(rmGood)) || null,
    max: clean(rmMax) || clean(get('Caudal\nMax')) || clean(get('Caudal Max')) || null,
    units: rmUnits,
  };
  // Rangos de navegación por fuente (estado del tramo según el caudal actual). Cada uno en su magnitud:
  // caudal (q, m³/s) o nivel (h, m). min = mínimo navegable · ideal = [gmin, gmax] · max = máximo recomendado.
  const { ranges, units, doubtful } = flowRanges({
    rmUnits: RM_UNITS.get(rmId),
    rivermap: [rmMin, rmGood, rmMax, rmUnits], rmBand,
    ww: [get('min'), get('opt'), get('max')],
    riverapp: [get('Low'), get('Med'), get('High')],
    sheet: [get('Caudal\nMin') || get('Caudal Min'), get('Caudal\nMax') || get('Caudal Max'), get('Caudal Ideal Min'), get('Caudal Ideal Max')],
  });
  for (const [src, v] of [['whitewater.guide', ['min', 'opt', 'max']], ['RiverApp', ['Low', 'Med', 'High']]]) {
    const cells = v.map((k) => clean(get(k)));
    if (!ranges.some((r) => r.src === src) && cells.some((x) => /[1-9]/.test(x))) (UNUSED[id] ||= []).push([src, cells.map((x) => x || '–').join(' / ')]);
  }
  // En un tramo sacado de un libro, el rango es del libro, no una recomendación nuestra.
  // En uno nuestro, también si la celda Medidor acaba citando el libro: «… (Al sur del Pirineo, 2013)».
  const bookTitle = BOOK_TITLE[clean(get('Fuente de datos')).toLowerCase()] || citedBook(flow.gauge);
  if (bookTitle) for (const r of ranges) if (r.src === 'Packrafting.cat') r.src = bookTitle;
  if (ranges.length) flow.ranges = ranges;
  // m³/s es lo que se entiende sin unidad: no se rellena, para no avisar de un cambio a quien sigue el tramo.
  if (!rmUnits && units && units !== 'm³/s') flow.units = units;
  if (doubtful.length) DOUBTFUL.push(`${river} · ${section}: ${doubtful.join(', ')}`);
  // Fuente y código de la estación del medidor (para el caudal en tiempo real, backlog 72).
  // Desnivel y pendientes que vienen en la hoja (copiados de RiverApp): para comparar con los del GPX.
  const refDrop = num(get('Drop')), refGrad = num(get('Gradient')), refTop = num(get('Top gradient'));
  const profileRef = refGrad != null || refDrop != null ? { drop: refDrop, grad: refGrad, top: refTop, src: 'RiverApp' } : null;
  const station = gaugeStation(flow.gaugeUrl);
  if (station) flow.station = { src: station.src, id: station.id, api: station.api };
  // Todas las fuentes del caudal en tiempo real (backlog 72): una o varias en medidorUrl.
  const stations = gaugeStations(get('medidorUrl'), flow.gauge);
  if (stations.length) flow.stations = stations;
  const rmStation = RM_STATION.get(rmId) || clean(get('Rivermap Station UUID'));
  // Un nivel solo vale en su escala. Si la del rango es la de RiverMap y en directo se lee otra, no se pueden comparar: se lee la suya.
  const otherScale = flow.ranges?.some((x) => x.src === 'Rivermap' && x.on === 'h') && stations.some((x) => x.src === 'rivermap' && !x.api) && stations.some((x) => x.api);
  if (otherScale && useRiverMapGauge(flow, rmStation)) flow.ranges = flow.ranges.filter((x) => x.on === 'q' || x.src === 'Rivermap');
  else if (flow.ranges && stations.some((x) => x.src === 'rivermap' && !x.api) && stations.some((x) => x.api)) {
    flow.ranges = flow.ranges.filter((x) => x.on === 'q' || fromSheet(x)); // el de la hoja se pone para el medidor en directo
    if (!flow.ranges.length) delete flow.ranges;
  }
  let matched = flow.rangeGauge ? 'rivermap' : matchRangeGauge(flow, RM_GAUGES[rmStation], rmStation);
  // Rango del extracto sin medidor comprobado: no se aplica al de la hoja, se lee el suyo.
  if (!matched && fromExtract && stations.some((x) => x.api) && useRiverMapGauge(flow, rmStation)) matched = 'rivermap';
  if (matched && matched !== 'mismo') GAUGE_LOG.push(`${river} · ${section}: ${matched === 'cambiado' ? `se lee ${RM_GAUGES[rmStation].name}, el medidor de su rango` : matched === 'rivermap' ? 'su rango se lee con el medidor de RiverMap' : `rango sin usar, es de ${RM_GAUGES[rmStation].name}`}`);
  else if (!matched && flow.ranges?.some((x) => x.src === 'Rivermap') && flow.stations?.some((x) => x.api || x.src === 'saih-ebro')) GAUGE_LOG.push(`${river} · ${section}: medidor de su rango sin comprobar`);

  return {
    id,
    river,
    section,
    country: clean(get('País')) || null,
    region: clean(get('Región 1')) || null,
    area: clean(get('Región 2')) || null,
    basin: clean(get('Cuenca Hidrográfica')) || null,
    // Columna «Río principal › afluentes» (EP): de río principal a afluente.
    basinChain: clean(get('Río principal › afluentes')) || null,
    putIn: clean(get('Inicio')) || null,
    takeOut: clean(get('Fin')) || null,
    start, end,
    km: num(get('km')) ?? num(get('Km1')),
    duration: clean(get('Duración')) || null,
    // Columna «Transporte» (V): cómo se hace la lanzadera o el acceso.
    transport: cleanTransport(get('Transporte')),
    // Columnas «Tipo de río», «Tipo de kayak» y «Suministro del río» (public/js/caracter.js).
    ...Object.fromEntries(CHARACTER_KEYS.map((k) => [k, cleanTags(k, get(CHARACTER[k].header))]).filter(([, v]) => v)),
    // Información práctica (tarea 40): contacto local, alojamiento, comer, Park4Night, actividades.
    extra: cleanExtra(get),
    // Packrafts usados en el tramo (35/70): desplegable múltiple con los nombres de la pestaña «Packrafts».
    boatNames: clean(get('Packrafts')) || undefined,
    // Bibliografía (33): libros de la pestaña «Libros» citados en sus columnas de «Rutas» (Riviers Nature, Libro1…).
    books: bookRefs(get, river, clean(get('País'))),
    author: routeAuthor && !/@/.test(routeAuthor) ? { name: routeAuthor, org: 'Packrafting.cat' } : authorOf(get('Persona')) || undefined,
    // 55 · «Revisado por» (nombres separados por comas) y «Fecha revisión».
    reviewed: reviewedOf(get('Revisado por'), get('Fecha revisión')) || undefined,
    spotify: spotifyOf(get('Spotify')) || undefined,
    // 41 · Topos Dirk©: «Topo Dirk» (nombre en su índice) y «Topo Dirk disponible» (1/0).
    topo: /^1$/.test(clean(get('Topo Dirk disponible'))) || url(get('Topo Dirk URL'))
      ? { name: (v => (/^\d+$/.test(v) ? null : v || null))(clean(get('Topo Dirk'))), url: url(get('Topo Dirk URL')) || null }
      : undefined,
    grade: g ? g.label : null, gmin: g ? g.min : null, gmax: g ? g.max : null,
    grades: flatwater ? undefined : gradesOf(get, g, EXT_EV?.exposure?.[id]?.cl),
    category: cat || null,
    // Tramos importados de otra guía con permiso: la ficha dice de quién son los datos («Fuente de datos»).
    dataSource: DATA_SOURCES.has(clean(get('Fuente de datos')).toLowerCase()) ? clean(get('Fuente de datos')).toLowerCase() : undefined,
    kind,
    craft: /kayak/i.test(cat) ? 'kayak' : /sail/i.test(cat) ? 'sailraft' : /\bAT\b/.test(cat) && kind !== 'river' ? 'packraft-at' : 'packraft',
    rating: stars(get('VAL')) ?? num(get('stars')),
    ratingWW: num(get('stars_whitewater')) ?? stars(get('WW')),
    ratingScenery: num(get('stars_paisaje')) ?? stars(get('Paisaje')),
    highlights: clean(get('Rapidos, peligros o otros sitios de interés principal')) || null,
    description: bookNote(clean(get('custom_excerpt')) || clean(get('Descripción')), clean(get('Fuente de datos'))) || null,
    year: year ? Number(year) : null,
    date: parseDate(get('Dia')),
    wikilocId: wikilocId(get('wikiloc_id'), get('wikilocUrl')),
    // GPX propio en Google Drive (columna «GPX»): track grabado, mejor que el cauce de OpenStreetMap.
    gpxId: (clean(get('GPX')).match(/drive\.google\.com\/file\/d\/([\w-]{20,})/) || [])[1] || null,
    kmlId: (clean(get('KML')).match(/drive\.google\.com\/file\/d\/([\w-]{20,})/) || [])[1] || null,
    publicGpx: publicAsset('GPX público', 'gpx') || undefined,
    publicKml: publicAsset('KML público', 'kml') || undefined,
    // GPX de una ruta aportada por un colaborador (/admin/propuestas/): la columna GPX apunta a /api/gpx/p<n>.gpx.
    storeGpx: (clean(get('GPX')).match(/\/api\/gpx\/(p\d+)\.gpx/) || [])[1] || null,
    flatwater,
    verified: clean(get('Map')) === '1',
    // Tramo realizado: la fila (o alguna del grupo) cuenta descensos («#»), km remados («Km1») o tiene fecha.
    // Sin nada de eso es información de guía (tramo aún no bajado): el mapa lo marca aparte.
    done: (num(get('#')) || 0) > 0 || (num(get('Km1')) || 0) > 0 || !!parseDate(get('Dia')),
    // «Variante de»: nombre del tramo principal del mismo río (o «Río|Tramo»). La fila no tiene ficha
    // propia: sus embarques, desembarques, GPX y perfil salen en la ficha del principal.
    variantOf: clean(get('Variante de')) || undefined,
    blogState,
    // Fila de la pestaña «Rutas» de la que sale el tramo (1 = cabecera).
    source: { sheet: SHEET_RANGE, row: sourceRow },
    flow: Object.values(flow).some(Boolean) ? flow : null,
    profileRef,
    // Foto entera (sin recortar) para la ficha y versión grande para el visor.
    image: featureSrc ? lh3(featureSrc, 1600, 1600, false) : null,
    imageFull: featureSrc ? lh3(featureSrc, 2400, 2400, false) : null,
    gallery: [...sketches(id), ...(pick?.gallery || []), ...externalGallery].length ? [...sketches(id), ...(pick?.gallery || []), ...externalGallery] : null,
    // Álbumes completos de Google Fotos (para el enlace desde la galería).
    albums: pick?.gallery?.length ? [url(get('photosUrl')), url(get('photos2Url'))].filter((u) => u && /photos\.(app\.goo\.gl|google\.com)/.test(u)) : null,
    imageCaption: (hasPost || routeAuthor) ? clean(get('feature_image_caption')) || null : null,
    imageAlt: clean(get('feature_image_alt')) || null,
    videos: videoList(get),
    chronicles: chroniclesOf(get),
    links: Object.fromEntries(Object.entries({
      blog: hasPost ? blogLink : null,
      wikiloc: url(get('wikilocUrl')),
      myMaps: myMapsViewer(get('googleMapUrl')),
      rivermap: riverMapLink(url(get('riverMapUrl'))),
      // Eaux-Vives: «Eaux Vives Topo» enlaza a la página del río y «Eaux Vives Topo 2» al recorrido
      // (parcours). «eauxVivesUrl» trae uno u otro según la fila: se usa solo como respaldo.
      eauxVives: evRiver(url(get('__ev1'))) || evRiver(url(get('eauxVivesUrl'))),
      eauxVivesSection: url(get('__ev2')) || (/\/parcours:\d+/.test(get('eauxVivesUrl') || '') ? url(get('eauxVivesUrl')) : null),
      ...riverGuruLinks(url(get('riverGuruUrl')), url(get('__ksPdf'))),
      video: url(get('videoUrl')),
      photos: url(get('photosUrl')), // con artículo o sin él (Sergi, 30/12/2026)
      photos2: url(get('photos2Url')),
      topoDirk: url(get('Topo Dirk URL')),
      wwGuide: url(get('wwGuideUrl')),
      riverApp: url(get('riverAppUrl')),
      trailCode: url(get('trailCodeUrl')),
      whitewaterGuidebook: url(get('whitewaterGuidebookUrl')),
      bhWhiteWater: url(get('bhWhiteWaterUrl')),
      mayanWhitewater: url(get('mayanWhitewaterUrl')),
      // Descarga original de un tercero: solo enlace, no se ingiere ni se presenta como GPX propio.
      bhWhiteWaterGpx: /^https:\/\/white-water\.ba\/static\/media\/[a-z0-9._-]+\.gpx$/i.test(clean(get('GPX'))) ? url(get('GPX')) : null,
    }).filter(([, v]) => v)),
  };
}

/**
 * Vídeos del tramo: columnas «Vídeos», «Vídeos 2», «Vídeos 3» (texto = título, hipervínculo = enlace),
 * «Vídeos más» (una línea por vídeo: «título enlace») y videoUrl. Sin repetidos (mismo vídeo de YouTube).
 */
function videoList(get) {
  const out = [];
  const key = (u) => (u.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || [])[1] || u.replace(/[?#].*$/, '');
  const add = (u, title) => {
    u = url(u);
    if (!u || out.some((v) => key(v.url) === key(u))) return;
    const t = clean(String(title || '').replace(/https?:\/\/\S+/g, '')).trim();
    out.push({ url: u, title: t || null });
  };
  for (const [c, l] of [['Vídeos', '__vid1'], ['Vídeos 2', '__vid2'], ['Vídeos 3', '__vid3']]) {
    const text = get(c) || '';
    add(get(l) || (text.match(/https?:\/\/\S+/) || [])[0], text);
  }
  for (const line of String(get('Vídeos más') || '').split(/\n+/)) {
    const m = line.match(/https?:\/\/\S+/);
    if (m) add(m[0], line);
  }
  add(get('videoUrl'), null);
  return out.length ? out : null;
}

// Cuenca para el filtro del mapa (nombre oficial en España; «Mar» y «Lago» no son cuencas).
const indexBasin = (b) => { const n = basinName(b); return n && !/^(mar|lago)\b/i.test(n) ? n : null; };

/** Versión compacta para index.json (lo mínimo para pintar, filtrar y buscar). */
const toIndex = (s) => ({
  id: s.id, r: s.river, s: s.section, c: s.country, rg: s.region, ...indexZones(s), a: s.area, ...(s.countries ? { cs: s.countries } : {}), ...(indexBasin(s.basin) ? { cu: indexBasin(s.basin) } : {}),
  ...(s.start ? { p: s.start, e: s.end } : {}), k: s.km, g: s.grade, g0: s.gmin, g1: s.gmax,
  t: s.kind, cr: s.craft, ...(s.flatwater ? { at: 1 } : {}), ...(s.highlights ? { hz: 1 } : {}), v: s.rating, ...(s.ratingScenery ? { vp: s.ratingScenery } : {}), ...(s.ratingWW ? { vw: s.ratingWW } : {}), b: s.blogState === 'published' ? 1 : s.blogState === 'draft' ? 2 : 0, ok: s.verified ? 1 : 0,
  pi: s.putIn, to: s.takeOut, ...(s.track ? { tr: 1 } : {}), ...(s.companions?.length ? { cp: s.companions } : {}),
  ...(s.done === false ? { nr: 1 } : {}), ...(s.variants?.length ? { va: s.variants.length } : {}), ...(tagIds(s).length ? { tg: tagIds(s) } : {}), ...(isCourse(s) ? { sl: 1 } : {}),
});

// ----------------------------------------------------------------- escritura

async function writeIfChanged(file, data) {
  const json = JSON.stringify(data, null, /(index|calendar|fotos|wikiloc|quedadas-hechas)\.json$/.test(file) ? 0 : 2) + '\n';
  const prev = existsSync(file) ? await readFile(file, 'utf8') : null;
  if (prev === json) return false;
  await writeFile(file, json);
  return true;
}

async function main() {
  await mkdir(SECTIONS, { recursive: true });
  const metaFile = path.join(OUT, 'meta.json');
  const prevMeta = existsSync(metaFile) ? JSON.parse(await readFile(metaFile, 'utf8')) : {};

  let rows = null, sourceModified = null;
  if (csvPath) {
    rows = parseCSV(await readFile(csvPath, 'utf8'));
  } else {
    const token = await googleToken();
    TOKEN = token;
    await syncEvents(token, SHEET_ID, OUT);
    sourceModified = await sheetModifiedTime(token);
    await loadPicks();
    await loadTipos();
    await loadWikilocGpx();
    await loadCommunity();
    await loadPanelPublished();
    // Las fotos elegidas y los GPX de Wikiloc cambian aparte de la hoja: si cambian, hay que regenerar.
    picksHash = createHash('sha1').update(JSON.stringify([PICKS, WLGPX, COMMUNITY, 'route-contributions-v1', 'companions-oidc-v2', 'cronicas-v1', ...(PANEL.length ? [PANEL] : []), ...(Object.keys(TIPOS).length ? [TIPOS] : [])])).digest('hex').slice(0, 12);
    const privatePending = existsSync(path.join(CACHE, 'companions-ingest-pending.json'));
    if (!force && !privatePending && sourceModified && sourceModified === prevMeta.sourceModified && picksHash === prevMeta.picksHash) {
      console.log(`Sin cambios en la hoja desde ${sourceModified}: se reutilizan las fichas existentes.`);
    } else {
      rows = await readSheet(token);
      await loadCompanions(token);
      await loadGear(token);
      await loadExtras(token);
      await loadShortLinks(token);
    }
  }

  const sections = rows ? sectionsFromRows(await autoFixRows(rows)) : await sectionsFromDisk();
  // Sin la hoja, las variantes (que no tienen ficha propia) salen de la copia de la última sincronización.
  if (!rows && existsSync(VARIANTS_FILE)) sections.push(...JSON.parse(await readFile(VARIANTS_FILE, 'utf8')));

  if (rows) for (const s of sections) if (TIPOS[s.id]) Object.assign(s, addTags(s, TIPOS[s.id]));

  // Trazados por el cauce (solo se calculan los nuevos o los que cambian de coordenadas).
  if (!Object.keys(WLGPX).length) await loadWikilocGpx();
  // Clave del GPX guardado en /api/gpx: el de la propuesta («p<n>») o el de Wikiloc.
  for (const s of sections) {
    if (!s.gpxId && s.storeGpx && WLGPX[s.storeGpx]) s.wikilocGpxKey = s.storeGpx;
    else if (!s.gpxId && s.wikilocId && WLGPX[s.wikilocId]) s.wikilocGpxKey = s.wikilocId;
    s.wlGpx = s.wikilocGpxKey ? WLGPX[s.wikilocGpxKey].updated : null;
    if (!s.storeGpx) delete s.storeGpx; // solo se guarda en la ficha cuando existe
  }
  // Sin GPX, el desembarque del sitio de «Fin» se pone ya: si no, el tramo nunca llegaba a tener cauce. Al ser una
  // coordenada deducida, su cauce solo se acepta con las comprobaciones estrictas (trackDoubt).
  if (rows) {
    for (const r of Object.values(rawCoords)) { r.inPt = AUTO.links[r.inLink] || null; r.outPt = AUTO.links[r.outLink] || null; }
    placeEnds(sections.filter((s) => !(s.publicGpx || s.gpxId || s.wlGpx)), { raw: rawCoords, fixed: AUTO.fixed });
    for (const s of sections) if (s.auto?.end === 'sitio') Object.defineProperty(s, 'strictTrack', { value: true }); // no enumerable: no va a la ficha
  }
  let tracks = new Map();
  if (doTracks) tracks = await updateTracks(sections, { outDir: TRACKS, cacheFile: path.join(CACHE, 'tracks.json'), max: tracksMax, budgetMin: Number(process.env.TRACKS_BUDGET_MIN || 12), gpxBase: process.env.PUSH_BASE || SITE });
  else if (existsSync(path.join(CACHE, 'tracks.json'))) {
    const c = JSON.parse(await readFile(path.join(CACHE, 'tracks.json'), 'utf8'));
    for (const [id, v] of Object.entries(c)) if (v.status === 'ok' && existsSync(path.join(TRACKS, `${id}.json`))) tracks.set(id, { km: v.km, matched: v.matched, ...(v.source ? { source: 'gpx' } : {}) }); // «gpx» y «wikiloc» son tracks grabados
  }
  // 123 · Si hay GPX, manda el GPX; los puntos de otras fuentes que están en el río quedan como alternativos.
  if (rows) {
    await autoEnds(sections, { tracksDir: TRACKS, raw: rawCoords, fixed: AUTO.fixed });
  }
  // 52 · Rápidos, peligros y puntos con PK (waypoints de los GPX + pestaña «Puntos»).
  try {
    await applyPoints(sections, {
      tracksDir: TRACKS, cacheFile: path.join(CACHE, 'waypoints.json'), gpxBase: process.env.PUSH_BASE || SITE,
      trackKm: (s) => tracks.get(s.id)?.km || s.km || null, sheetRows: PUNTOS,
    });
  } catch (e) { console.log(`Puntos: ${e.message}`); }
  fixEndNames(sections); // 124: el sitio de Inicio/Fin guardado como alternativo no da nombre al principal
  // Rutas circulares (columna «Circular» o GPX que acaba donde empieza), también cuando se acaban de calcular los trazados.
  for (const [id, v] of tracks) if (v && isLoop(id)) tracks.set(id, { ...v, loop: true });
  const knownCountries = new Set(sections.map((s) => s.country).filter(Boolean));
  for (const s of sections) {
    applyZones(s); // comunidad, provincia y zonas, por su posición
    const cs = countriesOf(s, knownCountries);
    s.countries = cs.length > 1 ? cs : null;
  }
  for (const s of sections) {
    s.track = tracks.has(s.id) ? tracks.get(s.id) : null;
    s.page = pagePath(s);
    if (s.publicGpx) s.links = { ...s.links, gpx: s.publicGpx };
    else if (s.gpxId) s.links = { ...s.links, gpx: `https://drive.google.com/uc?export=download&id=${s.gpxId}` };
    else if (s.wlGpx) s.links = { ...s.links, gpx: `${SITE}/api/gpx/${s.wikilocGpxKey}.gpx` };
    if (s.publicKml) s.links = { ...s.links, kml: s.publicKml };
    else if (s.kmlId) s.links = { ...s.links, kml: `https://drive.google.com/uc?export=download&id=${s.kmlId}` };
    else if (s.wlGpx) s.links = { ...s.links, kml: `${SITE}/api/gpx/${s.wikilocGpxKey}.kml` };
    delete s.kmlId;
    // whitewater.guide: la columna wwGuideUrl manda; si no, el emparejado de confianza alta (embarque y
    // desembarque a menos de 1,5 km y mismo río).
    if (!s.links?.wwGuide && WW_HIGH.has(s.id)) s.links = { ...s.links, wwGuide: WW_HIGH.get(s.id) };
    // RiverApp: página del río (sus tramos solo están en la app), emparejada por nombre y país.
    if (!s.links?.riverApp && RA_RIVER.has(s.id)) s.links = { ...s.links, riverApp: RA_RIVER.get(s.id) };
    // The Trail Code (4): columna trailCodeUrl o emparejado de confianza alta (mismo río y nombres del tramo).
    if (!s.links?.trailCode && TC_HIGH.has(s.id)) s.links = { ...s.links, trailCode: TC_HIGH.get(s.id) };
    // 27 · Engagement de Eaux-Vives (E1–E4) del recorrido enlazado.
    const ev = EXT_EV?.exposure?.[s.id];
    s.engagement = ev?.e ? { v: ev.e, src: 'Eaux-Vives' } : null;
    if (s.links?.__rgGeneric) { riverGuruGeneric.push({ id: s.id, r: s.river, s: s.section, row: s.source?.row || null }); delete s.links.__rgGeneric; }
    delete s.wlGpx;
    delete s.wikilocGpxKey;
  }
  // Duración: la de la hoja manda; si falta, se estima con la distancia, la dificultad y,
  // si hay track GPS con altitud, su pendiente media (más pendiente = más corriente).
  for (const s of sections) {
    if (isSlalom(s)) s.slalom = true; // campo de slalom (85): sin desembarque «real»
    s.split = gpsSplit(s);
    s.profile = gpsProfile(s);
    s.durationEst = sectionDuration(s, trackOf(s));
  }
  // Lanzadera: pocas rutas nuevas por ejecución; un fallo no para la sincronización.
  try { await updateShuttle(sections); } catch (e) { console.log(`Lanzadera: ${e.message}`); }
  await extractVariants(sections, tracks);
  if (rows) await addCommunity(sections);
  // Configuración editorial independiente de la hoja; nunca convierte una referencia en medidor propio.
  applyGaugeReferences(sections, JSON.parse(await readFile(path.join(ROOT, 'scripts', 'gauge-references.json'), 'utf8')));
  applyOwnRiverMap(sections, (id) => RM_BY_ID.get(id));
  if (rows) await writeRepeatRedirects(sections);
  // Expertos locales del río (pestaña «Compañeros»): solo con la hoja leída (si no, se conservan los de las fichas).
  if (rows) applyExperts(sections);
  if (rows) applyPackrafts(sections);
  const gradStats = await writeGradientStats(sections, OUT);
  await writeWikilocList(sections);
  await writeTracksLayer(tracks, sections);

  // Antes de writeAll: /material/ se genera con las páginas índice a partir de material.json.
  if (rows) await writeGear(sections);
  if (rows) await writeExtras(sections);
  if (rows) await writeExternalLayers();
  const imported = await riverMapSections(rows);
  await buildRiverOrder([...sections, ...imported], { root: ROOT, keyOf: riverSlug });
  await writeAll(sections, prevMeta, sourceModified, metaFile);
  await writeIfChanged(path.join(OUT, 'dashboard-quality.json'), buildDashboardQuality(sections));
  await writeIfChanged(path.join(OUT, 'dashboard-rivermap-quality.json'), buildImportedDashboardQuality(imported));
  if (Object.keys(rawCoords).length) {
    const links = await resolveMapLinks(Object.values(rawCoords).flatMap((r) => [r.inLink, r.outLink]), path.join(CACHE, 'maplinks.json'));
    for (const r of Object.values(rawCoords)) { r.inPt = links[r.inLink] || null; r.outPt = links[r.outLink] || null; }
  }
  // Estaciones con API para el caudal en tiempo real: las lee /api/flow/refresh (recolector horario).
  await writeIfChanged(path.join(OUT, 'flow-stations.json'), flowStationList(sections, imported));
  await writeText(path.join(OUT, 'rivermap-medidores.json'), `${JSON.stringify(riverMapGaugeMap([...sections, ...imported]))}\n`);
  // 54 · Tramos que se pueden vigilar por caudal (estación con API + rango): los lee /api/push/flow-alerts.
  await writeIfChanged(path.join(OUT, 'flow-alerts.json'), flowAlertList(sections));
  const gaugeSuggest = await suggestGauges(sections, path.join(CACHE, 'gauge-suggest.json')).catch((e) => { console.warn(`Sugerencias de medidores: ${e.message}`); return null; });
  const acaSuggest = await suggestAcaGauges(sections, path.join(CACHE, 'aca-catalog-v2.json')).catch((e) => { console.warn(`Sugerencias de medidores ACA: ${e.message}`); return []; });
  if (gaugeSuggest && acaSuggest.length) gaugeSuggest.push(...acaSuggest);
  const arsoSuggest = await suggestArsoGauges(sections, path.join(CACHE, 'arso-stations.json')).catch((e) => { console.warn(`Sugerencias de medidores ARSO: ${e.message}`); return []; });
  if (gaugeSuggest && arsoSuggest.length) gaugeSuggest.push(...arsoSuggest);
  if (GAUGE_LOG.length) console.log(`Medidores de los rangos de RiverMap (${GAUGE_LOG.length}):\n - ${GAUGE_LOG.join('\n - ')}`);
  if (Object.keys(UNUSED).length) await writeText(path.join(OUT, 'rangos-dudosos.json'), `${JSON.stringify(UNUSED)}\n`);
  if (DOUBTFUL.length) console.log(`Rangos de caudal sin unidad clara, que no se usan (${DOUBTFUL.length}):\n - ${DOUBTFUL.join('\n - ')}`);
  // Sin leer la hoja no hay valores originales ni sitios de Google Maps (J/K): se conserva la auditoría anterior.
  if (Object.keys(rawCoords).length || !existsSync(path.join(OUT, 'auditoria.json'))) {
    const audit = await buildAudit(sections.filter((s) => s.start), { dataDir: OUT, cacheFile: path.join(CACHE, 'tracks.json'), raw: rawCoords, gradStats, cols: Object.keys(SHEET_COLS).length ? SHEET_COLS : null, gaugeSuggest, extra: { riverGuruGeneric }, fixed: AUTO.fixed });
    console.log(`Auditoría: ${audit.track} con trazado (${audit.gps} GPS), ${audit.missing} sin trazado, ${audit.issues} con coordenadas que no cuadran.`);
  } else console.log(`Auditoría: hoja sin leer, se conserva la anterior${await refreshTrackAudit(sections.filter((s) => s.start), { dataDir: OUT }) ? ' con los trazados de ahora' : ''}.`);
  if (rows) { await writeCalendar(); await writePhotoPicks(); await writeExpeditions(sections); await writeSources(sections, rows); await writeCompanions(sections); await writeSheetIssues(rows, sections); }

  const pages = await buildSitePages(sections, { publicDir: path.join(ROOT, 'public'), cacheDir: CACHE, site: SITE, baseline: '2026-12-16T00:00:00.000Z', imported });
  console.log(`Páginas para compartir actualizadas: ${pages.written}; tramos nuevos: ${pages.fresh.length ? pages.fresh.join(', ') : 'ninguno'}.`);
  await writeShortLinks([...sections, ...imported]);
  const announce = await pendingAnnouncements(sections, CACHE);
  if (announce) console.log(`Avisos pendientes: ${announce.ids.join(', ')}`);
  const updates = rows ? await followUpdates(sections) : [];
  if (updates.length) console.log(`Avisos a quien sigue tramos: ${updates.map((u) => u.topic).join(', ')}`);
  if (process.env.ANNOUNCE_FILE) await writeFile(process.env.ANNOUNCE_FILE, JSON.stringify({ ids: [], ...(announce || {}), updates }));
  if (process.env.GITHUB_OUTPUT && pages.fresh.length) await writeFile(process.env.GITHUB_OUTPUT, `new_sections=${pages.fresh.join(',')}\n`, { flag: 'a' });
}

/**
 * Cambios relevantes en tramos (para avisar a quien los sigue): artículo publicado o en
 * construcción, descripción, peligros, dificultad, distancia, embarques, caudal, descensos nuevos
 * y fotos. Guarda la «huella» de cada tramo en data-cache/follow-fp.json.
 */
/** Qué rango manda no es una novedad del tramo: la huella los ordena siempre igual. */
const ownLast = (l) => [...l.filter((r) => !fromSheet(r)), ...l.filter(fromSheet)];
async function followUpdates(sections) {
  const file = path.join(CACHE, 'follow-fp.json');
  const prev = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : null;
  const descents = new Map();
  for (const e of calendar.entries) if (e.id && !e.v) descents.set(e.id, (descents.get(e.id) || 0) + (e.n || 1));
  const next = {};
  const updates = [];
  for (const s of sections) {
    if (!s.verified) continue;
    const fp = {
      blog: s.blogState || '', desc: sha(s.description || ''), hz: sha(s.highlights || ''), grade: s.grade || '', km: s.km || '',
      put: sha(`${s.putIn}|${s.takeOut}|${s.start}|${s.end}`), flow: sha(JSON.stringify({ ...(s.flow || {}), ...(s.flow?.ranges ? { ranges: ownLast(s.flow.ranges) } : {}), stations: undefined, rangeStation: undefined })), n: descents.get(s.id) || 0, ph: (s.gallery || []).length,
    };
    next[s.id] = fp;
    const o = prev && prev[s.id];
    if (!o) continue;
    const why = [];
    if (fp.blog !== o.blog) why.push(fp.blog === 'published' ? 'ya tiene artículo en el blog' : fp.blog === 'draft' ? 'tiene artículo en construcción' : 'ha cambiado el artículo');
    if (fp.n > o.n) why.push(fp.n - o.n > 1 ? `${fp.n - o.n} descensos nuevos` : 'un descenso nuevo');
    if (fp.hz !== o.hz) why.push('rápidos y peligros actualizados');
    if (fp.desc !== o.desc) why.push('descripción actualizada');
    if (fp.grade !== o.grade || fp.km !== o.km) why.push('datos del tramo actualizados');
    // Una corrección automática de coordenadas (123) no es una novedad que avisar.
    if (fp.put !== o.put && !s.auto) why.push('embarque o desembarque actualizados');
    if (fp.flow !== o.flow) why.push('caudales actualizados');
    if (fp.ph > o.ph) why.push('fotos nuevas');
    if (why.length) {
      const txt = why.join(', ');
      updates.push({ topic: s.id, message: { title: `Novedades · ${s.river} · ${s.section}`, body: txt.charAt(0).toUpperCase() + txt.slice(1) + '.', url: s.page || `/?t=${s.id}` } });
    }
  }
  await writeFile(file, JSON.stringify(next) + '\n');
  return prev ? updates.slice(0, 40) : [];
}

// ------------------------------------------------ expediciones (pestaña «Expediciones»)
let TOKEN = null;
const isoDate = (v) => { const t = clean(v); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : parseDate(t); };
async function writeExpeditions(sections) {
  if (!TOKEN) return;
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent('Expediciones')}?valueRenderOption=FORMATTED_VALUE`, { headers: { authorization: `Bearer ${TOKEN}` } });
  if (!r.ok) { console.log(`Expediciones: no se pudo leer la pestaña (${r.status}).`); return; }
  const rows = (await r.json()).values || [];
  if (rows.length < 2) return;
  const H = rows[0].map((h) => clean(h).toLowerCase());
  const col = (name) => H.findIndex((h) => h.startsWith(name));
  const C = { id: col('id'), n: col('nombre'), st: col('estado'), a: col('inicio'), b: col('fin'), c: col('país'), rg: col('regi'), r: col('río'), ids: col('tramos'), u: col('artículo'), d: col('descrip'), im: col('imagen'), p: col('publicar'), w: col('organiza'), up: col('dentro de') };
  const byId = new Map(sections.map((s) => [s.id, s]));
  const all = [];
  for (const row of rows.slice(1)) {
    const g = (k) => (C[k] >= 0 ? clean(row[C[k]] || '') : '');
    const name = g('n');
    if (!name || g('p').toLowerCase() === 'n') continue;
    const id = slugify(g('id') || name);
    const start = isoDate(g('a')), end = isoDate(g('b'));
    const { ids, descents: desc, log } = expeditionData({ ids: g('ids').split(/[,\s]+/).filter(Boolean), entries: calendar.entries, start, end, has: (x) => byId.has(x), fix: repeatOf, owner: sheetOwner()?.id });
    const days = new Set(desc.map((e) => e.d)).size;
    const km = Math.round(desc.reduce((t, e) => t + (e.kp || 0), 0));
    const secs = ids.map((x) => byId.get(x)).filter((s) => s.verified);
    // Fotos escogidas en la página de la expedición (clave «exp-<id>»): la primera es la portada.
    const pk = PICKS[`exp-${id}`];
    const img = pk?.feature || url(g('im')) || secs.map((s) => s.image).find((im) => im && !isPlaceholderImg(im)) || null;
    const blogs = [...new Set(secs.filter((s) => s.blogState === 'published').map((s) => s.links?.blog))].length;
    all.push({
      id, name, status: (g('st') || 'hecha').toLowerCase(), start, end,
      countries: g('c').split(/,\s*/).filter(Boolean), regions: g('rg'), rivers: g('r').split(/,\s*/).filter(Boolean),
      days, descents: desc.length, km, companions: [...new Set(desc.flatMap((e) => e.p || []))], blog: url(g('u')), description: g('d'), image: img, ...(pk?.gallery?.length ? { photos: pk.gallery } : {}), posts: blogs, ...(g('w') ? { with: g('w').split(/[,;]\s*/).map(slugify).filter(Boolean) } : {}),
      sections: secs.map((s) => ({ id: s.id, r: s.river, s: s.section, page: s.page, g: s.grade, k: s.km, im: s.image && !isPlaceholderImg(s.image) ? s.image : null, b: s.blogState === 'published' ? 1 : s.blogState === 'draft' ? 2 : 0 })),
      ...(g('up') ? { within: slugify(g('up')) } : {}),
      ...(log.length ? { log: log.map(({ r: river, s: name, ...x }) => (secs.some((s) => s.id === x.id) ? x : { ...x, r: river, s: name })) } : {}),
    });
  }
  const list = nestParts(all);
  const order = { futura: 0, hecha: 1, explorada: 2, deseo: 3 };
  list.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || (b.start || '').localeCompare(a.start || '') || a.name.localeCompare(b.name, 'es'));
  await writeIfChanged(path.join(OUT, 'expediciones.json'), list);
  console.log(`Expediciones: ${list.length}.`);
}

// ------------------------------------------------ compañeros de ruta (pestaña «Compañeros»)
/**
 * Lista en la pestaña «Compañeros» (id · Nombre · Variantes · Tramos · Socio · Publicar · Avatar · Álbum avatar · Notas privadas)
 * y, por fila de «Rutas», la columna «Compañeros lista» (desplegable múltiple) o, si está vacía, el texto libre de «Compañeros».
 * Privacidad: en la web solo salen los compañeros con Publicar = s. Los demás datos (todos los nombres, el texto libre,
 * las notas) van solo a /admin/companeros/ a través de /api/companions/data, protegido con ADMIN_TOKEN.
 */
let COMP = companionIndex([]);
let COMP_ROWS = [];
const ROWCOMP = new Map(); // fila → { ids, pub, unknown, … }
// Publicadas en /admin/companeros/fotos/ al ponerles avatar. Si no se puede leer, vale la última lista: así un fallo no quita fichas.
let PANEL = [];
async function loadPanelPublished() {
  const file = path.join(CACHE, 'companions-panel.json');
  if (existsSync(file)) PANEL = JSON.parse(await readFile(file, 'utf8'));
  if (!hasActionsOIDC()) return;
  try {
    const base = (process.env.PUSH_BASE || SITE).replace(/\/$/, '');
    PANEL = (await ingestGet(`${base}/api/companions/publicar`, 'river-guide-companions')).ids.filter((x) => /^[a-z0-9-]+$/.test(x)).sort();
    if (PANEL.length || existsSync(file)) await writeIfChanged(file, PANEL);
  } catch (e) { console.warn(`Compañeros publicados desde el panel: ${e.message}; se usa la última lista.`); }
}
async function loadCompanions(token) {
  try {
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent('Compañeros')}?valueRenderOption=FORMATTED_VALUE`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) throw Error(`no se pudo leer la pestaña (${r.status})`);
    const rows = (await r.json()).values || [];
    const H = (rows[0] || []).map((h) => clean(h));
    COMP_ROWS = rows.slice(1).map((row, i) => ({ ...Object.fromEntries(H.map((h, j) => [h, clean(row[j] || '')])), __row: i + 2 }));
    COMP = applyPanel(companionIndex(COMP_ROWS), PANEL);
    if (!COMP.list.length) throw Error('lista vacía; no se sustituirán los datos anteriores');
    console.log(`Compañeros: ${COMP.list.length} en la lista, ${COMP.list.filter((c) => c.publish).length} públicos.`);
  } catch (e) { throw Error(`Compañeros: ${e.message}`); }
}
function companionRow(get, s, row) {
  const list = clean(get('Compañeros lista'));
  const text = clean(get('Compañeros'));
  // Sin nadie apuntado: solo va al panel, para completarlo («Faltan compañeros»). No cambia nada en la web.
  const blank = !list && !text;
  if (blank && !(parseDate(clean(get('Dia'))) && (num(get('#')) > 0 || num(get('Km1')) > 0))) return;
  const names = list ? list.split(/\s*,\s*/).filter(Boolean) : parseCompanions(text);
  const found = [], unknown = [];
  for (const n of names) { const c = COMP.find(n); if (c) { if (!found.includes(c)) found.push(c); } else unknown.push(n); }
  const pub = found.filter((c) => c.publish).map((c) => c.id);
  ROWCOMP.set(row, {
    row, id: s?.id || null, r: clean(get('Río')), s: clean(get('Tramo')), d: parseDate(clean(get('Dia'))) || null,
    text, list, ids: found.map((c) => c.id), pub, unknown, review: !list && needsReview(text),
    albums: [url(get('photosUrl')), url(get('photos2Url'))].filter(Boolean),
    // Igual que el calendario: «#» = descensos de la fila y «Km1» = km remados; sin ninguno, visita (no suma).
    ...(() => { const n = Math.max(0, Math.round(num(get('#')) || 0)), kp = Math.max(0, num(get('Km1')) || 0); return n || kp ? { n: n || 1, kp } : { v: 1, ...(YES.test(clean(get('Remado por compañeros')) || '') ? { cp: 1, ...(num(get('km')) > 0 ? { kp: num(get('km')) } : {}) } : {}) }; })(), // cp: los km de esa fila, que pueden ser menos que los del tramo
  });
  if (s && !blank) {
    s.companions = pub;
    const others = found.length - pub.length + unknown.length;
    if (others > 0) s.companionsOthers = others;
  }
}
// ------------------------------------------------ «Juega en casa», por río y a mano
/**
 * En la web se llama «Juega en casa»; las columnas de la hoja conservan su nombre.
 * Columnas de «Compañeros»: «Experto en» (ríos separados por comas, como en la columna Río de «Rutas»),
 * «Por qué es referencia», «Cómo contactar» y «Permiso experto». Solo sale en la web quien tiene
 * Publicar = s y Permiso experto = s. Del contacto solo se publica una web o un @usuario de Instagram;
 * si no hay (o es un correo o un teléfono), el contacto va a través de Packrafting.cat.
 */
const YES = /^(s|si|sí|y|yes|1|x|true)$/i;
const riverKey = (t) => clean(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function expertContact(v) {
  const t = clean(v || '');
  const u = t.match(/https?:\/\/[^\s|,]+/i)?.[0];
  if (u) {
    let host = 'Web'; try { host = new URL(u).hostname.replace(/^www\./, ''); } catch {}
    return { url: u, label: /instagram\.com/i.test(u) ? 'Instagram' : host };
  }
  const ig = t.match(/^@([\w.]{2,30})$/);
  if (ig) return { url: `https://www.instagram.com/${ig[1]}/`, label: `@${ig[1]}` };
  return null;
}
function applyExperts(sections) {
  const byRiver = new Map();
  for (const r of COMP_ROWS) {
    if (!r.Nombre || !YES.test(r.Publicar || '') || !YES.test(r['Permiso experto'] || '')) continue;
    const rivers = String(r['Experto en'] || '').split(/\s*[,;]\s*/).map(riverKey).filter(Boolean);
    const c = COMP.find(r.Nombre);
    const e = { id: c?.id || slugify(r.Nombre), name: r.Nombre, avatar: c?.avatar || null, why: r['Por qué es referencia'] || null, contact: expertContact(r['Cómo contactar']) };
    for (const k of rivers) { if (!byRiver.has(k)) byRiver.set(k, []); byRiver.get(k).push(e); }
  }
  let n = 0;
  for (const s of sections) {
    // «Fontaulière + Ardèche», «Nive/Irrobi»: vale cualquiera de los ríos del nombre.
    const keys = [riverKey(s.river), ...String(s.river || '').split(/\s*[+/]\s*/).map(riverKey)];
    const found = [...new Map(keys.flatMap((k) => byRiver.get(k) || []).map((e) => [e.id, e])).values()];
    if (found.length) { s.experts = found; n++; } else delete s.experts;
  }
  console.log(`Expertos locales: ${[...new Set([...byRiver.values()].flat().map((e) => e.id))].length} con permiso, en ${n} tramos.`);
}

// ------------------------------------------------ packrafts y material (tareas 70, 35 y 62)
/**
 * Pestaña «Packrafts»: un modelo por fila (id · Nombre · Marca · Modelo · … · Nuestro (s/n) · Publicar (s/n) · Notas privadas · Orden · Artículo del blog · Icono (URL)).
 * El «Nombre» es lo que se elige en los desplegables de «Rutas» (columna Packrafts) y «Compañeros» (columna Packrafts).
 * Pestaña «Material»: resto del equipo (columnas de la tarea 62). Las notas privadas nunca se publican.
 */
let BOATS = [];
let GEAR = [];
const BOATS_BY = new Map();
async function readTab(token, name) {
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(name)}?valueRenderOption=FORMATTED_VALUE`, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) { console.log(`${name}: no se pudo leer la pestaña (${r.status}).`); return []; }
  const rows = (await r.json()).values || [];
  const H = (rows[0] || []).map((h) => clean(h));
  return rows.slice(1).map((row) => Object.fromEntries(H.map((h, j) => [h, clean(row[j] || '')])));
}
const numG = (v) => { const n = Number(String(v || '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) && String(v || '').trim() !== '' ? n : null; };
const isNo = (v) => /^(n|no|0|false)$/i.test(String(v || '').trim());
async function loadGear(token) {
  try {
    BOATS = (await readTab(token, 'Packrafts')).filter((r) => r.Nombre).map((r) => ({
      id: slugify(r.id || r.Nombre), name: r.Nombre, brand: r.Marca || null, model: r.Modelo || null, version: r['Versión / año'] || null,
      type: r.Tipo || null, use: r.Uso || null, seats: numG(r.Plazas), weight: numG(r['Peso (g)']), load: numG(r['Carga máx. (kg)']),
      length: numG(r['Longitud (cm)']), material: r.Material || null, deck: r['Cubierta / autovaciable'] || null, price: numG(r['Precio (€)']),
      web: url(r.Web), image: url(r['Imagen (URL)']), description: r['Descripción'] || null, ours: YES.test(r['Nuestro (s/n)'] || ''),
      blog: url(r['Artículo del blog']), icon: url(r['Icono (URL)']), order: numG(r.Orden),
      publish: !isNo(r['Publicar (s/n)']),
    }));
    BOATS_BY.clear();
    for (const b of BOATS) { BOATS_BY.set(nameKey(b.name), b); BOATS_BY.set(b.id, b); }
    GEAR = (await readTab(token, 'Material')).filter((r) => r.Nombre && !isNo(r['Publicar (s/n)'])).map((r) => ({
      id: slugify(r.id || [r.Marca, r.Nombre].filter(Boolean).join(' ')), name: r.Nombre, brand: r.Marca || null, model: r.Modelo || null, size: r['Versión o talla'] || null,
      cat: r['Categoría'] || 'Otros', sub: r['Subcategoría'] || null, use: r.Uso || null, level: r.Nivel || null,
      weight: numG(r['Peso (g)']), volume: r['Medidas plegado / volumen (l)'] || null, material: r.Material || null, load: numG(r['Carga máx. (kg)']),
      seats: numG(r.Plazas), season: r['Temporada / temperatura'] || null, key: r['Características clave'] || null,
      price: numG(r['Precio (€)']), currency: r['Moneda original'] || null, priceDate: r['Fecha del precio'] || null, shop: r.Tienda || null,
      buy: url(r['Enlace de compra']), maker: url(r['Enlace del fabricante']), affiliate: YES.test(r['Código descuento o afiliado (s/n)'] || ''),
      used: YES.test(r['¿Lo usamos? (s/n)'] || ''), rating: numG(r['Valoración (1-5)']), pros: r.Pros || null, cons: r.Contras || null, since: r['Desde (año)'] || null,
      trips: (r['Expediciones o tramos (ids)'] || '').split(/\s*[,;]\s*/).filter(Boolean), blog: url(r['Artículo del blog']), image: url(r['Imagen (URL)']),
      list: r['Lista de viaje'] || null, qty: numG(r.Cantidad), order: numG(r.Orden) ?? 999,
    }));
    console.log(`Packrafts: ${BOATS.length} modelos (${BOATS.filter((b) => b.ours).length} nuestros). Material: ${GEAR.length} piezas publicables.`);
  } catch (e) { console.log(`Packrafts/Material: ${e.message}`); }
}
/** «Alpacka Gnarwhal, Mekong …» → [{ id, name }] (los que no están en la pestaña salen sin enlace). */
function boatRefs(v) {
  return String(v || '').split(/\s*,\s*/).filter(Boolean).map((n) => {
    const b = BOATS_BY.get(nameKey(n));
    return b ? { id: b.id, name: b.name, ...(b.publish ? {} : { hidden: true }) } : { id: null, name: n };
  });
}
function applyPackrafts(sections) {
  let n = 0;
  for (const s of sections) {
    const refs = boatRefs(s.boatNames);
    delete s.boatNames;
    if (refs.length) { s.packrafts = refs.map(({ hidden, ...r }) => (hidden ? { ...r, id: null } : r)); n++; } else delete s.packrafts;
  }
  console.log(`Packrafts por tramo: ${n} tramos con bote indicado.`);
}
async function writeGear(sections) {
  const count = new Map();
  for (const s of sections) for (const b of s.packrafts || []) if (b.id) count.set(b.id, (count.get(b.id) || 0) + 1);
  const owners = new Map();
  for (const r of COMP_ROWS) {
    const c = COMP.find(r.Nombre);
    if (!c?.publish) continue;
    for (const b of boatRefs(r.Packrafts)) if (b.id) owners.set(b.id, [...(owners.get(b.id) || []), { id: c.id, name: c.name }]);
  }
  const boats = BOATS.filter((b) => b.publish).map(({ publish, ...b }) => ({ ...b, tramos: count.get(b.id) || 0, owners: owners.get(b.id) || [] }));
  // Columna «Orden» (1, 2, 3…): los que la tienen van primero; el resto, como siempre.
  boats.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || Number(b.ours) - Number(a.ours) || b.tramos - a.tramos || a.name.localeCompare(b.name, 'es'));
  const gear = [...GEAR].sort((a, b) => a.order - b.order || a.cat.localeCompare(b.cat, 'es') || a.name.localeCompare(b.name, 'es'));
  await writeIfChanged(path.join(OUT, 'material.json'), { boats, gear });
  console.log(`Material: ${boats.length} packrafts y ${gear.length} piezas en /data/material.json.`);
}

// ------------------------------------------------ eventos, colaboradores y libros (tareas 63, 69 y 33)
/**
 * «Eventos»: IMPORTRANGE de «Packrafting.cat – Calendario de eventos» (pestaña «Eventos 2027»); se publican los que
 * tienen «Publicar Calendar» = Sí. No se publican las notas de «Verificación» ni los ids del calendario.
 * «Colaboradores»: lista pública (Publicar = s). «Libros»: un libro por fila con la columna de «Rutas» donde se cita.
 */
let PUNTOS = null;  // null = pestaña sin leer (se conservan los puntos de la ficha)
let SPOTIFY = null; // canción normalizada → { id, title }
const songKey = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** 39 · Canción del tramo (columna «Spotify»): el título se busca en la pestaña «Spotify»; también vale un enlace. */
function spotifyOf(v) {
  const t = clean(v);
  if (!t) return null;
  const id = t.match(/open\.spotify\.com\/(?:intl-\w+\/)?track\/([A-Za-z0-9]{22})/)?.[1];
  if (id) { const known = SPOTIFY && [...SPOTIFY.values()].find((x) => x.id === id); return { id, title: known?.title || null }; }
  const hit = SPOTIFY?.get(songKey(t));
  return hit ? { id: hit.id, title: hit.title } : null;
}
/**
 * 55 · Autoría («Ruta aportada por…»), de la columna «Persona». Solo sale el nombre si es Sergi
 * (fundador de Packrafting.cat) o un compañero con Publicar = s; los correos nunca se publican.
 */
function authorOf(v) {
  const t = clean(v);
  if (!t) return null;
  if (/^sergi tur\b/i.test(nameKey(t)) || /^sergi tur/i.test(t)) return { name: 'Sergi Tur', org: 'Packrafting.cat', id: COMP.find('Sergi Tur')?.publish ? COMP.find('Sergi Tur').id : null };
  if (/@/.test(t)) return { name: null };
  const c = COMP.find(t);
  return c?.publish ? { name: c.name, id: c.id, avatar: c.avatar || null } : { name: null };
}
/**
 * 55 · Revisión de la ficha: columna «Revisado por» (uno o varios nombres separados por comas, «;» o « y »)
 * y «Fecha revisión» (dd/mm/aaaa, mm/aaaa, aaaa o ISO). Mismas reglas que la autoría: solo salen con nombre
 * Sergi y los compañeros con Publicar = s; el resto cuenta como «colaborador de Packrafting.cat».
 */
function reviewedOf(v, d) {
  const names = clean(v).split(/\s*(?:[,;\n]|\s+y\s+|\s+i\s+|\s*&\s*)\s*/).filter(Boolean);
  if (!names.length) return null;
  const people = [];
  let anon = 0;
  for (const n of names) {
    const a = authorOf(n);
    if (!a?.name) { anon++; continue; }
    if (!people.some((p) => (p.id && p.id === a.id) || p.name === a.name)) people.push(a);
  }
  return { people, anon, date: reviewDate(d) };
}
function reviewDate(v) {
  const t = clean(v);
  let m;
  if ((m = t.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/))) return m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`;
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if ((m = t.match(/^(\d{1,2})\/(\d{4})$/))) return `${m[2]}-${m[1].padStart(2, '0')}`;
  if ((m = t.match(/^(\d{4})$/))) return m[1];
  return null;
}
let COLABS = [];
let BOOKS = [];
const SI = /^(s|si|sí|y|yes|1|x|true)$/i;
async function loadExtras(token) {
  try {
    COLABS = (await readTab(token, 'Colaboradores')).filter((r) => r.Nombre && SI.test(r['Publicar (s/n)'] || '')).map((r) => ({
      id: slugify(r.id || r.Nombre), name: r.Nombre, type: r.Tipo || null, featured: SI.test(r['Destacado (s/n)'] || ''),
      description: r['Descripción'] || null, together: r['Qué hacemos juntos'] || null, web: url(r.Web),
      instagram: url(r.Instagram) || (/^@[\w.]+$/.test(r.Instagram || '') ? `https://www.instagram.com/${r.Instagram.slice(1)}/` : null),
      logo: url(r['Logo (URL)']), zone: r.Zona || null, order: numG(r.Orden) ?? 999,
    })).sort((a, b) => Number(b.featured) - Number(a.featured) || a.order - b.order || a.name.localeCompare(b.name, 'es'));
    BOOKS = (await readTab(token, 'Libros')).filter((r) => r['Título']).map((r) => ({
      id: slugify(r.id || r['Título']), title: r['Título'], author: r.Autor || null, publisher: r.Editorial || null, year: r['Año'] || null,
      lang: r.Idioma || null, isbn: r.ISBN || null, zone: r.Zona || null, col: r['Columna en Rutas'] || null,
      names: (r['Nombres en la hoja'] || r['Título']).split(/\s*;\s*/).filter(Boolean), url: url(r.Enlace), cover: url(r['Portada (URL)']),
      description: r['Descripción'] || null, ours: SI.test(r['Lo tenemos (s/n)'] || ''), publish: SI.test(r['Publicar (s/n)'] || 's'),
      // «Ríos que trata»: ríos de la columna Río de «Rutas» (separados por «;»); «Países»: limita a esos países.
      rivers: (r['Ríos que trata'] || '').split(/\s*;\s*/).map(nameKey).filter(Boolean),
      countries: (r['Países'] || '').split(/\s*;\s*/).map(nameKey).filter(Boolean),
    }));
    // 52 · Pestaña «Puntos» (rápidos, peligros… con PK). 39 · Pestaña «Spotify» (canción → pista).
    PUNTOS = await readTab(token, 'Puntos');
    SPOTIFY = new Map();
    for (const r of await readTab(token, 'Spotify')) {
      const id = (r['Spotify Track ID'] || '').match(/^[A-Za-z0-9]{22}$/)?.[0];
      const title = r['Canción / artista (histórico)'];
      if (id && title) SPOTIFY.set(songKey(title), { id, title });
    }
    console.log(`Colaboradores: ${COLABS.length}. Libros: ${BOOKS.length}. Puntos: ${PUNTOS.length}. Canciones de Spotify: ${SPOTIFY.size}.`);
  } catch (e) { console.log(`Eventos/Colaboradores/Libros: ${e.message}`); }
}
/** Referencias a libros en la fila: «Al sur del Pirineo (2013), recorrido 94, p. 203» → { id, title, note: 'recorrido 94, p. 203' }. */
function bookRefs(get, river, country) {
  const out = [];
  const rk = nameKey(river || ''), cks = countriesOf({ country }).map(nameKey); // un río frontera, los dos países
  for (const b of BOOKS) {
    if (!b.publish) continue;
    // 1) Cita en su columna de «Rutas» (con recorrido y página).
    const v = b.col ? clean(get(b.col)) : null;
    const name = hasValue(v) && !/^\d+$/.test(v) ? b.names.find((n) => nameKey(v).includes(nameKey(n))) : null; // «1» suelto: no se sabe qué libro es
    if (name) {
      const note = v.slice(v.toLowerCase().indexOf(name.toLowerCase()) + name.length).replace(/^\s*\(\d{4}\)\s*/, '').replace(/^[\s,.:;–-]+/, '').trim();
      out.push({ id: b.id, title: b.title, ...(note ? { note } : {}) });
      continue;
    }
    // 2) El libro trata el río (pestaña «Libros», columna «Ríos que trata»), aunque la fila no lo cite.
    if (rk && b.rivers?.includes(rk) && (!b.countries?.length || b.countries.some((c) => cks.includes(c)))) out.push({ id: b.id, title: b.title, river: true, note: 'trata este río' });
  }
  return out.length ? out : undefined;
}
/** Portada del libro (columna «Portada (URL)» de la pestaña Libros): se descarga una vez a public/img/libros/<id>.<ext>
 *  para no depender del enlace externo (hotlinking, enlaces que caducan). Si la URL cambia, se vuelve a bajar.
 *  Si la descarga falla, se usa la URL tal cual. data-cache/book-covers.json guarda qué URL corresponde a cada archivo. */
async function localCover(b) {
  if (!b.cover) return null;
  const dir = path.join(ROOT, 'public', 'img', 'libros');
  const idx = path.join(CACHE, 'book-covers.json');
  let seen = {};
  try { seen = JSON.parse(await readFile(idx, 'utf8')); } catch { /* primera vez */ }
  const prev = seen[b.id];
  if (prev && prev.src === b.cover && existsSync(path.join(dir, prev.file))) return `/img/libros/${prev.file}`;
  try {
    const res = await fetch(b.cover, { headers: { 'User-Agent': 'Mozilla/5.0 (The River Guide by Packrafting.cat)', Accept: 'image/*' }, signal: AbortSignal.timeout(20000) });
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !/^image\//.test(type)) throw new Error(`HTTP ${res.status} ${type}`);
    const ext = /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : 'jpg';
    const file = `${b.id}.${ext}`;
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, file), Buffer.from(await res.arrayBuffer()));
    seen[b.id] = { src: b.cover, file };
    await writeFile(idx, JSON.stringify(seen, null, 2) + '\n');
    console.log(`Portada de «${b.title}» guardada en /img/libros/${file}.`);
    return `/img/libros/${file}`;
  } catch (e) {
    console.log(`Portada de «${b.title}»: no se pudo descargar (${e.message}); se enlaza la URL original.`);
    return b.cover;
  }
}
/** Pestaña «Enlaces cortos» + un enlace por río → data/enlaces-cortos.json. Si la pestaña no se puede leer o está vacía, se queda la lista anterior. */
let SHORT = null;
async function loadShortLinks(token) {
  try {
    const { links, issues } = shortLinks(await readTab(token, 'Enlaces cortos'));
    for (const x of issues) console.log(`Enlaces cortos: ${x}.`);
    if (Object.keys(links).length) SHORT = links;
    else console.log('Enlaces cortos: ninguno; se conserva la lista anterior.');
  } catch (e) { console.log(`Enlaces cortos: ${e.message}`); }
}
async function writeShortLinks(sections) {
  if (!SHORT) return;
  const links = withRivers(SHORT, sections.map(riverSlug), SITE);
  await writeIfChanged(path.join(OUT, 'enlaces-cortos.json'), { links });
  console.log(`Enlaces cortos: ${Object.keys(links).length} (${Object.keys(SHORT).length} de la pestaña).`);
}
async function writeExtras(sections) {
  await writeIfChanged(path.join(OUT, 'colaboradores.json'), COLABS);
  const cites = new Map();
  for (const s of sections) for (const r of s.books || []) {
    if (!cites.has(r.id)) cites.set(r.id, []);
    cites.get(r.id).push({ id: s.id, r: s.river, s: s.section, page: s.page || null, note: r.river ? null : (r.note || null), ...(r.river ? { byRiver: true } : {}) });
  }
  const books = BOOKS.filter((b) => b.publish).map(({ col, names, publish, rivers, countries, ...b }) => ({ ...b, tramos: (cites.get(b.id) || []).sort((x, y) => x.r.localeCompare(y.r, 'es') || x.s.localeCompare(y.s, 'es')) }));
  for (const b of books) b.cover = await localCover(b);
  await writeIfChanged(path.join(OUT, 'libros.json'), books);
  // Apartado «Bibliografía» de las fichas: cada cita lleva los datos del libro (sin la descripción, que va solo en la ficha completa).
  const meta = new Map(books.map((b) => [b.id, b]));
  for (const s of sections) for (const r of s.books || []) {
    const b = meta.get(r.id);
    if (!b) continue;
    for (const k of ['author', 'publisher', 'year', 'lang', 'isbn', 'cover', 'url']) if (b[k] && !(k === 'author' && NO_AUTHOR.has(r.id))) r[k] = b[k]; else delete r[k];
    if (b.ours) r.ours = true; else delete r.ours;
  }
  console.log(`Libros: ${books.map((b) => `${b.title} (${b.tramos.length} tramos)`).join(', ') || 'ninguno'}.`);
}

/** 123 · Coordenadas que se corrigen solas: filas sin embarque válido que lo tienen en el GPX, en otra fila o en «Inicio». */
const AUTO = { links: {}, fixes: new Map(), alias: new Map(), fixed: [] };
async function autoFixRows(rows) {
  try {
    const rules = JSON.parse(await readFile(path.join(ROOT, 'scripts', 'tramos-repetidos.json'), 'utf8'));
    AUTO.fixed = JSON.parse(await readFile(path.join(ROOT, 'scripts', 'coordenadas-fijas.json'), 'utf8')).hojaManda || [];
    const [a, b] = ['__inicioLink', '__finLink'].map((n) => rows[0].indexOf(n));
    AUTO.links = await resolveMapLinks(rows.slice(1).flatMap((r) => [r[a], r[b]]).filter(Boolean), path.join(CACHE, 'maplinks.json'));
    if (!Object.keys(WLGPX).length) await loadWikilocGpx();
    const gpx = {};
    for (const k of neededGpx(rows, rules)) {
      const id = k.replace(/^\w+:/, '');
      if (k.startsWith('wl:') && !WLGPX[id]) continue;
      try { gpx[k] = k.startsWith('wl:') ? await storedGpx(process.env.PUSH_BASE || SITE, id) : await driveGpx(id); } catch (e) { console.log(`  GPX ${k}: ${e.message}`); }
    }
    const r = autoRows(rows, { links: AUTO.links, gpx, rules, fixed: AUTO.fixed });
    AUTO.fixes = r.fixes; AUTO.alias = r.alias;
    const by = (s) => [...r.fixes.values()].filter((f) => f.src === s).length;
    console.log(`Filas sin embarque resueltas solas: ${r.fixes.size} (${by('gpx')} con el GPX, ${by('fila')} con otra fila, ${by('sitio')} con el sitio de «Inicio»); ${[...r.fixes.values()].filter((f) => f.show).length} pasan al mapa.`);
    return r.rows;
  } catch (e) { console.error(`::warning title=Coordenadas automáticas::${String(e.message).replace(/[\r\n]/g, ' ')}`); return rows; }
}

/** Fila → dirección de su ficha, también si se ha unido a otra fila o es una variante. */
function pagesByRow(sections) {
  const byId = new Map(sections.flatMap((s) => [[s.id, s.page], ...(s.variants || []).map((v) => [v.id, s.page])]));
  const out = new Map(sections.filter((s) => s.source?.row).map((s) => [s.source.row, s.page]));
  for (const c of ROWCOMP.values()) if (!out.has(c.row) && byId.get(c.id)) out.set(c.row, byId.get(c.id));
  return out;
}
/** Filas sin ficha: cómo quedaría, para /admin/hoja/vista/. Solo va a la D1, nunca a public/data. */
function previewSections(rows, list) {
  const col = new Map();
  rows[0].forEach((h, i) => { for (const k of [String(h), clean(h)]) if (!col.has(k)) col.set(k, i); });
  const out = {};
  for (const x of list) {
    const r = rows[x.row - 1], get = (n) => { const i = col.get(n); return i == null ? '' : r[i] ?? ''; };
    try {
      const s = buildSection(get, slugify(x.id || `${x.r} ${x.s}`) || `fila-${x.row}`, x.row, true);
      if (!s) continue;
      const cs = countriesOf(s);
      s.countries = cs.length > 1 ? cs : null;
      s.durationEst = sectionDuration(s, null);
      out[x.row] = { s, d: parseDate(clean(get('Dia'))) || null };
    } catch (e) { console.log(`  Vista previa de la fila ${x.row}: ${e.message}`); }
  }
  return out;
}

/** Errores de la hoja (123): lista privada para /admin/hoja/, en la D1. Nunca se escribe en el repositorio. */
async function writeSheetIssues(rows, sections) {
  try {
    const rules = JSON.parse(await readFile(path.join(ROOT, 'scripts', 'tramos-repetidos.json'), 'utf8'));
    const res = findIssues(rows, { rules, parseDate, links: AUTO.links, fixes: AUTO.fixes, sections, noGpx: (w) => !WLGPX[w], pages: pagesByRow(sections) });
    res.fichas = previewSections(rows, res.rows.filter((x) => !x.page));
    console.log(`Errores de la hoja: ${res.rows.length} filas de ${res.checked} (${Object.entries(res.counts).map(([k, n]) => `${k} ${n}`).join(', ')}).`);
    if (csvPath || !hasActionsOIDC()) { console.log('Errores de la hoja: ejecución local; no se envían.'); return; }
    const url = (process.env.PUSH_BASE || SITE).replace(/\/$/, '') + '/api/hoja/data';
    await waitForIngest(url, 'river-guide-hoja');
    const r = await ingestPost(url, 'river-guide-hoja', res);
    console.log(`Errores de la hoja: ${r.rows} filas guardadas en la D1.`);
  } catch (e) {
    // No bloquea la publicación de la guía.
    console.error(`::warning title=Errores de la hoja::${String(e.message).replace(/[\r\n]/g, ' ')}`);
  }
}

/** Titular del registro: la hoja es su paddle log. */
const sheetOwner = () => COMP.list.find((c) => /^sergi tur\b/.test(nameKey(c.name)) || c.variants.some((v) => /^sergi tur\b/.test(nameKey(v))));

async function writeCompanions(sections) {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const rows = [...ROWCOMP.values()];
  // Titular del registro (Sergi): la hoja es su paddle log. Sus descensos son las filas con fecha y con «#» o «Km1»
  // (sus km personales), no las de «Compañeros lista». Las filas sin descensos ni km son visitas y no cuentan.
  const owner = sheetOwner();
  const ownerStats = () => {
    // Los de la comunidad («cm») solo cuentan si iba en ellos.
    const mine = [...calendar.entries, ...CMSUM.approx].filter((e) => !e.v && (!e.cm || (e.p || []).includes(owner.id)));
    const dated = mine.map((e) => e.d).filter((d) => d.length === 10).sort();
    return {
      descents: mine.length, days: new Set(dated).size, first: dated[0] || null, last: dated.at(-1) || null,
      rivers: new Set(mine.map((e) => normName(e.r))).size, km: Math.round(mine.reduce((t, e) => t + (e.kp || 0), 0)),
      countries: [...new Set(mine.flatMap((e) => countryList(e.c, e.cs)))],
    };
  };
  const stats = (id) => {
    if (owner && id === owner.id) return ownerStats();
    // Una fila sin fecha no es un descenso: es un plan o un «Integral» que ya está contado por días. Tampoco sale en el calendario ni en el paddle log.
    const mine = [...rows.filter((x) => x.d), ...CMSUM.rows].filter((x) => x.ids.includes(id) && (!x.v || x.cp)); // las visitas no cuentan como descensos, salvo si los compañeros sí remaron (cp)
    const dated = mine.filter((x) => x.d).map((x) => x.d).sort();
    const secs = [...new Set(mine.map((x) => x.id).filter(Boolean))].map((x) => byId.get(x)).filter(Boolean);
    return {
      descents: mine.length, days: new Set(dated).size, first: dated[0] || null, last: dated.at(-1) || null,
      rivers: new Set(secs.map((x) => x.river)).size, km: Math.round(mine.reduce((t, x) => t + (x.kp ?? byId.get(x.id)?.km ?? 0), 0)),
      countries: [...new Set(secs.flatMap((x) => countryList(x.country, x.countries)))],
    };
  };
  // Público: solo quien ha aceptado.
  const expertIn = (c) => { const r = COMP_ROWS.find((x) => COMP.find(x.Nombre)?.id === c.id); return r && YES.test(r['Permiso experto'] || '') ? String(r['Experto en'] || '').split(/\s*[,;]\s*/).filter(Boolean) : undefined; };
  const boatsOf = (c) => { const r = COMP_ROWS.find((x) => COMP.find(x.Nombre)?.id === c.id); const b = boatRefs(r?.Packrafts); return b.length ? b : undefined; };
  // Ficha pública (Publicar = s): socio, rol, presentación y enlaces que la persona ha aceptado publicar.
  const rowOf = (c) => COMP_ROWS.find((x) => COMP.find(x.Nombre)?.id === c.id) || {};
  const httpsUrl = (v) => { try { const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); return u.protocol === 'https:' && !u.username ? u.href : null; } catch { return null; } };
  const igUrl = (v) => { const h = String(v || '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, ''); return /^[A-Za-z0-9._]{1,30}$/.test(h) ? `https://www.instagram.com/${h}/` : null; };
  const linksOf = (r) => {
    const l = { instagram: igUrl(r.Instagram), web: r['Web / blog'] ? httpsUrl(r['Web / blog']) : null, youtube: r.YouTube ? httpsUrl(r.YouTube) : null, wikiloc: r.Wikiloc ? httpsUrl(r.Wikiloc) : null };
    const out = Object.fromEntries(Object.entries(l).filter(([, v]) => v));
    return Object.keys(out).length ? out : undefined;
  };
  const roleOf = (c, r) => { const v = normName(r.Rol || ''); return /honor/.test(v) ? 'honor' : /destacad/.test(v) ? 'destacado' : /socio/.test(v) || c.socio ? 'socio' : undefined; };
  const pub = COMP.list.filter((c) => c.publish).map((c) => { const r = rowOf(c); return { id: c.id, name: c.name, avatar: c.avatar, socio: c.socio || undefined, role: roleOf(c, r), about: String(r['Qué aporta'] || '').trim().slice(0, 400) || undefined, links: linksOf(r), expert: expertIn(c), boats: boatsOf(c), ...(owner && c.id === owner.id ? { owner: 1 } : {}), ...stats(c.id) }; })
    .sort((a, b) => b.descents - a.descents || a.name.localeCompare(b.name, 'es'));
  await writeIfChanged(path.join(OUT, 'companeros.json'), pub);
  await writeIfChanged(path.join(OUT, 'cronicas.json'), chronicleIndex(sections, pub));
  // Privado: todo, para /admin/companeros/ (no se escribe en el repositorio).
  const priv = {
    updated: new Date().toISOString(),
    companions: COMP_ROWS.filter((r) => r.Nombre).map((r) => {
      const c = COMP.find(r.Nombre);
      return { row: r.__row, id: c?.id, name: r.Nombre, variants: c?.variants || [], socio: c?.socio || false, publish: c?.publish || false, ...(c?.panel ? { panel: true } : {}), avatar: c?.avatar || null, album: c?.album || null, notes: r['Notas privadas'] || '', ...stats(c?.id) };
    }),
    rows: rows.map((x) => ({ ...x, pub: undefined, grade: byId.get(x.id)?.grade || null, page: byId.get(x.id)?.page || null })),
  };
  // Solo el workflow de producción puede escribir datos privados; el CSV local nunca los envía.
  if (!csvPath && (hasActionsOIDC() || process.env.GITHUB_ACTIONS === 'true')) {
    const url = (process.env.PUSH_BASE || 'https://kayak-whitewater-river-guide.packrafting.cat').replace(/\/$/, '') + '/api/companions/data';
    const audience = 'river-guide-companions';
    const pendingFile = path.join(CACHE, 'companions-ingest-pending.json');
    try {
      await waitForIngest(url, audience);
      const result = await ingestPost(url, audience, priv);
      if (result.companions !== priv.companions.length || result.rows !== priv.rows.length) throw Error('Compañeros: confirmación D1 no coincide');
      console.log(`Compañeros: OIDC HTTP 200; D1 verificada: ${result.companions} compañeros, ${result.rows} filas; ${result.updated}.`);
      if (existsSync(pendingFile)) await unlink(pendingFile);
    } catch (e) {
      // No bloquea rutas, libros ni estadísticas por una avería de D1.
      // Solo un indicador técnico, nunca datos privados, queda en el repositorio para reintentar.
      await writeIfChanged(pendingFile, { pending: true });
      console.error(`::error title=Compañeros D1 pendientes::${String(e.message).replace(/[\r\n]/g, ' ')}`);
    }
  } else console.log('Compañeros: ejecución local; no se envían datos privados.');
  console.log(`Compañeros: ${pub.length} públicos; ${rows.filter((x) => x.list || x.text).length} filas con compañeros, ${rows.filter((x) => !x.list && !x.text).length} sin nadie (${rows.filter((x) => x.list).length} con lista, ${rows.filter((x) => x.review).length} para revisar, ${new Set(rows.flatMap((x) => x.unknown)).size} nombres sin reconocer).`);
}

// ------------------------------------------------ capas externas (pestañas «Sierra Ríos» y «Estaciones MWW»)
/**
 * Tramos de guías de terceros que aún no están en «Rutas» (Sierra Ríos, Barrancas del Cobre) y estaciones de
 * nivel/lluvia de Mayan Whitewater (sur de México y Centroamérica). Se pintan como capas aparte en el mapa:
 * no son tramos verificados ni tienen ficha propia. Solo filas con Publicar = s y coordenadas válidas.
 */
async function writeExternalLayers() {
  if (!TOKEN) return;
  const okLat = (v) => v !== null && Math.abs(v) <= 90;
  const okLon = (v) => v !== null && Math.abs(v) <= 180;
  try {
    const sr = (await readTab(TOKEN, 'Sierra Ríos')).filter((r) => r.id && !isNo(r.Publicar));
    const guide = sr.map((r) => {
      const lat = numG(r.Latitud), lon = numG(r.Longitud), latf = numG(r.LatitudFin), lonf = numG(r.LongitudFin);
      const start = okLat(lat) && okLon(lon) ? [lat, lon] : null;
      const end = okLat(latf) && okLon(lonf) ? [latf, lonf] : null;
      return {
        id: r.id, basin: r.Cuenca || null, river: r['Río'] || null, section: r.Tramo, from: r.Embarque || null, to: r.Desembarque || null,
        km: numG(r.Km), grade: r.Clase || null, gradient: numG(r['Pendiente (m/km)']), portages: r.Porteos || null, days: r['Días'] || null,
        shuttle: r['Shuttle (embarque / desembarque)'] || null, region: r['Región'] || null, country: r['País'] || 'México',
        start, end, approx: true,
      };
    });
    await writeIfChanged(path.join(OUT, 'guias-externas.json'), {
      source: { id: 'sierra-rios', name: 'Sierra Ríos · Guidebook Mexican Whitewater: Norte', url: 'https://www.sierrarios.org/PagesGeneral/RioList.html' },
      sections: guide,
    });
    const st = (await readTab(TOKEN, 'Estaciones MWW')).filter((r) => r.id && !isNo(r.Publicar)).map((r) => ({
      id: r.id, name: r.Nombre, river: r['Río'] || null, kind: r.Medida || null, layer: r['Capa del KML'] || null, agency: r.Organismo || null,
      country: r['País'] || null, lat: numG(r.Latitud), lon: numG(r.Longitud), url: url(r.Enlace),
    })).filter((x) => okLat(x.lat) && okLon(x.lon));
    await writeIfChanged(path.join(OUT, 'estaciones-externas.json'), {
      source: { id: 'mayan-whitewater', name: 'Mayan Whitewater', url: 'https://www.mayanwhitewater.com/geoxml/mwwmapAll.html' },
      stations: st,
    });
    console.log(`Capas externas: Sierra Ríos ${guide.length} tramos (${guide.filter((x) => x.start).length} con coordenadas), estaciones MWW ${st.length}.`);
  } catch (e) { console.log(`Capas externas: ${e.message}`); }
}

// ------------------------------------------------ tramos importados de RiverMap (pestaña «RiverMap»)
/**
 * Tramos validados en /admin/rivermap/ (los pasa a la hoja scripts/apps-script/importar-rivermap.gs). La hoja es la única fuente.
 * Cada fila con Publicar = s tiene la misma ficha que las nuestras, pero en ficheros aparte (/data/rivermap/, licencia ODbL): no cuentan
 * en las estadísticas ni en las auditorías y nunca generan avisos. Si un tramo pasa a «Rutas» con su Rivermap UUID y Map = 1, deja de salir aquí.
 */
async function riverMapSections(rows) {
  const dir = path.join(OUT, 'rivermap'), tdir = path.join(dir, 'tracks');
  const ids = async () => (existsSync(dir) ? (await readdir(dir)).filter((f) => /^rm-\d+\.json$/.test(f)) : []);
  const saved = async () => Promise.all((await ids()).sort().map(async (f) => JSON.parse(await readFile(path.join(dir, f), 'utf8'))));
  if (!rows || !TOKEN) return saved();
  try {
    const tab = await readTab(TOKEN, 'RiverMap');
    if (!tab.length) { console.log('RiverMap: pestaña sin crear o vacía; no se cambia nada.'); return saved(); }
    const H = (rows[0] || []).map((h) => clean(h)), iu = H.indexOf('Rivermap UUID'), im = H.indexOf('Map');
    const ours = new Set(iu < 0 ? [] : rows.slice(1).filter((r) => clean(r[im] || '') === '1').map((r) => clean(r[iu] || '').toLowerCase()).filter(Boolean));
    let tracks = {};
    try { tracks = JSON.parse(await readFile(path.join(OUT, 'rivermap-trazados.json'), 'utf8')).paths || {}; } catch { /* sin trazados */ }
    let gauges = {};
    try { gauges = JSON.parse(await readFile(path.join(ROOT, 'scripts', 'rivermap-gauges.json'), 'utf8')).sections || {}; } catch { /* sin medidores cercanos */ }
    const own = await computedTracks(CACHE); // cauces que RiverMap no trae y hemos calculado (rivermap-cauces.mjs)
    await mkdir(tdir, { recursive: true });
    const seen = new Set(), sections = [], layer = [];
    for (const [i, r] of tab.entries()) {
      const x = riverMapSection(r, tracks);
      if (!x || ours.has(x.uuid) || seen.has(x.uuid)) continue;
      const s = buildSection(asRutas(r), x.id, i + 2);
      if (!s?.start) continue;
      seen.add(x.uuid);
      applyZones(s);
      const mine = x.l ? null : own[x.id], line = x.l || mine?.coords;
      Object.assign(s, { source: { sheet: 'RiverMap', row: i + 2 }, author: undefined, countries: countriesAt(s.country, s.start) || touching(s), split: null, profile: null, points: [], rating: null, ratingWW: null, ratingScenery: null, done: false,
        track: line?.length > 1 ? { km: x.k ?? mine?.km ?? null, matched: true } : null,
        page: `/rios/${slugify(s.river) || 'rio'}/${[slugify(r.Tramo).slice(0, 60).replace(/-+$/, ''), `rm${x.rm}`].filter(Boolean).join('-')}/`,
        rivermap: { id: x.rm, type: x.ty, spots: x.sp || null, ban: !!x.ban, indirect: !!x.ind, date: clean(r['Fecha del extracto']) || null } });
      if (x.ty === 'slalom') s.slalom = true;
      if (x.graph) s.links = { ...s.links, rivermapGauge: x.graph };
      applyRiverMapGauge(s, gauges[x.id]);
      applyRiverMapStation(s);
      s.durationEst = estimateDuration(s, null, null);
      sections.push(s);
      layer.push({ id: x.id, rm: x.rm, uuid: x.uuid, f: 1, r: s.river, s: s.section, c: s.country, ...(s.countries ? { cs: s.countries } : {}), ...indexZones(s, { rg: false }), t: 'river', g: s.grade, g0: s.gmin, g1: s.gmax, p: s.start, e: s.end, k: s.km, nr: 1, ...(x.ban ? { ban: 1 } : {}), ...(s.track ? { tr: 1 } : {}) });
      await writeIfChanged(path.join(dir, `${x.id}.json`), s);
      const tf = path.join(tdir, `${x.id}.json`);
      if (s.track) await writeText(tf, JSON.stringify({ id: x.id, km: s.track.km, matched: true, source: 'OpenStreetMap', coords: line }) + '\n');
      else if (existsSync(tf)) await unlink(tf);
    }
    for (const f of await ids()) if (!sections.some((s) => `${s.id}.json` === f)) { await unlink(path.join(dir, f)); if (existsSync(path.join(tdir, f))) await unlink(path.join(tdir, f)); }
    await writeText(path.join(OUT, 'rivermap.json'), `{"source":${JSON.stringify(RIVERMAP_SOURCE)},\n"sections":[\n${layer.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`);
    await writeRiverMapTracksLayer(OUT);
    console.log(`RiverMap: ${sections.length} fichas (${sections.filter((s) => s.track).length} con trazado).`);
    return sections;
  } catch (e) { console.log(`RiverMap: ${e.message}`); return saved(); }
}
async function writeText(file, text) {
  if (existsSync(file) && await readFile(file, 'utf8') === text) return;
  await writeFile(file, text);
}

// ------------------------------------------------ fuentes (pestaña «Fuentes»)
/**
 * Inventario de apps, webs, libros y fuentes oficiales. Cada fila puede apuntar a la columna de
 * «Rutas» donde va el enlace del tramo («Columna en Rutas»): así se cuenta en cuántos tramos sale.
 */
// Celda con dato: descarta vacías, casillas sin marcar (FALSE) y marcas de «no hay» (-, no, n, 0).
const hasValue = (v) => { const t = clean(v || ''); return !!t && !/^(false|falso|-+|no?|0)$/i.test(t); };
async function writeSources(sections, rows) {
  if (!TOKEN) return;
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent('Fuentes')}?valueRenderOption=FORMATTED_VALUE`, { headers: { authorization: `Bearer ${TOKEN}` } });
  if (!r.ok) { console.log(`Fuentes: no se pudo leer la pestaña (${r.status}).`); return; }
  const data = (await r.json()).values || [];
  if (data.length < 2) return;
  const H = data[0].map((h) => clean(h).toLowerCase());
  const col = (name) => H.findIndex((h) => h.startsWith(name));
  const C = { id: col('id'), n: col('nombre'), t: col('tipo'), cov: col('cobertura'), web: col('web'), rc: col('columna en rutas'), q: col('da caudal'), api: col('api'), lic: col('licencia'), pr: col('gratis'), logo: col('logo'), d: col('descrip'), p: col('publicar'), o: col('orden') };
  // Columnas de «Rutas» para contar tramos con enlace a cada fuente.
  const head = (rows?.[0] || []).map((h) => clean(h).toLowerCase());
  const verified = sections.filter((x) => x.verified && x.source?.row);
  const list = [];
  for (const row of data.slice(1)) {
    const g = (k) => (C[k] >= 0 ? clean(row[C[k]] || '') : '');
    const name = g('n');
    if (!name || g('p').toLowerCase() === 'n') continue;
    const ci = g('rc') ? head.indexOf(g('rc').toLowerCase()) : -1;
    const tramos = ci < 0 ? 0 : verified.filter((x) => hasValue(rows[x.source.row - 1]?.[ci])).length;
    list.push({
      id: slugify(g('id') || name), name, type: g('t'), coverage: g('cov'), web: url(g('web')), flow: /^s/i.test(g('q')),
      api: g('api'), license: g('lic'), price: g('pr'), logo: url(g('logo')), description: g('d'), tramos, order: Number(g('o')) || 999,
    });
  }
  list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'es'));
  await writeIfChanged(path.join(OUT, 'fuentes.json'), list);
  console.log(`Fuentes: ${list.length}.`);
}

/**
 * Track GPS circular: empieza y acaba a menos de 300 m (mismo criterio que /admin/trazados/).
 * Suele ser el recorrido completo (bajada + vuelta a pie o en bici), no solo el río:
 * se marca para avisarlo en la ficha y para dibujar aparte el trazado por el cauce.
 */
function isLoop(id) {
  // La columna «Circular» de la hoja (s/n) manda; si está vacía, se detecta por el GPX.
  const m = rawCoords[id]?.loopSheet;
  if (m === 's') return true;
  if (m === 'n') return false;
  try {
    const t = JSON.parse(readFileSync(path.join(TRACKS, `${id}.json`), 'utf8'));
    const c = t.coords || [];
    return t.source === 'GPX' && c.length > 10 && (t.km || 0) > 1 && haversineKm(c[0], c[c.length - 1]) < 0.3;
  } catch { return false; }
}

/**
 * Desnivel y pendientes del track GPS del tramo (solo la parte de río, con el perfil limpio que usa la
 * ficha: sin picos del GPS y siempre bajando). null si no hay GPX con altitudes o no es un río.
 */
function gpsProfile(s) {
  if (!s.track || s.kind !== 'river') return null;
  try { return trackProfile(s, JSON.parse(readFileSync(path.join(TRACKS, `${s.id}.json`), 'utf8'))); } catch { return null; }
}

/** Rutas circulares y con aproximación (93): reparto del GPX entre el río y la parte en tierra (ver track-split.mjs). */
/** Track publicado del tramo, o null. */
function trackOf(s) {
  if (!s.track) return null;
  try { return JSON.parse(readFileSync(path.join(TRACKS, `${s.id}.json`), 'utf8')); } catch { return null; }
}
function gpsSplit(s) {
  if (!s.track || s.kind !== 'river' || s.slalom) return null;
  try { return gpsSplitOf(s, JSON.parse(readFileSync(path.join(TRACKS, `${s.id}.json`), 'utf8'))); } catch { return null; }
}

async function sectionsFromDisk() {
  const out = [];
  for (const f of (await readdir(SECTIONS)).sort()) if (f.endsWith('.json')) out.push(JSON.parse(await readFile(path.join(SECTIONS, f), 'utf8')));
  // Mantiene el orden de la hoja (por fila de origen).
  return out.sort((a, b) => (a.source?.row || 0) - (b.source?.row || 0));
}

/** Filas separadoras de la hoja (cabecera de año o «TOTALES»): no son tramos ni descensos. */
const isSeparator = (get) => {
  const a = clean(get('Río')), b = clean(get('Tramo'));
  return /^totales?$/i.test(a) || /^totales?$/i.test(b) || /^(19|20)\d{2}$/.test(a);
};

function sectionsFromRows(rows) {
  const header = rows[0].map((h) => String(h));
  const col = new Map();
  header.forEach((h, i) => {
    if (!col.has(h)) col.set(h, i);
    const flat = h.replace(/\s+/g, ' ').trim();
    if (!col.has(flat)) col.set(flat, i);
  });
  for (const k of Object.keys(SHEET_COLS)) delete SHEET_COLS[k];
  for (const name of AUDIT_COLS) if (col.has(name)) SHEET_COLS[name] = colLetter(col.get(name));

  const used = new Map();
  const sections = [];
  const { planned, generalRows, noPage } = ignoreRules();
  for (const [i, r] of rows.slice(1).entries()) {
    const sourceRow = i + 2;
    const get = (name) => { const i = col.get(name); return i == null ? '' : r[i] ?? ''; };
    if (isSeparator(get)) continue;
    // Planificación guardada como histórico (p. ej. las etapas previstas del Colorado): ni ficha ni calendario.
    // Filas generales del río («Río Ebro. Todos los tramos»): no son un tramo.
    if (generalRows.some((t) => descentKey('', get('Tramo')).includes(t))) continue;
    // Descenso sin ficha («sinFicha»): cuenta en el calendario, las estadísticas y los compañeros, pero no se publica.
    if (noPage.has(descentKey(get('Río'), get('Tramo')))) { companionRow(get, null, sourceRow); calendarRow(get, null, sourceRow); continue; }
    if (planned.has(descentKey(get('Río'), '')) && clean(get('Map')) !== '1' && !(num(get('#')) > 0) && !(num(get('Km1')) > 0)) continue;
    // ID estable: columna «id» si existe; si no, río + tramo (+ sufijo si se repite).
    const fixed = clean(get('id') || get('ID')).toLowerCase();
    // Un id fijo válido se respeta tal cual (algunos antiguos acaban en «-»); si no, se normaliza.
    let base = (/^[a-z0-9-]+$/.test(fixed) ? fixed : slugify(fixed)) || slugify(`${get('Río')} ${get('Tramo')}`);
    if (!base) continue;
    // Único aunque convivan ids fijos (p. ej. «x-2») con ids calculados.
    let id = base, n = 1;
    while (used.has(id)) id = `${base}-${++n}`;
    used.set(id, 1);
    const s = buildSection(get, id, sourceRow);
    if (s) sections.push(s);
    // Valores tal cual de la hoja (solo para la auditoría de /admin/trazados/, no se publican en las fichas).
    if (s) {
      rawCoords[id] = {
        endLat: num(get('LatitudFin')), endLon: num(get('LongitudFin')),
        inName: clean(get('Inicio')) || null, inLink: clean(get('__inicioLink')) || null,
        outName: clean(get('Fin')) || null, outLink: clean(get('__finLink')) || null,
        loopSheet: clean(get('Circular')).toLowerCase().slice(0, 1) || null,
      };
    }
    companionRow(get, s, sourceRow);
    calendarRow(get, s, sourceRow);
    photoPickRow(get, s, sourceRow);
  }
  return mergeRepeats(sections);
}

// ------------------------------------------------------ descensos repetidos del mismo tramo
// Cada fila de «Rutas» es un descenso. Si un tramo se ha bajado varias veces (otro día, otros compañeros),
// las filas repetidas no son tramos nuevos: se unen en una sola ficha. Se unen solas las filas con el mismo
// río y tramo; las que tienen otro nombre se unen con scripts/tramos-repetidos.json («Río|Tramo» → «Río|Tramo»).
// La ficha que queda es la verificada (Map = 1), luego la que tiene artículo publicado y luego la primera fila;
// conserva el id más limpio del grupo. Fechas y compañeros de todas las filas cuentan en ella.
/** Alias de id: id antiguo (fila repetida) → id de la ficha que queda. Para las redirecciones. */
const REPEATS = new Map();
const repeatOf = (id) => { for (let i = 0; i < 6 && REPEATS.has(id) && REPEATS.get(id).to !== id; i++) id = REPEATS.get(id).to; return id; };
const repeatKey = (txt) => { const [r, ...t] = String(txt).split('|'); return descentKey(r, t.join('|')); };
function loadRepeatAliases() {
  try {
    const j = JSON.parse(readFileSync(path.join(ROOT, 'scripts', 'tramos-repetidos.json'), 'utf8'));
    return new Map(Object.entries(j.unir || {}).map(([a, b]) => [repeatKey(a), repeatKey(b)]));
  } catch (e) { console.warn(`tramos-repetidos.json: ${e.message}`); return new Map(); }
}
function ignoreRules() {
  try {
    const j = JSON.parse(readFileSync(path.join(ROOT, 'scripts', 'tramos-repetidos.json'), 'utf8'));
    return {
      planned: new Set((j.ignorarPlanificados || []).map((r) => descentKey(r, ''))),
      generalRows: (j.ignorarTramos || []).map((t) => descentKey('', t).slice(1)).filter(Boolean),
      noPage: new Set((j.sinFicha || []).map(repeatKey)),
    };
  } catch { return { planned: new Set(), generalRows: [], noPage: new Set() }; }
}
function mergeRepeats(sections) {
  const alias = loadRepeatAliases();
  for (const [a, b] of AUTO.alias) if (!alias.has(a)) alias.set(a, b); // misma ruta de Wikiloc y mismos km (123)
  const own = (s) => descentKey(s.river, s.section);
  const groupOf = (k) => { for (let i = 0; i < 6 && alias.has(k); i++) k = alias.get(k); return k; };
  const groups = new Map();
  for (const s of sections) { const k = groupOf(own(s)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  const rank = (a, b) => !!b.start - !!a.start || b.verified - a.verified || (b.blogState === 'published') - (a.blogState === 'published') || a.source.row - b.source.row;
  const out = [], groupId = new Map(), dropped = new Set();
  for (const [k, list] of groups) {
    if (list.length === 1) { out.push(list[0]); groupId.set(k, list[0].id); continue; }
    // Si el grupo tiene un tramo de destino (el nombre al que apuntan los alias), la ficha sale de ese tramo.
    const placed = list.some((s) => s.start) ? list.filter((s) => s.start) : list; // una fila sin embarque nunca le quita la ficha a otra que sí lo tiene
    const target = placed.filter((s) => own(s) === k);
    const best = [...(target.length ? target : placed)].sort(rank)[0];
    const sameName = list.filter((s) => own(s) === own(best)).sort((a, b) => a.source.row - b.source.row);
    const id = sameName[0].id;
    const oldId = best.id;
    for (const s of list) if (s !== best) { REPEATS.set(s.id, { to: id, river: s.river }); dropped.add(s.id); }
    if (oldId !== id) {
      REPEATS.set(oldId, { to: id, river: best.river });
      if (rawCoords[oldId]) rawCoords[id] = rawCoords[oldId];
      best.id = id;
    }
    // Compañeros que han aceptado salir: los de todas las filas del grupo.
    const pub = [...new Set(list.flatMap((s) => s.companions || []))];
    if (pub.length) best.companions = pub;
    const others = Math.max(0, ...list.map((s) => s.companionsOthers || 0));
    if (others) best.companionsOthers = others;
    // Crónicas de los blogs: las de todas las filas del grupo, sin repetir.
    const chron = mergeChronicles(...list.map((s) => s.chronicles || []));
    if (chron.length) best.chronicles = chron;
    best.repeats = list.length; // filas (descensos) de la hoja que forman la ficha
    best.done = list.some((s) => s.done);
    if (!best.variantOf) best.variantOf = list.find((s) => s.variantOf)?.variantOf;
    out.push(best);
    groupId.set(k, id);
  }
  for (const id of dropped) if (!out.some((s) => s.id === id)) delete rawCoords[id];
  // Variantes: «Variante de» apunta al tramo principal por su nombre (o «Río|Tramo»), pasando por los alias.
  for (const s of out) {
    if (!s.variantOf) continue;
    const k = groupOf(s.variantOf.includes('|') ? repeatKey(s.variantOf) : descentKey(s.river, s.variantOf));
    const pid = groupId.get(k);
    if (pid && pid !== s.id) s.variantOfId = pid;
    else console.warn(`Variante sin tramo principal: fila ${s.source.row} «${s.river} · ${s.section}» → «${s.variantOf}»`);
  }
  const fix = (id) => (id && REPEATS.has(id) ? REPEATS.get(id).to : id);
  const cardOf = new Map(out.map((s) => [s.id, s]));
  const okOf = new Map(out.map((s) => [s.id, s.verified ? 1 : 0]));
  for (const e of calendar.entries) {
    // Filas sin coordenadas (sin ficha propia) con nombre alias: también cuentan en la ficha del grupo.
    const id = fix(e.id) || groupId.get(groupOf(descentKey(e.r, e.s || ''))) || null;
    if (id && okOf.has(id)) { e.id = id; e.ok = okOf.get(id); }
    const x = e.v ? null : descentInfo(DESCENT.get(e), cardOf.get(e.id));
    if (x) e.x = x; // lo que este descenso tiene distinto de la ficha
    // Descenso sin foto: la del tramo, para que salga en Remanso y en el calendario.
    const pic = cardOf.get(e.id)?.image;
    if (!e.im && !e.v && pic && !isPlaceholderImg(pic)) e.im = /^https:\/\/lh3\.googleusercontent\.com\//.test(pic) ? pic.replace(/=[^/=]*$/, '') : pic;
  }
  // Una descripción repetida en varios descensos es del tramo, no de ese día.
  const said = new Map(), sayKey = (e) => `${e.id}|${e.x.x}`;
  for (const e of calendar.entries) if (e.x?.x) said.set(sayKey(e), (said.get(sayKey(e)) || 0) + 1);
  for (const e of calendar.entries) if (e.x?.x && said.get(sayKey(e)) > 1) { delete e.x.x; if (!Object.keys(e.x).length) delete e.x; }
  dropCopiedNotes(calendar.entries);
  for (const c of ROWCOMP.values()) c.id = fix(c.id) || groupId.get(groupOf(descentKey(c.r, c.s || ''))) || null; // igual que el calendario: sin coordenadas, cuenta en la ficha de su tramo
  for (const p of photoPicks) p.id = fix(p.id);
  if (REPEATS.size) console.log(`Descensos repetidos: ${REPEATS.size} filas unidas en ${new Set([...REPEATS.values()].map((v) => v.to)).size} fichas.`);
  return out.sort((a, b) => a.source.row - b.source.row);
}

// ------------------------------------------------------------------ variantes de un tramo
// Una variante (otro embarque o desembarque, otra longitud) se procesa como un tramo más (trazado, puntos,
// perfil) y al final se quita de la lista: su ficha pasa a ser la del principal, que gana la lista
// «Variantes y GPX» (s.variants) y sus embarques y desembarques como puntos alternativos con PK.
const VARIANTS_FILE = path.join(CACHE, 'variant-sections.json');
const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);
async function extractVariants(sections, tracks) {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const vars = sections.filter((s) => s.variantOfId && byId.has(s.variantOfId) && !byId.get(s.variantOfId).variantOfId);
  await writeIfChanged(VARIANTS_FILE, vars.map((v) => { const c = { ...v }; delete c.variants; return c; }));
  if (!vars.length) return;
  const daysOf = (id) => [...new Set(calendar.entries.filter((e) => e.id === id && (e.n || e.kp)).map((e) => e.d))].sort();
  const byP = new Map();
  for (const v of vars) { if (!byP.has(v.variantOfId)) byP.set(v.variantOfId, []); byP.get(v.variantOfId).push(v); }
  for (const [pid, list] of byP) {
    const p = byId.get(pid);
    let coords = null;
    try { const t = JSON.parse(await readFile(path.join(TRACKS, `${pid}.json`), 'utf8')); if (t.coords?.length > 1) coords = t.coords; } catch {}
    const pKm = tracks.get(pid)?.km || p.km || null;
    const pts = (p.points || []).filter((q) => q.src !== 'variante');
    const near = (a, b, km) => a && b && distKm(a, b) < km;
    const alt = (type, ll, name, v) => {
      if (!ll || near(ll, p.start, 0.3) || near(ll, p.end, 0.3)) return;
      if (pts.some((q) => q.src === 'variante' && q.type === type && near([q.lat, q.lon], ll, 0.15))) return;
      let pk = null, off = false;
      if (coords) { const pr = project(coords, ll); if (pr.d <= 0.4) pk = r2(pr.pk * (pKm && pr.len ? pKm / pr.len : 1)); else off = true; }
      pts.push({ type, name, grade: null, lat: ll[0], lon: ll[1], pk, desc: `Variante «${v.section}»${off ? ' · fuera del recorrido de este tramo' : ''}`, src: 'variante' });
    };
    for (const v of list) {
      // Con GPX propio (no circular), el embarque y el desembarque reales son los extremos del track:
      // en la hoja a veces están copiados de otra fila.
      if (v.track?.loop) continue;
      try {
        const t = JSON.parse(await readFile(path.join(TRACKS, `${v.id}.json`), 'utf8'));
        if (t.source === 'GPX' && t.coords?.length > 1) { v.start = t.coords[0]; v.end = t.coords.at(-1); }
      } catch {}
    }
    p.variants = list.sort((a, b) => a.source.row - b.source.row).map((v) => {
      alt('putin', v.start, `Embarque alternativo: ${v.putIn || v.section}`, v);
      alt('takeout', v.end, `Desembarque alternativo: ${v.takeOut || v.section}`, v);
      return {
        id: v.id, name: v.section, putIn: v.putIn || null, takeOut: v.takeOut || null, start: v.start, end: v.end || null,
        km: r2(v.split?.river || (!v.track?.loop && v.track?.km) || v.km), grade: v.grade || null, done: !!v.done,
        track: !!v.track, gps: v.track?.source === 'gpx' || !!(v.gpxId || v.publicGpx || v.wikilocId), loop: !!v.track?.loop,
        days: daysOf(v.id), drop: v.profile?.drop ?? null, grad: v.profile?.grad ?? null,
        links: Object.fromEntries(Object.entries({ gpx: v.links?.gpx, kml: v.links?.kml, wikiloc: v.links?.wikiloc, blog: v.links?.blog }).filter(([, x]) => x)),
      };
    });
    pts.sort((a, b) => (a.pk ?? 1e9) - (b.pk ?? 1e9));
    if (pts.length) p.points = pts.slice(0, 80);
    const cp = [...new Set([...(p.companions || []), ...list.flatMap((v) => v.companions || [])])];
    if (cp.length) p.companions = cp;
    if (list.some((v) => v.done)) p.done = true;
  }
  const ids = new Set(vars.map((v) => v.id));
  for (const v of vars) REPEATS.set(v.id, { to: v.variantOfId, river: v.river });
  for (const e of calendar.entries) if (ids.has(e.id)) { e.id = vars.find((v) => v.id === e.id).variantOfId; e.ok = byId.get(e.id).verified ? 1 : 0; }
  for (const c of ROWCOMP.values()) if (ids.has(c.id)) c.id = byId.get(c.id).variantOfId;
  for (const x of photoPicks) if (ids.has(x.id)) x.id = byId.get(x.id).variantOfId;
  for (let i = sections.length - 1; i >= 0; i--) if (ids.has(sections[i].id)) sections.splice(i, 1);
  console.log(`Variantes: ${vars.length} en ${byP.size} tramos (${[...byP.keys()].join(', ')}).`);
}

/** Un tramo importado que solo toca Catalunya también cuenta en ella. */
const touching = (s) => { const cs = countriesOf(s); return cs.length > 1 ? cs : null; };
/** Redirecciones (Cloudflare Pages) de las fichas que se han unido a otra: /t/<id>/ y /rios/<río>/<tramo>/. */
async function writeRepeatRedirects(sections) {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const lines = [];
  for (const [from, { to, river }] of [...REPEATS].sort()) {
    const s = byId.get(to);
    if (!s || from === to) continue;
    const oldPage = pagePath({ id: from, river });
    lines.push(`/t/${from}/ /t/${to}/ 301`);
    if (oldPage !== s.page) for (const l of ['', '/ca', '/en', '/fr', '/it', '/pl']) lines.push(`${l}${oldPage} ${l}${s.page} 301`);
  }
  await writeIfChanged(path.join(OUT, 'repetidos.json'), Object.fromEntries([...REPEATS].filter(([f, v]) => byId.has(v.to) && f !== v.to).map(([f, v]) => [f, v.to])));
  // Si la ficha que queda era una fila repetida ya anunciada, el id que hereda no se anuncia como tramo nuevo.
  const nf = path.join(CACHE, 'notified.json');
  if (existsSync(nf)) {
    const done = new Set(JSON.parse(await readFile(nf, 'utf8')));
    const n = done.size;
    for (const [from, { to }] of REPEATS) if (done.has(from)) done.add(to);
    if (done.size !== n) await writeFile(nf, JSON.stringify([...done].sort(), null, 1) + '\n');
  }
  const file = path.join(ROOT, 'public', '_redirects');
  const head = '# Generado por scripts/sync-sheet.mjs: fichas unidas a otra (descensos repetidos del mismo tramo).\n';
  // Agotado el límite diario de Cloudflare, functions/<idioma>/ no contesta y Pages busca el archivo: sin esto enseñaba el mapa
  // en cualquier página traducida; así sale la misma página en castellano. Con functions/ en marcha estas líneas no se usan.
  const langs = '# Páginas en otros idiomas cuando functions/ no contesta.\n' + ['ca', 'en', 'fr', 'it', 'pl'].map((l) => `/${l}/* /:splat 200\n`).join('');
  const txt = head + lines.join('\n') + '\n' + zoneLines(sections) + langs;
  const prev = existsSync(file) ? await readFile(file, 'utf8') : '';
  if (prev !== txt) await writeFile(file, txt);
}

// --------------------------------------------------------------- calendario de descensos
// Una entrada por fila con fecha (columna «Dia»), tenga o no coordenadas. Solo datos públicos:
// nunca notas ni personas, salvo los compañeros que han aceptado salir (Publicar = s en «Compañeros», campo «p»).
const calendar = { entries: [], invalid: [] };
const DESCENT = new WeakMap(); // entrada del calendario → datos de su fila
/** Página del río de Eaux-Vives a partir de un enlace que puede ser de un recorrido o de la descripción. */
const evRiver = (u) => (u ? u.replace(/\/(parcours:\d+|description)\/?$/, '') : null);
/** Desembarque tal cual en la hoja por id (para explicar en la auditoría por qué se descarta). */
const rawCoords = {};
/** Letra de columna de la hoja para cada cabecera que usa /admin/trazados/ (se rellena al leer la hoja). */
const SHEET_COLS = {};
const AUDIT_COLS = ['Río', 'Tramo', 'Inicio', 'Fin', 'km', 'Latitud_inicio', 'Longitud_inicio', 'LatitudFin', 'LongitudFin', 'Map', 'GPX', 'KML', 'wikiloc_id', 'wikilocUrl', 'Circular', 'id'];
function calendarRow(get, s, row) {
  const raw = clean(get('Dia'));
  if (!raw) return;
  const river = clean(get('Río')) || clean(get('River'));
  if (!river) return;
  const date = parseDate(raw);
  if (!date) { calendar.invalid.push({ row, raw, river, section: clean(get('Tramo')) || null }); return; }
  const blog = url(get('blogURL'));
  const blogOk = blog && /^https:\/\/blog\.packrafting\.cat\//.test(blog);
  const pub = clean(get('Publish')).toLowerCase() === 's';
  const place = applyZones({ country: clean(get('País')) || null, region: clean(get('Región 1')) || null, area: clean(get('Región 2')) || null, start: s?.start, end: s?.end });
  const entry = {
    d: date,
    r: river,
    s: clean(get('Tramo')) || clean(get('Section')) || null,
    c: clean(get('País')) || null,
    rg: place.region,
    ...(() => {
      const cs = countriesOf(place);
      return cs.length > 1 ? { cs } : {};
    })(),
    k: s ? s.km : num(get('km')),
    // 45/42 · Lo que cuenta de verdad: «#» (BH) = descensos de esa fila y «Km1» (BI) = km remados.
    // Fila con fecha pero sin descensos ni km = visita (información de primera mano, no suma).
    ...(() => {
      const n = Math.max(0, Math.round(num(get('#')) || 0)), kp = Math.max(0, num(get('Km1')) || 0);
      return n || kp ? { n, kp: Math.round(kp * 100) / 100 } : { n: 0, kp: 0, v: 1, ...(ROWCOMP.get(row)?.cp ? { cp: 1 } : {}) };
    })(),
    g: s ? s.grade : null, g1: s ? s.gmax : null,
    ...(s?.flatwater ? { at: 1 } : {}),
    // Miniatura de la imagen destacada (de la ficha, o la elegida en el asistente si no tiene ficha)
    ...(() => {
      const im = s?.image || (pickFor(clean(get('id')), row)?.feature) || null;
      if (!im || isPlaceholderImg(im)) return {};
      return { im: /^https:\/\/lh3\.googleusercontent\.com\//.test(im) ? im.replace(/=[^/=]*$/, '') : im };
    })(),
    // Ficha en el mapa (solo si el tramo tiene coordenadas)
    ...(s ? { id: s.id, ok: s.verified ? 1 : 0 } : {}),
    ...(blogOk ? { u: blog, b: pub ? 1 : 2 } : { b: 0 }),
    ...(ROWCOMP.get(row)?.pub.length ? { p: ROWCOMP.get(row).pub } : {}),
    // Compañeros sin nombre público (solo el número) y álbumes de fotos, tenga o no artículo la fila.
    ...(() => { const c = ROWCOMP.get(row); const n = c ? c.ids.length - c.pub.length + c.unknown.length : 0; return n > 0 ? { po: n } : {}; })(),
    ...(() => { const f = [...new Set([url(get('photosUrl')), url(get('photos2Url'))].filter(Boolean))]; return f.length ? { f } : {}; })(),
  };
  calendar.entries.push(entry);
  // Datos de esta fila, para ver en qué se diferencia de la ficha en la que cuenta (123).
  const km = num(get('km')) || num(get('Km1')), cat = clean(get('Categoría'));
  DESCENT.set(entry, {
    albums: [url(get('photosUrl')), url(get('photos2Url'))].filter(Boolean),
    section: clean(get('Tramo')) || clean(get('Section')), km: km > 0 ? km : null,
    grade: s?.flatwater ? null : grade(get('river_class'), cat)?.label || null,
    putIn: clean(get('Inicio')).replace(/^https?:.*/, ''), takeOut: clean(get('Fin')).replace(/^https?:.*/, ''), transport: cleanTransport(get('Transporte')), duration: clean(get('Duración')) || null,
    rating: stars(get('VAL')), wikiloc: url(get('wikilocUrl')), blog: blogOk ? blog : null, blogState: pub ? 'published' : 'draft', videos: videoList(get),
    description: clean(get('Descripción')), highlights: clean(get('Rapidos, peligros o otros sitios de interés principal')), notes: clean(get('Notas')),
  });
}

// ------------------------------------- fotos elegidas con el asistente (destacada + galería)
// Se leen de /api/picks (D1). La imagen destacada elegida sustituye a la de la hoja solo si esta
// falta o es el logo de relleno; la galería se añade a la ficha.
let PICKS = {};
let picksHash = null;
// ------------------------------------- descensos aportados desde la web y aprobados (/admin/comunidad/)
let COMMUNITY = [];
let CMSUM = { approx: [], rows: [] };
async function loadCommunity() {
  const file = path.join(CACHE, 'community-descents.json'); // última lista buena (solo datos públicos)
  try {
    const r = await fetch(`${process.env.PUSH_BASE || SITE}/api/community/descents`, { headers: { 'user-agent': 'river-guide-sync' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const list = (await r.json()).descents;
    if (!Array.isArray(list)) throw new Error('respuesta no válida');
    COMMUNITY = list.filter((x) => /^[a-z0-9-]+$/.test(x.sid || '') && /^(\d{4}(-\d{2}(-\d{2})?)?)?$/.test(x.d ?? '-'));
    await writeIfChanged(file, COMMUNITY);
  } catch (e) {
    console.log(`Descensos de la comunidad: no se pudieron leer (${e.message}); se usa la última lista.`);
    try { COMMUNITY = JSON.parse(await readFile(file, 'utf8')); } catch { COMMUNITY = []; }
  }
}
async function addCommunity(sections) {
  const fix = repeatOf;
  CMSUM = mergeCommunity(calendar.entries, COMMUNITY, { sections, fix, owner: sheetOwner()?.id, albums: JSON.parse(await readFile(path.join(ROOT, 'scripts', 'albumes-comunidad.json'), 'utf8')), people: JSON.parse(await readFile(path.join(ROOT, 'scripts', 'companeros-comunidad.json'), 'utf8')) });
  await writeIfChanged(path.join(OUT, 'descensos-aprox.json'), CMSUM.approx);
  console.log(`Descensos de la comunidad: ${CMSUM.added} añadidos (${CMSUM.approx.length} sin día exacto), ${CMSUM.joined} unidos a uno que ya constaba, ${CMSUM.skipped} sin ficha.`);
}
/** Tipo de río, tipo de kayak y suministro confirmados en /admin/tipos/: { id: [datos] }. Si no se pueden leer, valen los de la última vez. */
let TIPOS = {};
async function loadTipos() {
  const file = path.join(CACHE, 'tipos.json');
  try {
    const r = await fetch(`${process.env.PUSH_BASE || SITE}/api/tipos`, { headers: { 'user-agent': 'river-guide-sync' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    TIPOS = Object.fromEntries(Object.entries((await r.json()).tipos).filter(([, x]) => x.yes.length).map(([id, x]) => [id, x.yes]));
    if (Object.keys(TIPOS).length || existsSync(file)) await writeFile(file, JSON.stringify(TIPOS, null, 1) + '\n');
  } catch (e) {
    if (existsSync(file)) TIPOS = JSON.parse(await readFile(file, 'utf8'));
    console.log('No se pudieron leer los tipos confirmados:', e.message);
  }
}
/**
 * Lee una lista de la API o da error. Pasado el límite diario de Cloudflare, la API contesta 200 con la portada: seguir sin las fotos
 * y los GPX los borraba de cientos de fichas (29/12/2026). Por eso la sincronización se para antes de escribir.
 */
export async function leerApi(url, clave, espera = 5000) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'river-guide-sync' } }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (!/json/.test(r.headers.get('content-type') || '')) throw new Error('la API no responde con datos');
      const v = (await r.json())[clave]; if (!v || typeof v !== 'object') throw new Error(`falta «${clave}»`);
      return v;
    } catch (e) { if (n >= 3) throw e; await new Promise((f) => setTimeout(f, espera)); }
  }
}
async function loadPicks() {
  const base = process.env.PUSH_BASE || SITE;
  try {
    PICKS = (await leerApi(`${base}/api/picks`, 'picks'));
    console.log(`Fotos elegidas en el asistente: ${Object.keys(PICKS).length} tramos.`);
  } catch (e) { throw new Error(`Sincronización parada, sin cambiar nada: no se pueden leer las fotos elegidas (${e.message}).`); }
}
// ------------------------------------- GPX de Wikiloc guardados en /api/gpx (asistente /admin/gpx/)
let WLGPX = {};
async function loadWikilocGpx() {
  const base = process.env.PUSH_BASE || SITE;
  try {
    WLGPX = await leerApi(`${base}/api/gpx`, 'gpx');
    console.log(`GPX de Wikiloc guardados: ${Object.keys(WLGPX).length}.`);
  } catch (e) { throw new Error(`Sincronización parada, sin cambiar nada: no se pueden leer los GPX (${e.message}).`); }
}

/**
 * Capa ligera con todos los trazados (para la capa «Trazados» del mapa): id -> { g, c, v, l }.
 * En las rutas circulares, `c` es solo el río y la vuelta va aparte en `v` (se muestra a petición).
 */
async function writeTracksLayer(tracks, sections = []) {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const out = {};
  for (const id of [...tracks.keys()].sort()) {
    const f = path.join(TRACKS, `${id}.json`);
    if (!existsSync(f)) continue;
    const t = JSON.parse(await readFile(f, 'utf8'));
    const s = byId.get(id);
    out[id] = tracksLayerEntry(t, s?.split || null, !!(s?.track?.loop ?? tracks.get(id)?.loop));
  }
  const json = JSON.stringify(out) + '\n';
  const file = path.join(OUT, 'tracks-all.json');
  if (!existsSync(file) || (await readFile(file, 'utf8')) !== json) await writeFile(file, json);
  console.log(`Capa de trazados: ${Object.keys(out).length} tramos, ${(json.length / 1024).toFixed(0)} KB.`);
}

/** Lista para el asistente de GPX: rutas de Wikiloc de tramos sin GPX de Drive. */
async function writeWikilocList(sections) {
  const by = new Map();
  for (const s of sections) {
    if (!s.wikilocId || s.gpxId) continue;
    if (!by.has(s.wikilocId)) by.set(s.wikilocId, { w: s.wikilocId, ids: [], n: `${s.river} · ${s.section}` });
    by.get(s.wikilocId).ids.push(s.id);
  }
  const list = [...by.values()].sort((a, b) => a.n.localeCompare(b.n, 'es'));
  await writeIfChanged(path.join(OUT, 'wikiloc.json'), list);
}

const pickFor = (id, row) => PICKS[id] || PICKS[`fila-${row}`] || null;

// ------------------------------------------- asistente de imágenes destacadas (/admin/fotos/)
// Filas con álbum de Google Fotos cuya imagen destacada falta o es el logo de relleno.
const PLACEHOLDERS = [
  'https://lh3.googleusercontent.com/pw/AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV_a0zKVnZNWZWVtnQ2V6OB', // logo Packrafting.cat
  'https://lh3.googleusercontent.com/pw/AP1GczMxw8kj-sddsYn8oA4YcJezl-69ijC6M1gigMITRRjlizP2G', // miniatura de relleno
];
// Imágenes de la antigua web www.packrafting.cat: ya no se sirven, cuentan como «sin imagen».
const BROKEN_IMG = /^https?:\/\/(www\.)?packrafting\.cat\/content\//;
const isPlaceholderImg = (img) => !img || BROKEN_IMG.test(img) || PLACEHOLDERS.some((p) => img.startsWith(p));
const photoPicks = [];
function photoPickRow(get, s, row) {
  const albums = [url(get('photosUrl')), url(get('photos2Url'))].filter((u) => u && /photos\.(app\.goo\.gl|google\.com)/.test(u));
  if (!albums.length) return;
  const img = url(get('feature_image')) || url(get('featureImageUrl')) || '';
  const placeholder = isPlaceholderImg(img);
  // Sin imagen propia → elegir destacada y galería. Con imagen propia y sin galería → solo galería.
  if (!placeholder && pickFor(s?.id || clean(get('id')), row)) return;
  const mode = placeholder ? 'feature' : 'gallery';
  const blog = url(get('blogURL'));
  const hasBlog = blog && /^https:\/\/blog\.packrafting\.cat\//.test(blog);
  const pub = clean(get('Publish')).toLowerCase();
  photoPicks.push({
    row, id: s?.id || null, r: clean(get('Río')), s: clean(get('Tramo')) || null,
    b: hasBlog ? (pub === 's' ? 1 : 2) : 0, // 1 publicado, 2 borrador, 0 sin artículo
    albums, mode, ...(s?.page ? { page: s.page } : {}),
    ...(mode === 'gallery' && /^https:\/\/lh3\.googleusercontent\.com\//.test(img) ? { now: img.replace(/=[^/=]*$/, '') } : {}),
  });
}
async function writePhotoPicks() {
  const prio = { 1: 0, 2: 1, 0: 2 };
  photoPicks.sort((a, b) => (a.mode === 'feature' ? 0 : 1) - (b.mode === 'feature' ? 0 : 1) || prio[a.b] - prio[b.b] || a.row - b.row);
  await writeIfChanged(path.join(OUT, 'fotos.json'), photoPicks);
  console.log(`Asistente de fotos: ${photoPicks.filter((x) => x.mode === 'feature').length} filas sin imagen destacada propia y ${photoPicks.filter((x) => x.mode === 'gallery').length} con imagen pero sin galería.`);
}

async function writeCalendar() {
  calendar.entries.sort((a, b) => b.d.localeCompare(a.d) || a.r.localeCompare(b.r, 'es'));
  await writeIfChanged(path.join(OUT, 'calendar.json'), calendar.entries);
  await writeIfChanged(path.join(CACHE, 'calendar-invalid.json'), calendar.invalid);
  console.log(`Calendario: ${calendar.entries.length} descensos con fecha; ${calendar.invalid.length} fechas que no se entienden${calendar.invalid.length ? ': ' + calendar.invalid.map((x) => `fila ${x.row} «${x.raw}»`).join(', ') : ''}.`);
}

async function writeAll(sections, prevMeta, sourceModified, metaFile) {
  const hashes = {};
  let created = 0, updated = 0;
  for (const s of sections) {
    const file = path.join(SECTIONS, `${s.id}.json`);
    const existed = existsSync(file);
    if (await writeIfChanged(file, s)) existed ? updated++ : created++;
    hashes[s.id] = sha(JSON.stringify(s));
  }

  let removed = 0;
  for (const f of await readdir(SECTIONS)) {
    if (f.endsWith('.json') && !hashes[f.slice(0, -5)]) { await unlink(path.join(SECTIONS, f)); removed++; }
  }

  const index = sections.map(toIndex);
  const indexChanged = await writeIfChanged(path.join(OUT, 'index.json'), index);

  const changed = created + updated + removed > 0 || indexChanged;
  const meta = {
    generatedAt: changed || !prevMeta.generatedAt ? new Date().toISOString() : prevMeta.generatedAt,
    sourceModified: sourceModified || prevMeta.sourceModified || null,
    picksHash: picksHash || prevMeta.picksHash || null,
    version: sha(JSON.stringify(index)),
    counts: {
      sections: sections.length,
      rivers: countRivers(sections.filter((s) => s.verified).map((s) => s.river)),
      countries: new Set(sections.flatMap((s) => s.countries || [s.country]).filter(Boolean)).size,
      km: Math.round(sections.filter((s) => s.verified).reduce((a, s) => a + (s.km || 0), 0)),
    },
    hashes,
  };
  await writeIfChanged(metaFile, meta);

  console.log(`Tramos: ${sections.length} (nuevos ${created}, modificados ${updated}, eliminados ${removed}); index ${indexChanged ? 'actualizado' : 'sin cambios'}.`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
