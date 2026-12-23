/**
 * Top 5 de cada persona por categoría, top de la comunidad y premios anuales. Hace falta cuenta. No da gotas.
 *
 * Que el top 5 salga en la ficha de un compañero lo aprueba el equipo una vez (propuesta «top5»), porque las cuentas no
 * están unidas a las fichas: se guarda qué cuenta es en companions_admin («top5:<compañero>» → { uid }). El uid no se publica.
 * Por defecto se enseña. «top5-ver:<uid>» → { show } guarda si la persona empezó su top sabiendo que sale en su ficha
 * (true) o ha pedido que no salga (false). Sin esa fila, lo eligió cuando se le decía que solo lo veía ella: no se enseña solo.
 */
import { CATS, FIRST_AWARDS, SIZE, catOf, fits, rank, riverId } from '../../public/js/preferidos-modelo.js';
import { photoId } from './companion-photos.js';

const ready = new WeakSet();
export async function ensureFavorites(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS top_picks (uid TEXT NOT NULL, cat TEXT NOT NULL, pos INTEGER NOT NULL, item TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY (uid, cat, pos))'),
    db.prepare('CREATE TABLE IF NOT EXISTS top_awards (year INTEGER NOT NULL, cat TEXT NOT NULL, pos INTEGER NOT NULL, item TEXT NOT NULL, points INTEGER NOT NULL, voters INTEGER NOT NULL, PRIMARY KEY (year, cat, pos))'),
    db.prepare('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)'),
  ]);
  ready.add(db);
}
export const favoritesOnDelete = ['DELETE FROM top_picks WHERE uid = ?', "DELETE FROM companions_admin WHERE key LIKE 'top5:%' AND json_extract(body, '$.uid') = ?", "DELETE FROM companions_admin WHERE key = 'top5-ver:' || ?"];

const group = (rows) => { const out = {}; for (const r of rows) (out[r.cat] ||= []).push(r.item); return out; };
export const picksOf = async (db, uid) => group((await db.prepare('SELECT cat, item FROM top_picks WHERE uid = ? ORDER BY cat, pos').bind(uid).all()).results);

/** Datos publicados: tramos (también los de RiverMap), ríos y expediciones hechas. Se guardan unos minutos. */
const cache = new Map();
async function published(env, request, file) {
  const hit = cache.get(file);
  if (hit && Date.now() - hit.at < 300e3) return hit.list;
  const r = await env.ASSETS.fetch(new URL(`/data/${file}.json`, request.url)).catch(() => null);
  const j = r?.ok ? await r.json().catch(() => null) : null, list = Array.isArray(j) ? j : j?.sections || null;
  if (list) cache.set(file, { at: Date.now(), list });
  return list || [];
}
/** ¿Existen y caben en la categoría? → true o false */
export async function known(env, request, cat, items) {
  if (cat.type === 'expedition') { const l = await published(env, request, 'expediciones'); return items.every((x) => l.some((e) => e.id === x && e.status === 'hecha')); }
  const index = await published(env, request, 'index'), has = (list, x) => (cat.type === 'river' ? list.some((s) => riverId(s.r) === x) : list.some((s) => s.id === x && fits(cat.id, s)));
  const left = items.filter((x) => !has(index, x));
  if (!left.length) return true;
  const rm = await published(env, request, 'rivermap');
  return left.every((x) => has(rm, x));
}

/** Cambia una categoría entera. show: la página ya avisa de que sale en la ficha. → { ok } o { error } */
export async function savePicks(db, uid, catId, items, check, now, show = false) {
  const cat = catOf(catId);
  if (!cat || !Array.isArray(items) || items.length > SIZE || items.some((x) => typeof x !== 'string' || !/^[a-z0-9-]{1,140}$/.test(x)) || new Set(items).size !== items.length) return { error: 'Datos no válidos.' };
  if (items.length && !await check(cat, items)) return { error: 'Alguno ya no está en la guía. Recarga la página.' };
  await db.batch([
    ...(show && items.length ? [db.prepare("INSERT OR IGNORE INTO companions_admin (key, body, updated) SELECT 'top5-ver:' || ?1, '{\"show\":true}', ?2 WHERE NOT EXISTS (SELECT 1 FROM top_picks WHERE uid = ?1)").bind(uid, now)] : []),
    db.prepare('DELETE FROM top_picks WHERE uid = ? AND cat = ?').bind(uid, catId),
    ...items.map((x, i) => db.prepare('INSERT INTO top_picks (uid, cat, pos, item, updated) VALUES (?, ?, ?, ?, ?)').bind(uid, catId, i + 1, x, now)),
  ]);
  return { ok: true };
}

/** { categoría: { voters, top } } con las cuentas activas. */
export async function community(db) {
  const { results } = await db.prepare("SELECT p.uid, p.cat, p.item, p.pos FROM top_picks p JOIN auth_users u ON u.id = p.uid AND u.status = 'active'").all();
  return Object.fromEntries(CATS.map((c) => [c.id, rank(results.filter((r) => r.cat === c.id))]));
}

const madridYear = (now) => Number(new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', year: 'numeric' }).format(new Date(now)));
/** Guarda el resultado del año que acaba, con la primera visita del año nuevo. Una vez guardado no cambia. */
export async function closeYear(db, tops, now) {
  const year = madridYear(now) - 1;
  if (year < FIRST_AWARDS || await db.prepare('SELECT 1 AS x FROM top_awards WHERE year = ? LIMIT 1').bind(year).first()) return;
  // La fila «_» marca el año como cerrado aunque ninguna categoría haya llegado al mínimo.
  await db.batch([db.prepare("INSERT OR IGNORE INTO top_awards VALUES (?, '_', 0, '', 0, 0)").bind(year),
    ...Object.entries(tops).flatMap(([cat, t]) => (t.top || []).slice(0, SIZE).map((x, i) => db.prepare('INSERT OR IGNORE INTO top_awards VALUES (?, ?, ?, ?, ?, ?)').bind(year, cat, i + 1, x.item, x.points, t.voters)))]);
}
export async function awardsByYear(db) {
  const out = {};
  for (const r of (await db.prepare("SELECT year, cat, item FROM top_awards WHERE cat <> '_' ORDER BY year DESC, cat, pos").all()).results) ((out[r.year] ||= {})[r.cat] ||= []).push(r.item);
  return out;
}

const count = async (db, sql) => (await db.prepare(sql).first().catch(() => null))?.n || 0;
/** Cifras de participación, sin nombres. */
export async function figures(db) {
  const [approved, ratings, votes, choosers] = await Promise.all([
    count(db, 'SELECT COUNT(*) AS n FROM (SELECT DISTINCT kind, ref FROM awards)'), count(db, 'SELECT COUNT(*) AS n FROM ratings'),
    count(db, 'SELECT COUNT(*) AS n FROM votes'), count(db, "SELECT COUNT(DISTINCT p.uid) AS n FROM top_picks p JOIN auth_users u ON u.id = p.uid AND u.status = 'active'"),
  ]);
  return { approved, ratings, votes, choosers };
}

/** Insignia «Jurado»: algo elegido en todas las categorías. ids: «u:<cuenta>». */
export async function juryOf(db, ids) {
  const uids = ids.filter((x) => x.startsWith('u:')).map((x) => x.slice(2));
  if (!uids.length) return new Set();
  const { results } = await db.prepare(`SELECT uid FROM top_picks WHERE uid IN (${uids.map(() => '?')}) GROUP BY uid HAVING COUNT(DISTINCT cat) >= ${CATS.length}`).bind(...uids).all().catch(() => ({ results: [] }));
  return new Set(results.map((r) => `u:${r.uid}`));
}

/** Top 5 de una ficha pública, o null. Mismas condiciones que las listas de ríos: publicada y no retirada ni fusionada. */
export async function picksOfCompanion(db, id) {
  if (!photoId(id)) return null;
  const read = async (k) => { const r = await db.prepare('SELECT body FROM companions_admin WHERE key = ?').bind(k).first(); return r?.body ? JSON.parse(r.body) : null; };
  const link = await read(`top5:${id}`);
  if (!link?.uid || !await db.prepare("SELECT 1 AS x FROM auth_users WHERE id = ? AND status = 'active'").bind(link.uid).first()) return null;
  const [data, dec] = await Promise.all([read('data'), read('decisions')]), d = dec?.comp?.[id];
  if (!data?.companions?.some((c) => c.id === id && c.publish === true) || d?.publish === false || d?.deleted || d?.mergeInto) return null;
  return picksOf(db, link.uid);
}
/** Ficha en la que sale mi top 5: { companion, status: 'ok' | 'open' } o null. */
export async function profileOf(db, uid) {
  const ok = await db.prepare("SELECT key FROM companions_admin WHERE key LIKE 'top5:%' AND json_extract(body, '$.uid') = ?").bind(uid).first();
  if (ok) return { companion: ok.key.slice(5), status: 'ok' };
  const open = await db.prepare("SELECT companion FROM companion_proposals WHERE cid = ? AND kind = 'top5' AND status = 'open' ORDER BY id DESC").bind(`u:${uid}`).first().catch(() => null);
  return open ? { companion: open.companion, status: 'open' } : null;
}
/** ¿Se pide solo que salga en la ficha? null: no se sabe (nuevo, o lo eligió como privado). false: lo ha quitado, o el equipo lo descartó. */
export async function showByDefault(db, uid) {
  const r = await db.prepare("SELECT body FROM companions_admin WHERE key = 'top5-ver:' || ?").bind(uid).first();
  if (!r) return null;
  if (JSON.parse(r.body).show !== true) return false;
  return !await db.prepare("SELECT 1 AS x FROM companion_proposals WHERE cid = ? AND kind = 'top5' AND status = 'rejected' LIMIT 1").bind(`u:${uid}`).first().catch(() => null);
}
export async function hideFromProfile(db, uid) {
  await db.prepare("INSERT INTO companions_admin (key, body, updated) VALUES ('top5-ver:' || ?, '{\"show\":false}', ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated").bind(uid, new Date().toISOString()).run();

  await db.prepare(favoritesOnDelete[1]).bind(uid).run();
  await db.prepare("DELETE FROM companion_proposals WHERE cid = ? AND kind = 'top5' AND status = 'open'").bind(`u:${uid}`).run().catch(() => {});
}
