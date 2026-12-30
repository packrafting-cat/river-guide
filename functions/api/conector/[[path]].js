/**
 * Permiso para el conector de Claude (/mcp). Reglas en _lib/conector.js.
 *
 *   POST   /api/conector/alta      Claude se presenta. No guarda nada: solo se admiten sus direcciones de vuelta
 *   POST   /api/conector/token     cambia el código o la renovación por tokens (formulario)
 *   POST   /api/conector/permitir  { client_id, redirect_uri, … } → { url } de vuelta a Claude     (responsable, passkey reciente)
 *   GET    /api/conector           conexiones y últimos cambios hechos desde Claude              (responsable)
 *   DELETE /api/conector/<id>      desconecta al momento                                         (responsable)
 */
import { FRESH_SECONDS, deny, ensureAuth, now, whoami } from '../../_lib/auth.js';
import { CALLBACKS, CLIENT, approve, connections, disconnect, ensureConector, exchange, readRequest } from '../../_lib/conector.js';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });

export async function onRequest({ request, env, params }) {
  const db = env.DB, [key = '', more] = params.path || [], m = request.method;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (more) return json({ error: 'no encontrado' }, 404);
  const text = m === 'POST' ? await request.text() : '';
  if (text.length > 10_000) return json({ error: 'demasiado grande' }, 413);
  const body = () => { try { const b = JSON.parse(text); return b && typeof b === 'object' ? b : {}; } catch { return {}; } };

  if (m === 'POST' && key === 'alta') {
    const uris = body().redirect_uris;
    if (!Array.isArray(uris) || !uris.length || !uris.every((u) => CALLBACKS.includes(u))) return json({ error: 'invalid_redirect_uri', error_description: 'Solo se puede conectar Claude.' }, 400);
    return json({ client_id: CLIENT, client_name: 'Claude', redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }, 201);
  }
  if (m === 'POST' && key === 'token') {
    await ensureAuth(db); await ensureConector(db);
    const r = await exchange(db, Object.fromEntries(new URLSearchParams(text)));
    return json(r, r.error ? 400 : 200);
  }

  const no = await deny(request, env, 'accesos');
  if (no) return no;
  await ensureConector(db);
  if (m === 'GET' && !key) return json(await connections(db));
  if (m === 'DELETE' && key) { await disconnect(db, key); return json({ ok: true }); }
  if (m === 'POST' && key === 'permitir') {
    const who = await whoami(request, env), b = body();
    if (!who.id) return json({ error: 'Entra con tu passkey, no con la clave de emergencia.' }, 403);
    if (now() - who.verified > FRESH_SECONDS) return json({ error: 'Confirma que eres tú para hacer este cambio.', code: 'verify' }, 403);
    const ask = readRequest(b, new URL(request.url).origin);
    if (ask.error) return json({ error: ask.error }, 400);
    return json({ url: await approve(db, who.id, ask, typeof b.state === 'string' ? b.state : '') });
  }
  return json({ error: 'no encontrado' }, 404);
}
