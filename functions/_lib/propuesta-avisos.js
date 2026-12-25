/**
 * Cómo se entera de la revisión quien envió una propuesta: en la campana, por push y, si lo pidió al enviarla, por email.
 *
 * proposals.mail: { to: 'form' | 'account', lang, sent? }. «form»: la dirección que escribió en el formulario; «account»: la de su
 * cuenta, que se guarda cifrada y solo se abre al enviar. Sin esa columna no se escribe a nadie: antes del 25/12/2026 se decía que el
 * email era solo para dudas. Se manda un email por propuesta, al aprobarla (o al darla por añadida, si no se había aprobado antes).
 */
import { EMAIL_TABLES, indexes, normalizeEmail, open as openEmail } from './emails.js';
import { MAIL_TABLES, mailLang, mailReady, sendMail } from './mail.js';
import { deviceId, kindsOf, record } from './avisos.js';
import { notifyAdmins, pushTo, saveMessage, schema } from './push.js';

const MESSAGES = {
  approved: ['🎉 ¡Hemos aprobado tu propuesta!', 'Gracias por mejorar la guía. Tenemos algo para ti.'],
  imported: ['🛶 ¡Lo que enviaste ya forma parte de la guía!', 'Gracias. Mira lo que has conseguido.'],
  rejected: ['Tu propuesta ha sido revisada', 'Consulta el resultado en Tus propuestas.'],
};
const parse = (s) => { try { return JSON.parse(s || 'null'); } catch { return null; } };
const uidOf = (cid) => (cid?.startsWith('u:') ? cid.slice(2) : null);

/** Lo que manda el navegador al enviar → lo que se guarda, o null. */
export function cleanMail(v, email, cid) {
  if (v?.to === 'form' ? !normalizeEmail(email) : !(v?.to === 'account' && uidOf(cid))) return null;
  return JSON.stringify({ to: v.to, lang: mailLang(v.lang) });
}

/** Dispositivos con avisos de «aportaciones»: los que activó en esta propuesta y los de su cuenta o su navegador. */
async function devices(db, p) {
  await schema(db);
  const { results } = await db.prepare(`SELECT endpoint, kinds FROM subs WHERE endpoint IN (SELECT endpoint FROM proposal_subs WHERE proposal_id = ?1)
    OR (?2 IS NOT NULL AND (endpoint IN (SELECT endpoint FROM community_notice_subs WHERE cid = ?2) OR 'u:' || uid = ?2)) LIMIT 10`).bind(p.id, p.cid || null).all();
  return { all: results.map((r) => r.endpoint), on: results.filter((r) => kindsOf(r.kinds).includes('aportaciones')).map((r) => r.endpoint) };
}

async function address(db, env, p) {
  const mail = parse(p.mail);
  if (!mail || !mailReady(env)) return null;
  if (mail.to === 'form') { const to = normalizeEmail(p.email); return to ? { to, mail } : null; }
  const uid = uidOf(p.cid);
  if (!uid) return null;
  for (const q of EMAIL_TABLES) await db.prepare(q).run();
  const r = await db.prepare('SELECT enc FROM auth_emails WHERE user_id = ?').bind(uid).first();
  const to = r && await openEmail(env, r.enc, uid).catch(() => null);
  return to ? { to, mail } : null;
}

/** Para el equipo, antes de aprobar: { bell, push, mail: 'yes' | 'sent' | 'no' }. */
export async function reach(db, env, p) {
  const d = await devices(db, p), a = await address(db, env, p);
  return { bell: !!p.cid || d.all.length > 0, push: d.on.length, mail: a ? (a.mail.sent ? 'sent' : 'yes') : 'no' };
}

async function mailAuthor(db, env, p, origin) {
  const a = await address(db, env, p);
  if (!a || a.mail.sent) return a ? 'sent-before' : 'no';
  for (const q of MAIL_TABLES) await db.prepare(q).run();
  const f = parse(p.fields) || {}, [who] = await indexes(env, a.to);
  const r = await sendMail(db, env, {
    kind: 'approved', to: a.to, who, lang: a.mail.lang, url: `${origin}${p.cid?.startsWith('u:') ? '/mi/#gracias' : '/proponer/'}`, t: Math.floor(Date.now() / 1000), notify: (m) => notifyAdmins(db, m),
    data: { name: p.name || '', route: p.route || [f.river, f.section].filter(Boolean).join(' · '), edit: p.kind === 'edit' },
  });
  if (r === 'sent') await db.prepare('UPDATE proposals SET mail = ? WHERE id = ?').bind(JSON.stringify({ ...a.mail, sent: new Date().toISOString() }), p.id).run();
  return r;
}

/** Tras cambiar el estado. Nunca hace fallar la revisión. → { sent, gone, failed, mail } o { error, mail } */
export async function tellAuthor(db, env, p, status, origin) {
  const m = MESSAGES[status];
  if (!m) return null;
  let out;
  try {
    const d = await devices(db, p);
    if (d.all.length || p.cid) {
      const mid = await saveMessage(db, { title: m[0], body: m[1], url: p.cid && status !== 'rejected' ? '/mi/#gracias' : '/proponer/' });
      await record(db, p.cid ? [p.cid] : d.all.map(deviceId), mid, 'aportaciones');
      out = { ...await pushTo(db, d.on, mid, { targeted: true }), bell: true };
    } else out = { sent: 0, gone: 0, failed: 0, bell: false };
  } catch (e) { console.error('aviso al autor:', e?.message); out = { error: true }; }
  if (status !== 'rejected') out.mail = await mailAuthor(db, env, p, origin).catch((e) => { console.error('email al autor:', e?.name); return 'failed'; });
  return out;
}
