/**
 * Comunidad de The River Guide: valoraciones (estrellas + comentario moderado), votos a artículos
 * pendientes, propuestas de corrección y panel de administración. Datos en D1 (binding DB).
 *
 * Público:
 *   GET  /api/community/stats              → { r: { <tramo>: [n, media] }, v: { <tramo>: votos } }
 *   GET  /api/community/tramo/<id>         → { n, avg, comments: [{ stars, text, name, date }], votes }
 *   POST /api/community/rate               → { sid, cid, stars, scenery?, ww?, text?, name?, web? } general, paisaje y aguas bravas, de 1 a 5
 *   POST /api/community/vote               → { sid, cid, on }
 *   POST /api/community/comment            → { sid, cid, text, name?, web? } comentario libre, sin estrellas: se publica al aprobarlo
 *   POST /api/community/correction         → { sid, text, email?, cid?, web? }
 *   POST /api/community/report             → { why, what, quote?, text?, sid?, url?, web? } denuncia; se revisa con las correcciones y no guarda quién la envía
 *   GET  /api/community/descents           → todos los aprobados, para la sincronización: { descents: [{ sid, d, p: [ids públicos], po }] }
 *   GET  /api/community/descents/<id>      → { descents: [{ d, crew: [{ n, id }], others, albums, time?, flow?, feel?, notes?, portage?, portages?, hazards?, minutes?, craft? }] } (solo aprobados)
 *   POST /api/community/descent            → { sid, date | unknown, time?, companions?, albums?, flow?, feel?, notes?, portage?, portages?, hazards?, minutes?, craft?, cid?, web? }
 *   GET  /api/community/credits/<id>       → { credits: [{ name, kinds, badges? }] } a quién dar las gracias en la ficha (solo aprobado)
 *   POST /api/community/hazard             → { sid, cid, kind, place, day, text?, credit? } aviso de peligro: con cuenta, al momento como «sin confirmar»; sin cuenta (pending: true), al revisarlo
 *   GET  /api/community/hazards/<id>       → { hazards: [{ kind, place, text, day, confirmed }] }
 *   GET  /api/community/mine?cid=          → valoraciones, votos y correcciones de ese navegador
 * Administración (zona «comunidad», _lib/auth.js):
 *   GET  /api/community/admin              → comentarios pendientes y correcciones abiertas
 *   GET  /api/community/admin/new?since=   → correcciones y comentarios creados después de «since»
 *   POST /api/community/admin/comment/<n>  → { status: 'ok' | 'rejected' }
 *   POST /api/community/admin/descent/<n>  → { status: 'open' | 'ok' | 'rejected' }
 *   POST /api/community/admin/correction/<n> → { status: 'open' | 'accepted' (falta aplicarla en la hoja) | 'done' (aplicada) | 'rejected', cat?: 'correction' | 'range' | 'gpx' } cat: por qué dato se dan gotas
 *   POST /api/community/admin/note/<n>     → { status: 'pending' | 'ok' | 'rejected', note? } comentarios libres
 *   POST /api/community/admin/correction/<n>/comment → { text, name? } publica la corrección también como comentario
 *   POST /api/community/admin/correction/<n>/hazard → { kind, place, day, text? } publica un aviso de peligro «sin confirmar» a partir de la corrección
 *        descent y correction aceptan «note» al descartar: el motivo, que su autor ve en Mi guía
 *   POST /api/community/admin/hazard/<n>   → { status: 'open' | 'ok' | 'gone' | 'rejected', note? }
 *   POST /api/community/admin/ligero       → { items: [{ type, ref, until }], ok } estrellas, votos y paladas sin cuenta
 *   POST /api/community/admin/lote         → { items: [{ type, id }], block? } descarta en bloque lo pendiente
 *   POST /api/community/admin/apartados    → { ids, do: 'pasar' | 'borrar' } lo que pasó del tope (_lib/escudo.js)
 *   POST /api/community/admin/pausa        → { on } cierra o abre los envíos sin cuenta
 *   POST /api/community/admin/credit/<correction|descent|proposal|hazard>/<n> → { credit } cambia o quita el agradecimiento
 *
 * Sin cuenta nada se publica sin revisar: ni las estrellas, los votos (vale = 0) ni los avisos de peligro (status 'rev'). Topes y Turnstile, en _lib/escudo.js.
 * Lo que envía con su cuenta una persona de confianza se publica al momento, salvo conflicto (_lib/confianza.js): la respuesta lleva pending: false.
 *
 * Privacidad: no se guardan IP ni datos de navegador. «cid» es un identificador aleatorio del
 * navegador (se guarda resumido con SHA-256) para que cada uno vote una vez; la IP solo se usa
 * resumida para limitar abusos y se borra antes de 7 días (_lib/limpieza.js). El email de una corrección es opcional y
 * solo lo ve el administrador.
 */
import { sectionFile } from '../../_lib/section-file.js';
import { autoLink, fichaOf, ownerOf, roster } from '../../_lib/links.js';
import { autoList, autoPublish, isTrusted } from '../../_lib/confianza.js';
import { isHazard } from '../../../public/js/review-checks.js';
import { noticePreference, notifyCommunityAccepted } from '../../_lib/community-notices.js';
import { cleanCredit, creditColumn, creditKinds, setCredit, tramoCredits } from '../../_lib/credits.js';
import { noticeNew } from '../../_lib/avisos-equipo.js';
import { anonimo, bloquear, conTurnstile, conVale, enPausa, ensureEscudo, ipHash, pasar, pausar, probada, repetida, repetir, sitekey } from '../../_lib/escudo.js';
import { ensureRio } from '../../_lib/rio.js';
import { canRole, deny, whoami } from '../../_lib/auth.js';
import { identity, browserId, accountId, countOf, proposalOwner, signupOpen } from '../../_lib/accounts.js';
import { badgeExtras } from '../../_lib/references.js';
import { spentBy } from '../../_lib/gifts.js';
import { settle, awardsOf, catchUp, balance, badgesOf, sectionReader } from '../../_lib/awards.js';
import { COMMENT_MAX, COMMENT_STATUSES, addComment, commentList, ensureComments, publicComments } from '../../_lib/comentarios.js';
import { ensureHazards, normalizeHazard, addHazard, insertHazard, publicHazards, hazardList, HAZARD_STATUSES } from '../../_lib/hazards.js';
import { normalizeDescent, withTexts, resolveFlow, ensureDescents, nameKey } from '../../_lib/descents.js';
import { descentApproved, descentWithdrawn } from '../../_lib/companeros-avisos.js';
import { approvedText, sidsOf } from '../../_lib/estuve.js';
import { normalizeLists } from '../../_lib/companion-lists.js';
import { photoId } from '../../_lib/companion-photos.js';
import { dropAvatar, sweepAvatars } from '../../_lib/companion-avatars.js';
import { dropPending, photoForFicha } from '../../_lib/cuenta-foto.js';
import { resolverPersona } from '../../_lib/fotos.js';
import { soltarViejas, subidasPara } from '../../_lib/companion-subidas.js';
import { normalizeProposal, photoProposalPatch, photoKinds, proposalKinds } from '../../_lib/companion-proposals.js';

import { coverTarget } from '../../../public/js/cover-model.js';
import { normalizeCoverProposal, publicCoverRow } from '../../_lib/cover-proposals.js';
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
});
const SID = /^[a-z0-9-]{1,140}$/;
const clean = (s, max) => String(s || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\s+\n/g, '\n').trim().slice(0, max);
const now = () => new Date().toISOString();

const ready = new WeakSet();
async function schema(db) {
  if (ready.has(db)) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS ratings (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT, cid TEXT, stars INTEGER, text TEXT, name TEXT, status TEXT, created TEXT, updated TEXT, ip TEXT, UNIQUE (sid, cid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS votes (sid TEXT, cid TEXT, created TEXT, ip TEXT, PRIMARY KEY (sid, cid))'),
    db.prepare('CREATE TABLE IF NOT EXISTS companion_proposals (id INTEGER PRIMARY KEY AUTOINCREMENT, companion TEXT NOT NULL, label TEXT NOT NULL, kind TEXT NOT NULL, payload TEXT NOT NULL, text TEXT, name TEXT, email TEXT, status TEXT NOT NULL, created TEXT NOT NULL, updated TEXT, ip TEXT, cid TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS corrections (id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT, text TEXT, email TEXT, status TEXT, created TEXT, ip TEXT)'),
    db.prepare("CREATE TABLE IF NOT EXISTS cover_proposals (id INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT NOT NULL, label TEXT NOT NULL, url TEXT, jpeg TEXT, credit TEXT NOT NULL, title TEXT, source TEXT, email TEXT, status TEXT NOT NULL, created TEXT NOT NULL, updated TEXT, ip TEXT, cid TEXT)"),
    db.prepare("CREATE INDEX IF NOT EXISTS cover_status ON cover_proposals(status,target)"),
  ]);
  await ensureDescents(db);
  await ensureHazards(db);
  await ensureComments(db);
  for (const c of ['feel', 'day']) try { await db.prepare(`ALTER TABLE ratings ADD COLUMN ${c} TEXT`).run(); } catch { /* ya existe */ }
  for (const c of ['scenery', 'ww']) try { await db.prepare(`ALTER TABLE ratings ADD COLUMN ${c} INTEGER`).run(); } catch { /* ya existe */ }
  try { await db.prepare('ALTER TABLE corrections ADD COLUMN cid TEXT').run(); } catch { /* ya existe */ }
  try { await db.prepare('ALTER TABLE corrections ADD COLUMN hazard INTEGER').run(); } catch { /* ya existe */ }
  await ensureEscudo(db);
  for (const t of ['ratings', 'votes']) await conVale(db, t);
  for (const t of ['corrections', 'descents']) {
    await creditColumn(db, t);
    try { await db.prepare(`ALTER TABLE ${t} ADD COLUMN note TEXT`).run(); } catch { /* ya existe */ }
  }
  ready.add(db);
}

/** Comprueba que el tramo existe y devuelve su nombre (desde el índice publicado). */
let indexCache = null;
async function tramo(env, request, sid) {
  if (!SID.test(sid || '')) return null;
  if (!indexCache || Date.now() - indexCache.at > 300e3) {
    const r = await env.ASSETS.fetch(new URL('/data/index.json', request.url));
    const list = r.ok ? await r.json() : [];
    indexCache = { at: Date.now(), map: new Map(list.map((s) => [s.id, s])) };
  }
  // Tramos importados de RiverMap y de whitewater.guide: van en sus propios ficheros.
  if (/^(rm|ww)-/.test(sid) && !indexCache.map.has(sid)) {
    const d = await sectionFile(env, request, sid);
    if (d?.id === sid) indexCache.map.set(sid, { id: sid, r: d.river, s: d.section, c: d.country });
  }
  return indexCache.map.get(sid) || null;
}

/** Límite sencillo: como mucho 30 envíos por hora desde la misma IP. Los de toda la guía, en _lib/escudo.js. */
async function limited(request, db, ip) {
  if (!ip || repetida(request)) return false;
  const since = new Date(Date.now() - 3600e3).toISOString();
  const q = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ip = ? AND created > ?`).bind(ip, since).first();
  const all = await Promise.all(['ratings', 'votes', 'corrections', 'companion_proposals', 'descents', 'cover_proposals', 'hazards', 'comments'].map(q));
  return all.reduce((t, x) => t + x.n, 0) >= 30;
}

/** Avisa al equipo; varios seguidos salen juntos (_lib/avisos-equipo.js). Lo que el propio equipo saca de «apartados» no avisa. */
const tell = (request, db, m, lane) => (repetida(request) ? null : noticeNew(db, m, lane).catch((e) => console.error('aviso:', e?.message)));

async function body(request) {
  try { return await request.json(); } catch { return {}; }
}

// ------------------------------------------------------------------ público
async function stats(db) {
  const r = await db.prepare('SELECT sid, COUNT(*) AS n, AVG(stars) AS a FROM ratings WHERE vale = 1 GROUP BY sid').all();
  const v = await db.prepare('SELECT sid, COUNT(*) AS n FROM votes WHERE vale = 1 GROUP BY sid').all();
  const out = { r: {}, v: {} };
  for (const x of r.results) out.r[x.sid] = [x.n, Math.round(x.a * 10) / 10];
  for (const x of v.results) out.v[x.sid] = x.n;
  return json(out, 200, { 'cache-control': 'public, max-age=60' });
}

async function tramoInfo(db, sid) {
  if (!SID.test(sid)) return json({ error: 'tramo no válido' }, 400);
  const agg = await db.prepare('SELECT COUNT(*) AS n, AVG(stars) AS a FROM ratings WHERE sid = ? AND vale = 1').bind(sid).first();
  const { results } = await db.prepare("SELECT stars, text, name, COALESCE(updated, created) AS date FROM ratings WHERE sid = ? AND status = 'ok' AND text <> '' ORDER BY date DESC LIMIT 50").bind(sid).all();
  const comments = [...results, ...await publicComments(db, sid)].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50);
  const votes = (await db.prepare('SELECT COUNT(*) AS n FROM votes WHERE sid = ? AND vale = 1').bind(sid).first()).n;
  return json({ n: agg.n, avg: agg.n ? Math.round(agg.a * 10) / 10 : null, comments: comments.map((c) => ({ ...c, date: c.date.slice(0, 10) })), votes });
}

async function rate(request, env, db) {
  const b = await body(request);
  if (b.web) return json({ ok: true }); // campo trampa para robots
  const s = await tramo(env, request, b.sid);
  const stars = Math.round(Number(b.stars));
  const cid = String(b.cid || '');
  // Paisaje y aguas bravas son opcionales: null si no vienen.
  const [scenery, ww] = [b.scenery, b.ww].map((v) => (v == null || v === '' ? null : Math.round(Number(v))));
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  if ([scenery, ww].some((v) => v !== null && !(v >= 1 && v <= 5))) return json({ error: 'elige de 1 a 5 estrellas' }, 400);
  if (!(stars >= 1 && stars <= 5)) return json({ error: 'elige de 1 a 5 estrellas' }, 400);
  if (!/^[\w-]{16,64}$/.test(cid)) return json({ error: 'identificador no válido' }, 400);
  const ip = await ipHash(request);
  if (await limited(request, db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
  const text = clean(b.text, 1000);
  // «¿Cómo bajaba?»: ayuda a afinar el rango del tramo. No da gotas.
  const feel = ['low', 'ok', 'high'].includes(b.feel) ? b.feel : null, day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : null;
  const name = clean(b.name, 60).replace(/\n/g, ' ');
  const hc = await identity(request, env, cid);
  const prev = await db.prepare('SELECT stars, scenery, ww, text, status, vale FROM ratings WHERE sid = ? AND cid = ?').bind(b.sid, hc).first();
  // Sin cuenta, ni las estrellas cuentan hasta que el equipo las da por buenas; tampoco al cambiar unas que ya contaban.
  const anon = anonimo(hc);
  if (anon && !feel && prev?.vale === 1 && prev.status === 'ok' && prev.stars === stars && prev.text === text && [[scenery, prev.scenery], [ww, prev.ww]].every(([v, old]) => v === null || v === old)) return json({ ok: true, pending: false });
  const stop = await pasar(request, env, db, text ? 'texto' : 'ligero', { cid: hc, guardar: text ? { ruta: 'rate', body: b } : null });
  if (stop) return stop;
  const status = text || anon ? 'pending' : 'ok';
  // Si solo cambian las estrellas y el comentario ya estaba aprobado, se mantiene aprobado.
  const keep = !anon && prev && prev.status === 'ok' && prev.text === text;
  await db.prepare('INSERT INTO ratings (sid, cid, stars, text, name, status, created, ip, vale) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(sid, cid) DO UPDATE SET stars = excluded.stars, text = excluded.text, name = excluded.name, status = ?, updated = ?, ip = excluded.ip, vale = excluded.vale')
    .bind(b.sid, hc, stars, text, name, status, now(), ip, anon ? 0 : 1, keep ? 'ok' : status, now()).run();
  // La ficha solo pide la general: al cambiarla allí no se pierden las otras dos.
  if (scenery || ww) await db.prepare('UPDATE ratings SET scenery = COALESCE(?, scenery), ww = COALESCE(?, ww) WHERE sid = ? AND cid = ?').bind(scenery, ww, b.sid, hc).run();
  if (feel) await db.prepare('UPDATE ratings SET feel = ?, day = ? WHERE sid = ? AND cid = ?').bind(feel, day, b.sid, hc).run();
  // Si el equipo lo había descartado, volver a enviarlo no lo publica: se revisa.
  const auto = !!text && !keep && prev?.status !== 'rejected' && await autoComment(db, 'comment', 'ratings', 'sid = ? AND cid = ?', [b.sid, hc], hc, { sid: b.sid, text }, s);
  if (text && !keep && (!auto || isHazard(text))) {
    await tell(request, db, { title: `${auto ? 'Comentario ya publicado: puede hablar de un peligro' : 'Comentario nuevo'} · ${s.r}`, body: `${'★'.repeat(stars)} ${text.slice(0, 140)}`, url: '/admin/revision/' });
  }
  return json({ ok: true, pending: anon || (!!text && !keep && !auto), ...(anon ? { stars: 'pending' } : {}) });
}

/** Contexto de las comprobaciones automáticas para un tramo. */
const checkContext = (s, more = {}) => ({ index: new Map([[s.id, s]]), calendar: new Set(), descents: [], ...more });
/** Comentario con estrellas (ratings) o sin ellas (comments) de una persona de confianza. */
async function autoComment(db, kind, table, where, args, cid, x, s) {
  const row = await db.prepare(`SELECT id FROM ${table} WHERE ${where} AND status = 'pending' ORDER BY id DESC`).bind(...args).first();
  return !!row && autoPublish(db, { kind, id: row.id, cid, check: { type: kind, x, ctx: checkContext(s) },
    publish: async () => !!(await db.prepare(`UPDATE ${table} SET status = 'ok' WHERE id = ? AND status = 'pending'`).bind(row.id).run()).meta.changes });
}

async function comment(request, env, db) {
  const b = await body(request);
  if (b.web) return json({ ok: true, pending: true });
  const s = await tramo(env, request, b.sid);
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  if (!/^[\w-]{16,64}$/.test(String(b.cid || ''))) return json({ error: 'identificador no válido' }, 400);
  const text = clean(b.text, COMMENT_MAX);
  if (text.length < 3) return json({ error: 'Escribe tu comentario.' }, 400);
  const ip = await ipHash(request);
  if (await limited(request, db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
  const cid = await identity(request, env, b.cid);
  const stop = await pasar(request, env, db, 'texto', { cid, guardar: { ruta: 'comment', body: b } });
  if (stop) return stop;
  const added = await addComment(db, b.sid, { text, name: clean(b.name, 60).replace(/\n/g, ' '), ip, cid, at: now() });
  const dropped = added && await db.prepare("SELECT 1 AS x FROM comments WHERE sid = ? AND cid = ? AND text = ? AND status = 'rejected'").bind(b.sid, cid, text).first();
  const auto = added && !dropped && await autoComment(db, 'note', 'comments', 'sid = ? AND cid = ? AND text = ?', [b.sid, cid, text], cid, { sid: b.sid, text }, s);
  if (added && (!auto || isHazard(text))) await tell(request, db, { title: `${auto ? 'Comentario ya publicado: puede hablar de un peligro' : 'Comentario nuevo'} · ${s.r}`, body: text.slice(0, 160), url: '/admin/revision/' });
  return json({ ok: true, pending: !auto });
}

async function vote(request, env, db) {
  const b = await body(request);
  const s = await tramo(env, request, b.sid);
  const cid = String(b.cid || '');
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  if (!/^[\w-]{16,64}$/.test(cid)) return json({ error: 'identificador no válido' }, 400);
  const hc = await identity(request, env, cid);
  if (b.on === false) {
    await db.prepare('DELETE FROM votes WHERE sid = ? AND cid = ?').bind(b.sid, hc).run();
  } else {
    const ip = await ipHash(request);
    if (await limited(request, db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
    if (!await db.prepare('SELECT 1 AS x FROM votes WHERE sid = ? AND cid = ?').bind(b.sid, hc).first()) {
      const stop = await pasar(request, env, db, 'ligero', { cid: hc });
      if (stop) return stop;
      await db.prepare('INSERT OR IGNORE INTO votes (sid, cid, created, ip, vale) VALUES (?, ?, ?, ?, ?)').bind(b.sid, hc, now(), ip, anonimo(hc) ? 0 : 1).run();
    }
  }
  // El suyo lo ve quien lo envía, aunque para los demás todavía no cuente.
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM votes WHERE sid = ? AND (vale = 1 OR cid = ?)').bind(b.sid, hc).first()).n;
  return json({ ok: true, votes: n, on: b.on !== false });
}

async function correction(request, env, db) {
  const b = await body(request);
  if (b.web) return json({ ok: true });
  const s = await tramo(env, request, b.sid);
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  const text = clean(b.text, 3000);
  if (text.length < 10) return json({ error: 'Cuéntanos un poco más (mínimo 10 caracteres).' }, 400);
  const email = clean(b.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'El email no parece válido.' }, 400);
  const ip = await ipHash(request);
  if (await limited(request, db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
  const cid = await identity(request, env, b.cid);
  const stop = await pasar(request, env, db, 'texto', { cid, guardar: { ruta: 'correction', body: b } });
  if (stop) return stop;
  const row = await db.prepare("INSERT INTO corrections (sid, text, email, status, created, ip, cid, credit) VALUES (?, ?, ?, 'open', ?, ?, ?, ?) RETURNING id").bind(b.sid, text, email, now(), ip, cid, cleanCredit(b.credit)).first();
  // Aceptada, pero alguien tiene que pasarla a la hoja: sigue avisando y sale en «Aceptadas, falta aplicar».
  const auto = await autoPublish(db, { kind: 'correction', id: row.id, cid, check: { type: 'correction', x: { sid: b.sid, text }, ctx: checkContext(s) },
    publish: async () => !!(await db.prepare("UPDATE corrections SET status = 'accepted' WHERE id = ? AND status = 'open'").bind(row.id).run()).meta.changes });
  await tell(request, db, { title: `${auto ? 'Corrección de confianza, falta aplicarla' : 'Corrección propuesta'} · ${s.r} · ${s.s}`, body: text.slice(0, 160), url: '/admin/revision/' });
  return json({ ok: true });
}

// Denuncias de contenido o de personas (js/denuncia.js). Van a la lista de correcciones, sin publicarse ni dar gotas.
const REPORT = { insulto: 'Insultos o acoso', sexual: 'Contenido sexual', violencia: 'Odio o violencia', privado: 'Datos privados', spam: 'Publicidad o engaño', falso: 'Información falsa o peligrosa', otro: 'Otro motivo' };
async function report(request, env, db) {
  const b = await body(request);
  if (b.web) return json({ ok: true });
  if (!Object.hasOwn(REPORT, String(b.why))) return json({ error: 'Elige un motivo.' }, 400);
  const line = (v, n) => clean(v, n).replace(/\n/g, ' '), s = b.sid ? await tramo(env, request, b.sid) : null, url = /^\/[\w/?=&.%#-]*$/.test(String(b.url || '')) ? String(b.url).slice(0, 200) : '';
  const what = line(b.what, 160), quote = line(b.quote, 400), more = clean(b.text, 1000);
  if (!what) return json({ error: 'No se ha podido enviar. Recarga la página.' }, 400);
  const ip = await ipHash(request);
  if (await limited(request, db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
  const stop = await pasar(request, env, db, 'texto', { guardar: { ruta: 'report', body: b } });
  if (stop) return stop;
  const text = [`🚩 DENUNCIA · ${REPORT[b.why]}`, what, quote && `«${quote}»`, more && `Dice: ${more}`, url].filter(Boolean).join('\n');
  await db.prepare("INSERT INTO corrections (sid, text, email, status, created, ip, cid, credit) VALUES (?, ?, '', 'open', ?, ?, '', '')").bind(s ? b.sid : '', text, now(), ip).run();
  await tell(request, db, { title: `🚩 Denuncia · ${REPORT[b.why]}`, body: what, url: '/admin/revision/' });
  return json({ ok: true });
}

// Avisos de peligro: con cuenta salen en la ficha al momento, «sin confirmar»; sin cuenta, cuando el equipo los mira. Van los primeros en la bandeja.
async function hazard(request, env, db) {
  const b = await body(request);
  if (b.web) return json({ ok: true });
  const s = await tramo(env, request, b.sid);
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  if (!/^[\w-]{16,64}$/.test(String(b.cid || ''))) return json({ error: 'identificador no válido' }, 400);
  const h = normalizeHazard(b);
  if (h.error) return json({ error: h.error }, 400);
  const ip = await ipHash(request);
  if (await limited(request, db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
  const cid = await identity(request, env, b.cid);
  const stop = await pasar(request, env, db, 'peligro', { cid, guardar: { ruta: 'hazard', body: b } });
  if (stop) return stop;
  const anon = anonimo(cid), r = await addHazard(db, b.sid, h, { ip: repetida(request) ? '' : ip, cid, credit: cleanCredit(b.credit), at: now(), status: anon ? 'rev' : 'open' });
  if (r.error) return json({ error: r.error }, r.status);
  if (!r.repeated && await isTrusted(db, cid)) {
    // Si ya hay otro aviso vivo del mismo tipo en el tramo, puede ser el mismo peligro: lo mira el equipo.
    const { results } = await db.prepare("SELECT id, cid, place, day FROM hazards WHERE sid = ? AND kind = ? AND status IN ('open', 'ok')").bind(b.sid, h.kind).all();
    const own = results.find((x) => x.cid === cid && x.place === h.place && x.day === h.day);
    const dropped = await db.prepare("SELECT 1 AS x FROM hazards WHERE sid = ? AND kind = ? AND cid = ? AND status = 'rejected'").bind(b.sid, h.kind, cid).first();
    if (own && results.length === 1 && !dropped) await autoPublish(db, { kind: 'hazard', id: own.id, cid, check: { type: 'hazard', x: { sid: b.sid }, ctx: checkContext(s) },
      publish: async () => (await moderateHazard(request, env, db, own.id, { status: 'ok', quiet: true })).ok });
  }
  if (!r.repeated) await tell(request, db, { title: `⚠️ Aviso de peligro · ${s.r} · ${s.s}`, body: [h.place, h.text].filter(Boolean).join(' · ').slice(0, 160), url: '/admin/revision/' }, 'peligro');
  return json({ ok: true, pending: anon && !r.live });
}

// Descensos aportados: solo la fecha es obligatoria (o decir que no se recuerda). No salen hasta que se aprueban.
async function addDescent(request, env, db) {
  const b = await body(request);
  if (b.web) return json({ ok: true, pending: true });
  const s = await tramo(env, request, b.sid);
  if (!s) return json({ error: 'tramo no encontrado' }, 400);
  const d = normalizeDescent(b);
  if (d.error) return json({ error: d.error }, 400);
  const ip = await ipHash(request);
  if (await limited(request, db, ip)) return json({ error: 'Demasiados envíos seguidos. Prueba dentro de un rato.' }, 429);
  const cid = await identity(request, env, b.cid);
  const stop = await pasar(request, env, db, 'texto', { cid, guardar: { ruta: 'descent', body: b } });
  if (stop) return stop;
  await resolveFlow(d, { db, env, request, sid: b.sid });
  const row = await db.prepare("INSERT INTO descents (sid, date, companions, albums, data, status, created, ip, cid, credit) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?, ?) RETURNING id")
    .bind(b.sid, d.date, JSON.stringify(d.companions), JSON.stringify(d.albums), JSON.stringify(d.extra), now(), ip, cid, cleanCredit(b.credit)).first();
  const trusted = await isTrusted(db, cid) && !await db.prepare("SELECT 1 AS x FROM descents WHERE sid = ? AND date = ? AND cid = ? AND status = 'rejected'").bind(b.sid, d.date, cid).first(); // lo descartado no vuelve solo
  const x = { id: row.id, sid: b.sid, day: d.date, companions: d.companions, albums: d.albums, extra: d.extra };
  const auto = trusted && await autoPublish(db, { kind: 'descent', id: row.id, cid, publish: async () => (await moderateDescent(request, env, db, row.id, { status: 'ok', quiet: true })).ok,
    check: { type: 'descent', x, ctx: checkContext(s, { descents: await descentList(db, "sid = ? AND date = ? AND status <> 'rejected'", b.sid, d.date) }) } });
  const risk = !!d.extra.hazards || isHazard(d.extra.notes);
  if (!auto || risk) await tell(request, db, { title: `${auto ? 'Descenso ya publicado: habla de obstáculos' : 'Descenso nuevo'} · ${s.r} · ${s.s}`, body: [d.date || 'Sin fecha', d.companions.join(', ')].filter(Boolean).join(' · ').slice(0, 160), url: '/admin/revision/' });
  return json({ ok: true, pending: !auto });
}
const descentRow = (x) => ({ ...x, companions: JSON.parse(x.companions), albums: JSON.parse(x.albums), data: undefined, extra: JSON.parse(x.data || '{}'), type: 'descent' });
async function descentList(db, where, ...args) {
  return (await db.prepare(`SELECT id, sid, date AS day, companions, albums, data, status, created AS date, updated, credit, note, ${ANON} FROM descents WHERE ${where}`).bind(...args).all()).results.map(descentRow);
}
/**
 * Personas con ficha pública: clave del nombre → { id, name }. También por sus «Variantes» de la hoja (un nombre antiguo, un apodo),
 * para que cambiar el nombre de alguien no le quite lo apuntado desde la web. Manda el nombre público; una variante que vale
 * para dos personas, o que es el nombre de otra sin ficha pública, no cuenta. Las variantes no salen nunca en la respuesta.
 */
async function publicPeople(request, env) {
  const r = await env.ASSETS.fetch(new URL('/data/companeros.json', request.url)).catch(() => null);
  if (!r?.ok) return null;
  const list = await r.json(), shown = new Map(list.map((c) => [c.id, { id: c.id, name: c.name }])), people = new Map(list.map((c) => [nameKey(c.name), shown.get(c.id)]));
  let all = [];
  try { all = (await roster(env.DB)).list; } catch (e) { if (!/no such table/i.test(String(e?.message))) throw e; } // sin datos de la hoja todavía
  const owners = new Map();
  for (const c of all) for (const k of new Set([c.name, ...(Array.isArray(c.variants) ? c.variants : [])].map(nameKey).filter(Boolean))) owners.set(k, owners.has(k) ? null : c.id);
  for (const [k, id] of owners) if (!people.has(k) && shown.has(id)) people.set(k, shown.get(id));
  return people;
}
async function allDescents(request, env, db) {
  const people = await publicPeople(request, env);
  if (!people) return json({ error: 'No se ha podido leer la lista de compañeros' }, 503);
  const list = await descentList(db, "status = 'ok' ORDER BY id");
  return json({ descents: list.flatMap((x) => { const p = [...new Set(x.companions.map((n) => people.get(nameKey(n))?.id).filter(Boolean))]; const f = x.albums.filter((u) => /^https:\/\/photos\.(app\.goo\.gl|google\.com)\//.test(u)); return sidsOf(x.sid, x.extra).map((sid) => ({ sid, d: x.day, p, po: x.companions.filter((n) => !people.get(nameKey(n))).length, ...(f.length ? { f } : {}) })); }) });
}
async function publicDescents(request, env, db, sid) {
  if (!SID.test(sid)) return json({ error: 'tramo no válido' }, 400);
  const list = await descentList(db, "sid = ? AND status = 'ok' ORDER BY day DESC LIMIT 100", sid);
  // Solo salen con su nombre quienes tienen ficha pública en «Compañeros»; el resto se cuenta sin nombrarlo.
  const people = (list.some((x) => x.companions.length) && await publicPeople(request, env)) || new Map();
  return json({ descents: list.map((x) => {
    const crew = [...new Set(x.companions.map((n) => people.get(nameKey(n))).filter(Boolean))].map((c) => ({ n: c.name, id: c.id })); // con su nombre de ahora
    const { flow, time, feel, notes, portage, portages, hazards, minutes, craft } = x.extra;
    return { d: x.day, crew, others: x.companions.filter((n) => !people.get(nameKey(n))).length, albums: x.albums, time, feel, notes, portage, portages, hazards, minutes, craft, flow: flow && { on: flow.on, v: flow.v, src: flow.src, name: flow.name } };
  }) }, 200, { 'cache-control': 'public, max-age=60' });
}

/** Suggestions are pending until an administrator explicitly approves them. */
async function publishedCompanion(env, request, id) {
  const r = await env.ASSETS.fetch(new URL('/data/companeros.json',request.url));
  if(!r.ok)return null;
  const list=await r.json();
  return Array.isArray(list)?list.find(c=>c.id===id)||null:null;
}
async function companionProposal(request,env,db) {
  const b=await body(request);
  if(b.web)return json({ok:true});
  // fotos: las que acaba de subir a la guía, una propuesta por cada una. Si no, url, el enlace de una imagen.
  let subidas=null;
  if(Array.isArray(b.fotos)&&b.fotos.length&&photoId(b.id)&&['avatar','add-photo'].includes(b.kind)){
    subidas=(await subidasPara(db,await identity(request,env,b.cid),b.id,b.fotos)).slice(0,b.kind==='avatar'?1:6);
    if(!subidas.length)return json({error:'No encontramos las fotos que has subido. Vuelve a elegirlas.'},400);
    b.url=subidas[0].url;b.source='';
  }
  // cuenta: la foto de perfil de la cuenta, para su propia ficha (la enlazada). Se copia después de los límites de envío.
  let mia=null;
  if(b.cuenta===true&&b.kind==='avatar'){
    mia=await whoami(request,env);
    if(!mia?.id)return json({error:'Entra en tu cuenta.'},401);
    if(!photoId(b.id)||await fichaOf(db,mia.id)!==b.id)return json({error:'Esa ficha no está enlazada con tu cuenta.'},403);
    b.url='https://pendiente.invalid/';b.source='';b.name=mia.name;b.email='';
  }
  const p=normalizeProposal(b);
  if(p.error)return json({error:p.error},400);
  // Listas de ríos: se descartan los tramos que ya no están en la guía.
  if(p.kind==='lists')for(const k of ['fav','go']){
    const found=await Promise.all(p.data.lists[k].map(sid=>tramo(env,request,sid)));
    p.data.lists[k]=p.data.lists[k].filter((_,i)=>found[i]);
  }
  const c=await publishedCompanion(env,request,p.id);
  if(!c)return json({error:'Perfil no disponible.'},404);
  const ip=await ipHash(request);
  if(await limited(request,db,ip))return json({error:'Demasiados envíos seguidos. Prueba dentro de un rato.'},429);
  const cid=await identity(request,env,b.cid);
  if(!cid)return json({error:'Identificador no válido.'},400);
  const stop=await pasar(request,env,db,'texto',{cid,guardar:{ruta:'companion-proposal',body:b}});
  if(stop)return stop;
  // El top 5 es de una cuenta: al aprobarlo se une a la ficha, y el equipo ve qué nombre tiene esa cuenta.
  if(p.kind==='top5'){
    const who=await whoami(request,env);
    if(!who?.id)return json({error:'Entra en tu cuenta.'},401);
    p.name=who.name||'';p.email='';
    await db.prepare("DELETE FROM companion_proposals WHERE cid=? AND kind='top5' AND status='open'").bind(cid).run();
  }
  if(mia){
    await dropPending(db,cid,p.id);
    const url=await photoForFicha(db,mia.id,p.id);
    if(!url)return json({error:'Tu cuenta no tiene foto. Vuelve a elegirla.'},409);
    p.data.photo.url=url;
  }
  // No proposal photo URLs are fetched by the server, nor are they sent to other visitors.
  const datos=subidas?subidas.map(({foto,url})=>({...p.data,photo:{...p.data.photo,url},foto})):[p.data];
  const at=now();
  await db.batch(datos.map(x=>db.prepare("INSERT INTO companion_proposals (companion,label,kind,payload,text,name,email,status,created,ip,cid) VALUES (?,?,?,?,?,?,?,'open',?,?,?)").bind(p.id,c.name,p.kind,JSON.stringify(x),p.text,p.name,p.email,at,ip,cid)));
  // De confianza y en su propia ficha: fotos y listas salen ya. Lo que hay que pasar a la hoja, y las fichas de otras personas, se revisa.
  if((['lists','top5'].includes(p.kind)||photoKinds.has(p.kind))&&await isTrusted(db,cid)&&await fichaOf(db,cid.slice(2))===p.id){
    const {results}=await db.prepare("SELECT id FROM companion_proposals WHERE cid=? AND companion=? AND kind=? AND created=? AND status='open' ORDER BY id").bind(cid,p.id,p.kind,at).all();
    let done=results.length>0;
    for(const x of results)done=await autoPublish(db,{kind:'companion',id:x.id,cid,publish:async()=>(await moderateCompanion(request,env,db,x.id,{status:'done',quiet:true})).ok})&&done;
    if(done)return json({ok:true,pending:false});
  }
  await tell(request,db,{title:`Propuesta de compañero · ${c.name}`,body:proposalKinds[p.kind],url:'/admin/comunidad/'});
  return json({ok:true,pending:true});
}
async function proposalList(db,open,since=null) {
  const where=since?'created > ?':open?"status = 'open'":"status <> 'open'";
  const q=db.prepare(`SELECT id,companion,label,kind,payload,text,name,email,status,created AS date,updated FROM companion_proposals WHERE ${where} ORDER BY id ${open?'ASC':'DESC'} LIMIT ${open?500:30}`);
  const result=await (since?q.bind(since):q).all();
  return result.results.map(x=>({...x,payload:JSON.parse(x.payload),type:'companion'}));
}
async function moderateCompanion(request,env,db,id,{status,quiet}) {
  if(!['done','rejected'].includes(status))return json({error:'Estado no válido.'},400);
  const proposal=await db.prepare("SELECT * FROM companion_proposals WHERE id=? AND status='open'").bind(id).first();
  if(!proposal)return json({error:'La propuesta ya se ha revisado o no existe.'},409);
  const isLists=proposal.kind==='lists',isTop=proposal.kind==='top5';
  if(status==='rejected'||!(isLists||isTop||photoKinds.has(proposal.kind))){
    const result = await db.prepare("UPDATE companion_proposals SET status=?,updated=? WHERE id=? AND status='open'").bind(status,now(),id).run();
    if (!result.meta.changes) return json({error:'La propuesta ya se ha revisado.'},409);
    const {foto,photo}=JSON.parse(proposal.payload);if(photo)await dropAvatar(db,proposal.companion,photo.url);if(foto)await resolverPersona(db,env,foto,false);
    return json({ok:true, notification: status==='done' ? await notifyCommunityAccepted(db,proposal.cid,'companion') : null});
  }
  const c=await publishedCompanion(env,request,proposal.companion);
  if(!c)return json({error:'El perfil ya no es público. Descarta la propuesta o revisa la hoja.'},409);
  const data=await db.prepare("SELECT body FROM companions_admin WHERE key='data'").first();
  if(!data||!JSON.parse(data.body).companions?.some(x=>x.id===proposal.companion&&x.publish===true))return json({error:'La lista privada aún no confirma que el compañero está publicado.'},409);
  const decisions=await db.prepare("SELECT body FROM companions_admin WHERE key='decisions'").first();
  const decision=decisions?JSON.parse(decisions.body).comp?.[proposal.companion]:null;
  if(decision?.publish===false||decision?.deleted||decision?.mergeInto)return json({error:'La ficha tiene una retirada o fusión pendiente en el panel.'},409);
  if(isTop){const own=await ownerOf(db,proposal.companion);if(own&&`u:${own}`!==proposal.cid)return json({error:'Esa ficha ya está enlazada con otra cuenta. Míralo en /admin/socios/.'},409);}
  const key=(isTop?'top5:':isLists?'lists:':'photo:')+proposal.companion;
  const prev=await db.prepare('SELECT body FROM companions_admin WHERE key=?').bind(key).first();
  const current=prev?JSON.parse(prev.body):{};
  let patch;
  try{const data=JSON.parse(proposal.payload);if(isTop&&!/^u:./.test(proposal.cid||''))throw Error('La propuesta no viene de una cuenta.');patch=isTop?{uid:proposal.cid.slice(2)}:isLists?normalizeLists(data.lists):photoProposalPatch(proposal.kind,data,current)}catch(e){return json({error:e.message},409)}
  // La foto subida a la guía se comparte antes de ponerla en la ficha, para que no salga rota.
  const {foto}=JSON.parse(proposal.payload);
  if(foto){const r=await resolverPersona(db,env,foto,true);if(r.error)return json({error:r.error},r.status);}
  const desired=JSON.stringify({...current,...patch}),updated=now();
  // Compare-and-swap to avoid losing edits made in the photo selector while moderating.
  // Both statements form a single atomic D1 batch; only close when the new photo state is persisted.
  const result=await db.batch([
    db.prepare("INSERT INTO companions_admin (key,body,updated) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM companion_proposals WHERE id=? AND status='open') ON CONFLICT(key) DO UPDATE SET body=excluded.body,updated=excluded.updated WHERE companions_admin.body=?").bind(key,desired,updated,id,prev?.body||''),
    db.prepare("UPDATE companion_proposals SET status='done',updated=? WHERE id=? AND status='open' AND EXISTS (SELECT 1 FROM companions_admin WHERE key=? AND body=?)").bind(updated,id,key,desired)
  ]);
  if(!result[1]?.meta?.changes)return json({error:'La selección cambió mientras revisabas. Recarga e inténtalo de nuevo.'},409);
  if(photoKinds.has(proposal.kind))await soltarViejas(db,env,current,{...current,...patch}).catch(e=>console.error('fotos:',e?.message));
  if(patch.avatar!==undefined)await sweepAvatars(db,proposal.companion,patch.avatar).catch(e=>console.error('avatar:',e?.message));
  if(isTop)await autoLink(db).catch(e=>console.error('fichas:',e?.message)); // comprobada una vez, queda enlazada para todo
  return json({ok:true, notification:quiet?null:await notifyCommunityAccepted(db,proposal.cid,'companion')});
}

// Portadas de eventos y expediciones: pendientes privadas, una única portada aprobada por viaje.
async function resolveCoverTarget(env,request,key){
  const read=async p=>{const r=await env.ASSETS.fetch(new URL('/data/'+p+'.json',request.url));return r.ok?await r.json():[];};
  const [events,archive,exps]=await Promise.all([read('eventos'),read('eventos-historico'),read('expediciones')]);
  return coverTarget(key,[...events,...archive],exps);
}
async function coverBody(request){
  const reader=request.body?.getReader();if(!reader)return null;
  let size=0;const chunks=[];while(true){
    const {value,done}=await reader.read();if(done)break;
    size+=value.byteLength;if(size>720000){await reader.cancel();return null;}chunks.push(value);
  }
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
  try{return JSON.parse(new TextDecoder().decode(bytes));}catch{return null;}
}
async function addCover(request,env,db){
  const b=await coverBody(request);
  if(!b)return json({error:'La propuesta es demasiado grande o no es válida.'},400);
  if(b.web)return json({ok:true,pending:true});
  const p=normalizeCoverProposal(b);if(p.error)return json({error:p.error},400);
  const target=await resolveCoverTarget(env,request,p.key);
  if(!target)return json({error:'El evento o expedición no está disponible.'},404);
  const ip=await ipHash(request);if(await limited(request,db,ip))return json({error:'Demasiados envíos seguidos.'},429);
  // Límite adicional por navegador: no acumular cientos de fotografías pendientes.
  const cid=await identity(request,env,p.cid);
  const pending=await db.prepare("SELECT COUNT(*) AS n FROM cover_proposals WHERE cid=? AND status='open'").bind(cid).first();
  if(pending.n>=5)return json({error:'Ya tienes cinco fotos pendientes de revisión.'},429);
  const stop=await pasar(request,env,db,'ruta',{cid});
  if(stop)return stop;
  const row=await db.prepare("INSERT INTO cover_proposals (target,label,url,jpeg,credit,title,source,email,status,created,ip,cid) VALUES (?,?,?,?,?,?,?,?,'open',?,?,?) RETURNING id")
    .bind(target.key,target.label,p.url,p.jpeg,p.credit,p.title,p.source,p.email,now(),ip,cid).first();
  // Sustituir una portada que ya hay lo decide el equipo.
  if(await isTrusted(db,cid)&&!await db.prepare("SELECT 1 AS x FROM cover_proposals WHERE target=? AND status='ok'").bind(target.key).first()
    &&await autoPublish(db,{kind:'cover',id:row.id,cid,publish:async()=>(await moderateCover(request,env,db,row.id,{status:'ok',quiet:true})).ok}))return json({ok:true,pending:false});
  await tell(request,db,{title:'Foto propuesta · '+target.label,body:'Nueva portada pendiente de revisar',url:'/admin/comunidad/'});
  return json({ok:true,pending:true});
}
async function listCovers(db){
  const {results}=await db.prepare("SELECT id,target,url,credit,title,source FROM cover_proposals WHERE status='ok' ORDER BY updated DESC,id DESC").all();
  const covers={};for(const row of results)if(!Object.hasOwn(covers,row.target))covers[row.target]=publicCoverRow(row);
  return json({covers});
}
async function coverList(db,open){
  const {results}=await db.prepare("SELECT id,target,label,url,credit,title,source,email,status,created AS date,updated,CASE WHEN jpeg<>'' THEN 1 ELSE 0 END AS uploaded FROM cover_proposals WHERE status "+(open?"= 'open'":"<> 'open'")+" ORDER BY id "+(open?"ASC LIMIT 500":"DESC LIMIT 100")).all();
  return results;
}
async function coverImage(db,id,admin=false){
  const row=await db.prepare("SELECT jpeg,status FROM cover_proposals WHERE id=?").bind(id).first();
  if(!row||!row.jpeg||(!admin&&row.status!=='ok'))return json({error:'Foto no disponible.'},404);
  return new Response(Uint8Array.from(atob(row.jpeg),c=>c.charCodeAt(0)),{headers:{'content-type':'image/jpeg','cache-control':'no-store','x-content-type-options':'nosniff'}});
}
/** Da o quita las gotas de una aportación tras cambiar su estado. Un fallo aquí no deshace la moderación: se avisa en la respuesta. */
async function award(request, env, db, kind, id, status, cat) {
  try { return { gotas: await settle(db, kind, id, status, sectionReader(env, request), { live: signupOpen(request, env), cat }) }; }
  catch (e) { console.error('gotas:', e?.message); return { awardError: true }; }
}

async function moderateCover(request,env,db,id,{status,quiet}){
  if(!['ok','rejected'].includes(status))return json({error:'Estado no válido.'},400);
  const proposal=await db.prepare("SELECT target,status,cid FROM cover_proposals WHERE id=?").bind(id).first();
  if(!proposal||!['open','ok'].includes(proposal.status)||status==='ok'&&proposal.status!=='open')return json({error:'La propuesta ya se ha revisado o no existe.'},409);
  if(status==='rejected'){
    await db.prepare("UPDATE cover_proposals SET status='rejected',updated=? WHERE id=? AND status IN ('open','ok')").bind(now(),id).run();
    return json({ok:true,...await award(request,env,db,'cover',id,status)});
  }
  if(!await resolveCoverTarget(env,request,proposal.target))return json({error:'El evento o expedición ya no es público.'},409);
  // Una aprobación sustituye la anterior de forma atómica; la foto antigua queda en el histórico privado.
  const changed=await db.batch([
    db.prepare("UPDATE cover_proposals SET status='superseded',updated=? WHERE target=? AND status='ok' AND EXISTS (SELECT 1 FROM cover_proposals WHERE id=? AND status='open')").bind(now(),proposal.target,id),
    db.prepare("UPDATE cover_proposals SET status='ok',updated=? WHERE id=? AND status='open'").bind(now(),id)
  ]);
  if(!changed[1]?.meta?.changes)return json({error:'La propuesta cambió mientras la revisabas.'},409);
  return json({ok:true, ...await award(request,env,db,'cover',id,status), notification:quiet?null:await notifyCommunityAccepted(db,proposal.cid,'cover')});
}

/** Aportaciones de la cuenta o, sin sesión, de este navegador (identificado por su cid). unlinked: las de este navegador que no están en la cuenta. */
async function mine(request, env, db) {
  const cid = new URL(request.url).searchParams.get('cid') || '';
  if (!/^[\w-]{16,64}$/.test(cid)) return json({ error: 'identificador no válido' }, 400);
  const who = await whoami(request, env);
  const hc = who?.id ? accountId(who.id) : await browserId(cid);
  const r = await db.prepare('SELECT sid, stars, scenery, ww, text, name, status, vale, COALESCE(updated, created) AS date FROM ratings WHERE cid = ? ORDER BY date DESC').bind(hc).all();
  const v = await db.prepare('SELECT v.sid, v.created AS date, (SELECT COUNT(*) FROM votes x WHERE x.sid = v.sid AND (x.vale = 1 OR x.cid = v.cid)) AS total FROM votes v WHERE v.cid = ? ORDER BY v.created DESC').bind(hc).all();
  const c = await db.prepare("SELECT sid, text, status, created AS date, CASE WHEN status = 'rejected' THEN note END AS note FROM corrections WHERE cid = ? ORDER BY id DESC").bind(hc).all();
  const p = await db.prepare('SELECT companion,label,kind,status,created AS date,updated FROM companion_proposals WHERE cid=? ORDER BY id DESC').bind(hc).all();
  const d = await db.prepare("SELECT sid,date AS day,status,created AS date,updated,CASE WHEN status='rejected' THEN note END AS note FROM descents WHERE cid=? ORDER BY id DESC").bind(hc).all();
  const hz = await db.prepare("SELECT sid, kind, place, day, status, created AS date, CASE WHEN status = 'rejected' THEN note END AS note FROM hazards WHERE cid = ? ORDER BY id DESC").bind(hc).all();
  const free = await db.prepare("SELECT sid, text, status, created AS date, CASE WHEN status = 'rejected' THEN note END AS note FROM comments WHERE cid = ? ORDER BY id DESC").bind(hc).all();
  const covers = await db.prepare('SELECT target,label,status,created AS date,updated FROM cover_proposals WHERE cid=? ORDER BY id DESC').bind(hc).all();
  const account = {};
  if (who?.id) {
    await proposalOwner(db);
    await catchUp(db, hc, sectionReader(env, request));
    const rows = (await awardsOf(db, [hc]))[hc], b = balance(rows, undefined, await spentBy(db, who.id));
    account.gotas = { ...b, history: b.history.slice(0, 100) };
    account.badges = badgesOf(rows, (await badgeExtras(db, [hc]))[hc]);
    account.unlinked = await countOf(db, await browserId(cid));
    account.proposals = (await db.prepare("SELECT id, status, kind, sid, fields, created AS date, updated FROM proposals WHERE cid = ? ORDER BY id DESC LIMIT 100").bind(hc).all().catch(() => ({ results: [] }))).results.map(({ fields, ...x }) => {
      let f = {}; try { f = JSON.parse(fields) || {}; } catch { /* nada */ }
      const gotas = rows.filter((a) => a.kind === 'proposal' && a.ref === x.id).reduce((n, a) => n + a.points, 0);
      return { ...x, river: f.river || '', section: f.section || '', gotas };
    });
  }
  return json({ ...account, ratings: r.results, votes: v.results, corrections: c.results, companionProposals:p.results, descents:d.results, hazards: hz.results, comments: free.results, coverProposals:covers.results });
}

// ------------------------------------------------------------ administración
/** Motivo de un descarte: lo ve su autor en Mi guía. En los demás estados se borra. */
const reason = (status, note) => (status === 'rejected' && clean(note, 300)) || null;

/** quiet: sin avisar a su autor de que se ha aceptado, porque lo está viendo publicado (personas de confianza). */
async function moderateHazard(request, env, db, id, { status, note, quiet }) {
  if (!HAZARD_STATUSES.includes(status)) return json({ error: 'estado no válido' }, 400);
  const row = await db.prepare('SELECT cid, status FROM hazards WHERE id = ?').bind(id).first();
  if (!row) return json({ error: 'No encontrado' }, 404);
  if (row.status === status) return json({ ok: true });
  const r = await db.prepare('UPDATE hazards SET status = ?, note = ?, updated = ? WHERE id = ? AND status = ?').bind(status, reason(status, note), now(), id, row.status).run();
  if (!r.meta.changes) return json({ error: 'El estado ha cambiado.' }, 409);
  // Al publicarlo: de «rev» a la ficha, o al confirmar uno de una cuenta. Una sola vez.
  const told = row.status === 'rev' ? ['ok', 'open'].includes(status) : status === 'ok' && row.status === 'open' && !anonimo(row.cid);
  return json({ ok: true, ...await award(request, env, db, 'hazard', id, status), notification: !quiet && told ? await notifyCommunityAccepted(db, row.cid, 'hazard') : null });
}
async function moderateDescent(request, env, db, id, { status, note, quiet }) {
  if (!['open', 'ok', 'rejected'].includes(status)) return json({ error: 'estado no válido' }, 400);
  const row = await db.prepare('SELECT * FROM descents WHERE id=?').bind(id).first();
  if (!row) return json({error:'No encontrado'},404);
  if (row.status===status) return json({ok:true});
  const result = await db.prepare('UPDATE descents SET status=?,updated=?,note=? WHERE id=? AND status=?').bind(status,now(),reason(status,note),id,row.status).run();
  if (!result.meta.changes) return json({error:'El estado ha cambiado.'},409);
  const s = status === 'ok' ? await tramo(env, request, row.sid).catch(() => null) : null;
  if (status === 'ok') await descentApproved(db, row, s); else await descentWithdrawn(db, id);
  return json({ok:true, ...await award(request,env,db,'descent',id,status), notification:!quiet&&status==='ok' ? await notifyCommunityAccepted(db,row.cid,'descent',approvedText(row,s)) : null});
}

/** Lo enviado sin cuenta, para distinguirlo en la bandeja. */
const ANON = "CASE WHEN cid LIKE 'u:%' THEN 0 ELSE 1 END AS anon";
/** Estrellas sin comentario, votos y paladas sin cuenta: no se leen uno a uno, se dan por buenos o se descartan por tramo. */
const LIGHT = {
  stars: { table: 'ratings', ref: 'sid', where: "vale = 0 AND text = '' AND status = 'pending'", at: 'COALESCE(updated, created)', ok: "UPDATE ratings SET vale = 1, status = 'ok'", no: "UPDATE ratings SET status = 'rejected'" },
  vote: { table: 'votes', ref: 'sid', where: 'vale = 0', at: 'created', ok: 'UPDATE votes SET vale = 1', no: 'DELETE FROM votes' },
  paddle: { table: 'rio_paladas', ref: 'post', where: 'vale = 0', at: 'created', ok: 'UPDATE rio_paladas SET vale = 1', no: 'DELETE FROM rio_paladas' },
};
/** ips: desde cuántas conexiones. Muchos votos desde una sola, o todos en unos minutos, huelen a robot. */
async function lightList(db) {
  await ensureRio(db);
  const all = await Promise.all(Object.entries(LIGHT).map(async ([type, l]) => (await db.prepare(`SELECT ${l.ref} AS ref, COUNT(*) AS n, COUNT(DISTINCT ip) AS ips, MIN(${l.at}) AS since, MAX(${l.at}) AS until${type === 'stars' ? ', ROUND(AVG(stars), 1) AS avg' : ''} FROM ${l.table} WHERE ${l.where} GROUP BY ${l.ref} ORDER BY n DESC LIMIT 300`).all()).results.map((x) => ({ type, ...x }))));
  return all.flat();
}
/** items: [{ type, ref, until }]. until: solo lo que la persona tenía delante, no lo que haya llegado después. */
async function settleLight(db, { items, ok }) {
  if (typeof ok !== 'boolean' || !Array.isArray(items) || !items.length || items.length > 300 || items.some((x) => !Object.hasOwn(LIGHT, x?.type) || typeof x.ref !== 'string' || typeof x.until !== 'string')) return json({ error: 'Datos no válidos.' }, 400);
  await ensureRio(db);
  let n = 0;
  for (const x of items) { const l = LIGHT[x.type]; n += (await db.prepare(`${ok ? l.ok : l.no} WHERE ${l.ref} = ? AND ${l.where} AND ${l.at} <= ?`).bind(x.ref, x.until).run()).meta.changes; }
  return json({ ok: true, n });
}

/** Descartar en bloque lo pendiente. Sin avisar a nadie, y se puede volver a publicar una a una. block: además, no dejar enviar a esos navegadores y conexiones. */
const BULK = { hazard: ['hazards', "status IN ('rev', 'open')"], descent: ['descents', "status = 'open'"], correction: ['corrections', "status = 'open'"], comment: ['ratings', "status = 'pending'"], note: ['comments', "status = 'pending'"], proposal: ['proposals', "status = 'pending'"] };
async function rejectMany(request, env, db, { items, block }) {
  if (!Array.isArray(items) || !items.length || items.length > 100 || items.some((x) => !Object.hasOwn(BULK, x?.type) || !Number.isInteger(x.id))) return json({ error: 'Datos no válidos.' }, 400);
  if (items.some((x) => x.type === 'proposal') && !canRole((await whoami(request, env)).role, 'propuestas')) return json({ error: 'Tu acceso no incluye las rutas propuestas.' }, 403);
  let n = 0; const from = [];
  for (const { type, id } of items) {
    const [table, open] = BULK[type], row = await db.prepare(`SELECT cid${type === 'proposal' ? '' : ', ip'} FROM ${table} WHERE id = ? AND ${open}`).bind(id).first();
    if (!row) continue;
    n += (await db.prepare(`UPDATE ${table} SET status = 'rejected'${type === 'correction' ? '' : ', updated = ?2'} WHERE id = ?1 AND ${open}`).bind(...(type === 'correction' ? [id] : [id, now()])).run()).meta.changes;
    if (block && row.cid && anonimo(row.cid)) from.push(row.cid, row.ip);
    else if (block && !row.cid) from.push(row.ip);
  }
  return json({ ok: true, n, blocked: block ? await bloquear(db, from) : 0 });
}

/** Lo que pasó del tope. Las rutas son las de este archivo que aceptan «guardar». */
const APARTABLES = { rate, comment, correction, report, hazard, descent: addDescent, 'companion-proposal': companionProposal };
async function shield(env, db) {
  const { results } = await db.prepare("SELECT id, ruta, body, created FROM apartados ORDER BY ruta <> 'hazard', id LIMIT 200").all();
  return { paused: await enPausa(db), human: await probada(env, db), test: conTurnstile(env) ? sitekey(env) : null, held: results.map(({ body: raw, ruta, created, id }) => {
    const b = JSON.parse(raw), text = [ruta === 'report' && REPORT[b.why], b.what, b.quote, b.place, b.text, b.date, Array.isArray(b.companions) ? b.companions.join(', ') : b.companions, b.notes, b.hazards].filter((x) => typeof x === 'string' && x).join(' · ');
    return { id, type: ruta, sid: typeof b.sid === 'string' ? b.sid : '', text: text.slice(0, 300), date: created };
  }) };
}
/** ids: hasta 25 de una vez. do: 'pasar' a la lista normal o 'borrar'. */
async function heldAct(request, env, db, { ids, do: what }) {
  if (!['pasar', 'borrar'].includes(what) || !Array.isArray(ids) || !ids.length || ids.length > 25 || !ids.every(Number.isInteger)) return json({ error: 'Datos no válidos.' }, 400);
  let n = 0, error = '';
  for (const id of ids) {
    const x = await db.prepare('SELECT * FROM apartados WHERE id = ?').bind(id).first();
    if (!x) continue;
    if (what === 'pasar') {
      const again = repetir(new Request(new URL(`/api/community/${x.ruta}`, request.url), { method: 'POST', body: JSON.stringify({ ...JSON.parse(x.body), cid: x.cid }) }), { cid: x.cid, ip: x.ip });
      const r = await APARTABLES[x.ruta](again, env, db);
      if (!r.ok) { error = (await r.json().catch(() => ({}))).error || 'No se ha podido pasar.'; continue; }
    }
    await db.prepare('DELETE FROM apartados WHERE id = ?').bind(id).run();
    n++;
  }
  return json({ ok: true, n, error });
}

async function admin(request, env, db, route) {
  const u = new URL(request.url);
  if (request.method === 'GET' && route === 'admin') {
    const c = await db.prepare(`SELECT id, sid, stars, text, name, status, vale, COALESCE(updated, created) AS date, ${ANON} FROM ratings WHERE status = 'pending' AND text <> '' ORDER BY date`).all();
    const fixes = async (where) => (await db.prepare(`SELECT id, sid, text, email, status, created AS date, credit, note, ${ANON}, (SELECT h.status FROM hazards h WHERE h.id = corrections.hazard) AS hazardStatus, EXISTS (SELECT 1 FROM comments m WHERE m.correction = corrections.id AND m.status = 'ok') AS commented FROM corrections WHERE ${where}`).all()).results;
    const done = u.searchParams.get('all') === '1'
      ? (await db.prepare("SELECT id, sid, stars, text, name, status, COALESCE(updated, created) AS date FROM ratings WHERE status IN ('ok', 'rejected') AND text <> '' ORDER BY date DESC LIMIT 200").all()).results
      : [];
    const totals = await db.prepare("SELECT (SELECT COUNT(*) FROM ratings WHERE vale = 1) AS ratings, (SELECT COUNT(*) FROM ratings WHERE status = 'ok' AND text <> '') + (SELECT COUNT(*) FROM comments WHERE status = 'ok') AS comments, (SELECT COUNT(*) FROM votes WHERE vale = 1) AS votes").first();
    return json({ comments: c.results, notes: await commentList(db, "status = 'pending' ORDER BY id"), notesReviewed: done.length || u.searchParams.get('all') === '1' ? await commentList(db, "status <> 'pending' ORDER BY id DESC LIMIT 200") : [], corrections: await fixes("status = 'open' ORDER BY id"), correctionsAccepted: await fixes("status = 'accepted' ORDER BY id"), closed: await fixes("status NOT IN ('open', 'accepted') ORDER BY id DESC LIMIT 30"), reviewed: done, totals, hazards: await hazardList(db, "status IN ('rev', 'open') ORDER BY status = 'open', id"), hazardsActive: await hazardList(db, "status = 'ok' ORDER BY day DESC LIMIT 200"), hazardsClosed: await hazardList(db, "status IN ('gone', 'rejected') ORDER BY id DESC LIMIT 30"), descents: await descentList(db, "status = 'open' ORDER BY id"), descentsClosed: await descentList(db, "status <> 'open' ORDER BY id DESC LIMIT 30"), companionProposals:await proposalList(db,true), companionClosed:await proposalList(db,false), coverProposals:await coverList(db,true), coverClosed:await coverList(db,false), auto: await autoList(db).catch((e) => { console.error('confianza:', e?.message); return []; }), light: await lightList(db), shield: await shield(env, db) });
  }
  if (request.method === 'GET' && route === 'admin/new') {
    const since = u.searchParams.get('since') || new Date(Date.now() - 864e5).toISOString();
    const c = await db.prepare("SELECT id, sid, stars, text, name, COALESCE(updated, created) AS date FROM ratings WHERE status = 'pending' AND text <> '' AND COALESCE(updated, created) > ? ORDER BY date").bind(since).all();
    const k = await db.prepare('SELECT id, sid, text, email, created AS date FROM corrections WHERE created > ? ORDER BY id').bind(since).all();
    return json({ comments: c.results, corrections: k.results, descents: await descentList(db, 'created > ? ORDER BY id', since), companionProposals:await proposalList(db,true,since), now: now() });
  }
  if (request.method === 'POST' && route === 'admin/ligero') return settleLight(db, await body(request));
  if (request.method === 'POST' && route === 'admin/lote') return rejectMany(request, env, db, await body(request));
  if (request.method === 'POST' && route === 'admin/apartados') return heldAct(request, env, db, await body(request));
  if (request.method === 'POST' && route === 'admin/pausa') {
    const b = await body(request);
    if (typeof b.on !== 'boolean') return json({ error: 'Datos no válidos.' }, 400);
    await pausar(db, b.on);
    return json({ ok: true, paused: b.on });
  }
  const cover = route.match(/^admin\/cover\/(\d+)$/);
  if(request.method==='POST'&&cover)return moderateCover(request,env,db,Number(cover[1]),await body(request));
  const image = route.match(/^admin\/cover-photo\/(\d+)$/);
  if(request.method==='GET'&&image)return coverImage(db,Number(image[1]),true);
  const cp = route.match(/^admin\/companion\/(\d+)$/);
  if(request.method==='POST'&&cp)return moderateCompanion(request,env,db,Number(cp[1]),await body(request));
  const cr = route.match(/^admin\/credit\/(\w+)\/(\d+)$/);
  if (request.method === 'POST' && cr && creditKinds.includes(cr[1])) {
    const { credit } = await body(request);
    return await setCredit(db, cr[1], Number(cr[2]), credit) ? json({ ok: true, credit: cleanCredit(credit) }) : json({ error: 'No encontrado' }, 404);
  }
  const hz = route.match(/^admin\/hazard\/(\d+)$/);
  if (request.method === 'POST' && hz) {
    return moderateHazard(request, env, db, Number(hz[1]), await body(request));
  }
  // Corregir los textos de un descenso, p. ej. un comentario escrito en la casilla de obstáculos. No cambia estado ni gotas.
  const dt = route.match(/^admin\/descent\/(\d+)\/texts$/);
  if (request.method === 'POST' && dt) {
    const b = await body(request), id = Number(dt[1]);
    const row = await db.prepare('SELECT data FROM descents WHERE id=?').bind(id).first();
    if (!row) return json({ error: 'No encontrado' }, 404);
    const old = row.data || '{}';
    const r = await db.prepare("UPDATE descents SET data=?,updated=? WHERE id=? AND COALESCE(data,'{}')=?").bind(JSON.stringify(withTexts(JSON.parse(old), b)), now(), id, old).run();
    if (!r.meta.changes) return json({ error: 'El descenso ha cambiado. Recarga la página.' }, 409);
    return json({ ok: true });
  }
  const ds = route.match(/^admin\/descent\/(\d+)$/);
  if (request.method === 'POST' && ds) {
    return moderateDescent(request, env, db, Number(ds[1]), await body(request));
  }
  // Un peligro que llega como corrección: sale en la ficha sin esperar a la hoja, igual que si se hubiera enviado como aviso.
  const fh = route.match(/^admin\/correction\/(\d+)\/hazard$/);
  if (request.method === 'POST' && fh) {
    const id = Number(fh[1]), h = normalizeHazard(await body(request));
    if (h.error) return json({ error: h.error }, 400);
    const row = await db.prepare('SELECT sid, cid, credit, status, hazard, (SELECT h.status FROM hazards h WHERE h.id = corrections.hazard) AS live FROM corrections WHERE id = ?').bind(id).first();
    if (!row) return json({ error: 'No encontrado' }, 404);
    if (row.status === 'rejected') return json({ error: 'La corrección está descartada. Ábrela de nuevo primero.' }, 409);
    if (row.live === 'open' || row.live === 'ok') return json({ error: 'Ya está publicado como aviso de peligro.' }, 409);
    const hazard = await insertHazard(db, row.sid, h, { ip: '', cid: row.cid, credit: row.credit, at: now() });
    await db.prepare('UPDATE corrections SET hazard = ? WHERE id = ?').bind(hazard, id).run();
    return json({ ok: true, hazard });
  }
  // La corrección, también como comentario: lo revisa y recorta quien modera, así que sale ya publicado.
  const fc = route.match(/^admin\/correction\/(\d+)\/comment$/);
  if (request.method === 'POST' && fc) {
    const id = Number(fc[1]), b = await body(request), text = clean(b.text, COMMENT_MAX);
    if (text.length < 3) return json({ error: 'Escribe el comentario.' }, 400);
    const row = await db.prepare("SELECT sid, cid, status, EXISTS (SELECT 1 FROM comments m WHERE m.correction = corrections.id AND m.status = 'ok') AS commented FROM corrections WHERE id = ?").bind(id).first();
    if (!row) return json({ error: 'No encontrado' }, 404);
    if (row.status === 'rejected') return json({ error: 'La corrección está descartada. Ábrela de nuevo primero.' }, 409);
    if (row.commented || !await addComment(db, row.sid, { text, name: clean(b.name, 60).replace(/\n/g, ' '), status: 'ok', correction: id, cid: row.cid, at: now() })) return json({ error: 'Ya está publicada como comentario.' }, 409);
    return json({ ok: true });
  }
  const nt = route.match(/^admin\/note\/(\d+)$/);
  if (request.method === 'POST' && nt) {
    const { status, note } = await body(request);
    if (!COMMENT_STATUSES.includes(status)) return json({ error: 'estado no válido' }, 400);
    const r = await db.prepare('UPDATE comments SET status = ?, note = ?, updated = ? WHERE id = ?').bind(status, reason(status, note), now(), Number(nt[1])).run();
    return r.meta.changes ? json({ ok: true }) : json({ error: 'No encontrado' }, 404);
  }
  const m = route.match(/^admin\/(comment|correction)\/(\d+)$/);
  if (request.method === 'POST' && m) {
    const { status, note, cat } = await body(request);
    const allowed = m[1] === 'comment' ? ['ok', 'rejected', 'pending'] : ['open', 'accepted', 'done', 'rejected'];
    if (!allowed.includes(status)) return json({ error: 'estado no válido' }, 400);
    const table = m[1] === 'comment' ? 'ratings' : 'corrections';
    const id = Number(m[2]);
    const row = await db.prepare(`SELECT cid,status FROM ${table} WHERE id=?`).bind(id).first();
    if (!row) return json({error:'No encontrado'},404);
    if (row.status===status) return json({ok:true});
    const result = await (table === 'corrections'
      ? db.prepare('UPDATE corrections SET status=?,note=? WHERE id=? AND status=?').bind(status,reason(status,note),id,row.status)
      : db.prepare("UPDATE ratings SET status=?1, vale=CASE WHEN ?1='ok' THEN 1 ELSE vale END WHERE id=?2 AND status=?3").bind(status,id,row.status)).run();
    if (!result.meta.changes) return json({error:'El estado ha cambiado.'},409);
    return json({ok:true, ...(m[1]==='correction' ? await award(request,env,db,'correction',id,status,cat) : {}), notification: m[1]==='correction' && status==='done' ? await notifyCommunityAccepted(db,row.cid,'correction') : null});
  }
  return json({ error: 'no encontrado' }, 404);
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  await schema(db);
  const route = (params.path || []).join('/');
  const m = request.method;
  try {
    if(m==='GET'&&route==='covers')return listCovers(db);
    if(m==='POST'&&route==='cover-proposal')return addCover(request,env,db);
    const cover=route.match(/^cover-photo\/(\d+)$/);
    if(m==='GET'&&cover)return coverImage(db,Number(cover[1]));
    if (m === 'GET' && route === 'stats') return stats(db);
    if (m === 'GET' && route.startsWith('tramo/')) return tramoInfo(db, route.slice(6));
    if (m === 'GET' && route === 'descents') return allDescents(request, env, db);
    if (m === 'GET' && route.startsWith('descents/')) return publicDescents(request, env, db, route.slice(9));
    if (m === 'GET' && route.startsWith('credits/')) {
      const sid = route.slice(8);
      return SID.test(sid) ? json({ credits: await tramoCredits(db, sid, signupOpen(request, env)) }, 200, { 'cache-control': 'public, max-age=60' }) : json({ error: 'tramo no válido' }, 400);
    }
    if (m === 'GET' && route.startsWith('hazards/')) {
      const sid = route.slice(8);
      return SID.test(sid) ? json({ hazards: await publicHazards(db, sid) }) : json({ error: 'tramo no válido' }, 400);
    }
    if (m === 'POST' && route === 'hazard') return hazard(request, env, db);
    if (m === 'POST' && route === 'descent') return addDescent(request, env, db);
    if (m === 'GET' && route === 'mine') return mine(request, env, db);
    if (m === 'POST' && route === 'notice-preference') {
      const b = await body(request);
      if (!/^[\w-]{16,64}$/.test(String(b.cid||'')) || typeof b.endpoint!=='string' || b.endpoint.length>1000 || !b.endpoint.startsWith('https://') || (b.on!==undefined && typeof b.on!=='boolean')) return json({error:'Datos no válidos.'},400);
      const result=await noticePreference(db,await identity(request,env,b.cid),b.endpoint,b.on);
      if (!result) return json({error:'Activa primero los avisos en este dispositivo.'},400);
      return json(result,result.limit?409:200);
    }
    if (m === 'POST' && route === 'rate') return rate(request, env, db);
    if (m === 'POST' && route === 'comment') return comment(request, env, db);
    if (m === 'POST' && route === 'vote') return vote(request, env, db);
    if (m === 'POST' && route === 'companion-proposal') return companionProposal(request, env, db);
    if (m === 'POST' && route === 'correction') return correction(request, env, db);
    if (m === 'POST' && route === 'report') return report(request, env, db);
    if (route === 'admin' || route.startsWith('admin/')) {
      const no = await deny(request, env, 'comunidad');
      if (no) return no;
      return admin(request, env, db, route);
    }
    return json({ error: 'no encontrado' }, 404);
  } catch (e) {
    // Los fallos de la base de datos (p. ej. el tope diario de escrituras) llegan en inglés: a la persona, un texto claro.
    const text = String(e?.message || e);
    if (/D1_ERROR/.test(text)) { console.error('comunidad:', text); return json({ error: 'No se ha podido completar. Inténtalo más tarde.' }, 503); }
    return json({ error: text }, 500);
  }
}


