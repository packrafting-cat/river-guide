/**
 * Fotos subidas desde la guía (functions/_lib/fotos.js).
 *   GET    /api/fotos?ctx=tramo:<id>       → { fotos } públicas
 *   GET    /api/fotos/como?ctx=            → { client, casa: 'socio' | 'app' | '', google, club, directo, app, socio, iba, cuenta } cómo puede subir quien pregunta. iba: consta en ese descenso
 *   GET    /api/fotos/mias · /ver/<id>     las suyas (con cid si no hay cuenta) y la imagen de las que no son públicas
 *   GET    /api/fotos/ocultas              → { k } las que el equipo ha escondido de la app: el final de su dirección
 *   GET    /api/fotos/tuyas                → { fotos } en las que el equipo ha dicho que sale quien pregunta · PUT { src } «no soy yo»: quita su nombre
 *   POST   /api/fotos/club                 { code } el socio da el permiso de su cuenta, una vez · DELETE lo quita
 *   POST   /api/fotos/subir                { ctx, type, size, web, w, h, t, vis, pie, casa?, cid } → { id, orig, web } direcciones de subida. casa «app»: al Drive de la guía
 *   POST   /api/fotos/subir/<id>           { orig, web, cid } ya han llegado
 *   PUT    /api/fotos/<id>                 { vis?, pie?, cid } · DELETE /api/fotos/<id> { cid }
 * Equipo (zona «fotos»): GET /api/fotos/equipo por revisar · PUT /api/fotos/equipo/<id> { si } · DELETE /api/fotos/equipo/<id> la retira
 *              GET /api/fotos/llave · POST { accion: 'crear' | 'cambiar' | 'probar' | 'activar' | 'apagar' }   subir sin que el socio entre en Google
 * Responsable: GET · POST { code } /api/fotos/cuenta   la cuenta de Google de la guía
 */
import { FRESH_SECONDS, allowed, deny, now, sameOrigin, whoami } from '../../_lib/auth.js';
import { identity } from '../../_lib/accounts.js';
import { quitarDePersona } from '../../_lib/companion-subidas.js';
import { retirarSrc } from '../../_lib/cal-fotos.js';
import { googleOf } from '../../_lib/cuentas-google.js';
import { activar, crearLlave, delegada, estadoLlave, olvidar, tokenSocio } from '../../_lib/google-socios.js';
import { pasar } from '../../_lib/escudo.js';
import { isTrusted } from '../../_lib/confianza.js';
import { avisar, iba } from '../../_lib/fotos-descenso.js';
import { isMember } from '../../_lib/references.js';
import { clavesOcultas } from '../../_lib/ocultas.js';
import { fotosDe, noSoyYo } from '../../_lib/fotos-tuyas.js';
import { abrir, cambiar, cerrar, conectado, conectar, cuentaApp, desconectar, ensureFotos, ipOf, mias, pendientes, publicas, quitar, retirar, revisar, ver } from '../../_lib/fotos.js';

const json = (data, status = 200, cache = 'no-store') => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });
const dar = (r) => (r.error ? json({ error: r.error, code: r.code }, r.status || 400) : json(r));

export async function onRequest({ request, env, params }) {
  const db = env.DB, url = new URL(request.url), [que = '', id] = params.path || [], m = request.method;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  if (!sameOrigin(request)) return json({ error: 'no autorizado' }, 403);
  let b = {};
  if (m !== 'GET') {
    const t = await request.text();
    if (t.length > 60_000) return json({ error: 'demasiado grande' }, 413);
    try { b = JSON.parse(t || '{}') || {}; } catch { return json({ error: 'JSON no válido' }, 400); }
  }
  await ensureFotos(db);
  try {
    if (que === 'equipo') {
      const stop = await deny(request, env, 'fotos');
      if (stop) return stop;
      if (m === 'GET' && !id) return json(await pendientes(db));
      if (m === 'PUT' && id) return dar(await revisar(db, env, id, b.si === true));
      if (m === 'DELETE' && id) return dar(await retirar(db, env, id));
      return json({ error: 'no encontrado' }, 404);
    }
    if (que === 'cuenta') {
      const stop = await deny(request, env, 'accesos');
      if (stop) return stop;
      if (m === 'GET') return json({ client: env.GOOGLE_CLIENT_ID || '', secret: !!env.GOOGLE_CLIENT_SECRET, address: await cuentaApp(db) });
      if (m !== 'POST') return json({ error: 'método no permitido' }, 405);
      if (now() - (await whoami(request, env)).verified > FRESH_SECONDS) return json({ error: 'Confirma que eres tú para hacer este cambio.', code: 'verify' }, 403);
      return dar(await conectar(db, env, b.code));
    }
    if (que === 'llave') {
      const stop = await deny(request, env, 'accesos');
      if (stop) return stop;
      if (m === 'GET') return json(await estadoLlave(db));
      if (m !== 'POST') return json({ error: 'método no permitido' }, 405);
      const yo = await whoami(request, env);
      if (now() - yo.verified > FRESH_SECONDS) return json({ error: 'Confirma que eres tú para hacer este cambio.', code: 'verify' }, 403);
      if (b.accion === 'crear' || b.accion === 'cambiar') return json(await crearLlave(db, env, b.accion === 'cambiar'));
      if (b.accion === 'apagar') return json(await activar(db, false));
      if (b.accion !== 'probar' && b.accion !== 'activar') return json({ error: 'no encontrado' }, 404);
      // Solo con la cuenta de quien lo prueba. No se activa si no funciona.
      const address = yo.id && (await googleOf(db, env, yo.id))?.address;
      if (!address) return json({ error: 'Tu cuenta de la guía no tiene ninguna cuenta de @packrafting.cat.' }, 409);
      olvidar();
      try { await tokenSocio(db, env, address); } catch (e) { return json({ error: `No funciona todavía. ${String(e.message).slice(0, 300)}` }, 409); }
      return json({ ...(b.accion === 'activar' ? await activar(db, true) : await estadoLlave(db)), probada: address });
    }
    if (que === 'ocultas' && m === 'GET') return json(await clavesOcultas(db), 200, 'public, max-age=60');
    const who = await whoami(request, env), quien = await identity(request, env, m === 'GET' ? request.headers.get('x-rg-cid') : b.cid);
    if (que === 'tuyas') {
      if (!who?.id) return json({ error: 'Entra con tu passkey.' }, 401);
      return m === 'GET' ? json(await fotosDe(db, who.id)) : m === 'PUT' ? dar(await noSoyYo(db, who.id, b.src)) : json({ error: 'método no permitido' }, 405);
    }
    const google = async () => (env.GOOGLE_CLIENT_SECRET && who?.id && env.EMAIL_SECRET ? (await googleOf(db, env, who.id))?.address || '' : '');
    const socio = !!who?.id && await isMember(db, who.id);
    if (m === 'GET') {
      if (!que) return dar(await publicas(db, url.searchParams.get('ctx')));
      if (que === 'como') {
        const address = await google(), app = env.GOOGLE_CLIENT_SECRET && await cuentaApp(db);
        return json({ client: env.GOOGLE_CLIENT_ID || '', casa: address ? 'socio' : app ? 'app' : '', google: address, club: await conectado(db, quien, address), directo: !!address && await delegada(db), app: !!app, socio, ...(url.searchParams.has('ctx') ? { iba: await iba(db, env, who?.id, url.searchParams.get('ctx')) } : {}), cuenta: !!who?.id });
      }
      if (que === 'mias') return json(quien ? await mias(db, quien) : { fotos: [] });
      if (que === 'ver' && id) return await ver(db, env, id, { quien, equipo: !!await allowed(request, env, 'fotos'), comunidad: !!await allowed(request, env, 'comunidad') }) || json({ error: 'no encontrado' }, 404);
      return json({ error: 'no encontrado' }, 404);
    }
    if (!quien) return json({ error: 'Recarga la página y vuelve a intentarlo.' }, 401);
    if (que === 'club') {
      const address = await google();
      if (!address) return json({ error: 'Tu cuenta de la guía no tiene ninguna cuenta de @packrafting.cat. Escríbenos y lo miramos.' }, 403);
      return m === 'POST' ? dar(await conectar(db, env, b.code, quien, address)) : m === 'DELETE' ? dar(await desconectar(db, env, quien)) : json({ error: 'método no permitido' }, 405);
    }
    const directa = socio || await isTrusted(db, quien); // sin revisión: socios y personas de confianza
    // Quien iba en el descenso tampoco espera. De lo que sale sin revisar en un descenso se avisa al equipo, salvo que lo suba alguien del equipo.
    const yo = { quien, who, socio: directa, suya: (ctx) => iba(db, env, who?.id, ctx), aviso: async (f) => { if (!who || who.role === 'user') await avisar(db, f).catch((e) => console.error('aviso de fotos:', e?.message)); } };
    if (m === 'POST' && que === 'subir' && !id) { const stop = await pasar(request, env, db, 'foto', { cid: quien }); if (stop) return stop; }
    if (m === 'POST' && que === 'subir') return dar(id ? await cerrar(db, env, yo, id, b) : await abrir(db, env, { quien, who, ip: await ipOf(request), origin: url.origin, club: await conectado(db, quien, await google()) }, b));
    if (m === 'PUT' && que && !id) return dar(await cambiar(db, env, yo, que, b));
    if (m === 'DELETE' && que && !id) { const r = await quitar(db, env, quien, que); if (r.calendario && who?.id) await retirarSrc(db, who.id, r.calendario); if (r.persona) await quitarDePersona(db, r.persona, r.url, que); return dar(r.error ? r : { ok: true }); }
    return json({ error: 'no encontrado' }, 404);
  } catch (e) {
    console.error('fotos:', e?.message);
    return json({ error: 'Google Drive no ha respondido. Prueba dentro de un rato.' }, 502);
  }
}
