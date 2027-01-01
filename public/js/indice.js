// Índices de ríos (/rios/) y tramos (/tramos/): filtro en vivo, ordenar y agrupar.
// La página llega ya ordenada por río y agrupada por inicial (HTML estático, bueno para SEO); este script la reorganiza
// en el navegador. Son más de 2.000 fichas: se pintan primero las que se ven y el resto por tandas, en los ratos libres.
import { countryList, countRivers, placesOf, regionCountries, riverSlugOf } from './places.js';
import { mainZones } from './zonas.js';
import { novedadesWait } from './silueta.js?v=1';
import { PLACEHOLDER_LOGO, gradeClass } from './config.js';
const favSet = () => { try { return new Set(JSON.parse(localStorage.getItem('rg-favs')) || []); } catch { return new Set(); } };
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const coll = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const input = $('#idx-q');
const out = $('#idx-n');
const empty = $('.idx-empty');
const emptyText = empty?.textContent;
const isRivers = !!$('details.river');
let total = out ? out.textContent : '';
const params = new URLSearchParams(location.search);

// ------------------------------------------------------------- ordenar y agrupar
const sortSel = $('#idx-sort');
const groupSel = $('#idx-group');
const listBox = $('#idx-list');
// Cada fila: sus datos (`dataset`) y su elemento (`node`). Las importadas solo traen `html` hasta que toca pintarlas.
const rows = listBox ? $$('[data-q]', listBox).map((node) => ({ dataset: node.dataset, node })) : [];
const managed = !!(sortSel && groupSel && rows.length);

const num = (el, k) => (el.dataset[k] === '' || el.dataset[k] == null ? null : Number(el.dataset[k]));
const byRiver = (a, b) => (a.pos ?? 0) - (b.pos ?? 0) || coll.compare(a.dataset.r, b.dataset.r); // `pos`: puesto por orden alfabético (rank)
// Los que no tienen dato van siempre al final, sea cual sea el sentido.
const byNum = (k, dir) => (a, b) => {
  const x = num(a, k), y = num(b, k);
  if (x == null && y == null) return byRiver(a, b);
  if (x == null) return 1;
  if (y == null) return -1;
  return (x - y) * dir || byRiver(a, b);
};
const SORTS = {
  rio: byRiver,
  'dif-asc': (a, b) => byNum('gx', 1)(a, b) || byNum('gn', 1)(a, b),
  'dif-desc': (a, b) => byNum('gx', -1)(a, b) || byNum('gn', -1)(a, b),
  'km-desc': byNum('km', -1),
  'km-asc': byNum('km', 1),
  val: byNum('v', -1),
  paisaje: byNum('ps', -1),
  ww: byNum('ww', -1),
  com: byNum('cv', -1),
  votes: byNum('vt', -1),
};

const gradeGroup = (el) => {
  const g = num(el, 'gx');
  if (g === 0.5) return [0, 'Aguas tranquilas (AT)'];
  if (!g) return [9, 'Sin grado'];
  if (g <= 2) return [1, 'Grado I–II'];
  if (g === 3) return [3, 'Grado III'];
  if (g === 4) return [4, 'Grado IV'];
  return [5, 'Grado V o más'];
};
// Valoraciones de 1 a 5 (en ríos, media de sus tramos, redondeada como en la página del río).
const RATING_KEYS = { val: 'v', paisaje: 'ps', ww: 'ww' };
const starsOf = (el, k) => Math.round(num(el, RATING_KEYS[k]) || 0);
const ratingGroup = (k) => (el) => { const n = starsOf(el, k); return n ? [5 - n, '★'.repeat(n) + '☆'.repeat(5 - n)] : [9, 'Sin valorar']; };
const ratingSels = $$('select[data-rating]');
const srcSel = $('#idx-src');
const paisSel = $('#idx-pais');
const big = (n) => n.toLocaleString('es-ES', { useGrouping: 'always' });
const BLOG = { 1: [1, 'Con artículo en el blog'], 2: [2, 'Artículo en construcción'], 0: [3, 'Sin artículo todavía'], rm: [4, 'Importados de RiverMap'], wg: [5, 'Importados de whitewater.guide'] };
const countriesOf = (el) => (el.dataset.cs || el.dataset.c || 'Sin país').split('|');
const sourcesOf = (el) => (el.dataset.src || 'guia').split(' ');
const letter = (el) => { const l = el.dataset.r.charAt(0).toUpperCase(); return /[A-Z]/.test(l) ? l : '#'; };
const GROUPS = {
  letra: (el) => { const l = letter(el); return [l, l]; },
  dif: gradeGroup,
  // Un tramo puede salir en más de un país (Catalunya y España, ríos frontera…): lista de grupos.
  pais: (el) => countriesOf(el).map((c) => [c, c]),
  region: (el) => {
    if (el.dataset.z) { // por comunidad o región y por zona; en Catalunya, por provincia
      const at = placesOf({ c: el.dataset.c, cs: countriesOf(el), z: el.dataset.z.split('|') });
      const l = countriesOf(el).flatMap((x) => mainZones(at.filter(([c]) => c === x).map(([, z]) => z)).map((z) => `${x} · ${z}`));
      if (l.length) return l.map((k) => [k, k]);
    }
    const c = el.dataset.c, rg = el.dataset.rg, withRg = regionCountries(c, countriesOf(el), rg);
    const border = withRg.length === 1 && !countriesOf(el).includes(withRg[0]); // río frontera: región sin país claro
    return (border ? withRg : countriesOf(el)).map((x) => { const k = withRg.includes(x) ? `${x} · ${rg}` : x; return [k, k]; });
  },
  val: ratingGroup('val'),
  paisaje: ratingGroup('paisaje'),
  ww: ratingGroup('ww'),
  blog: (el) => BLOG[el.dataset.b] || BLOG[0],
  no: () => ['', ''],
};
// Al ordenar por dificultad, los grupos de dificultad siguen el mismo sentido.
const groupOrder = (g, s) => (g === 'dif' && s === 'dif-desc' ? -1 : 1);

const slug = (s) => norm(s.replace(/★+☆*/, (x) => `estrellas-${x.replace(/☆/g, '').length}`)).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

/** Comparar nombres con acentos es lento: se hace una vez y después se ordena por el puesto. */
let ranked = 0;
// Puesto de cada tramo en su río, de la fuente a la desembocadura (/data/orden-rios.json, scripts/river-order.mjs).
// Los nuestros ya llegan en ese orden en el HTML; hace falta para mezclarlos con los importados.
let riverPos = new Map();
const inRiver = (a, b) => (riverPos.has(a) && riverPos.has(b) ? riverPos.get(a) - riverPos.get(b) : 0);
rows.forEach((row, i) => riverPos.set(row.dataset.id, i));
function rank() {
  if (ranked === rows.length) return;
  for (const row of rows) row.pos = null;
  [...rows].sort((a, b) => (a.dataset.rn && b.dataset.rn ? coll.compare(a.dataset.rn, b.dataset.rn) || inRiver(a.dataset.id, b.dataset.id) : 0) || coll.compare(a.dataset.r, b.dataset.r)).forEach((row, i) => { row.pos = i; });
  ranked = rows.length;
}

// --------------------------------------------------------- pintar por tandas
const FIRST = 40, BATCH = 25; // de entrada, algo más de lo que cabe en una pantalla grande
const whenIdle = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 300 }) : (f) => setTimeout(() => f({ timeRemaining: () => 0 }), 16);
let jobs = [], paint = 0, waiting = false;

/** Elementos de unas filas; los que faltan se crean de una vez. */
function nodesOf(list) {
  const missing = list.filter((row) => !row.node);
  if (missing.length) {
    nodes(missing.map((row) => row.html).join('')).forEach((el, i) => { missing[i].node = el; missing[i].html = null; });
    if (!isRivers) missing.forEach(mark);
  }
  return list.map((row) => row.node);
}
function fill(job, n) {
  const list = job.items.slice(job.at, job.at + n), els = nodesOf(list.map((x) => x.row));
  job.at += list.length;
  job.box.append(...els.map((el, i) => {
    const { row, open } = list[i];
    if (isRivers) el.open = open;
    // Un tramo que sale en dos grupos (país): en el segundo va una copia, el mismo elemento no puede estar en dos sitios.
    if (row.paint === paint) return el.cloneNode(true);
    row.paint = paint;
    return el;
  }));
}
function fillRest() {
  if (waiting || !jobs.length) return;
  waiting = true;
  whenIdle((d) => {
    waiting = false;
    do {
      while (jobs.length && jobs[0].at >= jobs[0].items.length) jobs.shift();
      if (jobs.length) fill(jobs[0], BATCH);
    } while (jobs.length && d.timeRemaining() > 6);
    fillRest();
  });
}
/** Alto aproximado de un grupo sin pintar, para que la barra de desplazamiento y los saltos a una letra no bailen. */
function groupHeight(n, width) {
  const [min, gap, h] = isRivers ? [320, 10, 72] : [340, 8, 96];
  return Math.ceil(n / Math.max(1, Math.floor((width + gap) / (min + gap)))) * (h + gap) + 65;
}
// Al saltar a una letra que aún no está, se pinta en ese momento (y la anterior, que asoma por arriba).
listBox?.addEventListener('click', (e) => {
  const id = e.target.closest('.az a')?.getAttribute('href')?.slice(1), i = id ? jobs.findIndex((x) => x.id === id) : -1;
  if (i >= 0) for (const job of jobs.slice(Math.max(0, i - 1), i + 1)) fill(job, Infinity);
});

/** Filtra, ordena, agrupa y pinta la lista. */
function render() {
  const s = sortSel.value, g = groupSel.value, f = filters();
  rank();
  const found = rows.filter((row) => f.test(row.dataset)).sort(SORTS[s] || byRiver);
  const groups = new Map();
  found.forEach((row, i) => {
    const item = { row, open: f.words.length > 0 && i < 12 }, got = GROUPS[g](row);
    for (const [key, label] of Array.isArray(got[0]) ? got : [got]) {
      if (!groups.has(key)) groups.set(key, { key, label, items: [] });
      groups.get(key).items.push(item);
    }
  });
  const dir = groupOrder(g, s);
  // «Sin grado» / «Sin valorar» / «Sin país» siempre al final.
  const last = (x) => x.key === 9 || x.key === '~' || x.label === 'Sin país';
  const list = [...groups.values()].sort((a, b) => (last(a) - last(b)) ||
    (typeof a.key === 'number' ? (a.key - b.key) * dir : coll.compare(String(a.key), String(b.key))));

  const width = listBox.clientWidth, frag = document.createDocumentFragment();
  if (g !== 'no' && list.length > 1) {
    const nav = document.createElement('nav');
    nav.className = 'az' + (g === 'letra' ? '' : ' az-wide');
    nav.setAttribute('aria-label', 'Grupos');
    nav.innerHTML = list.map((x) => `<a href="#g-${slug(x.label)}">${esc(x.label)}</a>`).join('');
    frag.appendChild(nav);
  }
  paint++;
  jobs = [];
  let left = FIRST;
  for (const x of list) {
    const sec = document.createElement('section');
    sec.className = 'az-group';
    sec.dataset.group = '';
    sec.style.containIntrinsicSize = `auto ${groupHeight(x.items.length, width)}px`;
    if (g !== 'no') {
      sec.id = `g-${slug(x.label)}`;
      const h = document.createElement('h2');
      h.innerHTML = `${esc(x.label)} <small>${big(x.items.length)}</small>`;
      sec.appendChild(h);
    }
    const box = document.createElement(isRivers ? 'div' : 'ol'), job = { id: sec.id, box, items: x.items, at: 0 };
    box.className = isRivers ? 'rivers' : 'sections';
    if (left > 0) { fill(job, left); left -= job.at; }
    if (job.at < x.items.length) jobs.push(job);
    sec.appendChild(box);
    frag.appendChild(sec);
  }
  listBox.replaceChildren(frag);
  showCount(found.length, f);
  setParams({ orden: s === 'rio' ? '' : s, grupo: g === 'letra' ? '' : g, ...f.params });
  fillRest();
}

// ------------------------------------------------------------------------- filtro
/** Todos de una vez: Safari corta con un error si la dirección se cambia muchas veces seguidas. */
function setParams(o) {
  const url = new URL(location.href);
  for (const [k, v] of Object.entries(o)) if (v) url.searchParams.set(k, v); else url.searchParams.delete(k);
  if (url.href !== location.href) history.replaceState(null, '', url);
}

/** Lo que hay elegido ahora: `test` dice si una fila pasa. */
function filters() {
  const words = norm(input?.value).split(/\s+/).filter(Boolean);
  const img = $('#idx-img')?.value ?? '';
  const fav = $('#idx-fav')?.value === '1';
  const cp = $('#idx-cp')?.value || '';
  const favs = fav ? favSet() : null;
  const src = srcSel?.value || '', pais = paisSel?.value || '';
  const rated = ratingSels.filter((x) => x.value !== '').map((x) => [x.dataset.rating, Number(x.value)]);
  const test = (d) => {
    const el = { dataset: d };
    return words.every((w) => d.q.includes(w)) && (img === '' || d.img === img) && (!fav || favs.has(d.id)) && (!cp || (d.cp || '').split(' ').includes(cp))
      && (!src || sourcesOf(el).includes(src)) && (!pais || countriesOf(el).includes(pais))
      && rated.every(([k, min]) => (min ? starsOf(el, k) >= min : !starsOf(el, k)));
  };
  const params = { q: words.length ? input.value : '', fav: fav ? '1' : '', con: cp, fuente: src, pais, imagen: img === '1' ? 'con' : img === '0' ? 'sin' : '' };
  for (const x of ratingSels) params[`min-${x.dataset.rating}`] = x.value;
  return { words, fav, test, params, any: !!(words.length || img !== '' || fav || cp || src || pais || rated.length) };
}
function showCount(n, f) {
  if (out) out.textContent = f.any ? `${big(n)} de ${total}` : total;
  if (!empty) return;
  empty.hidden = n > 0;
  empty.textContent = f.fav && !n ? 'Todavía no tienes favoritos: pulsa «☆ Favorito» en la ficha de un tramo para guardarlo aquí.' : emptyText;
}
// Favoritos (★ en la tarjeta) y datos de la comunidad (valoración media y votos) para ordenar.
let community = null;
const favs = favSet();
function mark({ dataset, node }) {
  if (favs.has(dataset.id) && !$('.fav-mark', node)) $('.tags', node)?.insertAdjacentHTML('afterbegin', '<span class="fav-mark" title="En tus favoritos">★</span>');
}
function decorate(list) {
  for (const row of list) {
    const d = row.dataset, r = community?.r?.[d.id];
    if (row.node) mark(row); // las que faltan, al crearlas
    if (r) d.cv = r[1];
    if (community?.v?.[d.id]) d.vt = community.v[d.id];
  }
}
if (rows.length && !isRivers) {
  decorate(rows);
  fetch('/api/community/stats').then((r) => r.json()).then((st) => {
    community = st; decorate(rows);
    if (['com', 'votes'].includes(sortSel?.value)) render();
  }).catch(() => {});
}

if (managed) {
  if (SORTS[params.get('orden')]) sortSel.value = params.get('orden');
  if (GROUPS[params.get('grupo')]) groupSel.value = params.get('grupo');
  sortSel.addEventListener('change', render);
  groupSel.addEventListener('change', render);
}

if (managed && input) {
  const q = params.get('q');
  const imgSel = $('#idx-img');
  if (imgSel) {
    const v = params.get('imagen');
    imgSel.value = v === 'con' ? '1' : v === 'sin' ? '0' : '';
    imgSel.addEventListener('change', render);
  }
  const favSel = $('#idx-fav');
  if (favSel) { favSel.value = params.get('fav') === '1' ? '1' : ''; favSel.addEventListener('change', render); }
  for (const x of ratingSels) {
    const v = params.get(`min-${x.dataset.rating}`);
    if (v && [...x.options].some((o) => o.value === v)) x.value = v;
    x.addEventListener('change', render);
  }
  if (q) input.value = q;
  if (q || sortSel.value !== 'rio' || groupSel.value !== 'letra' || ratingSels.some((x) => x.value) || imgSel?.value || favSel?.value) render();
  input.addEventListener('input', render);
}

// ------------------------------------------------------- fuente y país (tramos de RiverMap y de whitewater.guide)
// Los importados no van en el HTML: son más del triple que los nuestros y se añaden aquí, desde /data/rivermap.json y /data/wwguide.json.
// Sus elementos se crean al pintarlos (nodesOf); hasta entonces solo son datos.
const kmText = (k) => (Math.round(k * 10) / 10).toString().replace('.', ',');
const row = (o, html) => ({ dataset: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v ?? '')])), node: null, html });
const gradeTag = (s) => `<i class="gb ${gradeClass(s)}" translate="no">${esc(s.g || '–')}</i>`;
// Sin foto, nuestro logo, como en los tramos de la guía. La fuente la dice su etiqueta (Sergi, 1/1/2027).
const THUMB = `<img class="th th-logo" src="${PLACEHOLDER_LOGO.replace(/=w[^/]*$/, '')}=w160-h160-c" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="64" height="48">`;
const TAG = { rivermap: '<span class="bm rm">RiverMap</span>', wwguide: '<span class="bm rm ww">whitewater.guide</span>' };
const srcOf = (s) => (s.ww ? 'wwguide' : 'rivermap');
const moreText = (src, n) => (src === 'wwguide' ? (n === 1 ? '1 tramo de whitewater.guide' : `${n} tramos de whitewater.guide`) : n === 1 ? '1 tramo de RiverMap' : `${n} tramos de RiverMap`);
const nodes = (html) => { const t = document.createElement('template'); t.innerHTML = html; return [...t.content.children]; };

function importedSections(list) {
  return list.map((s) => {
    const cs = countryList(s.c, s.cs);
    return row({ id: s.id, rn: norm(s.r), src: srcOf(s), q: norm([s.r, s.s, ...cs, ...(s.z || []), s.g].join(' ')), r: norm(`${s.r} ${s.s || ''}`), gx: s.g1, gn: s.g0, km: s.k, c: s.c, cs: cs.join('|'), rg: '', z: (s.z || []).join('|'), b: s.ww ? 'wg' : 'rm', img: 0 }, `<li data-id="${esc(s.id)}"><a class="card" href="/?t=${s.id}">${THUMB}<span class="cb"><span class="nm" translate="no"><b>${esc(s.r)}</b> · ${esc(s.s)}</span><small>${esc(cs.join(', '))}${s.k ? `<span translate="no"> · ${kmText(s.k)} km</span>` : ''}</small><span class="tags">${gradeTag(s)}${TAG[srcOf(s)]}</span></span></a></li>`);
  });
}
/** Un río que ya está en la guía no se repite: sus tramos importados se intercalan en su lista, en el orden del río. */
function importedRivers(list) {
  const groups = new Map(), own = new Map(rows.map((x) => [riverSlugOf(x.dataset.r), x.node])), added = [];
  for (const s of list) { const k = riverSlugOf(s.r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  for (const [slugName, l] of groups) {
    l.sort((a, b) => inRiver(a.id, b.id) || coll.compare(a.s || '', b.s || ''));
    const cs = [...new Set(l.flatMap((s) => countryList(s.c, s.cs)))], km = l.reduce((a, s) => a + (s.k || 0), 0), el = own.get(slugName);
    const items = l.map((s) => `<li data-id="${esc(s.id)}"><a href="/?t=${s.id}">${gradeTag(s)}<span translate="no">${esc(s.s)}${s.k ? ` <small>${kmText(s.k)} km</small>` : ''}</span>${TAG[srcOf(s)]}</a></li>`).join(''), srcs = ['rivermap', 'wwguide'].filter((k) => l.some((s) => srcOf(s) === k));
    const q = norm([l[0].r, ...cs, ...l.map((s) => s.s)].join(' '));
    if (el) {
      const all = [...new Set([...countriesOf(el), ...cs])];
      Object.assign(el.dataset, { src: ['guia', ...srcs].join(' '), cs: all.join('|'), q: `${el.dataset.q} ${q}` });
      $('summary small', el).textContent = all.join(' · ');
      $('summary', el).insertAdjacentHTML('beforeend', srcs.map((k) => `<em class="rm-more${k === 'wwguide' ? ' ww' : ''}">${moreText(k, l.filter((s) => srcOf(s) === k).length)}</em>`).join(''));
      const ul = $('ul', el);
      ul.insertAdjacentHTML('beforeend', items);
      ul.append(...[...ul.children].sort((a, b) => inRiver(a.dataset.id, b.dataset.id)));
    } else {
      added.push(row({ src: srcs.join(' '), cs: cs.join('|'), r: norm(l[0].r), q }, `<details class="river"><summary><b translate="no">${esc(l[0].r)}</b><small>${esc(cs.join(' · '))}</small><span>${l.length} ${l.length === 1 ? 'tramo' : 'tramos'}${km ? ` · ${kmText(km)} km` : ''}</span>${srcs.map((k) => `<em class="rm-more${k === 'wwguide' ? ' ww' : ''}">${k === 'wwguide' ? 'whitewater.guide' : 'RiverMap'}</em>`).join('')}</summary><ul>${items}</ul><p class="river-links">${srcs.includes('rivermap') ? `<a class="river-map" href="/rios/${slugName}/">Página del río →</a>` : ''}<a class="river-map" href="/?${new URLSearchParams({ q: l[0].r })}">Verlo en el mapa →</a></p></details>`));
    }
  }
  return added;
}
function fillCountries() {
  const n = new Map(), want = paisSel.value || params.get('pais') || '';
  for (const el of rows) for (const c of countriesOf(el)) n.set(c, (n.get(c) || 0) + 1);
  n.delete('Sin país');
  paisSel.replaceChildren(paisSel.options[0], ...[...n].sort((a, b) => coll.compare(a[0], b[0])).map(([c, k]) => new Option(`${c} (${big(k)})`, c)));
  if (n.has(want)) paisSel.value = want;
}
let importing = null;
/** Se piden una sola vez, y solo si se van a ver. Si falla, queda lo nuestro y se puede volver a intentar. */
const addImported = () => (importing ||= Promise.all([
  fetch('/data/rivermap.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  fetch('/data/orden-rios.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})), // sin el orden, los importados van al final
  fetch('/data/wwguide.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
]).then(([{ sections: rm }, order, { sections: wg = [] }]) => {
  const sections = rm.concat(wg);
  if (Object.keys(order).length) riverPos = new Map(Object.values(order).flatMap((ids) => ids.map((id, i) => [id, i])));
  const added = isRivers ? importedRivers(sections) : importedSections(sections);
  rows.push(...added);
  if (!isRivers) decorate(added);
  fillCountries();
}).catch(() => { importing = null; }));

if (managed && srcSel && paisSel) {
  const count = () => { total = isRivers ? `${big(countRivers(rows.map((el) => el.dataset.r)))} ríos` : `${big(rows.length)} tramos`; };
  const show = async () => { if (srcSel.value !== 'guia') await addImported(); count(); render(); };
  const want = params.get('fuente') ?? '';
  if ([...srcSel.options].some((o) => o.value === want)) srcSel.value = want;
  fillCountries();
  srcSel.addEventListener('change', show);
  paisSel.addEventListener('change', render);
  show();
  // En el móvil, el resto de filtros se abre con un botón.
  const more = $('#idx-more'), box = $('#idx-tools');
  const open = (on) => { box.classList.toggle('open', on); more.setAttribute('aria-expanded', String(on)); };
  more.addEventListener('click', () => open(!box.classList.contains('open')));
  if (['orden', 'grupo', 'imagen', 'fav', 'min-val', 'min-paisaje', 'min-ww'].some((k) => params.has(k))) open(true);
}

// ------------------------------------------------------------- filtro por compañero
// Solo los compañeros que han aceptado salir en la web (/data/companeros.json). Se oculta si no hay ninguno.
(async () => {
  const sel = $('#idx-cp');
  if (!sel || !managed) return;
  const list = await fetch('/data/companeros.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const present = new Set(rows.flatMap((x) => (x.dataset.cp ? x.dataset.cp.split(' ') : [])));
  const opts = list.filter((c) => present.has(c.id));
  sel.disabled = !opts.length;
  sel.closest('label').hidden = !opts.length;
  if (!opts.length) return;
  sel.insertAdjacentHTML('beforeend', opts.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join(''));
  const want = params.get('con');
  if (want && opts.some((c) => c.id === want)) sel.value = want;
  sel.addEventListener('change', render);
  if (sel.value) render();
})();


// Novedades: fecha de primera aparición (Atom) y fecha del descenso (calendario).
// No clonamos los atributos data-q del índice para no alterar su búsqueda ni sus recuentos.
function recentSelection(hits, mode, full) {
  const filtered = hits.filter(x => mode === 'all' || x.type === mode)
    .sort((a, b) => b.day.localeCompare(a.day) || b.date.localeCompare(a.date) || coll.compare(a.id, b.id));
  if (full || mode !== 'all') return filtered.slice(0, full ? 50 : 3);
  const top = filtered.slice(0, 3);
  // En el resumen mixto damos visibilidad a los dos tipos incluso si una tanda de altas ocupa las tres primeras posiciones.
  if (top.length === 3 && top.every(x => x.type === top[0].type)) {
    const other = filtered.find(x => x.type !== top[0].type);
    if (other) top[2] = other;
  }
  return top;
}
async function showRecentSections() {
  if (!listBox || isRivers || !/^\/(?:[a-z]{2}\/)?tramos\/?$/.test(location.pathname)) return;
  const full = params.get('ultimos') === '1';
  const base = location.pathname.endsWith('/') ? location.pathname : location.pathname + '/';
  const MODES = { all: 'Todas', new: 'Nuevos tramos', descent: 'Descensos' };
  let mode = Object.hasOwn(MODES, params.get('novedades')) ? params.get('novedades') : 'all';
  const section = $('#idx-recent');
  if (!section) return;
  section.setAttribute('aria-labelledby', 'idx-recent-heading');
  section.innerHTML = `<div class="idx-recent-head"><h2 id="idx-recent-heading">Últimas novedades</h2><a id="idx-recent-link" href="${esc(base + (full ? '' : '?ultimos=1'))}">${full ? 'Ver todos los tramos' : 'Ver todas las novedades'} →</a></div>
    <div class="idx-recent-modes" role="group" aria-label="Tipo de novedad">${Object.entries(MODES).map(([v, label]) => `<button type="button" class="idx-recent-mode" data-mode="${v}" aria-pressed="${v === mode}">${label}</button>`).join('')}</div>
    <div class="idx-recent-results" aria-live="polite">${novedadesWait()}</div>`;
  const byId = new Map(rows.map(row => [row.dataset.id, row]));
  const getCard = id => { const row = byId.get(id); return row && nodesOf([row])[0].querySelector('a.card'); };
  const [news, descents] = await Promise.allSettled([
    fetch('/feed.xml', { cache: 'no-cache' }).then(async response => {
      if (!response.ok) throw new Error('feed');
      const doc = new DOMParser().parseFromString(await response.text(), 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('feed');
      const hits = [];
      for (const entry of doc.getElementsByTagNameNS('*', 'entry')) {
        const idText = entry.getElementsByTagNameNS('*', 'id')[0]?.textContent || '';
        const id = idText.match(/\/t\/([a-z0-9-]+)\/$/)?.[1];
        const card = getCard(id);
        const date = entry.getElementsByTagNameNS('*', 'updated')[0]?.textContent || '';
        if (!card || hits.some(hit => hit.id === id) || !Number.isFinite(Date.parse(date))) continue;
        hits.push({ id, card, type: 'new', date, day: date.slice(0,10) });
      }
      return hits;
    }),
    fetch('/data/calendar.json', { cache: 'no-cache' }).then(async response => {
      if (!response.ok) throw new Error('calendar');
      const entries = await response.json();
      return entries.filter(e => !e.v && Number(e.n) > 0 && e.ok && /^\d{4}-\d{2}-\d{2}$/.test(e.d) && getCard(e.id))
        .map(e => ({ id: e.id, card: getCard(e.id), type: 'descent', date: e.d, day: e.d, descent: e }));
    })
  ]);
  const hits = [...(news.status === 'fulfilled' ? news.value : []), ...(descents.status === 'fulfilled' ? descents.value : [])];
  const result = section.querySelector('.idx-recent-results');
  function render() {
    const visible = recentSelection(hits, mode, full);
    const unavailable = (mode !== 'descent' && news.status === 'rejected') || (mode !== 'new' && descents.status === 'rejected');
    section.querySelectorAll('[data-mode]').forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.mode === mode));
    section.querySelector('#idx-recent-link').href = base + (full ? '' : '?ultimos=1' + (mode === 'all' ? '' : '&novedades=' + mode));
    result.replaceChildren();
    if (unavailable) {
      const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'No se han podido consultar todas las novedades.'; result.append(p);
    }
    if (!visible.length) {
      const p = document.createElement('p'); p.className = 'muted'; p.textContent = 'No hay novedades disponibles de este tipo.'; result.append(p);
      return;
    }
    if (full) {
      const p = document.createElement('p'); p.className = 'muted'; p.textContent = `${visible.length} últimas novedades · ordenadas por fecha`; result.append(p);
    }
    const list = document.createElement('ol');
    list.className = 'sections ' + (full ? 'idx-recent-all' : 'idx-recent-grid');
    for (const { card, date, type, descent } of visible) {
      const li = document.createElement('li');
      const clone = card.cloneNode(true);
      const content = clone.querySelector('.cb');
      if (descent) {
        const name = clone.querySelector('.nm');
        if (name) {
          const b = document.createElement('b'); b.textContent = descent.r || '';
          name.replaceChildren(b, document.createTextNode(' · ' + (descent.s || '')));
        }
        clone.title = [descent.r, descent.s].filter(Boolean).join(' · ');
        const facts = content?.querySelector('small');
        if (facts) facts.textContent = [[descent.rg, descent.c].filter(Boolean).join(', '), Number.isFinite(descent.k) ? descent.k.toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' km' : ''].filter(Boolean).join(' · ');
      }
      const small = document.createElement('small'); small.className = 'idx-recent-date';
      const tag = document.createElement('span'); tag.className = 'idx-recent-kind ' + (type === 'new' ? 'is-new' : 'is-descent');
      tag.textContent = type === 'new' ? 'Nuevo tramo' : 'Descenso';
      small.append(tag, document.createTextNode(' · ' + new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))));
      content?.append(small);
      li.append(clone); list.append(li);
    }
    result.append(list);
  }
  if (full && hits.length) document.body.classList.add('idx-recent-only');
  section.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => {
    mode = btn.dataset.mode;
    setParams({ novedades: mode === 'all' ? '' : mode });
    render();
  }));
  render();
}
showRecentSections();

// Últimos ríos incorporados: una tarjeta por río, no por tramo.
// Las fechas provienen de la primera aparición conocida de sus tramos en la guía.
async function showRecentRivers() {
  if (!listBox || !isRivers || !/^\/(?:[a-z]{2}\/)?rios\/?$/.test(location.pathname)) return;
  const full = params.get('ultimos') === '1';
  const base = location.pathname.endsWith('/') ? location.pathname : location.pathname + '/';
  const locale = { es: 'es-ES', en: 'en-GB', ca: 'ca-ES', fr: 'fr-FR', it: 'it-IT', pl: 'pl-PL' };
  const lang = document.documentElement.lang.split('-')[0];
  const translations = {
    es: ['Últimos ríos añadidos', 'Ver todos los ríos', 'Ver todos los ríos añadidos', 'Cargando novedades…', 'No se han podido consultar los últimos ríos.', 'No hay altas de ríos registradas todavía.', 'Nuevo río'],
    en: ['Latest rivers added', 'See all rivers', 'See all recently added rivers', 'Loading…', 'Could not load recently added rivers.', 'No new rivers recorded yet.', 'New river'],
    ca: ['Últims rius afegits', 'Veure tots els rius', 'Veure tots els rius afegits', 'Carregant novetats…', 'No s’han pogut consultar els últims rius.', 'Encara no hi ha altes de rius registrades.', 'Nou riu'],
    fr: ['Dernières rivières ajoutées', 'Voir toutes les rivières', 'Voir toutes les rivières ajoutées', 'Chargement…', 'Impossible de charger les dernières rivières.', 'Aucune nouvelle rivière enregistrée.', 'Nouvelle rivière'],
    it: ['Ultimi fiumi aggiunti', 'Vedi tutti i fiumi', 'Vedi tutti i fiumi aggiunti', 'Caricamento…', 'Impossibile caricare gli ultimi fiumi.', 'Nessun nuovo fiume registrato.', 'Nuovo fiume'],
    pl: ['Ostatnio dodane rzeki', 'Zobacz wszystkie rzeki', 'Zobacz wszystkie dodane rzeki', 'Wczytywanie…', 'Nie udało się wczytać ostatnio dodanych rzek.', 'Nie ma jeszcze zapisanych nowych rzek.', 'Nowa rzeka'],
  };
  const labels = translations[lang] || translations.es;
  const section = $('#idx-recent');
  if (!section) return;
  section.setAttribute('aria-labelledby', 'idx-recent-heading');
  section.innerHTML = `<div class="idx-recent-head"><h2 id="idx-recent-heading">${labels[0]}</h2><a href="${esc(base + (full ? '' : '?ultimos=1'))}">${full ? labels[1] : labels[2]} →</a></div>
    <div class="idx-recent-results" aria-live="polite">${novedadesWait()}</div>`;
  const result = section.querySelector('.idx-recent-results');
  try {
    const response = await fetch('/data/river-added.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('river-added');
    const dates = await response.json();
    const hits = rows.map(row => ({ row, date: dates[row.dataset.r.trim()] }))
      .filter(({ date }) => Number.isFinite(Date.parse(date)))
      .sort((a, b) => b.date.localeCompare(a.date) || byRiver(a.row, b.row));
    result.replaceChildren();
    if (!hits.length) { result.textContent = labels[5]; return; }
    const list = document.createElement('ol');
    list.className = 'sections ' + (full ? 'idx-recent-all' : 'idx-recent-grid');
    const format = new Intl.DateTimeFormat(locale[lang] || 'es-ES', { dateStyle: 'medium', timeZone: 'UTC' });
    for (const { row: hit, date } of (full ? hits : hits.slice(0, 3))) {
      const row = nodesOf([hit])[0];
      const riverLink = row.querySelector('.river-links a.river-map');
      if (!riverLink) continue;
      const name = row.querySelector('summary b')?.textContent || '';
      const image = row.querySelector('ul img.th:not(.th-logo)') || row.querySelector('ul img.th');
      const li = document.createElement('li');
      const card = document.createElement('a');
      card.className = 'card';
      card.href = riverLink.href;
      card.title = name;
      if (image) card.append(image.cloneNode(true));
      const body = document.createElement('span');
      body.className = 'cb';
      const title = document.createElement('span'); title.className = 'nm';
      const b = document.createElement('b'); b.textContent = name; title.append(b);
      const facts = document.createElement('small');
      facts.textContent = [row.querySelector('summary small')?.textContent, row.querySelector('summary > span')?.textContent].filter(Boolean).join(' · ');
      const added = document.createElement('small'); added.className = 'idx-recent-date';
      const tag = document.createElement('span'); tag.className = 'idx-recent-kind is-new'; tag.textContent = labels[6];
      added.append(tag, document.createTextNode(' · ' + format.format(new Date(date))));
      body.append(title, facts, added); card.append(body); li.append(card); list.append(li);
    }
    result.append(list);
    if (full && list.children.length) {
      document.body.classList.add('idx-recent-only');
      // Oculta también la explicación del listado alfabético mientras se ven solo las altas.
      const ratingNote = $('#idx-tools')?.nextElementSibling;
      if (ratingNote?.matches('p.muted')) ratingNote.hidden = true;
    }
  } catch {
    result.textContent = labels[4];
  }
}
showRecentRivers();
