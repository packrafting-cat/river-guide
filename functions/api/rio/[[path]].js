// El Río: GET /api/rio (cuántas paladas y qué se ha relanzado) · POST /api/rio/palada { id, on, cid } · POST /api/rio/relanzar { id, on }.
import { sha, whoami } from '../../_lib/auth.js';
import { identity } from '../../_lib/accounts.js';
import { ensureRio, isPost, paddle, readRio, relay } from '../../_lib/rio.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export async function onRequest({ request, env, params }) {
  const db = env.DB, [what = '', extra] = params.path || [], m = request.method;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (extra !== undefined || !['', 'palada', 'relanzar'].includes(what)) return json({ error: 'no encontrado' }, 404);
  if (m !== (what ? 'POST' : 'GET')) return json({ error: 'método no permitido' }, 405);
  await ensureRio(db);
  if (!what) return json(await readRio(db));
  const t = await request.text(); let b;
  if (t.length > 1000) return json({ error: 'demasiado grande' }, 413);
  try { b = JSON.parse(t) || {}; } catch { return json({ error: 'JSON no válido' }, 400); }
  if (typeof b.on !== 'boolean' || !await isPost(env, b.id)) return json({ error: 'Esa salida ya no está.' }, 404);
  let r;
  if (what === 'palada') {
    const cid = await identity(request, env, b.cid), raw = request.headers.get('cf-connecting-ip');
    if (!cid) return json({ error: 'Falta el identificador.' }, 400);
    r = await paddle(db, b.id, b.on, { cid, ip: raw ? (await sha(`rg-rio:${raw}`)).slice(0, 24) : '' });
  } else {
    const who = await whoami(request, env);
    if (!who?.id) return json({ error: 'Entra con tu cuenta para relanzar.', code: 'cuenta' }, 401);
    r = await relay(db, b.id, b.on, { uid: who.id });
  }
  return r.error ? json({ error: r.error, ...(r.code ? { code: r.code } : {}) }, r.status) : json(r);
}
