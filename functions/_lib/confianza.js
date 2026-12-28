/**
 * Personas de confianza: lo que envían con su cuenta se publica al momento, sin pasar por la bandeja, salvo que las
 * comprobaciones automáticas (public/js/review-checks.js) vean un conflicto. Entonces espera revisión, como lo de todos.
 *
 * La marca es un reconocimiento más («confianza», en ref_honors): solo la pone quien es responsable («accesos») en
 * /admin/reconocimientos/. Da la insignia «De confianza», que se quita con la marca. Ser socio no la da por sí solo.
 * auto_ok apunta qué se publicó así, para poder repasarlo y retirarlo en /admin/revision/. No guarda de quién es.
 */
import { ensureAuth } from './auth.js';
import { conflicts } from '../../public/js/review-checks.js';

const ready = new WeakSet();
export async function ensureAuto(db) {
  if (ready.has(db)) return;
  await ensureAuth(db); // de ahí sale el nombre de cada persona
  await db.prepare('CREATE TABLE IF NOT EXISTS auto_ok (kind TEXT NOT NULL, ref INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY (kind, ref))').run();
  ready.add(db);
}

/** Solo con la sesión abierta: sin cuenta no se sabe quién es. */
export const isTrusted = async (db, cid) => /^u:./.test(cid || '')
  && !!await db.prepare("SELECT 1 AS x FROM ref_honors h JOIN auth_users u ON u.id = h.uid AND u.status = 'active' WHERE h.uid = ? AND h.kind = 'confianza'").bind(cid.slice(2)).first().catch(() => null);

/**
 * Publica una aportación recién guardada si es de alguien de confianza y no hay conflicto. → true si ha quedado publicada.
 * check: { type, x, ctx } para las comprobaciones, o null · publish: la misma función que usa quien modera; false si no ha podido.
 * Si algo falla, la aportación sigue pendiente y se avisa al equipo como siempre.
 */
export async function autoPublish(db, { kind, id, cid, check = null, publish }) {
  try {
    if (!await isTrusted(db, cid)) return false;
    if (check && conflicts(check.type, check.x, check.ctx).length) return false;
    if (await publish() === false) return false;
    await ensureAuto(db);
    await db.prepare('INSERT OR IGNORE INTO auto_ok (kind, ref, at) VALUES (?, ?, ?)').bind(kind, id, new Date().toISOString()).run();
    return true;
  } catch (e) { console.error('confianza:', e?.message); return false; }
}

/** what: lo que se enseña · live: sigue publicado. */
const SHOWN = {
  hazard: { table: 'hazards', what: 't.sid, t.place AS text', live: "status = 'ok'" },
  descent: { table: 'descents', what: 't.sid, t.date AS text', live: "status = 'ok'" },
  correction: { table: 'corrections', what: 't.sid, t.text', live: "status IN ('accepted', 'done')" },
  comment: { table: 'ratings', what: 't.sid, t.text', live: "status = 'ok'" },
  note: { table: 'comments', what: 't.sid, t.text', live: "status = 'ok'" },
  cover: { table: 'cover_proposals', what: 'NULL AS sid, t.label AS text', live: "status = 'ok'" },
  companion: { table: 'companion_proposals', what: 'NULL AS sid, t.label AS text', live: "status = 'done'" },
};
/** Lo publicado sin revisar en los últimos 30 días que sigue en la guía: [{ type, id, sid, text, by, at }]. */
export async function autoList(db, now = Date.now()) {
  await ensureAuto(db);
  const since = new Date(now - 30 * 864e5).toISOString(), out = [];
  for (const [type, s] of Object.entries(SHOWN)) {
    const { results } = await db.prepare(`SELECT t.id, ${s.what}, a.at, (SELECT name FROM auth_users u WHERE 'u:' || u.id = t.cid) AS who FROM auto_ok a JOIN ${s.table} t ON t.id = a.ref WHERE a.kind = ? AND a.at > ? AND t.${s.live} ORDER BY a.at DESC LIMIT 50`)
      .bind(type, since).all();
    out.push(...results.map(({ who, ...x }) => ({ type, ...x, text: String(x.text || '').slice(0, 300), by: who || '' })));
  }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100);
}
