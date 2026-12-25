/** Entrada solo de escritura del workflow de producción; no crea cuentas ni envía email. */
import { inspectIngestOIDC } from '../_lib/ingest-oidc.js';
import { normalizeMemberSheet, saveMemberSheet } from '../_lib/member-sheet.js';
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const reason = await inspectIngestOIDC(request, 'memberSheet', { env });
  if (reason) return json({ error: 'No autorizado', reason }, 401);
  if (!env.DB) return json({ error: 'Base de datos no disponible' }, 503);
  const text = await request.text();
  if (text.length > 200000) return json({ error: 'Datos demasiado grandes' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: 'JSON no válido' }, 400); }
  if (body?.probe === true) return json({ ok: true, auth: 'oidc' });
  const people = normalizeMemberSheet(body?.people);
  if (!people) return json({ error: 'Altas incompletas o duplicadas' }, 400);
  try {
    await saveMemberSheet(env.DB, env, people);
    return json({ ok: true, auth: 'oidc', count: people.length });
  } catch { return json({ error: 'No se pudo guardar la revisión' }, 500); }
}
