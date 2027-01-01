/**
 * Errores de la hoja «Rutas» (tarea 123) → /admin/hoja/.
 *
 * Mira TODAS las filas, también las que la sincronización descarta sin avisar porque no tienen embarque.
 * Solo detecta y propone: no escribe en la hoja. El resultado va a la D1 por /api/hoja/data (privado: los
 * nombres de tramo de filas sin publicar pueden llevar nombres de personas), nunca a public/data.
 */
import { descentKey } from './section-pages.mjs';
import { countriesOf } from './countries.mjs';

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const ERR = /^(#(REF!|N\/A|VALUE!|NAME\?|DIV\/0!|NUM!|NULL!|ERROR!)|Error)$/i;
// «ubication» no la usa la web; las coordenadas ya tienen sus propios avisos.
const NOT_FORMULA = new Set(['ubication', 'Latitud_inicio', 'Longitud_inicio', 'LatitudFin', 'LongitudFin']);
const yes = (v) => /^s/i.test(clean(v));
export function num(v) {
  const s = clean(v).replace(/\s/g, '');
  if (!s) return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
}
export const point = (la, lo) => {
  const a = num(la), b = num(lo);
  return a == null || b == null || Math.abs(a) > 90 || Math.abs(b) > 180 || (a === 0 && b === 0) ? null : [+a.toFixed(6), +b.toFixed(6)];
};
const km = (a, b) => {
  const r = Math.PI / 180, x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};
const letter = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const http = (v) => (/^https?:\/\//i.test(clean(v)) ? clean(v) : null);
export const wikilocId = (id, u) => (/^\d{4,}$/.test(clean(id)) ? clean(id)
  : (clean(u).match(/loc\.wiki\/t\/(\d+)/) || clean(u).match(/[?&]id=(\d{4,})/) || clean(u).match(/-(\d{4,})(?:[/?#]|$)/) || [])[1] || null);

const BEFORE = 3, AFTER = 2; // filas de la hoja de antes y de después que se enseñan como contexto
const albumsOf = (g) => [...new Set([http(g('photosUrl')), http(g('photos2Url'))].filter(Boolean))];

/** Tipos de error: texto, columnas que hay que mirar y peso (los que impiden publicar, primero). */
export const TYPES = {
  'sin-inicio': { t: 'Sin embarque', d: 'Sin coordenadas de inicio la fila no sale en el mapa. Con Map = 1 sale en el buscador, los índices, su río y su región.', cols: ['Latitud_inicio', 'Longitud_inicio'], w: 100 },
  'inicio-roto': { t: 'Embarque no válido', d: 'Hay algo escrito en las coordenadas de inicio, pero no se entiende. La fila no sale en la web.', cols: ['Latitud_inicio', 'Longitud_inicio'], w: 110 },
  'repetida': { t: 'Otro descenso del mismo tramo', d: 'Otra fila del mismo tramo sí tiene embarque: basta con copiarlo.', cols: ['Latitud_inicio', 'Longitud_inicio'], w: 35 },
  'sin-fin': { t: 'Sin desembarque', d: 'Falta, no se entiende, o está pegado al embarque o a más de 80 km.', cols: ['LatitudFin', 'LongitudFin'], w: 40 },
  'fecha': { t: 'Fecha que no se entiende', d: 'El descenso no cuenta en el calendario.', cols: ['Dia'], w: 45 },
  'map': { t: 'Tiene embarque, pero Map no es 1', d: 'La ficha existe, pero no sale en el mapa ni en los índices.', cols: ['Map'], w: 30 },
  'km': { t: 'Sin km', d: 'Falta la distancia.', cols: ['km'], w: 20 },
  'pais': { t: 'Sin país', d: 'No sale al filtrar por país.', cols: ['País'], w: 25 },
  'publish': { t: 'Publicado sin enlace al blog', d: 'Publish = s, pero falta blogURL.', cols: ['blogURL', 'Publish'], w: 15 },
  'formula': { t: 'Celda con error de fórmula', d: 'Alguna columna devuelve #REF!, #N/A o similar (sin contar coordenadas ni «ubication»).', cols: [], w: 10 },
  'id': { t: 'Id vacío o repetido', d: 'El id identifica la fila y da la dirección de la ficha.', cols: ['id'], w: 25 },
};

/**
 * rows: hoja con cabecera. rules: scripts/tramos-repetidos.json. parseDate: el de la sincronización.
 * links: { enlace de Google Maps: [lat, lon] | null } de las columnas Inicio y Fin.
 * pages: fila → dirección de su ficha publicada. noGpx: id de Wikiloc → true si su GPX no está subido.
 */
export function findIssues(rows, { rules = {}, parseDate, links = {}, fixes = new Map(), sections = [], noGpx = null, pages = new Map() } = {}) {
  const autoOf = new Map(sections.filter((s) => s.auto && s.source?.row).map((s) => [s.source.row, s.auto])); // extremos corregidos en la web
  const col = new Map();
  rows[0].forEach((h, i) => { for (const k of [String(h), clean(h)]) if (!col.has(k)) col.set(k, i); });
  const get = (r, n) => clean(r[col.get(n)]);
  const alias = new Map(Object.entries(rules.unir || {}).map(([a, b]) => [a, b].map((x) => { const [r, ...t] = x.split('|'); return descentKey(r, t.join('|')); })));
  const planned = new Set((rules.ignorarPlanificados || []).map((r) => descentKey(r, '')));
  const general = (rules.ignorarTramos || []).map((t) => descentKey('', t).slice(1)).filter(Boolean);
  const noPage = new Set((rules.sinFicha || []).map((x) => { const [r, ...t] = x.split('|'); return descentKey(r, t.join('|')); }));

  const list = [];
  for (const [i, r] of rows.slice(1).entries()) {
    const g = (n) => get(r, n);
    const river = g('Río'), section = g('Tramo');
    if (!river && !section) continue;
    if (/^totales?$/i.test(river) || /^totales?$/i.test(section) || /^(19|20)\d[\dX]$/i.test(river)) continue;
    const key = descentKey(river, section);
    if (general.some((t) => descentKey('', section).includes(t)) || noPage.has(key)) continue;
    if (planned.has(descentKey(river, '')) && g('Map') !== '1' && !(num(g('#')) > 0) && !(num(g('Km1')) > 0)) continue;
    const start = point(g('Latitud_inicio'), g('Longitud_inicio')), end = point(g('LatitudFin'), g('LongitudFin'));
    const endOk = !!(start && end && end[0] !== end[1] && km(start, end) <= 80 && km(start, end) >= 0.05);
    list.push({ row: i + 2, r, g, river, section, key: section ? alias.get(key) || key : `fila ${i + 2}`, start, end: endOk ? end : null });
  }
  const groups = new Map(), ids = new Map(), near = {};
  // Contexto: todas las filas con río o tramo, en el orden de la hoja, también las que no se revisan.
  const all = rows.slice(1).map((r, i) => ({ row: i + 2, r })).filter(({ r }) => (get(r, 'Río') || get(r, 'Tramo')) && !/^totales?$/i.test(get(r, 'Río')) && !/^(19|20)\d[\dX]$/i.test(get(r, 'Río')));
  const pageFor = (x) => pages.get(x.row) || groups.get(x.key)?.map((y) => pages.get(y.row)).find(Boolean) || null;
  const around = (row) => {
    const at = all.findIndex((x) => x.row === row), take = (l) => l.map((x) => {
      const date = get(x.r, 'Dia'), page = pages.get(x.row), photos = albumsOf((n) => get(x.r, n));
      near[x.row] ||= { r: get(x.r, 'Río'), ...(get(x.r, 'Tramo') ? { s: get(x.r, 'Tramo').slice(0, 120) } : {}), ...(date ? { d: date } : {}), ...(page ? { page } : {}), ...(photos.length ? { f: photos } : {}) };
      return x.row;
    });
    return { before: take(all.slice(Math.max(0, at - BEFORE), at)), after: take(all.slice(at + 1, at + 1 + AFTER)) };
  };
  for (const x of list) {
    groups.set(x.key, [...(groups.get(x.key) || []), x]);
    const id = x.g('id'); if (id) ids.set(id, [...(ids.get(id) || []), x.row]);
  }

  const out = [], auto = [];
  for (const x of list) {
    const { g, r } = x, issues = [], props = [];
    const mates = groups.get(x.key).filter((y) => y !== x);
    const mate = (f) => mates.find(f);
    const water = yes(g('Lake')) || yes(g('Mar'));
    const add = (k, now) => issues.push(now ? { k, now: String(now).slice(0, 120) } : { k });
    const prop = (what, p, src, conf, row) => { if (p) props.push({ what, p, src, conf, ...(row ? { row } : {}) }); };
    const inPt = links[g('__inicioLink')] || null, outPt = links[g('__finLink')] || null;

    if (!x.start) {
      const twin = mate((y) => y.start);
      const now = [g('Latitud_inicio'), g('Longitud_inicio')].filter(Boolean).join(' · ');
      add(twin ? 'repetida' : now ? 'inicio-roto' : 'sin-inicio', now);
      if (twin) prop('inicio', twin.start, 'fila', 'alta', twin.row);
      prop('inicio', inPt, 'sitio', 'media');
    }
    // Slalom, lagos, mar y rutas circulares: el desembarque puede ser el mismo sitio.
    if (x.start && !x.end && !water && !yes(g('Circular')) && !/\be?sl[aá]l[oó][mn]/i.test(`${x.river} ${x.section}`)) {
      const twin = mate((y) => y.end);
      if (!twin) {
        add('sin-fin', [g('LatitudFin'), g('LongitudFin')].filter(Boolean).join(' · '));
        if (outPt && km(x.start, outPt) >= 0.05 && km(x.start, outPt) <= 80) prop('fin', outPt, 'sitio', 'media');
      }
    } else if (!x.start) {
      const twin = mate((y) => y.end);
      if (twin) prop('fin', twin.end, 'fila', 'alta', twin.row); else prop('fin', outPt, 'sitio', 'media');
    }
    if (x.start && g('Map') !== '1' && !mate((y) => y.start && y.g('Map') === '1')) add('map', g('Map'));
    if (x.start && !(num(g('km')) > 0) && !mate((y) => num(y.g('km')) > 0)) add('km', g('km'));
    if (!countriesOf({ country: g('País'), region: g('Región 1'), area: g('Región 2') }).length) add('pais');
    if (g('Dia') && parseDate && !parseDate(g('Dia'))) add('fecha', g('Dia'));
    if (g('Publish').toLowerCase() === 's' && !http(g('blogURL'))) add('publish');
    const id = g('id');
    if (!id || ids.get(id).length > 1) {
      add('id', id);
      if (id) issues.at(-1).rows = ids.get(id).filter((n) => n !== x.row);
    }
    const bad = r.map((v, i) => (ERR.test(clean(v)) && !NOT_FORMULA.has(clean(rows[0][i])) ? i : -1)).filter((i) => i >= 0);
    if (bad.length) issues.push({ k: 'formula', now: bad.map((i) => `${letter(i)} «${clean(rows[0][i])}»: ${clean(r[i])}`).join(' · ').slice(0, 300), at: letter(bad[0]) });
    // Lo que la sincronización ya corrige sola no pide nada: va a «Corregidas solas».
    const fx = fixes.get(x.row), au = autoOf.get(x.row) || {};
    const did = [];
    if (fx) did.push({ what: 'inicio', src: fx.src, p: fx.start, ...(fx.from ? { row: fx.from } : {}) });
    else if (au.start) did.push({ what: 'inicio', src: au.start });
    if (au.end) did.push({ what: 'fin', src: au.end }); else if (fx?.end) did.push({ what: 'fin', src: fx.srcEnd, p: fx.end, ...(fx.from ? { row: fx.from } : {}) });
    if (au.km) did.push({ what: 'km', src: au.km });
    if (fx?.show) did.push({ what: 'map', src: fx.src });
    const solved = new Set([fx && 'sin-inicio', fx && 'inicio-roto', fx && 'repetida', (au.end || fx?.end) && 'sin-fin', au.km && 'km', fx?.show && 'map'].filter(Boolean));
    for (let i = issues.length - 1; i >= 0; i--) if (solved.has(issues[i].k)) issues.splice(i, 1);
    if (did.length) auto.push({ row: x.row, r: x.river, s: x.section, did });
    if (!issues.length) continue;

    const blog = http(g('blogURL')), pub = g('Publish').toLowerCase(), wl = wikilocId(g('wikiloc_id'), g('wikilocUrl'));
    const n = Math.max(0, Math.round(num(g('#')) || 0));
    // Sin embarque y sin nada de donde sacarlo: es una idea o un plan, no un error que se pueda corregir.
    const idea = issues.some((q) => q.k === 'sin-inicio') && !props.length && !n && !g('Dia') && !blog && !wl && !http(g('GPX'));
    // Lo primero, lo que no se ve en la web y hemos bajado o tiene artículo.
    const score = Math.max(...issues.map((q) => TYPES[q.k].w)) + (n ? 50 : 0)
      + (blog && /blog\.packrafting\.cat/.test(blog) ? (pub === 's' ? 40 : 30) : 0) + (g('Dia') ? 15 : 0) + (wl ? 10 : 0) + (props.length ? 10 : 0);
    // Sin embarque, el desembarque no se puede comprobar con él: se enseña tal cual.
    const rawEnd = x.start ? null : point(g('LatitudFin'), g('LongitudFin'));
    const end = x.end || (rawEnd && rawEnd[0] !== rawEnd[1] ? rawEnd : null);
    const photos = albumsOf(g), page = pageFor(x), who = g('Compañeros lista') || g('Compañeros'), note = g('Descripción') || g('feature_image_caption');
    // «g»: 1 = hay GPX (propio o de Wikiloc ya subido) · 0 = solo el enlace de Wikiloc, sin subir.
    const gpx = http(g('GPX')) || (wl && noGpx && !noGpx(wl)) ? 1 : wl ? 0 : null;
    out.push({
      key: id && ids.get(id).length === 1 ? id : `fila-${x.row}`, row: x.row, id: id || null, r: x.river, s: x.section, c: g('País') || null,
      score, issues, ...(idea ? { idea: 1 } : {}), ...(wl && !x.start && noGpx?.(wl) ? { up: 1 } : {}), ...(props.length ? { props } : {}),
      ...(n ? { n } : {}), ...(g('Dia') ? { d: g('Dia') } : {}),
      ...(blog ? { blog, b: pub === 's' ? 1 : 2 } : {}),
      ...(http(g('wikilocUrl')) ? { wl: http(g('wikilocUrl')) } : {}), ...(wl ? { w: wl } : {}), ...(http(g('GPX')) ? { gpx: http(g('GPX')) } : {}),
      ...(http(g('googleMapUrl')) ? { mm: http(g('googleMapUrl')) } : {}),
      ...(g('Inicio') ? { in: g('Inicio').slice(0, 120) } : {}), ...(g('Fin') ? { out: g('Fin').slice(0, 120) } : {}),
      ...(http(g('__inicioLink')) ? { inUrl: http(g('__inicioLink')) } : {}), ...(http(g('__finLink')) ? { outUrl: http(g('__finLink')) } : {}),
      ...(x.start ? { start: x.start } : {}), ...(end ? { end } : {}),
      ...(num(g('km')) > 0 ? { km: num(g('km')) } : {}),
      ...(gpx == null ? {} : { g: gpx }), ...(photos.length ? { f: photos } : {}), ...(page ? { page } : {}),
      ...(who ? { who: who.slice(0, 300) } : {}), ...(note ? { note: note.slice(0, 300) } : {}), ...around(x.row),
    });
  }
  out.sort((a, b) => b.score - a.score || a.row - b.row);
  const counts = {};
  for (const k of Object.keys(TYPES)) { const c = out.filter((x) => !x.idea && x.issues.some((q) => q.k === k)).length; if (c) counts[k] = c; }
  const cols = {};
  for (const n of new Set(Object.values(TYPES).flatMap((t) => t.cols))) if (col.has(n)) cols[n] = letter(col.get(n));
  return { v: 3, updated: new Date().toISOString(), checked: list.length, counts, types: TYPES, cols, auto, near, rows: out };
}
