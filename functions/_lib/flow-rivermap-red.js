/**
 * Lecturas de los medidores que usa RiverMap en sus tramos: son las estaciones para las que dio cada rango, así que con ellas sí
 * se puede decir el nivel. Una sola consulta (GET /v2/stations/readings) trae todas las estaciones activas; su documentación
 * permite una cada 2 minutos y aquí se hace, como mucho, una cada 25.
 *
 * Qué estaciones interesan: /data/rivermap-medidores.json, { <UUID>: { <tramo>: [magnitud, mín, ideal mín, ideal máx, máx] | null } }.
 * Todo se guarda en dos filas de flow_meta: «rm:now» (última lectura de cada una) y «rm:cat2» (nombre, enlace y fuente).
 *
 * Los datos son de cada organismo, con su licencia (`licensingTerms`): sin saber de quién es una estación, no se enseña.
 * GET /api/flow/rivermap?fuentes=1 enseña esas condiciones para poder revisarlas; una fuente que no lo permita va a BLOCKED.
 */
import { hasEbro, readAll, readList, uuidFetch } from './flow-rivermap.js';

const MIN = 6e4, HOUR = 36e5, DAY = 24 * HOUR;
export const RED_TTL = 25 * MIN;
const CAT_TTL = 7 * DAY, CAT_RETRY = 70 * MIN; // la lista de estaciones solo se puede pedir una vez por hora
/** Fuentes (UUID) cuyas condiciones no dejan enseñar sus lecturas. */
export const BLOCKED = new Set([]);
export const isUuid = (s) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
export const redReady = (env) => !!String(env?.RIVERMAP_API_KEY || '').trim();
export const graphUrl = (uuid) => `https://graph.rivermap.org/calibration/${uuid}`;

let gauges = null, gaugesAt = 0;
export async function redGauges(env, request) {
  if (gauges && Date.now() - gaugesAt < 5 * MIN) return gauges;
  const r = await env.ASSETS.fetch(new URL('/data/rivermap-medidores.json', request.url)).catch(() => null);
  gauges = r?.ok ? await r.json().catch(() => ({})) : {};
  gaugesAt = Date.now();
  return gauges;
}
async function meta(db, ...keys) {
  const { results } = await db.prepare(`SELECT k, v FROM flow_meta WHERE k IN (${keys.map(() => '?').join(', ')})`).bind(...keys).all();
  return Object.fromEntries((results || []).map((r) => [r.k, r.v]));
}
const parse = (s) => { try { return JSON.parse(s) || null; } catch { return null; } };
const save = (db, k, v) => db.prepare('INSERT INTO flow_meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, v).run();
/** Reserva el turno: de dos visitas a la vez, solo una consulta a RiverMap. */
async function claim(db, k, ttl) {
  const now = Date.now();
  const r = await db.prepare('INSERT INTO flow_meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE CAST(flow_meta.v AS INTEGER) < ?3 RETURNING k').bind(k, String(now), now - ttl).first();
  return !!r;
}
const https = (u) => (/^https?:\/\/[^\s"'<>]+$/.test(u || '') ? u : null);
/** Texto llano de unas condiciones en Markdown, y su primer enlace. */
export function plainTerms(md) {
  // En muchas, RiverMap escribe el enlace al revés: (texto)[dirección].
  const t = String(md || '').replace(/\(([^()]+)\)\[\s*(https?:[^\]\s]+)\s*\]/g, '[$1]($2)'), link = https(t.match(/\]\((https?:[^)\s]+)\)/)?.[1] || t.match(/https?:[^\s)>\]]+/)?.[0]);
  const text = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
  return { text: text.length > 220 ? `${text.slice(0, 219)}…` : text, link };
}

/** { st: { uuid: [nombre, fuente, enlace] }, src: { id: { name, website, terms, cc } } }: solo las estaciones que usamos. */
export function catalogue(list, mine, ebro = []) {
  const st = {}, src = {}, eb = {}, all = new Map((list.sources || []).map((s) => [s.id, s]));
  for (const s of list.stations || []) {
    const id = String(s.id || '').toLowerCase(), o = all.get(s.dataSourceId);
    if (!o?.name) continue;
    // Estaciones del SAIH Ebro de la hoja que no leemos por otra vía: se reconocen por el código de su enlace.
    const links = `${JSON.stringify(s.sourceLinks || {})} ${typeof s.parserConfigs === 'string' ? s.parserConfigs : JSON.stringify(s.parserConfigs || '')}`;
    const code = ebro.length && isUuid(id) && /saihebro/i.test(links) ? ebro.find((k) => new RegExp(`(?<![A-Za-z0-9])${k}(?!\\d)`).test(links)) : null;
    if (code) eb[code] ||= id;
    if (!Object.hasOwn(mine, id) && !code) continue;
    const l = s.sourceLinks?.en || Object.values(s.sourceLinks || {})[0];
    const river = s.river && (s.river.es || s.river.en || Object.values(s.river)[0]);
    st[id] = [[s.name, river].filter(Boolean).join(' · ').slice(0, 120), o.id, https(l?.flow) || https(l?.level)];
    src[o.id] ||= { name: String(o.name).slice(0, 160), short: String(o.shortName || '').slice(0, 60) || null, website: https(o.website), terms: String(o.licensingTerms || '').slice(0, 1500), cc: o.countryCode || null };
  }
  return { st, src, eb, n: Object.keys(mine).length };
}

/** Códigos del SAIH Ebro de la hoja que no están en EBRO_UUID. */
async function ebroCodes(env, request) {
  const r = await env.ASSETS.fetch(new URL('/data/flow-stations.json', request.url)).catch(() => null);
  const l = r?.ok ? await r.json().catch(() => []) : [];
  return l.filter((s) => s.src === 'saih-ebro' && /^[A-Z]\d{3}$/.test(s.id) && !hasEbro(s.id)).map((s) => s.id);
}

/** Pone al día la lista de estaciones (una vez por semana) o las lecturas. Nunca lanza. */
export async function refreshRed(db, env, request) {
  if (!redReady(env)) return { off: true };
  const gaugesNow = await redGauges(env, request), m = await meta(db, 'rm:cat2', 'rm:cat2-t', 'rm:now');
  const cat = parse(m['rm:cat2']), mine = { ...gaugesNow, ...Object.fromEntries(Object.values(cat?.eb || {}).map((id) => [id, gaugesNow[id] || {}])) };
  try {
    // También si la lista de medidores ha cambiado desde la última vez.
    if ((!cat || cat.n !== Object.keys(gaugesNow).length || Date.now() - Number(m['rm:cat2-t'] || 0) > CAT_TTL) && await claim(db, 'rm:cat2-try', CAT_RETRY)) {
      const c = catalogue(await readList(env), gaugesNow, await ebroCodes(env, request));
      if (!Object.keys(c.st).length) throw new Error('RiverMap: la lista no trae ninguna de las estaciones');
      await save(db, 'rm:cat2', JSON.stringify(c));
      await save(db, 'rm:cat2-t', String(Date.now()));
      return { ok: true, stations: Object.keys(c.st).length, sources: Object.keys(c.src).length, more: true };
    }
    if (!m['rm:cat2']) return { skipped: true, waiting: 'Aún no hay lista de estaciones' };
    if (!await claim(db, 'rm:try', RED_TTL)) return { skipped: true };
    const old = parse(m['rm:now']) || { t: 0, r: {} }, now = Date.now();
    // Solo lo que falta desde la última vez, con una hora de margen para las que publican tarde.
    const got = await readAll(env, Math.min(360, Math.max(90, Math.ceil((now - old.t) / MIN) + 60)), mine);
    const r = {};
    for (const [id, [q, tq, h, th]] of Object.entries(old.r)) if (Object.hasOwn(mine, id) && Math.max(tq || 0, th || 0) > now - DAY) r[id] = [q, tq, h, th];
    for (const [id, p] of got) {
      const was = r[id] || [null, null, null, null];
      r[id] = [p.tq >= (was[1] || 0) && p.q != null ? p.q : was[0], p.q != null ? Math.max(p.tq, was[1] || 0) : was[1], p.th >= (was[3] || 0) && p.h != null ? p.h : was[2], p.h != null ? Math.max(p.th, was[3] || 0) : was[3]];
    }
    await save(db, 'rm:now', JSON.stringify({ t: now, r }));
    return { ok: true, read: got.size, kept: Object.keys(r).length };
  } catch (e) {
    const error = String(e?.message || 'error').slice(0, 200); // los de flow-rivermap.js nunca llevan la clave
    await save(db, 'rm:err', JSON.stringify({ t: Date.now(), error })).catch(() => {});
    return { error };
  }
}

const shown = (cat, id) => { const s = cat?.st?.[id]; return s && cat.src[s[1]] && !BLOCKED.has(s[1]) ? s : null; };
/** Última lectura de cada estación que se puede enseñar: { t, late, r: Map(uuid → { t, q, tq, h, th }) }. */
export async function redNow(db, env) {
  if (!redReady(env)) return { late: false, r: new Map() };
  const m = await meta(db, 'rm:cat2', 'rm:now', 'rm:try', 'rm:cat2-try'), cat = parse(m['rm:cat2']), x = parse(m['rm:now']), now = Date.now();
  const r = new Map();
  for (const [id, [q, tq, h, th]] of Object.entries(x?.r || {})) if (shown(cat, id)) r.set(id, { t: Math.max(tq || 0, th || 0), q, tq, h, th });
  return { t: x?.t || null, late: cat ? now - Number(m['rm:try'] || 0) > RED_TTL : now - Number(m['rm:cat2-try'] || 0) > CAT_RETRY, r, eb: cat?.eb || {} };
}
/** Datos de una estación para su ficha, o null si no se puede enseñar. */
export async function redStation(db, id) {
  const cat = parse((await meta(db, 'rm:cat2'))['rm:cat2']), s = shown(cat, id);
  if (!s) return null;
  const o = cat.src[s[1]], t = plainTerms(o.terms);
  return { name: s[0], url: s[2] || graphUrl(id), source: { credit: o.name, short: o.short || o.name, home: o.website, license: t.text || 'Condiciones de la fuente', ...(t.link ? { licenseUrl: t.link } : {}) } };
}
/** Fuentes con sus condiciones y cuántos tramos dependen de cada una. */
export async function redSources(db, env, request) {
  const m = await meta(db, 'rm:cat2', 'rm:cat2-t', 'rm:now', 'rm:err'), cat = parse(m['rm:cat2']), mine = await redGauges(env, request), n = {}, sec = {};
  for (const [id, s] of Object.entries(cat?.st || {})) { n[s[1]] = (n[s[1]] || 0) + 1; sec[s[1]] = (sec[s[1]] || 0) + Object.keys(mine[id] || {}).length; }
  const x = parse(m['rm:now']);
  return { stations: Object.keys(mine).length, listed: Object.keys(cat?.st || {}).length, readings: Object.keys(x?.r || {}).length, read: x?.t || null, error: parse(m['rm:err']),
    sources: Object.entries(cat?.src || {}).map(([id, o]) => ({ id, ...o, stations: n[id], tramos: sec[id], blocked: BLOCKED.has(id) })).sort((a, b) => b.tramos - a.tramos) };
}

/**
 * Lecturas de una estación para su ficha. La primera vez recupera 3 días (12 consultas), pero solo una estación cada 20 s: la API admite
 * unas 20 consultas seguidas para toda la clave, y de ella salen también las del SAIH Ebro. Si no hay turno, 12 horas (2 consultas).
 */
export async function redFetch(id, since, env) {
  const long = (!since || Date.now() - since > 12 * HOUR) && !!env?.DB && await claim(env.DB, 'rm:3d', 20e3).catch(() => false);
  return uuidFetch(id, since, env, long ? 72 : 12);
}

/** Fuente «rivermap» para la ficha de un tramo. */
export const redSource = {
  name: 'RiverMap', country: 'Europa', license: 'Condiciones de cada fuente', credit: 'La fuente de cada estación, leída con la API de RiverMap', home: 'https://rivermap.org/',
  ttl: 20 * MIN, page: graphUrl, fetch: redFetch,
};
