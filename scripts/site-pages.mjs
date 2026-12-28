/**
 * Páginas estáticas para compartir y feed de novedades.
 *
 *  - public/t/<id>/index.html : una página por tramo con etiquetas Open Graph / Twitter, para
 *    que WhatsApp, Facebook, Telegram, X… muestren una tarjeta con título, descripción e imagen.
 *    Los robots de las redes no ejecutan JavaScript: leen las etiquetas. Las personas son
 *    llevadas al mapa con el tramo abierto (/?t=<id>) en cuanto se pinta el nombre del tramo.
 *  - public/feed.xml : feed Atom con los últimos tramos añadidos (fecha de primera aparición en
 *    data-cache/seen.json). Sirve para lectores RSS y como base para avisos de rutas nuevas.
 */
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { buildIndexPages } from './index-pages.mjs';
import { writeChallenge } from './challenge.mjs';
import { riverAddedDates } from './river-recent.mjs';
import { buildSectionPages, riverSlug, basinGroups, placeGroups, placeIndexable, importedPlaces } from './section-pages.mjs';
import { basinPath } from '../public/js/basins.js';
import { announcementTr } from './anuncio-idiomas.mjs';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtKm = (k) => String(k).replace('.', ',');

export function summary(s, tx = (x) => x) {
  const bits = [s.grade && `Grado ${s.grade}`, s.km && `${fmtKm(s.km)} km`, [s.region, s.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const text = [bits && tx(bits), s.description].filter(Boolean).join('. ');
  return text.length > 220 ? text.slice(0, 217).replace(/\s+\S*$/, '') + '…' : text;
}

/*
 * Lo que se ve entre la pantalla de arranque de la app (logo sobre #0b2230, la pone Android y dura hasta el primer pintado)
 * y el mapa. Va todo dentro de la página, sin pedir nada más, y con el mismo fondo, para que el arranque acabe cuanto antes.
 */
const OPENING_STYLE = '<style>html{background:#0b2230;color:#fff;font-family:system-ui,sans-serif;text-align:center}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center}main{padding:24px;max-width:480px}svg{width:88px;height:88px}h1{margin:20px 0 4px;font-size:30px;line-height:1.15}p{margin:6px 0;font-size:16px;color:#b9d0da}.s{font-size:20px;color:#fff}i{display:block;width:120px;height:3px;margin:26px auto 22px;border-radius:3px;background:linear-gradient(90deg,#1d4354 35%,#5fd0c5 50%,#1d4354 65%) 0/300% 100%;animation:m 1.2s linear infinite}@keyframes m{from{background-position:100% 0}to{background-position:0 0}}@media (prefers-reduced-motion:reduce){i{animation:none}}a{color:#b9d0da;font-size:14px}</style>';
const OPENING_LOGO = readFileSync(new URL('../public/img/favicon.svg', import.meta.url), 'utf8').trim().replace('<svg ', '<svg aria-hidden="true" ');
/** Se va al mapa después de pintar (el segundo cuadro). Si la pestaña está oculta no hay cuadros: ahí decide el reloj. */
const openingScript = (target) => `(function(){var f=0,g=function(){if(!f){f=1;location.replace(${JSON.stringify(target)})}};requestAnimationFrame(function(){requestAnimationFrame(g)});setTimeout(g,250)})()`;

export function sharePage(s, site) {
  const title = `${s.river} · ${s.section}`;
  const url = `${site}/t/${s.id}/`;
  const img = s.image ? s.image.replace(/=w\d+-h\d+(-p)?-no-gm$/, '=w1200-h630-p-no-gm') : `${site}/img/og-default.jpg`;
  const desc = summary(s) || 'Tramo de río para packraft y kayak en The River Guide by Packrafting.cat';
  const target = `/?t=${encodeURIComponent(s.id)}`;
  const facts = [s.grade && `Grado ${s.grade}`, s.km && `${fmtKm(s.km)} km`, s.region || s.country].filter(Boolean).join(' · ');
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
${OPENING_STYLE}
</head>
<body>
<main>
${OPENING_LOGO}
<h1>${esc(s.river)}</h1>
<p class="s">${esc(s.section)}</p>
${facts ? `<p>${esc(facts)}</p>\n` : ''}<i></i>
<a href="${esc(target)}">Abrir el tramo en el mapa</a>
</main>
<script>${openingScript(target)}</script>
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

/** Idiomas de la web: el castellano va sin prefijo (igual que public/js/i18n-core.js). */
const SITEMAP_LANGS = ['es', 'en', 'ca', 'fr', 'it', 'pl'];

/**
 * Fecha de última modificación de cada tramo para el sitemap: cambia cuando cambia el contenido
 * publicado de la ficha (huella en data-cache/lastmod.json). La primera vez se usa la fecha en que
 * apareció el tramo (seen.json).
 */
async function updateLastmod(sections, cacheFile, seen) {
  let prev = {};
  try { prev = JSON.parse(await readFile(cacheFile, 'utf8')); } catch { /* primera vez */ }
  const now = new Date().toISOString();
  const out = {};
  for (const s of [...sections].sort((a, b) => a.id.localeCompare(b.id))) {
    const h = createHash('sha1').update(JSON.stringify(s)).digest('hex').slice(0, 16);
    const p = prev[s.id];
    out[s.id] = p && p.h === h ? p : { h, t: p ? now : (seen[s.id] || now) };
  }
  await mkdir(path.dirname(cacheFile), { recursive: true });
  await writeIfChanged(cacheFile, JSON.stringify(out, null, 1) + '\n');
  return Object.fromEntries(Object.entries(out).map(([id, v]) => [id, v.t]));
}

/**
 * Cada página en los seis idiomas: una <url> por idioma y, en cada una, los enlaces hreflang a todas
 * las versiones (lo que recomienda Google para webs multiidioma). langs: qué idiomas lleva el archivo.
 * Va un archivo por idioma (sitemap-es.xml…) y sitemap.xml es el índice: Cloudflare Pages no admite
 * archivos de más de 25 MiB y, con seis idiomas juntos, se pasaría.
 */
export function sitemap(sections, site, lastmod, imported = [], langs = SITEMAP_LANGS) {
  const verified = sections.filter((s) => s.verified);
  const day = (t) => (t ? t.slice(0, 10) : '');
  const newest = (list) => list.map((s) => lastmod[s.id]).filter(Boolean).sort().pop();
  const all = newest(verified);
  const pages = [
    ...['/', '/guia/', '/rios/', '/tramos/', '/calendario/', '/quedadas/', '/estadisticas/', '/wrapped/', '/expediciones/', '/participa/', '/borradores/', '/fuentes/', '/material/', '/colaboradores/', '/libros/', '/app-antigua/', '/privacidad/', '/aviso-legal/', '/caudales/', '/reto/', '/podios/', '/gotas/'].map((p) => ({ p, t: all })),
  ];
  const byRiver = new Map();
  for (const s of verified) {
    const p = `/rios/${riverSlug(s)}/`;
    if (!byRiver.has(p)) byRiver.set(p, []);
    byRiver.get(p).push(s);
  }
  for (const [p, list] of byRiver) pages.push({ p, t: newest(list) });
  pages.push({ p: '/cuencas/', t: all });
  for (const [name, list] of basinGroups(verified)) pages.push({ p: basinPath(name), t: newest(list) });
  pages.push({ p: '/paises/', t: all });
  for (const g of placeGroups(sections)) {
    if (placeIndexable(g)) pages.push({ p: g.path, t: newest(g.list.filter((s) => s.verified)) });
    for (const r of g.regions.values()) if (placeIndexable(r)) pages.push({ p: r.path, t: newest(r.list.filter((s) => s.verified)) });
  }
  for (const g of importedPlaces(sections, imported)) pages.push({ p: g.path }); // países que solo tienen tramos de RiverMap
  for (const s of verified) pages.push({ p: s.page, t: lastmod[s.id] });
  // Tramos de RiverMap y ríos que solo tienen tramos suyos.
  for (const p of new Set(imported.map((s) => `/rios/${riverSlug(s)}/`))) if (!byRiver.has(p)) pages.push({ p });
  for (const s of imported) pages.push({ p: s.page });

  const loc = (lang, p) => `${site}${lang === 'es' ? '' : `/${lang}`}${p}`;
  const entry = ({ p, t }) => {
    const alts = SITEMAP_LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${esc(loc(l, p))}"/>`)
      .concat(`    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(loc('es', p))}"/>`).join('\n');
    return langs.map((l) => `  <url>\n    <loc>${esc(loc(l, p))}</loc>${t ? `\n    <lastmod>${day(t)}</lastmod>` : ''}\n${alts}\n  </url>`).join('\n');
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${pages.map(entry).join('\n')}
</urlset>
`;
}

export const sitemapIndex = (site) => `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${SITEMAP_LANGS.map((l) => `  <sitemap><loc>${site}/sitemap-${l}.xml</loc></sitemap>`).join('\n')}
</sitemapindex>
`;

export async function buildSitePages(sections, { publicDir, cacheDir, site, baseline, imported = [] }) {
  const { seen, fresh } = await updateSeen(sections, path.join(cacheDir, 'seen.json'), baseline);
  const tDir = path.join(publicDir, 't');
  let written = 0;
  for (const s of sections) if (await writeIfChanged(path.join(tDir, s.id, 'index.html'), sharePage(s, site))) written++;
  const ids = new Set(sections.map((s) => s.id));
  if (existsSync(tDir)) for (const d of await readdir(tDir)) if (!ids.has(d)) await rm(path.join(tDir, d), { recursive: true, force: true });
  await writeIfChanged(path.join(publicDir, 'feed.xml'), feed(sections, seen, site));
  await writeIfChanged(path.join(publicDir, 'data', 'river-added.json'), JSON.stringify(riverAddedDates(sections, seen, baseline), null, 2) + '\n');
  await writeChallenge(sections, { publicDir, writeIfChanged });
  await buildIndexPages(sections, { publicDir, site, writeIfChanged, imported });
  await buildSectionPages(sections, { publicDir, site, writeIfChanged, imported });
  const lastmod = await updateLastmod(sections, path.join(cacheDir, 'lastmod.json'), seen);
  await writeIfChanged(path.join(publicDir, 'sitemap.xml'), sitemapIndex(site));
  for (const l of SITEMAP_LANGS) await writeIfChanged(path.join(publicDir, `sitemap-${l}.xml`), sitemap(sections, site, lastmod, imported, [l]));
  return { written, fresh };
}

/**
 * Tramos verificados (Map = 1) que aún no se han anunciado. La primera vez se toma como línea
 * base todo lo que ya existe, para no enviar cientos de avisos.
 */
/**
 * Mensaje del aviso de tramos nuevos (también lo usa el aviso de ejemplo). Destino:
 *  - un solo tramo → su ficha · varios tramos → /tramos/ (lista de últimos tramos)
 *  - varios tramos, todos de ríos que no estaban en la guía → /rios/ (lista de últimos ríos)
 * `known`: tramos ya anunciados, para saber si el río es nuevo. `tr`: título y texto en los demás idiomas (anuncio-idiomas.mjs).
 */
export function announcementMessage(fresh, known = null) {
  const name = (s) => `${s.river} · ${s.section}`;
  const list = (names) => names.slice(0, 3).join(', ') + (names.length > 3 ? ` y ${names.length - 3} más` : '');
  const tr = (what) => announcementTr(what, summary);
  if (fresh.length === 1) return { tr: tr({ type: 'section', name: name(fresh[0]), s: fresh[0] }), title: `Nuevo tramo: ${name(fresh[0])}`, body: summary(fresh[0]) || 'Nuevo tramo en The River Guide by Packrafting.cat', url: fresh[0].page || `/t/${fresh[0].id}/` };
  const key = (s) => String(s.river || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const old = new Set((known || []).map(key));
  if (known && fresh.every((s) => !old.has(key(s)))) {
    const rivers = [...new Map(fresh.map((s) => [key(s), s.river])).values()];
    return rivers.length === 1
      ? { tr: tr({ type: 'river', n: fresh.length, name: rivers[0], names: fresh.map((s) => s.section) }), title: `Nuevo río: ${rivers[0]}`, body: `${fresh.length} tramos: ${list(fresh.map((s) => s.section))}`, url: '/rios/' }
      : { tr: tr({ type: 'rivers', n: rivers.length, names: rivers }), title: `${rivers.length} ríos nuevos en The River Guide`, body: list(rivers), url: '/rios/' };
  }
  return { tr: tr({ type: 'sections', n: fresh.length, names: fresh.map(name) }), title: `${fresh.length} tramos nuevos en The River Guide`, body: list(fresh.map(name)), url: '/tramos/' };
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
  return { ids: fresh.map((s) => s.id), message: announcementMessage(fresh, verified.filter((s) => done.has(s.id))) };
}
