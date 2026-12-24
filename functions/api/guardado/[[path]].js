/**
 * Lo que la cuenta guarda para todos sus dispositivos (_lib/guardado.js).
 *
 *   POST /api/guardado   { owner, doc, endpoint? } → { owner, doc, follows } junta los cambios de este navegador y devuelve todo.
 *                        owner: de qué cuenta era lo último que supo el navegador. Si era otra, no se guarda nada: { owner, doc, other: true }
 */
import { whoami } from '../../_lib/auth.js';
import { schema } from '../../_lib/push.js';
import { followHere, ownerTag, read, save } from '../../_lib/guardado.js';
import { empty } from '../../../public/js/guardado-modelo.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const MAX_BODY = 300e3;

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (params.path?.length) return json({ error: 'no encontrado' }, 404);
  if (request.method !== 'POST') return json({ error: 'método no permitido' }, 405);
  if (!env.EMAIL_SECRET) return json({ error: 'Todavía no está disponible.' }, 503);
  try {
    const who = await whoami(request, env);
    if (!who?.id) return json({ error: 'Entra en tu cuenta.' }, 401);
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'Demasiados datos.' }, 413);
    let b; try { b = JSON.parse(text) || {}; } catch { return json({ error: 'Datos no válidos.' }, 400); }
    const owner = await ownerTag(who.id);
    if (b.owner && b.owner !== owner) return json({ owner, doc: (await read(db, env, who.id))?.doc || empty(), other: true });
    // Los tramos seguidos no los dice el navegador: salen de los avisos del dispositivo.
    await save(db, env, who.id, { favs: b.doc?.favs, go: b.doc?.go, set: b.doc?.set });
    let follows = false;
    if (typeof b.endpoint === 'string' && b.endpoint) { await schema(db); follows = await followHere(db, env, who.id, b.endpoint); }
    return json({ owner, doc: (await read(db, env, who.id))?.doc || empty(), follows });
  } catch (e) { console.error('guardado:', e?.message); return json({ error: 'No se ha podido completar. Inténtalo más tarde.' }, 500); }
}
