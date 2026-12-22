/**
 * Tracks GPX de Wikiloc guardados en la propia River Guide (sustituye subir el GPX a Drive y
 * pegar el enlace en la hoja). Se guardan en D1 como puntos [lat, lon, ele] y, si cabe, el archivo original.
 *
 *   GET  /api/gpx                → { gpx: { <wikilocId>: { n, pts, km, updated } } }   (público)
 *   GET  /api/gpx/<id>.json      → { id, name, pts: [[lat, lon, ele|null], …] }       (público)
 *   GET  /api/gpx/<id>.gpx       → el track como archivo GPX                          (público)
 *   GET  /api/gpx/<id>.kml       → el track como KML para Google Earth                (público)
 *   PUT  /api/gpx/<id>           → cuerpo: texto GPX                    (requiere ADMIN_TOKEN)
 *   DELETE /api/gpx/<id>         → borra                                (requiere ADMIN_TOKEN)
 *
 * Los «p<n>» (rutas aportadas en /proponer/) solo son públicos cuando la propuesta está aprobada o en la hoja,
 * y entonces sin horas ni datos del aparato. Antes, solo para un administrador o para su autor (cabecera
 * «x-proposal-key» con la clave de la propuesta); a los demás se les responde 404, como si no existiera.
 */
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const MAX_PTS = 20000;

async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS gpx (wid TEXT PRIMARY KEY, name TEXT, pts TEXT, n INTEGER, km REAL, updated TEXT)').run();
  // Archivo original tal cual (para la descarga y la copia en Drive), si cabe en una fila de D1.
  try { await db.prepare('ALTER TABLE gpx ADD COLUMN raw TEXT').run(); } catch { /* ya existe */ }
}
const RAW_MAX = 1.5e6;

function authorized(request, env) {
  const tok = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!env.ADMIN_TOKEN || !tok || tok.length !== env.ADMIN_TOKEN.length) return false;
  return crypto.subtle.timingSafeEqual
    ? crypto.subtle.timingSafeEqual(new TextEncoder().encode(tok), new TextEncoder().encode(env.ADMIN_TOKEN))
    : tok === env.ADMIN_TOKEN;
}

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
function dist(a, b) {
  const dla = rad(b[0] - a[0]), dlo = rad(b[1] - a[1]);
  const h = Math.sin(dla / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dlo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Extrae los puntos (trkpt o, si no hay, rtept) de un texto GPX. */
function parseGpx(t) {
  const pts = [];
  const tag = /<trkpt[\s>]/.test(t) ? 'trkpt' : 'rtept';
  const re = new RegExp(`<${tag}\\s+([^>]*?)(\\/>|>([\\s\\S]*?)<\\/${tag}>)`, 'g');
  for (const m of t.matchAll(re)) {
    const lat = Number((m[1].match(/lat\s*=\s*["']([^"']+)/) || [])[1]);
    const lon = Number((m[1].match(/lon\s*=\s*["']([^"']+)/) || [])[1]);
    const ele = Number(((m[3] || '').match(/<ele>\s*([^<]+)<\/ele>/) || [])[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      pts.push([+lat.toFixed(6), +lon.toFixed(6), Number.isFinite(ele) ? Math.round(ele * 10) / 10 : null]);
    }
  }
  const name = ((t.match(/<(?:trk|metadata)>[\s\S]*?<name>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/name>/) || [])[1] || '').trim().slice(0, 200);
  return { pts, name };
}

const xmlEsc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
// Ids numéricos = Wikiloc; «p<n>» = ruta aportada por un colaborador (/api/propuestas).
const srcUrl = (wid) => (/^p\d+$/.test(wid) ? 'https://kayak-whitewater-river-guide.packrafting.cat' : `https://www.wikiloc.com/wikiloc/view.do?id=${wid}`);
const srcLink = (wid) => `<link href="${srcUrl(wid)}"><text>${/^p\d+$/.test(wid) ? 'The River Guide' : 'Wikiloc'}</text></link>`;
function toGpx(wid, name, pts) {
  const seg = pts.map(([la, lo, e]) => `<trkpt lat="${la}" lon="${lo}">${e == null ? '' : `<ele>${e}</ele>`}</trkpt>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="The River Guide by Packrafting.cat" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${xmlEsc(name || `Wikiloc ${wid}`)}</name>${srcLink(wid)}</metadata>
<trk><name>${xmlEsc(name || `Wikiloc ${wid}`)}</name><trkseg>
${seg}
</trkseg></trk>
</gpx>
`;
}

/** El mismo track como KML (Google Earth): línea con altitud, embarque y desembarque. */
function toKml(wid, name, pts) {
  const n = xmlEsc(name || `Wikiloc ${wid}`);
  const coords = pts.map(([la, lo, e]) => `${lo},${la},${e == null ? 0 : e}`).join(' ');
  const [a, b] = [pts[0], pts[pts.length - 1]];
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${n}</name>
<description>The River Guide by Packrafting.cat · ${srcUrl(wid)}</description>
<Style id="track"><LineStyle><color>ffd9a71e</color><width>4</width></LineStyle></Style>
<Placemark><name>${n}</name><styleUrl>#track</styleUrl><LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><coordinates>${coords}</coordinates></LineString></Placemark>
<Placemark><name>Embarque</name><Point><coordinates>${a[1]},${a[0]},0</coordinates></Point></Placemark>
<Placemark><name>Desembarque</name><Point><coordinates>${b[1]},${b[0]},0</coordinates></Point></Placemark>
</Document></kml>
`;
}

/** Quita del archivo original lo que no hace falta publicar: horas, extensiones (pulso, aparato…) y metadatos. */
export function publicGpx(text) {
  return text.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<((?:[\w-]+:)?(?:extensions|metadata|time|author|email))(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/\1\s*>)/gi, '');
}
const PUBLIC = "('approved', 'imported')";
const isProposal = (wid) => /^p\d+$/.test(wid);
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Quién pide un «p<n>»: 'full' (administrador o autor), 'public' (ya aprobada) o null (no se enseña). */
async function access(db, request, env, wid) {
  if (!isProposal(wid)) return 'public';
  if (authorized(request, env)) return 'full';
  const p = await db.prepare('SELECT status, keyhash FROM proposals WHERE id = ?').bind(Number(wid.slice(1))).first().catch(() => null);
  if (!p) return null;
  const key = request.headers.get('x-proposal-key');
  if (key && p.keyhash === await sha(`rg-prop:${key}`)) return 'full';
  return ['approved', 'imported'].includes(p.status) ? 'public' : null;
}

export async function onRequest({ request, env, params }) {
  const db = env.DB;
  if (!db) return json({ error: 'falta la base de datos D1 (binding DB)' }, 500);
  await ensure(db);
  const raw = (params.path || [])[0] || '';
  const m = request.method;

  if (m === 'GET' && !raw) {
    const { results } = await db.prepare('SELECT wid, n, km, updated FROM gpx').all();
    const gpx = {};
    const open = authorized(request, env) ? null : new Set(((await db.prepare(`SELECT id FROM proposals WHERE status IN ${PUBLIC}`).all().catch(() => null))?.results || []).map((p) => `p${p.id}`));
    for (const r of results) if (!open || !isProposal(r.wid) || open.has(r.wid)) gpx[r.wid] = { n: r.n, km: r.km, updated: r.updated };
    return json({ gpx });
  }
  const [, wid, ext] = raw.match(/^(\d{3,12}|p\d{1,9})(?:\.(json|gpx|kml))?$/) || [];
  if (!wid) return json({ error: 'id de Wikiloc (o de propuesta «p<n>») no válido' }, 400);

  if (m === 'GET') {
    const who = await access(db, request, env, wid);
    if (!who) return json({ error: 'no encontrado' }, 404);
    const cache = who === 'full' ? 'private, no-store' : 'public, max-age=3600';
    const r = await db.prepare(`SELECT name, pts${ext === 'gpx' ? ', raw' : ''} FROM gpx WHERE wid = ?`).bind(wid).first();
    if (!r) return json({ error: 'no encontrado' }, 404);
    const pts = JSON.parse(r.pts);
    if (ext === 'kml') {
      return new Response(toKml(wid, r.name, pts), {
        headers: {
          'content-type': 'application/vnd.google-earth.kml+xml; charset=utf-8',
          'content-disposition': `attachment; filename="${/^p\d+$/.test(wid) ? 'river-guide' : 'wikiloc'}-${wid}.kml"`,
          'cache-control': cache,
        },
      });
    }
    if (ext === 'gpx') {
      return new Response(r.raw ? (isProposal(wid) && who !== 'full' ? publicGpx(r.raw) : r.raw) : toGpx(wid, r.name, pts), {
        headers: {
          'content-type': 'application/gpx+xml; charset=utf-8',
          'content-disposition': `attachment; filename="${/^p\d+$/.test(wid) ? 'river-guide' : 'wikiloc'}-${wid}.gpx"`,
          'cache-control': cache,
        },
      });
    }
    return json({ id: wid, name: r.name, pts });
  }

  if (!env.ADMIN_TOKEN) return json({ error: 'Falta la variable ADMIN_TOKEN en Cloudflare' }, 503);
  if (!authorized(request, env)) return json({ error: 'no autorizado' }, 401);

  if (m === 'PUT') {
    const text = await request.text();
    if (text.length > 30e6) return json({ error: 'GPX demasiado grande' }, 413);
    if (!/<gpx[\s>]/.test(text)) return json({ error: 'no es un GPX' }, 400);
    let { pts, name } = parseGpx(text);
    if (pts.length < 2) return json({ error: 'GPX sin puntos' }, 400);
    let km = 0;
    for (let i = 1; i < pts.length; i++) km += dist(pts[i - 1], pts[i]);
    if (pts.length > MAX_PTS) { const step = pts.length / MAX_PTS; pts = Array.from({ length: MAX_PTS }, (_, i) => pts[Math.floor(i * step)]).concat([pts[pts.length - 1]]); }
    await db.prepare('INSERT INTO gpx (wid, name, pts, n, km, updated, raw) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(wid) DO UPDATE SET name = excluded.name, pts = excluded.pts, n = excluded.n, km = excluded.km, updated = excluded.updated, raw = excluded.raw')
      .bind(wid, name, JSON.stringify(pts), pts.length, +km.toFixed(2), new Date().toISOString(), text.length <= RAW_MAX ? text : null).run();
    return json({ ok: true, id: wid, n: pts.length, km: +km.toFixed(2), name });
  }
  if (m === 'DELETE') {
    await db.prepare('DELETE FROM gpx WHERE wid = ?').bind(wid).run();
    return json({ ok: true });
  }
  return json({ error: 'método no permitido' }, 405);
}
