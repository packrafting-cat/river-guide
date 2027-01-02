/**
 * Quedadas (_lib/quedadas.js).
 *
 *   GET    /api/quedadas                 → { me, list, recent, wants, pending } pending: en revisión, las mías o, para el equipo, todas. sin cuenta, solo río, día y nivel de lo que viene
 *   GET    /api/quedadas/proximas        → { list } lo mínimo para el mapa y las fichas (sin cuenta, un minuto en el navegador)
 *   POST   /api/quedadas                 { sid, day, who, time?, place?, map?, note?, level?, gear?, cars?, lending? } (con cuenta) → { id, pending } de un socio o del equipo sale al momento; de los demás, al aprobarla
 *   POST   /api/quedadas/<id>/revision   { ok, note? } (zona «comunidad») publica o descarta una propuesta; note, el motivo, la ve quien la propuso
 *   PUT    /api/quedadas/<id>            lo mismo sin sid (quien convoca)
 *   POST   /api/quedadas/<id>/estado     { status: 'open' | 'sure' | 'cancelled' } (quien convoca; el equipo puede cancelar)
 *   POST   /api/quedadas/<id>/ir         { answer: 'yes' | 'maybe', ready?, car?, seats?, ride?, lend?, need? }
 *   DELETE /api/quedadas/<id>/ir         ya no voy
 *   POST   /api/quedadas/<id>/fuera      { who } (quien convoca): esta persona no puede venir
 *   GET    /api/quedadas/<id>/gente?q=   (quien convoca o el equipo) a quién se puede añadir → { list: [{ k, name, ficha }] }
 *   POST   /api/quedadas/<id>/gente      { k, name } (quien convoca o el equipo) añade a esa persona: le llega a la campana, por push y por email
 *   POST   /api/quedadas/<id>/asistencia { who: [] } (quien convoca, desde el día de la quedada)
 *   POST   /api/quedadas/ganas           { start, end, zone, note? } (socios)
 *   DELETE /api/quedadas/ganas/<id>
 *   PUT    /api/quedadas/grupo           { url } (zona «comunidad») invitación al grupo de WhatsApp; '' la quita. Sale en «me.group», solo con cuenta
 *   POST   /api/quedadas/bloqueos        { meet, who } o { want }: bloquea a esa persona. En los dos sentidos: no se ve lo que convoca o dice la otra
 *   DELETE /api/quedadas/bloqueos/<n>
 *
 * A cada persona se la nombra por «k», un número de esa quedada: el id de su cuenta no sale de aquí.
 */
import { sectionFile } from '../../_lib/section-file.js';
import { canRole, whoami } from '../../_lib/auth.js';
import { signupOpen } from '../../_lib/accounts.js';
import { isMember } from '../../_lib/references.js';
import { EDIT, addPerson, addWant, answer, attendance, blockPerson, blocksOf, createMeet, editMeet, ensureMeets, findPeople, groupLink, meetById, pendingMeets, peopleOf, recentOf, setGroupLink, upcoming, wantsOf } from '../../_lib/quedadas.js';
import { tellAdded, tellCame, tellChange, tellLead, tellMatch, tellNew, tellOut, tellReviewed, tellTeam } from '../../_lib/quedadas-avisos.js';
import { RULES, plusDays, readAnswer, readMeet, readWant, todayIn } from '../../../public/js/quedadas-modelo.js';

const json = (data, status = 200, cache = 'no-store') => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });
const fail = (error, status = 400) => json({ error }, status);
const LIVE = ['open', 'sure'];

const outside = (m) => ({ id: m.id, sid: m.sid, river: m.river, section: m.section, region: m.region, kind: m.kind, grade: m.grade, day: m.day, level: m.level, status: m.status });
/** Con cuenta. El punto de encuentro, solo para quien convoca o se ha apuntado; al resto se le dice si ya lo hay. A quien se ha dejado fuera se le sigue enseñando, pero sin los nombres. */
function inside(m, people, who, mod) {
  const mine = m.uid === who.id, me = people.find((p) => p.uid === who.id), go = people.filter((p) => !p.out), joined = mine || !!(me && !me.out) || (mod && m.status === 'pending'); // quien revisa lo ve todo
  return { ...outside(m), time: m.time, place: joined ? m.place : '', map: joined ? m.map : '', hidden: !joined && !!(m.place || m.map), note: m.note, who: m.who, gear: m.gear, cars: m.cars, lending: m.lending, confirmed: !!m.confirmed,
    lead: go.find((p) => p.uid === m.uid)?.name || '', mine, mod: mod && !mine, out: !!me?.out,
    me: me && !me.out ? { answer: me.answer, car: me.car, seats: me.seats, ride: me.ride, lend: me.lend, need: me.need, came: me.came } : null,
    people: me?.out ? [] : go.map((p) => ({ k: p.k, name: p.name, answer: p.answer, lead: p.uid === m.uid, me: p.uid === who.id, car: p.car, seats: p.seats, ride: p.ride, lend: p.lend, need: p.need, came: p.came })) };
}

export async function onRequest({ request, env, params, waitUntil }) {
  const db = env.DB, [a = '', b] = params.path || [], method = request.method, now = new Date().toISOString(), today = todayIn();
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  const later = (p) => (waitUntil ? waitUntil(p) : p); // los avisos no hacen esperar a quien convoca
  try {
    await ensureMeets(db);
    if (a === 'proximas' && method === 'GET') return json({ list: (await upcoming(db, today)).filter((m) => LIVE.includes(m.status)).slice(0, 30).map(outside) }, 200, 'public, max-age=60');
    const who = await whoami(request, env);
    if (!who && !signupOpen(request, env)) return fail('no encontrado', 404);
    const member = !!who?.id && await isMember(db, who.id), mod = !!who && canRole(who.role, 'comunidad'), direct = member || mod;

    if (!a && method === 'GET') {
      const next = await upcoming(db, today);
      if (!who?.id) return json({ me: null, list: next.map(outside), recent: [], wants: [], pending: [] });
      const { away, mine: blocked } = await blocksOf(db, who.id), seen = (l) => l.filter((x) => !away.has(x.uid)), list = seen(next);
      const recent = seen(await recentOf(db, who.id, today)), pending = await pendingMeets(db, mod ? null : who.id, today), people = await peopleOf(db, [...list, ...recent, ...pending].map((m) => m.id)), show = (m) => inside(m, m.uid === who.id ? people[m.id] : seen(people[m.id]), who, mod);
      const wants = member ? seen(await wantsOf(db, today)).map((w) => ({ id: w.id, name: w.name, start: w.start, end: w.end, zone: w.zone, note: w.note, mine: w.uid === who.id })) : [];
      return json({ me: { member, direct, group: await groupLink(db) }, list: list.map(show), recent: recent.map(show), wants, blocked, pending: pending.map((m) => inside(m, people[m.id], who, mod)) });
    }
    if (!who?.id) return fail('Entra en tu cuenta.', 401);
    const body = ['POST', 'PUT'].includes(method) ? await request.json().catch(() => null) || {} : {};

    if (a === 'grupo' && !b && method === 'PUT') {
      if (!mod) return fail('Solo lo cambia el equipo.', 403);
      const url = await setGroupLink(db, body.url);
      return url === null ? fail('Tiene que ser una invitación de WhatsApp: https://chat.whatsapp.com/…') : json({ ok: true, url });
    }
    if (a === 'bloqueos') {
      if (method === 'DELETE' && /^\d{1,9}$/.test(b || '')) { await db.prepare('DELETE FROM meet_blocks WHERE id = ? AND uid = ?').bind(Number(b), who.id).run(); return json({ ok: true }); }
      if (method !== 'POST' || b) return fail('no encontrado', 404);
      const row = body.want ? (member ? await db.prepare('SELECT uid FROM meet_wants WHERE id = ?').bind(Number(body.want) || 0).first() : null)
        : ((await peopleOf(db, [Number(body.meet) || 0]))[Number(body.meet) || 0]).find((p) => p.k === Number(body.who));
      if (!row?.uid || row.uid === who.id) return fail('No se ha podido completar. Recarga la página.', 409);
      await blockPerson(db, who.id, row.uid, now, today);
      return json({ ok: true });
    }
    if (a === 'ganas') {
      if (method === 'DELETE' && /^\d{1,9}$/.test(b || '')) { await db.prepare('DELETE FROM meet_wants WHERE id = ? AND uid = ?').bind(Number(b), who.id).run(); return json({ ok: true }); }
      if (method !== 'POST' || b) return fail('no encontrado', 404);
      if (!member) return fail('«Tengo ganas de remar» es solo para socios.', 403);
      const { w, error } = readWant(body, today);
      if (error) return fail(error);
      const r = await addWant(db, who.id, w, now, today);
      if (r.error) return fail(r.error, r.status);
      if (r.match.length) await later(tellMatch(db, r.match, w));
      return json({ id: r.id, match: r.match.length }, 201);
    }
    if (!a && method === 'POST') {
      const { m, error } = readMeet(body, today);
      if (error) return fail(error);
      const sid = String(body.sid || ''), s = await sectionFile(env, request, sid);
      if (!s?.river) return fail('Elige un tramo de la lista.');
      const meet = { ...m, ...(direct ? {} : { who: 'todos' }), sid, river: String(s.river).slice(0, 80), section: String(s.section || '').slice(0, 160), region: String(s.region || '').slice(0, 80), kind: String(s.kind || 'river').slice(0, 20), grade: String(s.grade || '').slice(0, 20) };
      const made = await createMeet(db, who.id, meet, now, today, direct ? 'open' : 'pending');
      if (made.error) return fail(made.error, made.status);
      const full = { ...meet, id: made.id, uid: who.id };
      await later(direct ? tellNew(db, full, who.name || 'un socio', today) : tellTeam(db, full, who.name || 'alguien con cuenta'));
      return json({ id: made.id, pending: !direct }, 201);
    }

    const m = /^\d{1,9}$/.test(a) ? await meetById(db, Number(a)) : null;
    if (!m) return fail('Esta quedada ya no existe.', 404);
    if (b === 'ir' && method === 'POST' && m.uid !== who.id && (await blocksOf(db, who.id)).away.has(m.uid)) return fail('Esta quedada ya no existe.', 404);
    const mine = m.uid === who.id, live = LIVE.includes(m.status) && m.day >= today, waiting = m.status === 'pending' && m.day >= today;
    if (!mine && !mod && ['pending', 'rejected'].includes(m.status)) return fail('Esta quedada ya no existe.', 404);
    if (b === 'revision' && method === 'POST') {
      if (!mod) return fail('Solo la revisa el equipo.', 403);
      if (typeof body.ok !== 'boolean') return fail('Datos no válidos.');
      if (!waiting) return fail('Esta quedada ya no está por revisar.', 409);
      const r = await db.prepare("UPDATE meets SET status = ?, updated = ? WHERE id = ? AND status = 'pending'").bind(body.ok ? 'open' : 'rejected', now, m.id).run();
      if (!r.meta.changes) return fail('La acaba de revisar otra persona. Recarga la página.', 409);
      const name = (await peopleOf(db, [m.id]))[m.id].find((p) => p.uid === m.uid)?.name || 'alguien con cuenta';
      await later((async () => { if (body.ok) await tellNew(db, m, name, today); await tellReviewed(db, m, body.ok, String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, 200)); })());
      return json({ ok: true });
    }
    if (!b && method === 'PUT') {
      if (!mine) return fail('Solo la cambia quien la convoca.', 403);
      if (!live && !waiting) return fail('Esta quedada ya no se puede cambiar.', 409);
      const { m: next, error } = readMeet(body, today);
      if (error) return fail(error);
      if (!direct) next.who = 'todos';
      await editMeet(db, m.id, next, now);
      if (waiting) return json({ ok: true });
      // Ya publicada: sigue a la vista, y el equipo se entera de lo que cambia quien no es socio.
      if (!direct && EDIT.some((k) => next[k] !== m[k])) await later(tellTeam(db, { ...m, ...next }, who.name || 'alguien con cuenta', 'changed'));
      if (['day', 'time', 'place', 'map'].some((k) => next[k] !== m[k])) await later(tellChange(db, { ...m, ...Object.fromEntries(EDIT.map((k) => [k, next[k]])) }, 'moved', who.id));
      return json({ ok: true });
    }
    if (b === 'estado' && method === 'POST') {
      if (!mine && !(mod && body.status === 'cancelled')) return fail('Solo la cambia quien la convoca.', 403);
      if (!['open', 'sure', 'cancelled'].includes(body.status)) return fail('Estado no válido.');
      if (mine && waiting && body.status === 'cancelled') { await db.prepare("UPDATE meets SET status = 'rejected', updated = ? WHERE id = ? AND status = 'pending'").bind(now, m.id).run(); return json({ ok: true }); } // la retira
      if (!live) return fail('Esta quedada ya no se puede cambiar.', 409);
      if (body.status === m.status) return json({ ok: true });
      const r = await db.prepare('UPDATE meets SET status = ?, updated = ? WHERE id = ? AND status = ?').bind(body.status, now, m.id, m.status).run();
      if (r.meta.changes) await later(tellChange(db, m, body.status, who.id));
      return json({ ok: true });
    }
    if (b === 'ir') {
      if (!live) return fail('Esta quedada ya no admite cambios.', 409);
      if (method === 'DELETE') {
        if (mine) return fail('La convocas tú: si no puedes ir, cancélala.', 409);
        const r = await db.prepare('DELETE FROM meet_people WHERE meet = ? AND uid = ? AND out = 0').bind(m.id, who.id).run();
        if (r.meta.changes) await later(tellLead(db, m, who.name || 'Alguien', 'off'));
        return json({ ok: true });
      }
      if (method !== 'POST') return fail('no encontrado', 404);
      if (m.who === 'socios' && !member && !mine && !(await peopleOf(db, [m.id]))[m.id].some((p) => p.uid === who.id && !p.out)) return fail('Esta quedada es solo para socios.', 403);
      const { a: ans, error } = readAnswer(mine ? { ...body, answer: 'yes', ready: true } : body, m);
      if (error) return fail(error);
      const r = await answer(db, m, who.id, ans, now);
      if (r.error) return fail(r.error, r.status);
      if (r.fresh && !mine) await later(tellLead(db, m, who.name || 'Alguien', ans.answer));
      return json({ ok: true });
    }
    if (b === 'gente') {
      if (!mine && !mod) return fail('Solo puede hacerlo quien la convoca.', 403);
      if (!live) return fail('Esta quedada ya no admite cambios.', 409);
      if (method === 'GET') return json({ list: await findPeople(db, m, new URL(request.url).searchParams.get('q'), who.id, mod) });
      if (method !== 'POST') return fail('no encontrado', 404);
      const p = await addPerson(db, m, { k: Number(body.k), name: body.name }, who.id, mod, now);
      if (p.error) return fail(p.error, p.status);
      await later(tellAdded(db, env, m, p, who, new URL(request.url).origin));
      return json({ ok: true }, 201);
    }
    if (!mine) return fail('Solo puede hacerlo quien la convoca.', 403);
    if (method !== 'POST') return fail('no encontrado', 404);
    const people = (await peopleOf(db, [m.id]))[m.id];
    if (b === 'fuera') {
      const p = people.find((x) => x.k === body.who);
      if (!live || !p || p.out || p.uid === m.uid) return fail('No se ha podido completar. Recarga la página.', 409);
      await db.prepare('UPDATE meet_people SET out = 1 WHERE meet = ? AND uid = ?').bind(m.id, p.uid).run();
      await later(tellOut(db, m, p.uid));
      return json({ ok: true });
    }
    if (b === 'asistencia') {
      if (m.status === 'cancelled') return fail('Esta quedada se canceló.', 409);
      if (!['open', 'sure', 'done'].includes(m.status)) return fail('Esta quedada no se ha publicado.', 409);
      if (m.day > today) return fail('Podrás confirmarlo el día de la quedada.', 409);
      if (m.day < plusDays(today, -RULES.confirmDays)) return fail('Ha pasado más de un mes: ya no se puede cambiar.', 409);
      const came = people.filter((p) => !p.out && Array.isArray(body.who) && body.who.includes(p.k)).map((p) => p.uid);
      await attendance(db, m, came, now);
      if (!m.confirmed) await later(tellCame(db, m, came));
      return json({ ok: true, came: came.length });
    }
    return fail('no encontrado', 404);
  } catch (e) { console.error('quedadas:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}
