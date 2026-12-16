/**
 * Vista de página completa (estáticas, buenas para SEO):
 *  - public/rios/<río>/<tramo>/index.html : ficha completa de un tramo, con mapa propio.
 *  - public/rios/<río>/index.html         : página del río con todos sus tramos.
 * La vista principal sigue siendo el mapa con la ficha lateral (/?t=<id>); desde una se pasa
 * a la otra con un botón. Los tramos sin verificar (Map ≠ 1) tienen página, pero «noindex».
 */
import { readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const fmtKm = (k) => String(Math.round(k * 10) / 10).replace('.', ',');
const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n)) : '');
const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const AT = '#4fb3d9';
function gradeColor(g) {
  if (!g) return '#8a97a0';
  if (g <= 2) return '#2f9e5b';
  if (g === 3) return '#2378c8';
  if (g === 4) return '#e0671f';
  return '#1b1b1b';
}
const colorFor = (s) => (s.flatwater ? AT : gradeColor(s.gmax));
const KIND = { river: 'Río', lake: 'Lago / embalse', sea: 'Mar' };
const LINKS = [
  ['blog', 'Artículo en el blog', 'primary'],
  ['wikiloc', 'Track en Wikiloc'],
  ['rivermap', 'Rivermap'],
  ['eauxVives', 'Eaux-Vives'],
  ['kayakingSpain', 'Kayaking Spain'],
  ['topoDirk', 'Topo Dirk©'],
  ['myMaps', 'Google My Maps'],
  ['video', 'Vídeo'],
  ['photos', 'Fotos'],
  ['photos2', 'Más fotos'],
];
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228';
const gPoint = (p) => `https://www.google.com/maps/search/?api=1&query=${p[0]},${p[1]}`;
const gRoute = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p[0]},${p[1]}`;

export const riverSlug = (s) => slug(s.river) || 'rio';
/** Ruta de la página completa: /rios/<río>/<tramo>/ (el tramo es el id fijo sin el prefijo del río). */
export function pagePath(s) {
  const r = riverSlug(s);
  const sub = s.id.startsWith(`${r}-`) && s.id.length > r.length + 1 ? s.id.slice(r.length + 1) : s.id;
  return `/rios/${r}/${sub}/`;
}

async function template(publicDir) {
  const html = await readFile(path.join(publicDir, 'guia', 'index.html'), 'utf8');
  return {
    head: html.slice(0, html.indexOf('<section class="hero-guide">')).replace(' aria-current="page"', ''),
    foot: html.slice(html.indexOf('<footer')),
  };
}

function withMeta(head, { title, desc, url, image, noindex, extraHead = '' }) {
  return head
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:type" content=")[^"]*/, '$1article')
    .replace(/(<meta property="og:image" content=")[^"]*/, `$1${esc(image)}`)
    .replace(/(<meta name="twitter:image" content=")[^"]*/, `$1${esc(image)}`)
    .replace('<link rel="stylesheet" href="/css/guia.css">', `<link rel="stylesheet" href="/css/guia.css">
  <link rel="stylesheet" href="/vendor/leaflet/leaflet.css">
  <link rel="stylesheet" href="/css/tramo.css">${noindex ? '\n  <meta name="robots" content="noindex">' : ''}${extraHead}`)
    .replace('<body class="page-guide">', '<body class="page-guide page-tramo">');
}

const ogImage = (s, site) => (s.image ? s.image.replace(/=w\d+-h\d+(-p)?-no-gm$/, '=w1200-h630-p-no-gm') : `${site}/img/og-default.jpg`);
const summary = (s) => {
  const bits = [s.grade && (s.flatwater ? 'Aguas tranquilas' : `Grado ${s.grade}`), s.km && `${fmtKm(s.km)} km`, [s.region, s.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const t = [bits, s.description].filter(Boolean).join('. ');
  return t.length > 200 ? t.slice(0, 197).replace(/\s+\S*$/, '') + '…' : t;
};
const pointLinks = (p) => `<span class="pt-links"><a class="mini" href="${gPoint(p)}" target="_blank" rel="noopener">Ver en Google Maps</a><a class="mini" href="${gRoute(p)}" target="_blank" rel="noopener">Cómo llegar</a></span>`;
const fmtDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function sectionPage(s, siblings, t, site) {
  const url = `${site}${s.page}`;
  const title = `${s.river} · ${s.section}`;
  const place = [s.area, s.region, s.country].filter(Boolean).join(', ');
  const mapHref = `/?t=${encodeURIComponent(s.id)}`;
  const riverHref = `/rios/${riverSlug(s)}/`;
  const crumbs = [
    ['/guia/', 'Guía'],
    s.country && [`/?${new URLSearchParams({ pais: s.country })}`, s.country],
    s.country && s.region && [`/?${new URLSearchParams({ pais: s.country, region: s.region })}`, s.region],
    [riverHref, s.river],
  ].filter(Boolean);
  const facts = [
    s.grade && ['Dificultad', `<span class="grade" style="background:${colorFor(s)}">${esc(s.flatwater ? 'AT · aguas tranquilas' : s.grade)}</span>`],
    s.km && ['Distancia', `${fmtKm(s.km)} km`],
    s.track && ['Por el cauce', `${fmtKm(s.track.km)} km`],
    s.duration && ['Duración', esc(s.duration)],
    ['Tipo', KIND[s.kind] + (s.craft === 'kayak' ? ' · kayak' : '')],
    s.rating && ['Valoración', `<span class="stars">${stars(s.rating)}</span>`],
    s.ratingWW && ['Aguas bravas', `<span class="stars">${stars(s.ratingWW)}</span>`],
    s.ratingScenery && ['Paisaje', `<span class="stars">${stars(s.ratingScenery)}</span>`],
    s.basin && ['Cuenca', esc(s.basin)],
    s.date && ['Descendido', esc(fmtDate(s.date))],
  ].filter(Boolean);
  const f = s.flow || {};
  const hasFlow = f.min || f.good || f.max || f.gauge;
  const draft = s.blogState === 'draft';
  const links = LINKS.filter(([k]) => s.links?.[k]).map(([k, label, cls]) =>
    k === 'blog' && draft
      ? `<a class="btn draft" href="${esc(s.links[k])}" target="_blank" rel="noopener">${label} <small>· en construcción</small></a>`
      : `<a class="btn ${cls || ''}" href="${esc(s.links[k])}" target="_blank" rel="noopener">${label}</a>`).join('');
  const others = siblings.filter((x) => x.id !== s.id);
  const data = {
    id: s.id, start: s.start, end: s.end, track: !!s.track, color: colorFor(s),
    image: s.image, imageFull: s.imageFull, imageAlt: s.imageAlt || title, imageCaption: s.imageCaption,
    title, url,
  };
  const nav = [['#informacion', 'Información'], hasFlow && ['#caudal', 'Caudal'], ['#mapa', 'Mapa'], links && ['#enlaces', 'Enlaces'], others.length && ['#otros', 'Otros tramos'], ['#compartir', 'Compartir']].filter(Boolean);
  const share = (() => {
    const text = `${title} — The River Guide by Packrafting.cat`;
    const u = encodeURIComponent(url), tt = encodeURIComponent(text);
    return [['WhatsApp', `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, 'wa'], ['Telegram', `https://t.me/share/url?url=${u}&text=${tt}`, 'tg'],
      ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`, 'fb'], ['X', `https://x.com/intent/post?url=${u}&text=${tt}`, 'x']]
      .map(([n, h, c]) => `<a class="sh sh-${c}" href="${h}" target="_blank" rel="noopener">${n}</a>`).join('')
      + `<a class="sh" href="mailto:?subject=${tt}&amp;body=${encodeURIComponent(`${text}\n${url}`)}">Email</a><button class="sh" type="button" data-copy="${esc(url)}">Copiar enlace</button><button class="sh sh-native" type="button" data-native hidden>Más (Instagram…)</button>`;
  })();

  return withMeta(t.head, { title: `${title} · The River Guide`, desc: summary(s) || `Tramo de río para packraft y kayak: ${title}.`, url, image: ogImage(s, site), noindex: !s.verified }) + `
  <main class="tramo">
    ${s.image ? `<button type="button" class="tr-hero" data-gallery style="--hero-bg:url('${esc(s.image)}')" title="Ver la foto en grande"><img src="${esc(s.image)}" alt="${esc(data.imageAlt)}" referrerpolicy="no-referrer"><span class="hero-zoom" aria-hidden="true">⤢</span></button>` : '<div class="tr-hero tr-hero-empty"></div>'}
    <div class="wrap">
      <nav class="tr-crumbs" aria-label="Migas de pan">${crumbs.map(([h, l]) => `<a href="${esc(h)}">${esc(l)}</a>`).join('<span>›</span>')}<span>›</span><b>${esc(s.section)}</b></nav>
      <header class="tr-head">
        <div>
          <h1>${esc(s.river)} <span>· ${esc(s.section)}</span></h1>
          ${place ? `<p class="tr-place">${esc(place)}</p>` : ''}
        </div>
        <div class="tr-actions">
          <a class="btn primary" href="${mapHref}" data-to-map>Ver en el mapa</a>
          ${s.links?.blog ? `<a class="btn ${draft ? 'draft' : ''}" href="${esc(s.links.blog)}" target="_blank" rel="noopener">Artículo${draft ? ' <small>· en construcción</small>' : ''}</a>` : ''}
          <a class="btn" href="#compartir">Compartir</a>
        </div>
      </header>
      ${s.verified ? '' : '<p class="warn">Tramo pendiente de revisar por Packrafting.cat: datos orientativos.</p>'}
      <nav class="tr-jump" aria-label="En esta página">${nav.map(([h, l]) => `<a href="${h}">${l}</a>`).join('')}</nav>

      <div class="tr-grid">
        <div class="tr-main">
          <section id="informacion" class="tr-block">
            <dl class="facts tr-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
          </section>
          <section class="tr-block"><h2>Embarque y desembarque</h2>
            <p><b>Inicio:</b> ${esc(s.putIn || '—')} ${s.start ? pointLinks(s.start) : ''}</p>
            <p><b>Fin:</b> ${esc(s.takeOut || '—')} ${s.end ? pointLinks(s.end) : ''}</p>
          </section>
          ${s.description ? `<section class="tr-block"><h2>Descripción</h2><p>${esc(s.description)}</p></section>` : ''}
          ${s.highlights ? `<section class="tr-block"><h2>Rápidos y puntos de interés</h2><p>${esc(s.highlights)}</p></section>` : ''}
          ${hasFlow ? `<section id="caudal" class="tr-block"><h2>Caudal orientativo</h2>
            <div class="flow">${f.min ? `<span><small>Mín.</small>${esc(f.min)}</span>` : ''}${f.good ? `<span class="good"><small>Óptimo</small>${esc(f.good)}</span>` : ''}${f.max ? `<span><small>Máx.</small>${esc(f.max)}</span>` : ''}${f.units ? `<em>${esc(f.units)}</em>` : ''}</div>
            ${f.gauge ? `<p>Medidor: ${f.gaugeUrl ? `<a href="${esc(f.gaugeUrl)}" target="_blank" rel="noopener">${esc(f.gauge)} ↗</a>` : esc(f.gauge)}</p>` : ''}
          </section>` : ''}
          ${links ? `<section id="enlaces" class="tr-block"><h2>Enlaces y fuentes</h2><div class="links">${links}</div>${draft ? '<p class="draft-note">⚠️ El artículo de este tramo todavía es un borrador: puede estar incompleto o cambiar.</p>' : ''}</section>` : ''}
        </div>
        <aside class="tr-side">
          <section id="mapa" class="tr-block">
            <div id="tr-map" class="tr-map" role="img" aria-label="Mapa del tramo"></div>
            <p class="note">${s.track ? 'La línea azul sigue el cauce según OpenStreetMap; es orientativa. ' : ''}<a href="${mapHref}" data-to-map>Abrir en el mapa completo →</a></p>
          </section>
        </aside>
      </div>

      ${others.length ? `<section id="otros" class="tr-block"><h2>Otros tramos del ${esc(s.river)}</h2>
        <ol class="sections">${others.map((x) => `<li><a href="${esc(x.page)}"><i class="gb" style="background:${colorFor(x)}">${esc(x.grade || '–')}</i><span><b>${esc(x.section)}</b><small>${esc([[x.region, x.country].filter(Boolean).join(', '), x.km && `${fmtKm(x.km)} km`].filter(Boolean).join(' · '))}</small></span></a></li>`).join('')}</ol>
        <p><a href="${riverHref}">Todos los tramos del ${esc(s.river)} →</a></p>
      </section>` : ''}

      <section id="compartir" class="tr-block share-block"><h2>Compartir este tramo</h2><div class="share-row">${share}</div></section>
      ${s.source?.row ? `<p class="source">Origen de los datos: hoja de rutas de Packrafting.cat, pestaña «${esc(s.source.sheet)}», fila ${s.source.row}. <a href="${SHEET}&amp;range=A${s.source.row}" target="_blank" rel="noopener">Abrir fila</a> (solo editores)</p>` : ''}
      <p class="disclaimer">Información basada en la experiencia de los socios de Packrafting.cat. Los ríos cambian: consulta caudales y fuentes oficiales, y valora tu nivel antes de embarcar.</p>
    </div>
  </main>
  <script type="application/json" id="tramo-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
  <script src="/vendor/leaflet/leaflet.js"></script>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/tramo.js"></script>');
}

function riverPage(name, list, t, site) {
  const r = riverSlug(list[0]);
  const label = list[0].kind === 'river' ? `Río ${name}` : name;
  const url = `${site}/rios/${r}/`;
  const countries = [...new Set(list.map((s) => s.country).filter(Boolean))];
  const km = list.reduce((a, s) => a + (s.km || 0), 0);
  const img = list.find((s) => s.image);
  const verified = list.some((s) => s.verified);
  return withMeta(t.head, {
    title: `${label} en packraft y kayak · The River Guide`,
    desc: `${list.length} tramo${list.length > 1 ? 's' : ''} del río ${name} (${countries.join(', ')}) documentados por Packrafting.cat: dificultad, distancia, embarques y crónicas.`,
    url, image: img ? ogImage(img, site) : `${site}/img/og-default.jpg`, noindex: !verified,
  }) + `
  <main class="tramo">
    <section class="hero-guide hero-index"><div class="wrap">
      <p class="eyebrow"><a href="/rios/">Índice de ríos</a></p>
      <h1>${esc(label)}</h1>
      <p class="lead">${esc(countries.join(' · '))} · ${list.length} tramo${list.length > 1 ? 's' : ''}${km ? ` · ${fmtKm(km)} km` : ''}</p>
      <div class="cta"><a class="btn primary big" href="/?${new URLSearchParams({ q: name })}">Ver en el mapa</a></div>
    </div></section>
    <div class="wrap idx">
      <ol class="sections tr-river-list">${list.map((x) => `<li><a href="${esc(x.page)}"><i class="gb" style="background:${colorFor(x)}">${esc(x.grade || '–')}</i><span><b>${esc(x.section)}</b><small>${esc([[x.region, x.country].filter(Boolean).join(', '), x.km && `${fmtKm(x.km)} km`].filter(Boolean).join(' · '))}</small></span>${x.blogState === 'published' ? '<span class="bm pub">blog</span>' : x.blogState === 'draft' ? '<span class="bm draft">en construcción</span>' : ''}</a></li>`).join('')}</ol>
    </div>
  </main>
  ` + t.foot.replace('<script type="module" src="/js/guia.js"></script>', '');
}

export async function buildSectionPages(sections, { publicDir, site, writeIfChanged }) {
  const t = await template(publicDir);
  const byRiver = new Map();
  for (const s of sections) {
    s.page = s.page || pagePath(s);
    const r = riverSlug(s);
    if (!byRiver.has(r)) byRiver.set(r, []);
    byRiver.get(r).push(s);
  }
  let n = 0;
  const keep = new Set(['index.html']);
  for (const [r, list] of byRiver) {
    list.sort((a, b) => coll.compare(a.section || '', b.section || ''));
    keep.add(r);
    if (await writeIfChanged(path.join(publicDir, 'rios', r, 'index.html'), riverPage(list[0].river, list, t, site))) n++;
    for (const s of list) if (await writeIfChanged(path.join(publicDir, s.page, 'index.html'), sectionPage(s, list, t, site))) n++;
  }
  // Borra páginas de ríos y tramos que ya no existen.
  const rios = path.join(publicDir, 'rios');
  if (existsSync(rios)) {
    for (const d of await readdir(rios)) if (!keep.has(d)) await rm(path.join(rios, d), { recursive: true, force: true });
    for (const [r, list] of byRiver) {
      const subs = new Set(list.map((s) => s.page.split('/')[3]));
      for (const d of await readdir(path.join(rios, r))) if (d !== 'index.html' && !subs.has(d)) await rm(path.join(rios, r, d), { recursive: true, force: true });
    }
  }
  return n;
}
