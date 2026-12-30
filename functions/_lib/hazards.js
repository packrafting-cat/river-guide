/**
 * Avisos de peligro de un tramo. Los enviados con cuenta se publican al momento como «sin confirmar»; los demás, cuando un moderador los
 * mira. Después los confirma, los retira o los da por resueltos. Estados: rev (sin revisar, no se ve) · open (sin confirmar) · ok (confirmado) · gone (ya no está) · rejected (retirado).
 */
export const HAZARD_KINDS = ['tree', 'weir', 'siphon', 'debris', 'access', 'other'];
export const HAZARD_STATUSES = ['open', 'ok', 'gone', 'rejected'];
const PER_DAY = 5;

const clean = (s, max) => String(s ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** Con cuenta sale sin revisar: no puede llevar enlaces, correos ni teléfonos. */
const contact = (s) => /[<>@]|:\/\/|www\.|\b[\w-]+\.(com|cat|es|org|net|info|io)\b/i.test(s) || /(\d[\s.-]?){9}/.test(s);

export async function ensureHazards(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS hazards (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT NOT NULL, kind TEXT NOT NULL, place TEXT NOT NULL, text TEXT, day TEXT NOT NULL, status TEXT NOT NULL, note TEXT, credit TEXT, created TEXT NOT NULL, updated TEXT, ip TEXT, cid TEXT)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS hazards_sid ON hazards(sid, status)').run();
}

/** → { kind, place, text, day } o { error }. Se deja un día de margen por los husos horarios. */
export function normalizeHazard(b, now = Date.now()) {
  const h = { kind: String(b.kind || ''), place: clean(b.place, 160), text: clean(b.text, 400), day: String(b.day || '') };
  if (!HAZARD_KINDS.includes(h.kind)) return { error: 'Elige qué has visto.' };
  if (h.place.length < 4) return { error: 'Di dónde está, para que los demás puedan encontrarlo.' };
  if (h.kind === 'other' && h.text.length < 5) return { error: 'Cuéntanos qué es.' };
  const t = /^\d{4}-\d{2}-\d{2}$/.test(h.day) ? Date.parse(h.day) : NaN;
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== h.day) return { error: 'Pon el día en que lo viste.' };
  if (t > now + 864e5) return { error: 'La fecha no puede ser futura.' };
  if (t < now - 366 * 864e5) return { error: 'Es de hace más de un año. Envíalo como corrección de la ficha.' };
  if (contact(h.place) || contact(h.text)) return { error: 'No pongas enlaces, correos ni teléfonos: el aviso lo puede ver cualquiera.' };
  return h;
}

const SAME = "SELECT id, status FROM hazards WHERE sid = ? AND kind = ? AND place = ? AND day = ? AND status IN ('open', 'ok', 'rev')";
/** Guarda el aviso, «sin confirmar», si no está ya. → su id */
export async function insertHazard(db, sid, h, { ip, cid, credit, at, status = 'open' }) {
  const find = () => db.prepare(SAME).bind(sid, h.kind, h.place, h.day).first();
  const same = await find();
  if (same) {
    if (same.status === 'rev' && status !== 'rev') await db.prepare("UPDATE hazards SET status = ? WHERE id = ? AND status = 'rev'").bind(status, same.id).run();
    return same.id;
  }
  await db.prepare("INSERT INTO hazards (sid, kind, place, text, day, status, credit, created, ip, cid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(sid, h.kind, h.place, h.text, h.day, status, credit ?? '', at, ip, cid ?? '').run();
  return (await find()).id;
}

/** El que envía una visita, con su tope diario. → { ok } o { error, status } */
export async function addHazard(db, sid, h, { ip, cid, credit, at, status = 'open' }) {
  const since = new Date(Date.parse(at) - 864e5).toISOString();
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM hazards WHERE created > ? AND ((ip <> \'\' AND ip = ?) OR cid = ?)').bind(since, ip, cid).first()).n;
  if (n >= PER_DAY) return { error: 'Has enviado muchos avisos hoy. Prueba mañana.', status: 429 };
  const same = await db.prepare(SAME).bind(sid, h.kind, h.place, h.day).first();
  await insertHazard(db, sid, h, { ip, cid, credit, at, status });
  return { ok: true, repeated: !!same, live: !!same && same.status !== 'rev' };
}

/** Lo que se ve en la ficha: nunca quién lo envía. */
export async function publicHazards(db, sid) {
  const { results } = await db.prepare("SELECT kind, place, text, day, status FROM hazards WHERE sid = ? AND status IN ('open', 'ok') ORDER BY day DESC, id DESC LIMIT 30").bind(sid).all();
  return results.map(({ status, ...x }) => ({ ...x, confirmed: status === 'ok' }));
}
const COLS = "id, sid, kind, place, text, day, status, note, credit, created AS date, CASE WHEN cid LIKE 'u:%' THEN 0 ELSE 1 END AS anon";
export const hazardList = async (db, where, ...args) => (await db.prepare(`SELECT ${COLS} FROM hazards WHERE ${where}`).bind(...args).all()).results;
