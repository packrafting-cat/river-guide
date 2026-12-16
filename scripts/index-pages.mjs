/**
 * Índices estáticos (buenos para SEO y para navegar sin mapa):
 *  - public/rios/index.html   : índice alfabético de ríos, con sus tramos.
 *  - public/tramos/index.html : índice de todos los tramos.
 * Solo incluye tramos verificados (Map = 1), los mismos que muestra el mapa por defecto.
 * La cabecera y el pie se copian de public/guia/index.html para no duplicar plantilla.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmtKm = (k) => (Math.round(k * 10) / 10).toString().replace('.', ',');
const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const letterOf = (s) => { const l = norm(s).charAt(0).toUpperCase(); return /[A-Z]/.test(l) ? l : '#'; };

function gradeColor(gmax) {
  if (!gmax) return '#8a97a0';
  if (gmax <= 2) return '#2f9e5b';
  if (gmax === 3) return '#2378c8';
  if (gmax === 4) return '#e0671f';
  return '#1b1b1b';
}
const badge = (s) => `<i class="gb" style="background:${gradeColor(s.gmax)}">${esc(s.grade || '–')}</i>`;
const blogMark = (s) => s.blogState === 'published' ? '<span class="bm pub" title="Con artículo en el blog">blog</span>'
  : s.blogState === 'draft' ? '<span class="bm draft" title="Artículo en construcción">en construcción</span>' : '';
const tLink = (s) => `/?t=${encodeURIComponent(s.id)}`;
const place = (s) => [s.region, s.country].filter(Boolean).join(', ');

async function template(publicDir, which) {
  const html = await readFile(path.join(publicDir, 'guia', 'index.html'), 'utf8');
  const head = html.slice(0, html.indexOf('<section class="hero-guide">'))
    .replace(' aria-current="page"', '')
    .replace(`href="/${which}/"`, `href="/${which}/" aria-current="page"`);
  const foot = html.slice(html.indexOf('<footer'));
  return { head, foot: foot.replace('<script type="module" src="/js/guia.js"></script>', '<script type="module" src="/js/indice.js"></script>') };
}

function meta(head, { title, desc, url }) {
  return head
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${esc(desc)}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
    .replace('<body class="page-guide">', '<body class="page-guide page-index">');
}

function hero(h1, lead, n, placeholder) {
  return `<section class="hero-guide hero-index">
    <div class="wrap">
      <p class="eyebrow">The River Guide by Packrafting.cat</p>
      <h1>${esc(h1)}</h1>
      <p class="lead">${lead}</p>
      <label class="idx-search"><span class="sr">Buscar</span>
        <input type="search" id="idx-q" placeholder="${esc(placeholder)}" autocomplete="off">
        <output id="idx-n">${n}</output>
      </label>
    </div>
  </section>`;
}

const SORT_BAR = `<div class="idx-tools" id="idx-tools">
      <label>Ordenar por
        <select id="idx-sort">
          <option value="rio">Río (A–Z)</option>
          <option value="dif-asc">Dificultad: de fácil a difícil</option>
          <option value="dif-desc">Dificultad: de difícil a fácil</option>
          <option value="km-desc">Distancia: más largos primero</option>
          <option value="km-asc">Distancia: más cortos primero</option>
          <option value="val">Mejor valorados</option>
        </select>
      </label>
      <label>Agrupar por
        <select id="idx-group">
          <option value="letra">Inicial del río</option>
          <option value="dif">Dificultad</option>
          <option value="pais">País</option>
          <option value="region">País y región</option>
          <option value="blog">Artículo en el blog</option>
          <option value="no">Sin agrupar</option>
        </select>
      </label>
    </div>`;

const letterNav = (letters) => `<nav class="az" aria-label="Índice alfabético">${letters.map((l) => `<a href="#l-${l}">${l}</a>`).join('')}</nav>`;

function riversPage(rivers, total, t, site) {
  const letters = [...new Set(rivers.map((r) => r.letter))];
  const body = letters.map((L) => `<section class="az-group" id="l-${L}" data-group>
      <h2>${L}</h2>
      <div class="rivers">${rivers.filter((r) => r.letter === L).map((r) => `
        <details class="river" data-q="${esc(norm([r.name, ...r.places, ...r.list.map((s) => s.section)].join(' ')))}">
          <summary><b>${esc(r.name)}</b><small>${esc(r.places.join(' · '))}</small><span>${r.list.length} ${r.list.length === 1 ? 'tramo' : 'tramos'}${r.km ? ` · ${fmtKm(r.km)} km` : ''}</span></summary>
          <ul>${r.list.map((s) => `<li><a href="${tLink(s)}">${badge(s)}<span>${esc(s.section)}${s.km ? ` <small>${fmtKm(s.km)} km</small>` : ''}</span>${blogMark(s)}</a></li>`).join('')}</ul>
          <a class="river-map" href="/?${new URLSearchParams({ q: r.name })}">Ver el río ${esc(r.name)} en el mapa →</a>
        </details>`).join('')}
      </div>
    </section>`).join('\n');
  return meta(t.head, {
    title: 'Índice de ríos A–Z · The River Guide by Packrafting.cat',
    desc: `Índice alfabético de los ${rivers.length} ríos de la guía de packraft y kayak de Packrafting.cat, con sus ${total} tramos documentados.`,
    url: `${site}/rios/`,
  }) + hero('Índice de ríos', `${rivers.length} ríos ordenados alfabéticamente. Despliega un río para ver sus tramos o ábrelo en el mapa.`, `${rivers.length} ríos`, 'Filtra por río, país o tramo…')
    + `\n  <main class="wrap idx">\n    ${letterNav(letters)}\n    ${body}\n    <p class="idx-empty" hidden>No hay ríos que coincidan con la búsqueda.</p>\n  </main>\n\n  ` + t.foot;
}

function sectionsPage(list, rivers, t, site) {
  const letters = [...new Set(list.map((s) => letterOf(s.river)))];
  const body = letters.map((L) => `<section class="az-group" id="l-${L}" data-group>
      <h2>${L}</h2>
      <ol class="sections">${list.filter((s) => letterOf(s.river) === L).map((s) => `
        <li data-q="${esc(norm([s.river, s.section, s.region, s.country, s.putIn, s.takeOut, s.grade].join(' ')))}" data-r="${esc(norm(`${s.river} ${s.section || ''}`))}" data-gx="${s.gmax || ''}" data-gn="${s.gmin || ''}" data-km="${s.km || ''}" data-v="${s.rating || ''}" data-c="${esc(s.country || '')}" data-rg="${esc(s.region || '')}" data-b="${s.blogState === 'published' ? 1 : s.blogState === 'draft' ? 2 : 0}"><a href="${tLink(s)}">${badge(s)}<span><b>${esc(s.river)}</b> · ${esc(s.section)}<small>${esc([place(s), s.km && `${fmtKm(s.km)} km`].filter(Boolean).join(' · '))}</small></span>${blogMark(s)}</a></li>`).join('')}
      </ol>
    </section>`).join('\n');
  return meta(t.head, {
    title: 'Índice de tramos · The River Guide by Packrafting.cat',
    desc: `Los ${list.length} tramos de río para packraft y kayak documentados por Packrafting.cat: grado, kilómetros, país y crónica en el blog.`,
    url: `${site}/tramos/`,
  }) + hero('Índice de tramos', `${list.length} tramos de ${rivers.length} ríos. Ordénalos y agrúpalos como quieras; pulsa un tramo para abrir su ficha en el mapa.`, `${list.length} tramos`, 'Filtra por río, tramo, región, grado…')
    + `\n  <main class="wrap idx">\n    ${SORT_BAR}\n    <div id="idx-list">\n    ${letterNav(letters)}\n    ${body}\n    </div>\n    <p class="idx-empty" hidden>No hay tramos que coincidan con la búsqueda.</p>\n  </main>\n\n  ` + t.foot;
}

export async function buildIndexPages(sections, { publicDir, site, writeIfChanged }) {
  const list = sections.filter((s) => s.verified && s.river)
    .sort((a, b) => coll.compare(a.river, b.river) || coll.compare(a.section || '', b.section || ''));
  const byRiver = new Map();
  for (const s of list) {
    const key = norm(s.river).trim();
    if (!byRiver.has(key)) byRiver.set(key, { name: s.river, letter: letterOf(s.river), list: [], places: [], km: 0 });
    const r = byRiver.get(key);
    r.list.push(s);
    r.km += s.km || 0;
    if (s.country && !r.places.includes(s.country)) r.places.push(s.country);
  }
  const rivers = [...byRiver.values()];
  const [tr, ts] = [await template(publicDir, 'rios'), await template(publicDir, 'tramos')];
  let n = 0;
  if (await writeIfChanged(path.join(publicDir, 'rios', 'index.html'), riversPage(rivers, list.length, tr, site))) n++;
  if (await writeIfChanged(path.join(publicDir, 'tramos', 'index.html'), sectionsPage(list, rivers, ts, site))) n++;
  return n;
}
