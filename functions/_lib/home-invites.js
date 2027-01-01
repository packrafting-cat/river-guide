/**
 * Invitar por email a salir en «Juega en casa» a alguien que conocemos, aunque no tenga cuenta. El enlace es personal: con él dice que sí
 * o que no, elige cómo le preguntan y, más adelante, puede quitarse. Sin su sí no sale.
 *
 * home_invites.hash: huella del código del enlace. sids: tramos del río en los que saldría. choice: null (sin responder) · 'yes' · 'no'.
 * La dirección sale de su cuenta o de la lista de socios (cifrada) y no se guarda aquí ni se devuelve a quien invita.
 */
import { random, sha, now } from './auth.js';
import { people } from './autor.js';
import { indexes, open } from './emails.js';
import { compose, sendMail } from './mail.js';
import { notifyAdmins } from './push.js';
import { openContact, publicContact } from './contactos.js';
import { cleanHome } from './preguntas.js';

const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const no = (error, status = 400) => ({ error, status });

/** La persona y su dirección, solo si el nombre lleva a una sola. */
async function recipient(db, env, name, share) {
  const hits = (await people(db)).filter((p) => p.state !== 'none' && [p.name, ...(p.also || [])].some((n) => norm(n) === norm(name)));
  if (hits.length !== 1) return no(hits.length ? 'Ese nombre lleva a más de una persona.' : 'No hay ninguna cuenta ni socio con ese nombre.', 404);
  const [kind, id] = [hits[0].key[0], hits[0].key.slice(2)], uid = kind === 'u' ? id : null;
  const r = uid ? await db.prepare('SELECT enc FROM auth_emails WHERE user_id = ?').bind(uid).first().catch(() => null) : await db.prepare('SELECT enc FROM socios WHERE id = ?').bind(id).first();
  if (!r?.enc && !share) return no('No tenemos su email.', 409);
  const lang = (await db.prepare(`SELECT lang FROM socios WHERE ${uid ? 'uid' : 'id'} = ?`).bind(id).first().catch(() => null))?.lang || 'es';
  return { uid, socio: uid ? null : id, lang, to: share ? '' : await open(env, r.enc, id) };
}

/** live: ya sale, a la espera de su sí. share: no envía nada y devuelve el email ya escrito, con su enlace, para mandarlo desde otro correo. → { ok } o { error, status } */
export async function inviteHome(db, env, { name, river, sids, live, share, origin }) {
  const p = await recipient(db, env, name, share);
  if (p.error) return p;
  if (await db.prepare("SELECT 1 AS x FROM home_invites WHERE name = ? AND river = ? AND (choice IS NULL OR choice = 'yes')").bind(name, river).first()) return no('Ya se le ha invitado a ese río.', 409);
  const code = random(), hash = await sha(code), t = now();
  await db.prepare('INSERT INTO home_invites (hash, uid, socio, name, river, sids, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(hash, p.uid, p.socio, name, river, JSON.stringify(sids), new Date(t * 1000).toISOString()).run();
  const url = `${origin}/juega-en-casa/#i=${code}`, data = { name: name.split(' ')[0], route: river, live: !!live };
  if (share) { const m = compose('home', p.lang, url, data); return { ok: true, lang: p.lang, url, subject: m.Subject, text: m.TextPart }; }
  const r = await sendMail(db, env, { kind: 'home', to: p.to, who: (await indexes(env, p.to))[0], lang: p.lang, url, data, t });
  if (r === 'sent') return { ok: true, lang: p.lang };
  await db.prepare('DELETE FROM home_invites WHERE hash = ?').bind(hash).run();
  return no(r === 'failed' ? 'No se ha podido enviar. Prueba dentro de un rato.' : 'Hoy no se le pueden enviar más emails.', r === 'failed' ? 502 : 429);
}
export const listInvites = async (db) => (await db.prepare('SELECT name, river, created, choice, contact, answered FROM home_invites ORDER BY created DESC LIMIT 100').all()).results.map((r) => ({ ...r, ...publicContact(r.contact) }));

/** Lo que ve quien abre su enlace, o null. */
export async function readInvite(db, env, code) {
  if (!/^[\w-]{20,80}$/.test(code || '')) return null;
  const r = await db.prepare('SELECT * FROM home_invites WHERE hash = ?').bind(await sha(code)).first();
  return r && { hash: r.hash, view: { name: r.name, river: r.river, sids: JSON.parse(r.sids), choice: r.choice, how: await openContact(env, r.contact) } };
}
/** Las que ha aceptado una cuenta, también si la creó después de responder. */
const OF = "FROM home_invites h WHERE (h.uid = ?1 OR h.socio IN (SELECT id FROM socios WHERE uid = ?1 AND accepted IS NOT NULL))";
export const invitesOf = async (db, env, uid) => Promise.all((await db.prepare(`SELECT h.hash, h.river, h.sids, h.contact ${OF} AND h.choice = 'yes' ORDER BY h.river`).bind(uid).all().catch(() => ({ results: [] }))).results
  .map(async (r) => ({ id: r.hash, river: r.river, sids: JSON.parse(r.sids), how: await openContact(env, r.contact) })));
export async function ownInvite(db, uid, hash) {
  const r = await db.prepare(`SELECT h.hash, h.name, h.river, h.choice ${OF} AND h.hash = ?2`).bind(uid, hash).first().catch(() => null);
  return r && { hash: r.hash, view: r };
}
/** Responde o cambia lo respondido, y avisa al equipo. → { ok } o { error } */
export async function answerInvite(db, env, inv, body, at) {
  if (!['yes', 'no'].includes(body?.choice)) return no('Elige una respuesta.');
  const { answer, error } = await cleanHome(env, body);
  if (error) return no(error);
  await db.prepare('UPDATE home_invites SET choice = ?, contact = ?, answered = ? WHERE hash = ?').bind(answer.choice, answer.contact || '', at, inv.hash).run();
  const { name, river } = inv.view, yes = answer.choice === 'yes';
  if (answer.choice !== inv.view.choice) await notifyAdmins(db, { title: yes ? `🏡 ${name} dice que sí` : `${name} prefiere no salir`, body: `«Juega en casa» en el río ${river}. ${yes ? 'Ya sale en sus tramos.' : 'No sale. Si está puesto en la hoja, quítale el permiso.'}`, url: '/admin/' }).catch(() => {});
  return { ok: true };
}
