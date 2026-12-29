/**
 * De quién es cada ficha de compañero: el único enlace entre una cuenta y su ficha (D1, tabla account_fichas). Una ficha por cuenta, y al revés.
 *
 *   how: 'auto'  el nombre de la lista de socios lleva a una sola ficha, y nadie más de la lista a esa misma
 *        'top5'  el equipo ya había comprobado la cuenta para enseñar su top 5
 *        'team'  puesto a mano en /admin/socios/. Sin ficha (companion NULL), el equipo ha dicho que no: no se vuelve a poner solo.
 *
 * El nombre que alguien escribe al abrir una cuenta, o al elegirse en una compra, nunca enlaza solo: podría ser el de otra persona.
 * Enlazar no publica la ficha ni cambia lo que se ve de ella.
 */
import { fichasFor } from '../../public/js/nombres-ficha.js';

const ready = new WeakSet();
export async function ensureLinks(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS account_fichas (uid TEXT PRIMARY KEY, companion TEXT UNIQUE, how TEXT NOT NULL, created TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)'),
  ]);
  ready.add(db);
}
export const linksOnDelete = ['DELETE FROM account_fichas WHERE uid = ?'];

const stored = async (db, k) => { const r = await db.prepare('SELECT body FROM companions_admin WHERE key = ?').bind(k).first(); return r?.body ? JSON.parse(r.body) : {}; };
/** Fichas que valen, con lo decidido en el panel: { list: [{ id, name, variants, public }], into(id) }. into sigue las fusiones. */
export async function roster(db) {
  const [data, dec] = await Promise.all([stored(db, 'data'), stored(db, 'decisions')]), all = new Map();
  for (const c of data.companions || []) all.set(c.id, c);
  for (const [id, d] of Object.entries(dec.comp || {})) all.set(id, { ...(all.get(id) || { id }), ...d, synced: all.get(id)?.publish === true });
  const into = (id) => { for (let n = 0; n < 9 && all.get(id)?.mergeInto; n++) id = all.get(id).mergeInto; return id; };
  const list = [...all.values()].filter((c) => c.id && c.name && !c.mergeInto && !c.deleted)
    .map((c) => ({ id: c.id, name: c.name, variants: c.variants || [], public: c.publish === true && c.synced !== false })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return { list, into };
}

/** Pone los enlaces que no dejan dudas. Se puede repetir: no toca lo que ya está ni lo que ha decidido el equipo. */
export async function autoLink(db, r = null) {
  await ensureLinks(db);
  const { list, into } = r || await roster(db);
  if (!list.length) return;
  const t = new Date().toISOString(), known = new Map(list.map((c) => [c.id, c])), rows = async (q) => (await db.prepare(q).all().catch(() => ({ results: [] }))).results;
  // Una ficha fusionada con otra: el enlace pasa a la que queda, si no es ya de nadie.
  for (const x of await rows('SELECT uid, companion FROM account_fichas WHERE companion IS NOT NULL')) {
    const to = into(x.companion);
    if (to !== x.companion && known.has(to)) await db.prepare('UPDATE OR IGNORE account_fichas SET companion = ? WHERE uid = ?').bind(to, x.uid).run();
  }
  const add = (uid, companion, how) => db.prepare("INSERT OR IGNORE INTO account_fichas (uid, companion, how, created) SELECT id, ?2, ?3, ?4 FROM auth_users WHERE id = ?1 AND status = 'active'").bind(uid, companion, how, t);
  const run = [];
  for (const x of await rows("SELECT key, json_extract(body, '$.uid') AS uid FROM companions_admin WHERE key LIKE 'top5:%'")) if (x.uid && known.has(into(x.key.slice(5)))) run.push(add(x.uid, into(x.key.slice(5)), 'top5'));
  // Cuentan también quienes no han aceptado: si dos personas de la lista llevan a la misma ficha, decide el equipo.
  const people = (await rows('SELECT uid, name, accepted FROM socios')).map((p) => ({ ...p, hits: fichasFor(p.name, list).map((c) => c.id) }));
  const times = new Map(), mine = new Map();
  for (const p of people) for (const id of p.hits) times.set(id, (times.get(id) || 0) + 1);
  for (const p of people) if (p.accepted && p.uid) mine.set(p.uid, [...(mine.get(p.uid) || []), ...p.hits]);
  for (const [uid, hits] of mine) if (hits.length === 1 && times.get(hits[0]) === 1) run.push(add(uid, hits[0], 'auto'));
  if (run.length) await db.batch(run);
}

/** Ficha de una cuenta, o null. */
export const fichaOf = async (db, uid) => (uid && (await db.prepare('SELECT companion FROM account_fichas WHERE uid = ?').bind(uid).first().catch(() => null))?.companion) || null;
/** Cuenta de una ficha, o null. */
export const ownerOf = async (db, id) => (await db.prepare("SELECT f.uid FROM account_fichas f JOIN auth_users u ON u.id = f.uid AND u.status = 'active' WHERE f.companion = ?").bind(id).first().catch(() => null))?.uid || null;
/** Ficha de una cuenta solo si se puede ver en /companeros/: publicada, y no retirada ni fusionada en el panel. */
export const publicFichaOf = async (db, uid) => (await db.prepare(`SELECT f.companion FROM account_fichas f WHERE f.uid = ? AND f.companion IS NOT NULL
    AND EXISTS (SELECT 1 FROM companions_admin d, json_each(d.body, '$.companions') c WHERE d.key = 'data' AND json_extract(c.value, '$.id') = f.companion AND json_extract(c.value, '$.publish') = 1)
    AND NOT EXISTS (SELECT 1 FROM companions_admin x, json_each(x.body, '$.comp') k WHERE x.key = 'decisions' AND k.key = f.companion
      AND (json_extract(k.value, '$.publish') = 0 OR json_extract(k.value, '$.deleted') = 1 OR json_extract(k.value, '$.mergeInto') IS NOT NULL))`).bind(uid).first().catch(() => null))?.companion || null;

/** Lo mismo para varias cuentas, en tres consultas → Map(cuenta → ficha). */
export async function publicFichasOf(db, uids) {
  const l = [...new Set(uids)].slice(0, 90);
  if (!l.length) return new Map();
  await ensureLinks(db);
  const [rows, { list }] = await Promise.all([db.prepare(`SELECT uid, companion FROM account_fichas WHERE companion IS NOT NULL AND uid IN (${l.map(() => '?').join(', ')})`).bind(...l).all(), roster(db)]);
  const pub = new Set(list.filter((c) => c.public).map((c) => c.id));
  return new Map(rows.results.filter((x) => pub.has(x.companion)).map((x) => [x.uid, x.companion]));
}

/** Lo cambia el equipo. companion null: sin ficha, y no se vuelve a poner solo. → { ok } o { error, status } */
export async function setFicha(db, uid, companion) {
  await ensureLinks(db);
  if (!await db.prepare("SELECT 1 AS x FROM auth_users WHERE id = ? AND status = 'active'").bind(uid).first()) return { error: 'Esa cuenta ya no existe.', status: 404 };
  if (companion !== null) {
    if (!(await roster(db)).list.some((c) => c.id === companion)) return { error: 'Esa ficha ya no existe. Recarga la página.', status: 404 };
    const other = await db.prepare('SELECT f.uid, u.name, u.status FROM account_fichas f LEFT JOIN auth_users u ON u.id = f.uid WHERE f.companion = ? AND f.uid <> ?').bind(companion, uid).first();
    if (other?.status === 'active') return { error: `Esa ficha ya es de la cuenta «${other.name}». Quítasela antes.`, status: 409 };
    if (other) await db.prepare('DELETE FROM account_fichas WHERE uid = ?').bind(other.uid).run();
  }
  const r = await db.batch([
    db.prepare("INSERT OR IGNORE INTO account_fichas (uid, companion, how, created) VALUES (?, NULL, 'team', ?)").bind(uid, new Date().toISOString()),
    db.prepare("UPDATE OR IGNORE account_fichas SET companion = ?, how = 'team' WHERE uid = ?").bind(companion, uid),
    // El top 5 deja de salir en la ficha que tenía, y en la nueva el de otra cuenta.
    db.prepare("DELETE FROM companions_admin WHERE key LIKE 'top5:%' AND json_extract(body, '$.uid') = ? AND key <> 'top5:' || ?").bind(uid, companion ?? ''),
    ...(companion ? [db.prepare("DELETE FROM companions_admin WHERE key = 'top5:' || ? AND json_extract(body, '$.uid') <> ?").bind(companion, uid)] : []),
  ]);
  return r?.[1] && !r[1].meta.changes ? { error: 'Otra cuenta se ha quedado esa ficha. Recarga la página.', status: 409 } : { ok: true };
}

/** Para /admin/socios/: { of(uid), hits(name), fichas, others }. others: cuentas que no son de la lista. */
export async function linksView(db) {
  const r = await roster(db);
  await autoLink(db, r);
  const [links, others] = await Promise.all([
    db.prepare('SELECT f.uid, f.companion, f.how, u.name FROM account_fichas f LEFT JOIN auth_users u ON u.id = f.uid').all(),
    db.prepare("SELECT id, name FROM auth_users WHERE status = 'active' AND id NOT IN (SELECT uid FROM socios WHERE uid IS NOT NULL) ORDER BY name COLLATE NOCASE").all(),
  ]);
  const by = new Map(r.list.map((c) => [c.id, c])), own = new Map(links.results.map((x) => [x.uid, x])), taken = new Map(links.results.filter((x) => x.companion).map((x) => [x.companion, x.name || '']));
  const brief = (c) => ({ id: c.id, name: c.name, public: c.public });
  const of = (uid) => { const x = own.get(uid); return !x ? null : x.companion ? { ...(by.has(x.companion) ? brief(by.get(x.companion)) : { id: x.companion, name: x.companion, gone: true }), how: x.how } : { off: true }; };
  const hits = (name) => fichasFor(name, r.list).filter((c) => !taken.has(c.id)).slice(0, 4).map(brief);
  return { of, hits, fichas: r.list.map((c) => ({ ...brief(c), ...(taken.has(c.id) ? { of: taken.get(c.id) } : {}) })), others: others.results.map((u) => ({ id: u.id, name: u.name, ficha: of(u.id), maybe: own.has(u.id) ? [] : hits(u.name) })) };
}
