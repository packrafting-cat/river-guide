// Remanso: GET /api/rio (cuántas paladas y qué se ha relanzado) · POST /api/rio/palada { id, on, cid } · POST /api/rio/relanzar { id, on }.
// «Yo también estuve» (_lib/estuve.js): POST /api/rio/estuve { id, cid, person? | name? } · estuve/email { cid, email, lang }
//   · estuve/contar { id, cid, sid?, feel?, portage?, portages?, hazards?, notes? } la entrevista del final, sobre ese mismo descenso
//   · estuve/enlace { token } de quién es · estuve/acabar { token } o { cid }, con sesión · estuve/borrar { token }.
import { sha, whoami } from '../../_lib/auth.js';
import { identity } from '../../_lib/accounts.js';
import { pasar } from '../../_lib/escudo.js';
import { finish, forget, join, keepEmail, peek, tell } from '../../_lib/estuve.js';
import { ensureRio, findPost, paddle, readRio, relay } from '../../_lib/rio.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export async function onRequest({ request, env, params }) {
  const db = env.DB, [what = '', extra, rest] = params.path || [], m = request.method;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (rest !== undefined || !['', 'palada', 'relanzar', 'estuve'].includes(what) || (extra !== undefined && (what !== 'estuve' || !['email', 'contar', 'enlace', 'acabar', 'borrar'].includes(extra)))) return json({ error: 'no encontrado' }, 404);
  if (m !== (what ? 'POST' : 'GET')) return json({ error: 'método no permitido' }, 405);
  await ensureRio(db);
  if (!what) return json(await readRio(db));
  const t = await request.text(); let b;
  if (t.length > (extra === 'contar' ? 9000 : 1000)) return json({ error: 'demasiado grande' }, 413);
  try { b = JSON.parse(t) || {}; } catch { return json({ error: 'JSON no válido' }, 400); }
  if (what === 'estuve') {
    const who = extra && extra !== 'acabar' ? null : await whoami(request, env), found = extra ? null : await findPost(env, b.id);
    if (!extra && !found) return json({ error: 'Esa salida ya no está.' }, 404);
    const r = extra === 'contar' ? await tell(db, { b, cid: await identity(request, env, b.cid) }) : extra === 'email' ? await keepEmail(db, env, request, { b }) : extra === 'enlace' ? await peek(db, b.token) : extra === 'borrar' ? await forget(db, b.token) : extra === 'acabar' ? await finish(db, env, { b, who }) : await join(db, env, request, { ...found, b, who });
    if (r.stop) return r.stop;
    return r.error ? json({ error: r.error, ...(r.code ? { code: r.code } : {}) }, r.status) : json(r);
  }
  if (typeof b.on !== 'boolean' || !await findPost(env, b.id)) return json({ error: 'Esa salida ya no está.' }, 404);
  let r;
  if (what === 'palada') {
    const cid = await identity(request, env, b.cid), raw = request.headers.get('cf-connecting-ip');
    if (!cid) return json({ error: 'Falta el identificador.' }, 400);
    r = await paddle(db, b.id, b.on, { cid, ip: raw ? (await sha(`rg-rio:${raw}`)).slice(0, 24) : '', puerta: () => pasar(request, env, db, 'ligero', { cid }) });
    if (r.stop) return r.stop;
  } else {
    const who = await whoami(request, env);
    if (!who?.id) return json({ error: 'Entra con tu cuenta para relanzar.', code: 'cuenta' }, 401);
    r = await relay(db, b.id, b.on, { uid: who.id });
  }
  return r.error ? json({ error: r.error, ...(r.code ? { code: r.code } : {}) }, r.status) : json(r);
}
