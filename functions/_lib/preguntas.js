/**
 * Mensajes del equipo a quien ha enviado una propuesta, con respuesta. No es un chat: solo escribe el equipo (zona «propuestas»)
 * y solo responde, una vez, quien la envió. Dos tipos:
 *   - «ask»: preguntas sobre la ruta. items: [{ q, field? }], field: apartado de la ficha al que se puede pasar la respuesta.
 *   - «home»: ¿es tu río de casa? La invitación a salir en «Juega en casa» (_lib/references.js). Necesita cuenta.
 * status: sent (sin responder) → answered → done (revisado o publicado). Retirar una pregunta la borra.
 * cid: de quién es la propuesta, como en las aportaciones (_lib/accounts.js), o «s:<socio>» si espera a que acepte la invitación (_lib/autor.js). Se borran al año (_lib/limpieza.js).
 */
import { kindsOf, record } from './avisos.js';
import { pushTo, saveMessage, schema } from './push.js';
import { cleanContact } from './references.js';

export const LIMITS = { items: 8, q: 400, a: 800 };
/** Apartados a los que se puede pasar una respuesta. */
export const ASK_FIELDS = ['duration', 'highlights', 'wikilocUrl', 'gauge', 'description', 'privateNotes'];
export const HOME_CHOICES = ['yes', 'little', 'no'];

const ready = new WeakSet();
export async function ensureAsks(db) {
  if (ready.has(db)) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS preguntas (id INTEGER PRIMARY KEY AUTOINCREMENT, cid TEXT, ref INTEGER NOT NULL, kind TEXT NOT NULL,
    items TEXT NOT NULL, answer TEXT, status TEXT NOT NULL DEFAULT 'sent', created TEXT NOT NULL, answered TEXT)`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS preguntas_cid ON preguntas(cid)').run();
  // Como mucho una sin responder de cada tipo por propuesta, aunque dos personas pulsen a la vez.
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS preguntas_abierta ON preguntas(ref, kind) WHERE status = 'sent'").run();
  ready.add(db);
}

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
/** → [{ q, field? }] o null */
export function cleanItems(list) {
  if (!Array.isArray(list)) return null;
  const out = list.slice(0, LIMITS.items).map((x) => ({ q: text(x?.q, LIMITS.q), ...(ASK_FIELDS.includes(x?.field) ? { field: x.field } : {}) })).filter((x) => x.q);
  return out.length ? out : null;
}
/** Respuesta a unas preguntas → { answer } o { error }. Se puede dejar alguna en blanco, pero no todas. */
export function cleanAnswers(items, list) {
  const answer = items.map((_, i) => text(Array.isArray(list) ? list[i] : '', LIMITS.a));
  return answer.some(Boolean) ? { answer } : { error: 'Escribe al menos una respuesta.' };
}
/** Respuesta a la invitación → { answer: { choice, contact? } } o { error }. contact '' = a través de Packrafting.cat. */
export function cleanHome(b) {
  if (!HOME_CHOICES.includes(b?.choice)) return { error: 'Elige una respuesta.' };
  if (b.choice !== 'yes') return { answer: { choice: b.choice } };
  if (b.via === true) return { answer: { choice: 'yes', contact: '' } };
  const contact = cleanContact(b.contact);
  return contact ? { answer: { choice: 'yes', contact } } : { error: 'Pon tu usuario de Instagram o la dirección de tu web. No publicamos emails ni teléfonos.' };
}

export const askView = (r) => ({ id: r.id, ref: r.ref, kind: r.kind, items: JSON.parse(r.items), answer: JSON.parse(r.answer || 'null'), status: r.status, ...(r.cid?.startsWith('s:') ? { held: true } : {}), created: r.created, answered: r.answered });

/** Aviso a una persona: siempre queda en su campana y sale por push donde haya activado «aportaciones». Un fallo aquí no deshace nada. */
export async function tellPerson(db, cid, m) {
  try {
    await schema(db);
    const { results } = await db.prepare(`SELECT endpoint, kinds FROM subs WHERE endpoint IN (SELECT endpoint FROM community_notice_subs WHERE cid = ?1) OR 'u:' || uid = ?1 LIMIT 10`).bind(cid).all();
    const mid = await saveMessage(db, m);
    await record(db, [cid], mid, 'aportaciones');
    return await pushTo(db, results.filter((s) => kindsOf(s.kinds).includes('aportaciones')).map((s) => s.endpoint), mid, { targeted: true });
  } catch (e) { console.error('aviso a una persona:', e?.message); return { error: true }; }
}
