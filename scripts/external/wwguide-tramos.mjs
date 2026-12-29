// whitewater.guide: baja todos sus tramos por la API GraphQL pública (sin token), los cruza con la guía (también con las
// filas sin publicar de la hoja y con los importados de RiverMap) y deja los candidatos para /admin/wwguide/.
// Nunca escribe en la hoja ni publica nada.
//   node scripts/external/wwguide-tramos.mjs [--nodes=fichero.json] [--rows=copia-de-Rutas.json]
// No se guardan las descripciones de sus autores (ni, si la licencia no es abierta, sus textos cortos): solo datos (puntos, km, grado, caudal, época) con su enlace y su licencia.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { relate, okPoint, km, lineKm, simplify, countryName, LIGHT, MAX_KM } from './rivermap-match.mjs';

const API = 'https://api.whitewater.guide/graphql', WEB = 'https://whitewater.guide';
const UA = 'TheRiverGuide-import/1.0 (+https://kayak-whitewater-river-guide.packrafting.cat)';
const PAGE = 100;
export const ROOT_LICENSE = { name: 'CC BY-NC-SA 4.0', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' };
export const QUERY = `query($page: Page) { sections(page: $page) { count nodes {
  id name hidden demo verified difficulty difficultyXtra distance drop duration rating season seasonNumeric flowsText shape updatedAt copyright
  license { name url } river { id name } region { id name premium copyright license { name url } } tags { name category }
  putIn { coordinates } takeOut { coordinates } gauge { name code url levelUnit flowUnit }
  levels { minimum optimum maximum impossible approximate } flows { minimum optimum maximum impossible approximate } } } }`;

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];
/** 3.5 → «III-IV», con lo que va entre paréntesis: «III-IV (V, X)». */
export function grade(n, extra = '') {
  const v = Number(n);
  if (!(v >= 1 && v <= 6)) return '';
  const lo = Math.floor(v), base = Number.isInteger(v) ? ROMAN[lo] : `${ROMAN[lo]}-${ROMAN[lo + 1]}`;
  const x = String(extra || '').trim().replace(/^\((.*)\)$/, '$1');
  return x ? `${base} (${x})` : base;
}
const pt = (c) => { const p = Array.isArray(c) ? okPoint(c[1], c[0]) : null; return p && p.map((v) => Math.round(v * 1e5) / 1e5); };
const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const txt = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const range = (b, unit) => {
  const r = b && { u: unit || '', min: num(b.minimum), opt: num(b.optimum), max: num(b.maximum), imp: num(b.impossible), ap: b.approximate ? 1 : 0 };
  return r && [r.min, r.opt, r.max, r.imp].some((v) => v !== null) ? r : null;
};
/** Licencia que vale para el tramo: la suya, la de su región o la general de whitewater.guide. */
export function licenseOf(n) {
  const l = n.license || n.region?.license || ROOT_LICENSE;
  return { name: txt(l.name, 90), url: l.url || '', open: /creativecommons\.org\/(licenses|publicdomain)\//.test(l.url || '') && !/\/by(-nc)?-nd\//.test(l.url || ''), copyright: txt(n.copyright || n.region?.copyright, 160) };
}
/** Trazado propio de whitewater.guide si tiene más que los dos extremos. */
export function lineOf(n) {
  const l = (n.shape || []).map(pt).filter(Boolean);
  return l.length > 2 ? simplify(l, 0.03) : null;
}

export function candidate(n, ours, { countryAt = null } = {}) {
  const s = { uuid: String(n.id).toLowerCase(), id: null, river: txt(n.river?.name), section: txt(n.name), start: pt(n.putIn?.coordinates), end: pt(n.takeOut?.coordinates) };
  const line = lineOf(n), lic = licenseOf(n), issues = [];
  const add = (level, text) => issues.push({ level, text });
  const cc = (countryAt && s.start && countryAt(s.start)[0]) || '';
  s.countryName = countryName(cc);
  if (!s.river) add(2, 'Falta el río');
  if (!s.start) add(2, 'Sin coordenadas de embarque');
  else if (!s.end) add(1, 'Sin coordenadas de desembarque');
  else {
    const d = km(s.start, s.end), dist = num(n.distance), course = line ? lineKm(line) : d;
    if (d > MAX_KM && !(dist > d)) add(2, `Embarque y desembarque a ${Math.round(d)} km: coordenada errónea casi segura`);
    else if (d < 0.05) add(1, 'Embarque y desembarque en el mismo punto: puede ser una ola o un salto');
    else if (dist && dist < d * 0.8 && d - dist > 0.5) add(1, `Dice ${dist} km, pero en línea recta ya hay ${Math.round(d * 10) / 10}`);
    else if (dist && dist > Math.max(course, d) * 3 && dist > 3) add(1, `Dice ${dist} km, mucho más de lo que separa los dos puntos`);
  }
  if (!s.section) add(1, 'Sin nombre de tramo');
  if (!grade(n.difficulty)) add(1, 'Sin dificultad');
  if (!lic.open) add(0, `Derechos reservados (${lic.name || 'sin indicar'}): solo con permiso y citando la fuente`);
  if (n.region?.premium && !n.demo) add(0, 'Región de pago: su descripción no se puede leer');
  // Dos tramos de whitewater.guide enlazados a la misma fila nuestra se ven como posible repetido, igual que con RiverMap.
  const rel = s.start && s.river ? relate(s, ours, { path: line }) : { kind: 'sin-datos', action: 'discard', targets: [], level: 2, notes: [] };
  const level = Math.max(rel.level, ...issues.map((i) => i.level), 0);
  const lv = Number(n.difficulty) || null, flow = range(n.flows, n.gauge?.flowUnit), lev = range(n.levels, n.gauge?.levelUnit);
  return {
    uuid: s.uuid, r: s.river, s: s.section, c: s.countryName, rg: txt(n.region?.name, 80), g: grade(n.difficulty, n.difficultyXtra), g0: lv && Math.floor(lv), g1: lv && Math.ceil(lv),
    p: s.start, e: s.end, km: num(n.distance), drop: num(n.drop), season: lic.open ? txt(n.season) : '', months: n.seasonNumeric || [], flow, level: lev, flowText: lic.open ? txt(n.flowsText) : '',
    gauge: n.gauge ? { n: txt(n.gauge.name, 90), code: txt(n.gauge.code, 60), url: txt(n.gauge.url, 300) } : null, tags: (n.tags || []).map((t) => txt(t.name, 40)),
    rating: num(n.rating), ok: n.verified ? 1 : 0, upd: String(n.updatedAt || '').slice(0, 10), url: `${WEB}/regions/${n.region?.id}/sections/${n.id}`,
    lic: lic.name, licUrl: lic.url, open: lic.open ? 1 : 0, by: lic.copyright,
    kind: rel.kind, action: level === 2 ? 'discard' : rel.action, targets: rel.targets, light: LIGHT[level], why: [...rel.notes, ...issues.map((i) => i.text)],
  };
}

const ID = /sections\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/i;
export const wwId = (url) => String(url || '').match(ID)?.[1].toLowerCase() || null;

async function gql(variables) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify({ query: QUERY, variables }), signal: AbortSignal.timeout(90000) });
      const j = await r.json().catch(() => null);
      if (j?.errors?.length) throw Object.assign(new Error(j.errors.map((e) => e.message).join('; ').slice(0, 400)), { stop: r.status === 400 });
      if (!r.ok || !j?.data) throw new Error(`HTTP ${r.status}`);
      return j.data.sections;
    } catch (e) {
      if (i === 3 || e.stop) throw e;
      await new Promise((ok) => setTimeout(ok, i * 10000));
    }
  }
}
async function download() {
  const all = new Map();
  for (let offset = 0, total = 1; offset < total; offset += PAGE) {
    const d = await gql({ page: { limit: PAGE, offset } });
    total = d.count;
    if (!d.nodes.length) break;
    for (const n of d.nodes) all.set(n.id, n);
    if (offset % 1000 === 0) console.log(`${offset + d.nodes.length} de ${total}`);
    await new Promise((ok) => setTimeout(ok, 700)); // es un proyecto de voluntarios: una petición cada vez, sin prisas
    if (offset + PAGE >= total && all.size < total * 0.97) throw new Error(`Solo han llegado ${all.size} de ${total} tramos.`);
  }
  return [...all.values()];
}

async function main() {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
  const readJson = async (f, d) => { try { return JSON.parse(await readFile(path.resolve(ROOT, f), 'utf8')); } catch { return d; } };
  const OUT = path.join(ROOT, 'public/data/wwguide-candidatos.json'), OUT_PATHS = path.join(ROOT, 'public/data/wwguide-trazados.json');

  const nodes = (arg('nodes') ? await readJson(arg('nodes'), []) : await download()).filter((n) => !n.hidden && !/^00 /.test(n.region?.name || '')); // «00 …» son sus regiones de prueba
  const prev = await readJson(OUT, null);
  if (prev?.total > 50 && nodes.length < prev.total * 0.7) throw new Error(`Llegan ${nodes.length} tramos y antes ${prev.total}: no se sustituye.`);

  // Los nuestros: toda la pestaña «Rutas» si se puede leer; si no, lo publicado. Más los importados de RiverMap.
  const index = await readJson('public/data/index.json', []), byId = new Map(index.map((s) => [s.id, s])), tracks = await readJson('public/data/tracks-all.json', {});
  const lineFor = (id) => { const c = tracks[id]?.c; return Array.isArray(c) && c.length ? (Array.isArray(c[0]?.[0]) ? c.flat() : c) : null; };
  const linked = new Map(((await readJson('data-cache/external/wwguide.json', {})).proposals || []).filter((p) => p.conf === 'alta').map((p) => [p.id, wwId(p.url)]));
  let rows = [], crossedWith = 'web', values = arg('rows') ? (await readJson(arg('rows'), {})).values : null;
  const token = process.env.GOOGLE_ACCESS_TOKEN, sheet = process.env.SHEET_ID || '1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E';
  if (!values && token && sheet) {
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheet}/values/Rutas?valueRenderOption=FORMATTED_VALUE`, { headers: { authorization: `Bearer ${token}` } });
    if (r.ok) values = (await r.json()).values; else console.log(`La hoja no se pudo leer (${r.status}); se cruza solo con lo publicado.`);
  }
  if (values?.length) {
    crossedWith = 'hoja';
    const H = values[0].map((h) => String(h).trim()), at = (row, n) => String(row[H.indexOf(n)] ?? '').trim();
    const c = (v) => (v ? Number(v.replace(',', '.')) : null);
    rows = values.slice(1).map((row, i) => {
      const id = at(row, 'id'), web = byId.get(id);
      const start = web?.p || okPoint(c(at(row, 'Latitud_inicio')), c(at(row, 'Longitud_inicio')));
      let end = web ? web.e || null : okPoint(c(at(row, 'LatitudFin')), c(at(row, 'LongitudFin')));
      if (start && end && km(start, end) > 150) end = null;
      return { id, row: i + 2, river: at(row, 'Río'), section: at(row, 'Tramo'), country: at(row, 'País'), start, end, map: at(row, 'Map') === '1', uuid: wwId(at(row, 'wwGuideUrl')) || linked.get(id) || null, line: web ? lineFor(id) : null, web: !!web };
    }).filter((x) => x.id && x.river && !(!x.start && /^slalom /i.test(x.section))); // un canal de slalom sin situar no es «puede ser este tramo»
  } else rows = index.map((s) => ({ id: s.id, row: null, river: s.r, section: s.s, country: s.c, start: s.p, end: s.e || null, map: !!s.ok, uuid: linked.get(s.id) || null, line: lineFor(s.id), web: true }));
  const own = rows.length;
  for (const s of (await readJson('public/data/rivermap.json', {})).sections || []) rows.push({ id: s.id, row: null, river: s.r, section: `${s.s} (RiverMap)`, country: s.c, start: s.p, end: s.e || null, map: true, uuid: null, line: s.l || null, web: true });

  let countryAt = null;
  try { const m = await import('@rapideditor/country-coder'); countryAt = ([la, lo]) => [m.iso1A2Code([lo, la], { level: 'territory' })].filter(Boolean); } catch { console.log('Sin países (falta @rapideditor/country-coder).'); }

  const sections = nodes.map((n) => candidate(n, rows, { countryAt })).sort((a, b) => a.uuid.localeCompare(b.uuid));
  const paths = Object.fromEntries(nodes.map((n) => [String(n.id).toLowerCase(), lineOf(n)]).filter(([, l]) => l).sort(([a], [b]) => a.localeCompare(b)));
  const count = (k) => sections.reduce((o, x) => { o[x[k]] = (o[x[k]] || 0) + 1; return o; }, {});
  const out = { at: new Date().toISOString(), total: sections.length, crossedWith, source: { name: 'whitewater.guide', url: WEB, api: API, license: ROOT_LICENSE.name, licenseUrl: ROOT_LICENSE.url },
    counts: { light: count('light'), kind: count('kind'), lic: count('lic'), country: count('c'), region: count('rg') },
    premium: [...new Set(nodes.filter((n) => n.region?.premium).map((n) => n.region.name))].sort() };
  await writeFile(OUT, `{${Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')},\n"sections":[\n${sections.map((x) => JSON.stringify(x)).join(',\n')}\n]}\n`);
  await writeFile(OUT_PATHS, `{"source":"whitewater.guide","license":"${ROOT_LICENSE.name}","paths":{\n${Object.entries(paths).map(([k, l]) => `${JSON.stringify(k)}:${JSON.stringify(l)}`).join(',\n')}\n}}\n`);
  console.log(`whitewater.guide: ${sections.length} tramos, ${Object.keys(paths).length} con trazado, cruzados con ${own} filas (${crossedWith}) y ${rows.length - own} de RiverMap.`);
  console.log(`Regiones de pago: ${out.premium.join(', ') || 'ninguna'}`);
  console.log(JSON.stringify(out.counts, null, 1));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
