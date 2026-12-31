/**
 * Compañeros de ruta · datos privados para /admin/companeros/.
 *
 *   POST /api/companions/data       la sincronización deja aquí la lista completa (todos los nombres, texto libre,
 *                                   notas). Authorization: Bearer OIDC del workflow sync-data.yml (o ADMIN_TOKEN).
 *   GET  /api/companions/data       la lee el panel. Zona «companeros».
 *   GET  /api/companions/decisions  decisiones guardadas en el panel (publicar, avatar, fusiones, listas por fila).
 *   PUT  /api/companions/decisions  guarda las decisiones. Zona «companeros».
 *   GET  /api/companions/photos     avatar y galería elegidos por compañero; PUT los guarda. Zona «companeros».
 *   GET  /api/companions/albumes    álbum correcto de un descenso, puesto en el panel: { «fecha|río|tramo»: enlace }.
 *                                   PUT { key, url } guarda uno (url null lo quita). Zona «companeros».
 *   GET  /api/companions/sin-fotos  descensos descartados por no tener fotos; PUT { key, on }. Zona «companeros».
 *   GET  /api/companions/albumes-hoja  los que faltan por pasar a la hoja; POST { results } apunta cómo ha ido (sync-data.yml).
 *   GET  /api/companions/albumes-log   qué se pasó, cuándo y qué había antes. Zona «companeros».
 *   POST /api/companions/avatar/<id>          guarda el avatar ya recortado (JPEG) → { url }. Zona «companeros».
 *   GET  /api/companions/avatar/<id>/<huella> la imagen: pública solo si es el avatar actual de una ficha publicada.
 *   GET  /api/companions/source?u=  trae una foto de Google Fotos o del blog para recortarla. Zona «companeros».
 *   GET  /api/companions/salen/<id>  → { fotos: [{ url, title }] } donde el equipo ha dicho que sale, en /admin/favoritas/. Solo fichas publicadas.
 *   GET  /api/companions/public-lists  ríos favoritos y ríos donde quiere ir, aprobados para la ficha pública.
 *
 * Nada de lo demás es público: la web solo usa /data/companeros.json, con los compañeros que tienen Publicar = s.
 */
import { photoId, photoURL, normalizePhotoSelection, publicPhotoSelections } from '../../_lib/companion-photos.js';
import { fetchSource, isProposed, readAvatar, saveAvatar, sweepAvatars } from '../../_lib/companion-avatars.js';
import { salenEn } from '../../_lib/companion-salen.js';
import { publicLists } from '../../_lib/companion-lists.js';
import { allowed, deny } from '../../_lib/auth.js';
import { clearPublished, publishedHere, publishWithAvatar, settled, withdrawn } from '../../_lib/companion-publish.js';
import { sheetSynced } from '../../_lib/companeros-avisos.js';
import { inspectIngestOIDC } from '../../_lib/ingest-oidc.js';

const tripKey = (r) => [r.d, r.r, r.s].map((v) => v || '').join('|'); // la misma que en public/admin/companeros/fotos/albumes.js
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS companions_admin (key TEXT PRIMARY KEY, body TEXT, updated TEXT)').run();
}

export async function onRequest({ request, env, params, waitUntil }) {
  const db = env.DB;
  // Las ramas de prueba no tienen base de datos: las fotos de perfil, que ya son públicas, se leen de la guía publicada.
  const part = (params.path || [])[0], home = 'kayak-whitewater-river-guide.packrafting.cat';
  if (!db && request.method === 'GET' && ['public-photos', 'salen', 'avatar'].includes(part) && new URL(request.url).hostname !== home) { const r = await fetch(`https://${home}/api/companions/${params.path.map(encodeURIComponent).join('/')}`); return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'application/json', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=300' } }); }
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  const key = (params.path || [])[0] || '';
  if (!['data', 'decisions', 'photos', 'public-photos', 'salen', 'public-lists', 'avatar', 'source', 'publicar', 'albumes', 'albumes-hoja', 'albumes-log', 'sin-fotos'].includes(key)) return json({ error: 'no encontrado' }, 404);
  const m = request.method;

  if (m === 'POST' && key === 'data') {
    const admin = !!await allowed(request, env, 'companeros');
    const reason = admin ? null : await inspectIngestOIDC(request, 'companions', { env });
    const oidc = !admin && reason === null;
    if (!admin && !oidc) return json({ error: 'no autorizado', reason }, 401);
    const text = await request.text();
    if (text.length > 4_000_000) return json({ error: 'demasiado grande' }, 413);
    let data;
    try { data = JSON.parse(text); } catch { return json({ error: 'JSON no válido' }, 400); }
    const auth = oidc ? 'oidc' : 'admin';
    if (data?.probe === true) return json({ ok: true, auth });
    if (!Array.isArray(data?.companions) || !data.companions.length || !Array.isArray(data.rows)) return json({ error: 'Datos incompletos; se conserva la última sincronización' }, 400);
    await ensure(db);
    const updated = new Date().toISOString(), before = await db.prepare('SELECT body FROM companions_admin WHERE key = ?').bind('data').first();
    await db.prepare('INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated')
      .bind('data', text, updated).run();
    // Confirmación de lo que quedó guardado en D1 sin devolver nombres, notas ni otros datos privados.
    const saved = await db.prepare('SELECT body, updated FROM companions_admin WHERE key = ?').bind('data').first();
    if (!saved || saved.body !== text) return json({ error: 'No se pudo confirmar la escritura' }, 500);
    await clearPublished(db, settled(await publishedHere(db), data.companions));
    // Álbum que la hoja ya tiene: vuelve a mandar la hoja, y cambiarlo allí después no se deshace desde aquí.
    const has = new Set(data.rows.flatMap((r) => (r.albums || []).map((u) => tripKey(r) + ' ' + u)));
    for (const x of (await db.prepare("SELECT key, body FROM companions_admin WHERE key LIKE 'album:%'").all()).results || []) if (has.has(x.key.slice(6) + ' ' + JSON.parse(x.body))) await db.prepare('DELETE FROM companions_admin WHERE key = ? AND body = ?').bind(x.key, x.body).run();
    // Descensos nuevos de la hoja: se avisa a quien va en ellos y tiene cuenta.
    const told = sheetSynced(db, before?.body, data);
    if (waitUntil) waitUntil(told); else await told;
    return json({ ok: true, auth, companions: data.companions.length, rows: data.rows.length, updated: saved.updated });
  }
  // Fichas publicadas al ponerles avatar: las lee la sincronización, que las trata como «Publicar = s».
  if (key === 'publicar') {
    if (m !== 'GET') return json({ error: 'método no permitido' }, 405);
    const reason = await allowed(request, env, 'companeros') ? null : await inspectIngestOIDC(request, 'companions', { env });
    if (reason) return json({ error: 'no autorizado', reason }, 401);
    await ensure(db);
    return json({ ok: true, ids: await publishedHere(db) });
  }
  // Only confirmed photos for companions from the published Sheet roster are exposed.
  // Never return private album URLs or notes from this endpoint.
  const read = async (k) => {
    const row = await db.prepare('SELECT body FROM companions_admin WHERE key = ?').bind(k).first();
    return row?.body ? JSON.parse(row.body) : {};
  };
  const byPrefix = async (prefix) => {
    const rows = await db.prepare('SELECT key, body FROM companions_admin WHERE key LIKE ?').bind(prefix + '%').all();
    return Object.fromEntries((rows.results || []).map(x => [x.key.slice(prefix.length), JSON.parse(x.body)]));
  };
  const photos = () => byPrefix('photo:');
  // Lo usa la sincronización para escribir en la hoja (scripts/albumes-a-hoja.mjs).
  if (key === 'albumes-hoja') {
    if (m !== 'GET' && m !== 'POST') return json({ error: 'método no permitido' }, 405);
    const admin = !!await allowed(request, env, 'companeros'), reason = admin ? null : await inspectIngestOIDC(request, 'companions', { env });
    if (reason) return json({ error: 'no autorizado', reason }, 401);
    await ensure(db);
    const [albums, log] = await Promise.all([byPrefix('album:'), byPrefix('albumlog:')]);
    if (m === 'GET') return json({ ok: true, albums: Object.fromEntries(Object.entries(albums).filter(([k, u]) => !(log[k]?.ok && log[k].url === u))) });
    const b = await request.json().catch(() => null);
    if (!Array.isArray(b?.results) || b.results.length > 2000) return json({ error: 'resultado no válido' }, 400);
    const at = new Date().toISOString(), two = (v) => (Array.isArray(v) ? v.slice(0, 2).map(photoURL) : undefined);
    for (const x of b.results) {
      if (!albums[x?.key] || albums[x.key] !== x.url) continue; // cambiado o deshecho mientras tanto
      await db.prepare('INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated')
        .bind('albumlog:' + x.key, JSON.stringify({ at, url: x.url, ok: x.ok === true, row: Number(x.row) || undefined, before: two(x.before), after: two(x.after), problem: x.ok === true ? undefined : String(x.problem || '').slice(0, 20) }), at).run();
    }
    return json({ ok: true, auth: admin ? 'admin' : 'oidc' });
  }
  if (key === 'public-lists') {
    if (m !== 'GET') return json({ error: 'método no permitido' }, 405);
    await ensure(db);
    const [data, decisions, lists] = await Promise.all([read('data'), read('decisions'), byPrefix('lists:')]);
    return json(publicLists(lists, data.companions, decisions.comp));
  }
  if (key === 'public-photos') {
    if (m !== 'GET') return json({error: 'método no permitido'}, 405);
    await ensure(db);
    const [data, decisions, selected] = await Promise.all([read('data'),read('decisions'),photos()]);
    return json(publicPhotoSelections(selected, data.companions, decisions.comp));
  }
  if (key === 'salen') {
    if (m !== 'GET') return json({ error: 'método no permitido' }, 405);
    await ensure(db);
    const id = params.path[1], [data, decisions] = await Promise.all([read('data'), read('decisions')]);
    // Las mismas condiciones que las demás fotos públicas de la ficha.
    if (params.path.length !== 2 || !photoId(id) || !Object.hasOwn(publicPhotoSelections({ [id]: {} }, data.companions, decisions.comp), id)) return json({ error: 'no encontrado' }, 404);
    return json({ fotos: await salenEn(db, id, { companions: data.companions, decisions: decisions.comp, selection: await read('photo:' + id) }) });
  }
  if (key === 'avatar' && m === 'GET') {
    await ensure(db);
    const [, id, hash] = params.path;
    // Quien modera la comunidad ve también las que están por revisar.
    const admin = !!await allowed(request, env, 'companeros') || (!!await allowed(request, env, 'comunidad') && await isProposed(db, id, hash));
    const img = params.path.length === 3 ? await readAvatar(db, id, hash, admin) : null;
    if (!img) return json({ error: 'no encontrado' }, 404);
    return new Response(img, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': admin ? 'private, max-age=3600' : 'public, max-age=3600' } });
  }
  const no = await deny(request, env, 'companeros');
  if (no) return no;
  await ensure(db);

  if (key === 'source') {
    if (m !== 'GET') return json({ error: 'método no permitido' }, 405);
    const r = await fetchSource(new URL(request.url).searchParams.get('u'));
    if (r.error) return json({ error: r.error }, r.status);
    return new Response(r.body, { headers: { 'content-type': r.type, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=3600' } });
  }
  if (key === 'avatar') {
    if (m !== 'POST') return json({ error: 'método no permitido' }, 405);
    const id = params.path[1];
    if (params.path.length !== 2 || !photoId(id) || !(await read('data')).companions?.some((c) => c.id === id)) return json({ error: 'compañero no encontrado' }, 404);
    const r = await saveAvatar(db, id, request, new URL(request.url).searchParams.get('entera') === '1');
    return r.error ? json({ error: r.error }, r.status) : json({ ok: true, url: r.url });
  }

  if (key === 'sin-fotos') {
    if (m === 'GET') return json(await byPrefix('sinfotos:'));
    if (m !== 'PUT') return json({ error: 'método no permitido' }, 405);
    const b = await request.json().catch(() => null), k = typeof b?.key === 'string' ? b.key : '';
    if (!/^\d{4}-\d\d-\d\d\|/.test(k) || k.length > 400 || typeof b.on !== 'boolean') return json({ error: 'descenso no válido' }, 400);
    if (b.on && !(await read('data')).rows?.some((r) => tripKey(r) === k)) return json({ error: 'descenso no encontrado' }, 404);
    await (b.on ? db.prepare("INSERT INTO companions_admin (key, body, updated) VALUES (?, 'true', ?) ON CONFLICT(key) DO NOTHING").bind('sinfotos:' + k, new Date().toISOString()) : db.prepare('DELETE FROM companions_admin WHERE key = ?').bind('sinfotos:' + k)).run();
    return json({ ok: true });
  }
  if (key === 'albumes-log') return m === 'GET' ? json(await byPrefix('albumlog:')) : json({ error: 'método no permitido' }, 405);
  // Cada álbum, en su registro: dos pestañas abiertas no se pisan, como pasaría dentro de «decisions».
  if (key === 'albumes') {
    if (m === 'GET') return json(await byPrefix('album:'));
    if (m !== 'PUT') return json({ error: 'método no permitido' }, 405);
    const b = await request.json().catch(() => null), k = typeof b?.key === 'string' ? b.key : '', u = b?.url === null ? null : photoURL(b?.url);
    if (!/^\d{4}-\d\d-\d\d\|/.test(k) || k.length > 400 || (u !== null && !/^https:\/\/photos\.(app\.goo\.gl|google\.com)\/./.test(u))) return json({ error: 'álbum no válido' }, 400);
    if (u === null) await db.prepare('DELETE FROM companions_admin WHERE key = ?').bind('album:' + k).run();
    else {
      if (!(await read('data')).rows?.some((r) => tripKey(r) === k)) return json({ error: 'descenso no encontrado' }, 404);
      await db.prepare('DELETE FROM companions_admin WHERE key = ?').bind('albumlog:' + k).run();
      await db.prepare('INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated').bind('album:' + k, JSON.stringify(u), new Date().toISOString()).run();
    }
    return json({ ok: true });
  }

  if (key === 'photos') {
    if (m === 'GET') return json(await photos());
    if (m !== 'PUT') return json({error: 'método no permitido'}, 405);
    const text = await request.text();
    if (text.length > 100_000) return json({error:'demasiado grande'},413);
    let input;
    try { input = JSON.parse(text); } catch { return json({error:'JSON no válido'},400); }
    const id = input?.id, selection = normalizePhotoSelection(input?.selection);
    if (!photoId(id) || !selection) return json({error:'selección no válida'},400);
    const data = await read('data');
    if (!data.companions?.some(c=>c.id === id)) return json({error:'compañero no encontrado'},404);
    const record = 'photo:' + id;
    // Cada campo (avatar, galería, candidatas) se cambia por separado, sin tocar los demás.
    const keys = Object.keys(selection); // solo los que admite normalizePhotoSelection
    await db.prepare(`INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = json_set(companions_admin.body, ${keys.map((k) => `'$.${k}', json(?)`).join(', ')}), updated = excluded.updated`)
      .bind(record, JSON.stringify(selection), new Date().toISOString(), ...keys.map((k) => JSON.stringify(selection[k]))).run();
    const saved = await read(record);
    if (Object.hasOwn(selection, 'avatar')) await sweepAvatars(db, id, saved.avatar);
    const published = selection.avatar ? await publishWithAvatar(db, id, data) : false;
    return json({ok:true, selection:saved, published});
  }

  if (m === 'GET') {
    const r = await db.prepare('SELECT body, updated FROM companions_admin WHERE key = ?').bind(key).first();
    return new Response(r?.body || (key === 'data' ? '{"companions":[],"rows":[]}' : '{}'), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-updated': r?.updated || '' } });
  }
  if (m === 'PUT' && key === 'decisions') {
    const text = await request.text();
    if (text.length > 1_000_000) return json({ error: 'demasiado grande' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'JSON no válido' }, 400); }
    await db.prepare('INSERT INTO companions_admin (key, body, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, updated = excluded.updated')
      .bind('decisions', text, new Date().toISOString()).run();
    await clearPublished(db, withdrawn(await publishedHere(db), body?.comp));
    return json({ ok: true });
  }
  return json({ error: 'método no permitido' }, 405);
}

