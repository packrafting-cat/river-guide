/**
 * Páginas estáticas para compartir y feed de novedades.
 *
 *  - public/t/<id>/index.html : una página por tramo con etiquetas Open Graph / Twitter, para
 *    que WhatsApp, Facebook, Telegram, X… muestren una tarjeta con título, descripción e imagen.
 *    Los robots de las redes no ejecutan JavaScript: leen las etiquetas. Las personas son
 *    redirigidas al instante al mapa con el tramo abierto (/?t=<id>).
 *  - public/feed.xml : feed Atom con los últimos tramos añadidos (fecha de primera aparición en
 *    data-cache/seen.json). Sirve para lectores RSS y como base para avisos de rutas nuevas.
 */
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { buildIndexPages } from './index-pages.mjs';
import { buildSectionPages, riverSlug } from './section-pages.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtKm = (k) => String(k).replace('.', ',');

export function summary(s) {
  const bits = [s.grade && `Grado ${s.grade}`, s.km && `${fmtKm(s.km)} km`, [s.region, s.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const text = [bits, s.description].filter(Boolean).join('. ');
  return text.length > 220 ? text.slice(0, 217).replace(/\s+\S*$/, '') + '…' : text;
}

function sharePage(s, site) {
  const title = `${s.river} · ${s.section}`;
  const url = `${site}/t/${s.id}/`;
  const img = s.image ? s.image.replace(/=w\d+-h\d+(-p)?-no-gm$/, '=w1200-h630-p-no-gm') : `${site}/img/og-default.jpg`;
  const desc = summary(s) || 'Tramo de río para packraft y kayak en The River Guide by Packrafting.cat';
  const target = `/?t=${encodeURIComponent(s.id)}`;
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · The River Guide by Packrafting.cat</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="article">
<meta property="og:site_name" content="The River Guide by Packrafting.cat">
<meta property="og:locale" content="es_ES">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="${esc(s.imageAlt || title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@packrafting_cat">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<script>location.replace(${JSON.stringify(target)});</script>
<style>body{font-family:system-ui,sans-serif;max-width:560px;margin:60px auto;padding:0 20px;color:#0f1f2a}a{color:#0d6f6a}</style>
</head>
<body>
<h1>${esc(title)}</h1>
<p>${esc(desc)}</p>
<p><a href="${esc(target)}">Abrir el tramo en el mapa de The River Guide</a></p>
</body>
</html>
`;
}

async function writeIfChanged(file, text) {
  const prev = existsSync(file) ? await readFile(file, 'utf8') : null;
  if (prev === text) return false;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  return true;
}

/** Fecha de primera aparición de cada tramo. Los existentes al crear la caché toman `baseline`. */
export async function updateSeen(sections, cacheFile, baseline) {
  const exists = existsSync(cacheFile);
  const seen = exists ? JSON.parse(await readFile(cacheFile, 'utf8')) : {};
  const now = new Date().toISOString();
  const fresh = [];
  for (const s of sections) {
    if (!seen[s.id]) { seen[s.id] = exists ? now : baseline; if (exists) fresh.push(s.id); }
  }
  for (const id of Object.keys(seen)) if (!sections.find((s) => s.id === id)) delete seen[id];
  const sorted = Object.fromEntries(Object.keys(seen).sort().map((k) => [k, seen[k]]));
  await mkdir(path.dirname(cacheFile), { recursive: true });
  await writeFile(cacheFile, JSON.stringify(sorted, null, 1) + '\n');
  return { seen, fresh };
}

function feed(sections, seen, site) {
  const items = sections.filter((s) => s.verified)
    .sort((a, b) => (seen[b.id] || '').localeCompare(seen[a.id] || '') || a.id.localeCompare(b.id))
    .slice(0, 50);
  const updated = items.length ? items.map((s) => seen[s.id]).sort().pop() : new Date().toISOString();
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="es">
  <title>The River Guide by Packrafting.cat · Nuevos tramos</title>
  <subtitle>Ríos y tramos para packraft y kayak añadidos a la guía</subtitle>
  <link href="${site}/feed.xml" rel="self"/>
  <link href="${site}/"/>
  <id>${site}/</id>
  <updated>${updated}</updated>
  <author><name>Packrafting.cat</name><uri>https://packrafting.cat</uri></author>
${items.map((s) => `  <entry>
    <title>${esc(`${s.river} · ${s.section}`)}</title>
    <link href="${esc(`${site}/t/${s.id}/`)}"/>
    <id>${esc(`${site}/t/${s.id}/`)}</id>
    <updated>${seen[s.id]}</updated>
    <summary>${esc(summary(s))}</summary>
  </entry>`).join('\n')}
</feed>
`;
}

export async function buildSitePages(sections, { publicDir, cacheDir, site, baseline }) {
  const { seen, fresh } = await updateSeen(sections, path.join(cacheDir, 'seen.json'), baseline);
  const tDir = path.join(publicDir, 't');
  let written = 0;
  for (const s of sections) if (await writeIfChanged(path.join(tDir, s.id, 'index.html'), sharePage(s, site))) written++;
  const ids = new Set(sections.map((s) => s.id));
  if (existsSync(tDir)) for (const d of await readdir(tDir)) if (!ids.has(d)) await rm(path.join(tDir, d), { recursive: true, force: true });
  await writeIfChanged(path.join(publicDir, 'feed.xml'), feed(sections, seen, site));
  await buildIndexPages(sections, { publicDir, site, writeIfChanged });
  await buildSectionPages(sections, { publicDir, site, writeIfChanged });
  const urls = [`${site}/`, `${site}/guia/`, `${site}/rios/`, `${site}/tramos/`, `${site}/calendario/`, `${site}/expediciones/`, `${site}/borradores/`, `${site}/fuentes/`, ...[...new Set(sections.filter((s) => s.verified).map((s) => `${site}/rios/${riverSlug(s)}/`))], ...sections.filter((s) => s.verified).map((s) => `${site}${s.page}`)];
  await writeIfChanged(path.join(publicDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>\n`);
  return { written, fresh };
}

/**
 * Tramos verificados (Map = 1) que aún no se han anunciado. La primera vez se toma como línea
 * base todo lo que ya existe, para no enviar cientos de avisos.
 */
/** Mensaje del aviso de uno o varios tramos nuevos (también lo usa el aviso de ejemplo). */
export function announcementMessage(fresh) {
  const name = (s) => `${s.river} · ${s.section}`;
  return fresh.length === 1
    ? { title: `Nuevo tramo: ${name(fresh[0])}`, body: summary(fresh[0]) || 'Nuevo tramo en The River Guide by Packrafting.cat', url: fresh[0].page || `/t/${fresh[0].id}/` }
    : { title: `${fresh.length} tramos nuevos en The River Guide`, body: fresh.slice(0, 3).map(name).join(', ') + (fresh.length > 3 ? ` y ${fresh.length - 3} más` : ''), url: '/' };
}

export async function pendingAnnouncements(sections, cacheDir) {
  const file = path.join(cacheDir, 'notified.json');
  const verified = sections.filter((s) => s.verified);
  if (!existsSync(file)) {
    await writeFile(file, JSON.stringify(verified.map((s) => s.id).sort(), null, 1) + '\n');
    return null;
  }
  const done = new Set(JSON.parse(await readFile(file, 'utf8')));
  const fresh = verified.filter((s) => !done.has(s.id));
  if (!fresh.length) return null;
  return { ids: fresh.map((s) => s.id), message: announcementMessage(fresh) };
}
