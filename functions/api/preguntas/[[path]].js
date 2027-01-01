/**
 * Preguntas del equipo a quien ha enviado una propuesta (_lib/preguntas.js).
 *
 *   GET    /api/preguntas/mias?cid=…     → { asks } las mías sin responder
 *   POST   /api/preguntas/<id>           { cid, answers: [] } o { cid, choice, contact | via } → responde, una sola vez
 *   GET    /api/preguntas/admin          → { refs: { <propuesta>: 'sent' | 'held' | 'answered' } }                (zona «propuestas»)
 *   GET    /api/preguntas/admin/<ref>    → { asks } de una propuesta
 *   POST   /api/preguntas/admin/<ref>    { items: [{ q, field? }] } o { home: true } → envía
 *   PUT    /api/preguntas/admin/<id>     { publish?: boolean } da por revisada una respuesta; publish: la pone en «Juega en casa»
 *   DELETE /api/preguntas/admin/<id>     → retira una pregunta sin responder
 */
import { identity } from '../../_lib/accounts.js';
import { deny } from '../../_lib/auth.js';
import { awaited } from '../../_lib/autor.js';
import { notifyAdmins } from '../../_lib/push.js';
import { askView, cleanAnswers, cleanHome, cleanItems, ensureAsks, tellPerson } from '../../_lib/preguntas.js';
import { ensureReferences, setHome } from '../../_lib/references.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ error }, status);
const names = (p) => { let f = {}; try { f = JSON.parse(p.fields) || {}; } catch { /* nada */ } return { river: f.river || '', section: f.section || '' }; };

export async function onRequest({ request, env, params }) {
  const db = env.DB, [area = '', key = ''] = params.path || [], m = request.method, t = new Date().toISOString();
  if (!db) return fail('falta la base de datos D1 (binding DB)', 500);
  try {
    if (area === 'admin') { const no = await deny(request, env, 'propuestas'); if (no) return no; }
    await ensureAsks(db);
    const body = ['POST', 'PUT'].includes(m) ? await request.json().catch(() => ({})) || {} : {};
    if (area === 'admin') return await admin(db, m, key, body, t);

    if (area === 'mias' && m === 'GET') {
      const cid = await identity(request, env, new URL(request.url).searchParams.get('cid'));
      if (!cid) return json({ asks: [] });
      const { results } = await db.prepare("SELECT q.*, p.fields FROM preguntas q JOIN proposals p ON p.id = q.ref WHERE q.cid = ? AND q.status = 'sent' ORDER BY q.id").bind(cid).all().catch(() => ({ results: [] })); // sin propuestas todavía no hay tabla
      return json({ asks: results.map((r) => ({ ...askView(r), ...names(r) })) });
    }
    if (/^\d{1,9}$/.test(area) && m === 'POST') {
      const cid = await identity(request, env, body.cid);
      const r = cid && await db.prepare('SELECT * FROM preguntas WHERE id = ? AND cid = ?').bind(Number(area), cid).first();
      if (!r) return fail('No encontramos esta pregunta.', 404);
      const { answer, error } = r.kind === 'home' ? await cleanHome(env, body) : cleanAnswers(JSON.parse(r.items), body.answers);
      if (error) return fail(error);
      const done = await db.prepare("UPDATE preguntas SET answer = ?, status = 'answered', answered = ? WHERE id = ? AND status = 'sent'").bind(JSON.stringify(answer), t, r.id).run();
      if (!done.meta.changes) return fail('Ya habías respondido.', 409);
      await notifyAdmins(db, { title: 'Han respondido a una pregunta', body: `Propuesta n.º ${r.ref}`, url: `/admin/propuestas/#${r.ref}` }).catch(() => {});
      return json({ ok: true });
    }
    return fail('no encontrado', 404);
  } catch (e) { console.error('preguntas:', e?.message); return fail('No se ha podido completar. Inténtalo más tarde.', 500); }
}

async function admin(db, m, key, body, t) {
  if (!key && m === 'GET') {
    const { results } = await db.prepare("SELECT ref, MAX(status = 'answered') AS answered, MAX(cid LIKE 's:%') AS held FROM preguntas WHERE status IN ('sent', 'answered') GROUP BY ref").all();
    return json({ refs: Object.fromEntries(results.map((r) => [r.ref, r.answered ? 'answered' : r.held ? 'held' : 'sent'])) });
  }
  if (!/^\d{1,9}$/.test(key)) return fail('no encontrado', 404);
  const id = Number(key);
  if (m === 'GET') return json({ asks: (await db.prepare('SELECT * FROM preguntas WHERE ref = ? ORDER BY id DESC').bind(id).all()).results.map(askView) });
  if (m === 'POST') {
    const p = await db.prepare('SELECT * FROM proposals WHERE id = ?').bind(id).first();
    if (!p) return fail('La propuesta no existe.', 404);
    const wait = !p.cid && await awaited(db, p), to = p.cid || wait;
    const home = body.home === true, items = home ? [] : cleanItems(body.items), { river, section } = names(p);
    if (!to) return fail('No sabemos a qué cuenta o navegador enviársela.', 409);
    if (home && !to.startsWith('u:')) return fail('Quien la envió no tiene cuenta, y para salir en «Juega en casa» hace falta.', 409);
    if (home && (p.status !== 'imported' || !p.sid)) return fail('Primero marca la ruta como ya añadida.', 409);
    if (!items) return fail('Escribe al menos una pregunta.');
    const r = await db.prepare("INSERT OR IGNORE INTO preguntas (cid, ref, kind, items, status, created) VALUES (?, ?, ?, ?, 'sent', ?) RETURNING id").bind(to, id, home ? 'home' : 'ask', JSON.stringify(items), t).first();
    if (!r) return fail('Ya hay un mensaje esperando respuesta.', 409);
    if (wait) return json({ id: r.id, held: true }, 201); // le llega al aceptar: claim, en _lib/autor.js
    const notification = await tellPerson(db, p.cid, home
      ? { title: '🏡 ¿Juegas en casa?', body: [river, section].filter(Boolean).join(' · '), url: '/mi/#preguntas' }
      : { title: '💬 Tenemos una pregunta sobre tu ruta', body: [river, section].filter(Boolean).join(' · '), url: '/mi/#preguntas' });
    return json({ id: r.id, notification }, 201);
  }
  const q = await db.prepare('SELECT q.*, p.sid FROM preguntas q LEFT JOIN proposals p ON p.id = q.ref WHERE q.id = ?').bind(id).first();
  if (!q) return fail('no encontrado', 404);
  if (m === 'DELETE') {
    const r = await db.prepare("DELETE FROM preguntas WHERE id = ? AND status = 'sent'").bind(id).run();
    return r.meta.changes ? json({ ok: true }) : fail('Ya ha respondido. Recarga la página.', 409);
  }
  if (m === 'PUT') {
    if (q.status !== 'answered') return fail('Todavía no ha respondido o ya está revisada.', 409);
    if (body.publish === true) {
      const a = JSON.parse(q.answer || '{}');
      if (q.kind !== 'home' || a.choice !== 'yes' || !q.sid || !q.cid?.startsWith('u:')) return fail('No ha dado permiso para salir en la ficha.', 409);
      await ensureReferences(db);
      if (!await setHome(db, q.cid.slice(2), q.sid, a.contact || '', t)) return fail('La cuenta ya no existe.', 409);
    }
    await db.prepare("UPDATE preguntas SET status = 'done' WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }
  return fail('método no permitido', 405);
}
