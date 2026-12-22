// Índices de ríos (/rios/) y tramos (/tramos/): filtro en vivo, ordenar y agrupar.
// La página llega ya ordenada por río y agrupada por inicial (HTML estático, bueno para SEO);
// este script solo reorganiza los mismos elementos en el navegador.
import { regionCountries } from './places.js';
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
const total = out ? out.textContent : '';
const params = new URLSearchParams(location.search);

// ------------------------------------------------------------- ordenar y agrupar
const sortSel = $('#idx-sort');
const groupSel = $('#idx-group');
const listBox = $('#idx-list');
const rows = listBox ? $$('[data-q]', listBox) : [];

const num = (el, k) => (el.dataset[k] === '' || el.dataset[k] == null ? null : Number(el.dataset[k]));
const byRiver = (a, b) => coll.compare(a.dataset.r, b.dataset.r);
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
const BLOG = { 1: [1, 'Con artículo en el blog'], 2: [2, 'Artículo en construcción'], 0: [3, 'Sin artículo todavía'] };
const countriesOf = (el) => (el.dataset.cs || el.dataset.c || 'Sin país').split('|');
const letter = (el) => { const l = el.dataset.r.charAt(0).toUpperCase(); return /[A-Z]/.test(l) ? l : '#'; };
const GROUPS = {
  letra: (el) => { const l = letter(el); return [l, l]; },
  dif: gradeGroup,
  // Un tramo puede salir en más de un país (Catalunya y España, ríos frontera…): lista de grupos.
  pais: (el) => countriesOf(el).map((c) => [c, c]),
  region: (el) => {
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

function regroup() {
  const s = sortSel.value, g = groupSel.value;
  const sorted = [...rows].sort(SORTS[s] || byRiver);
  const groups = new Map();
  for (const el of sorted) {
    const got = GROUPS[g](el);
    // En el segundo grupo y siguientes va una copia: el mismo elemento no puede estar en dos sitios.
    (Array.isArray(got[0]) ? got : [got]).forEach(([key, label], i) => {
      if (!groups.has(key)) groups.set(key, { key, label, items: [] });
      groups.get(key).items.push(i ? el.cloneNode(true) : el);
    });
  }
  const dir = groupOrder(g, s);
  // «Sin grado» / «Sin valorar» / «Sin país» siempre al final.
  const last = (x) => x.key === 9 || x.key === '~' || x.label === 'Sin país';
  const list = [...groups.values()].sort((a, b) => (last(a) - last(b)) ||
    (typeof a.key === 'number' ? (a.key - b.key) * dir : coll.compare(String(a.key), String(b.key))));

  const frag = document.createDocumentFragment();
  if (g !== 'no' && list.length > 1) {
    const nav = document.createElement('nav');
    nav.className = 'az' + (g === 'letra' ? '' : ' az-wide');
    nav.setAttribute('aria-label', 'Grupos');
    nav.innerHTML = list.map((x) => `<a href="#g-${slug(x.label)}">${esc(x.label)}</a>`).join('');
    frag.appendChild(nav);
  }
  for (const x of list) {
    const sec = document.createElement('section');
    sec.className = 'az-group';
    sec.dataset.group = '';
    if (g !== 'no') {
      sec.id = `g-${slug(x.label)}`;
      const h = document.createElement('h2');
      h.innerHTML = `${esc(x.label)} <small>${x.items.length}</small>`;
      sec.appendChild(h);
    }
    const ol = document.createElement(isRivers ? 'div' : 'ol');
    ol.className = isRivers ? 'rivers' : 'sections';
    ol.append(...x.items);
    sec.appendChild(ol);
    frag.appendChild(sec);
  }
  listBox.replaceChildren(frag);
  setParam('orden', s === 'rio' ? '' : s);
  setParam('grupo', g === 'letra' ? '' : g);
  if (input) apply();
}

// ------------------------------------------------------------------------- filtro
function setParam(k, v) {
  const url = new URL(location.href);
  if (v) url.searchParams.set(k, v); else url.searchParams.delete(k);
  history.replaceState(null, '', url);
}

function apply() {
  const words = norm(input.value).split(/\s+/).filter(Boolean);
  const img = $('#idx-img')?.value ?? '';
  const fav = $('#idx-fav')?.value === '1';
  const cp = $('#idx-cp')?.value || '';
  const favs = fav ? favSet() : null;
  const rated = ratingSels.filter((x) => x.value !== '').map((x) => [x.dataset.rating, Number(x.value)]);
  let n = 0;
  const seen = new Set(); // un tramo que sale en dos países cuenta una vez
  for (const el of $$('[data-q]')) {
    const ok = words.every((w) => el.dataset.q.includes(w)) && (img === '' || el.dataset.img === img) && (!fav || favs.has(el.dataset.id)) && (!cp || (el.dataset.cp || '').split(' ').includes(cp))
      && rated.every(([k, min]) => (min ? starsOf(el, k) >= min : !starsOf(el, k)));
    el.hidden = !ok;
    const key = el.dataset.id || el;
    if (ok && !seen.has(key)) { seen.add(key); n++; }
    if (isRivers) el.open = words.length > 0 && ok && n <= 12;
  }
  for (const g of $$('[data-group]')) g.hidden = !g.querySelector('[data-q]:not([hidden])');
  if (empty) empty.hidden = n > 0;
  if (out) out.textContent = words.length || img !== '' || fav || cp || rated.length ? `${n} de ${total}` : total;
  if (empty) empty.textContent = fav && !n ? 'Todavía no tienes favoritos: pulsa «☆ Favorito» en la ficha de un tramo para guardarlo aquí (se guardan en este navegador).' : emptyText;
  setParam('q', words.length ? input.value : '');
  setParam('fav', fav ? '1' : '');
  setParam('con', cp);
  for (const x of ratingSels) setParam(`min-${x.dataset.rating}`, x.value);
  setParam('imagen', img === '1' ? 'con' : img === '0' ? 'sin' : '');
}

// Favoritos (★ en la tarjeta) y datos de la comunidad (valoración media y votos) para ordenar.
if (rows.length && !isRivers) {
  const favs = favSet();
  for (const el of rows) if (favs.has(el.dataset.id)) $('.tags', el)?.insertAdjacentHTML('afterbegin', '<span class="fav-mark" title="En tus favoritos">★</span>');
  fetch('/api/community/stats').then((r) => r.json()).then((st) => {
    for (const el of rows) {
      const r = st.r?.[el.dataset.id];
      if (r) el.dataset.cv = r[1];
      if (st.v?.[el.dataset.id]) el.dataset.vt = st.v[el.dataset.id];
    }
    if (['com', 'votes'].includes(sortSel?.value)) regroup();
  }).catch(() => {});
}

if (sortSel && groupSel && rows.length) {
  if (SORTS[params.get('orden')]) sortSel.value = params.get('orden');
  if (GROUPS[params.get('grupo')]) groupSel.value = params.get('grupo');
  sortSel.addEventListener('change', regroup);
  groupSel.addEventListener('change', regroup);
  if (sortSel.value !== 'rio' || groupSel.value !== 'letra') regroup();
}

if (input) {
  const q = params.get('q');
  const imgSel = $('#idx-img');
  if (imgSel) {
    const v = params.get('imagen');
    imgSel.value = v === 'con' ? '1' : v === 'sin' ? '0' : '';
    imgSel.addEventListener('change', apply);
  }
  const favSel = $('#idx-fav');
  if (favSel) { favSel.value = params.get('fav') === '1' ? '1' : ''; favSel.addEventListener('change', apply); }
  for (const x of ratingSels) {
    const v = params.get(`min-${x.dataset.rating}`);
    if (v && [...x.options].some((o) => o.value === v)) x.value = v;
    x.addEventListener('change', apply);
  }
  if (q) input.value = q;
  if (q || ratingSels.some((x) => x.value) || imgSel?.value || favSel?.value) apply();
  input.addEventListener('input', apply);
}

// ------------------------------------------------------------- filtro por compañero
// Solo los compañeros que han aceptado salir en la web (/data/companeros.json). Se oculta si no hay ninguno.
(async () => {
  const sel = $('#idx-cp');
  if (!sel || !input) return;
  const list = await fetch('/data/companeros.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const present = new Set($$('[data-cp]').flatMap((el) => el.dataset.cp.split(' ')));
  const opts = list.filter((c) => present.has(c.id));
  if (!opts.length) return;
  sel.insertAdjacentHTML('beforeend', opts.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join(''));
  sel.closest('label').hidden = false;
  const want = params.get('con');
  if (want && opts.some((c) => c.id === want)) sel.value = want;
  sel.addEventListener('change', apply);
  if (sel.value) apply();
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
  const section = document.createElement('section');
  section.className = 'idx-recent';
  section.setAttribute('aria-labelledby', 'idx-recent-heading');
  section.innerHTML = `<div class="idx-recent-head"><h2 id="idx-recent-heading">Últimas novedades</h2><a id="idx-recent-link" href="${esc(base + (full ? '' : '?ultimos=1'))}">${full ? 'Ver todos los tramos' : 'Ver todas las novedades'} →</a></div>
    <div class="idx-recent-modes" role="group" aria-label="Tipo de novedad">${Object.entries(MODES).map(([v, label]) => `<button type="button" class="idx-recent-mode" data-mode="${v}" aria-pressed="${v === mode}">${label}</button>`).join('')}</div>
    <div class="idx-recent-results" aria-live="polite"><p class="idx-recent-loading">Cargando novedades…</p></div>`;
  ($('#idx-tools') || listBox).before(section);
  const byId = new Map(rows.map(row => [row.dataset.id, row]));
  const getCard = id => byId.get(id)?.querySelector('a.card');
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
    setParam('novedades', mode === 'all' ? '' : mode);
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
  const locale = { es: 'es-ES', en: 'en-GB', ca: 'ca-ES', fr: 'fr-FR', it: 'it-IT' };
  const lang = document.documentElement.lang.split('-')[0];
  const translations = {
    es: ['Últimos ríos añadidos', 'Ver todos los ríos', 'Ver todos los ríos añadidos', 'Cargando novedades…', 'No se han podido consultar los últimos ríos.', 'No hay altas de ríos registradas todavía.', 'Nuevo río'],
    en: ['Latest rivers added', 'See all rivers', 'See all recently added rivers', 'Loading…', 'Could not load recently added rivers.', 'No new rivers recorded yet.', 'New river'],
    ca: ['Últims rius afegits', 'Veure tots els rius', 'Veure tots els rius afegits', 'Carregant novetats…', 'No s’han pogut consultar els últims rius.', 'Encara no hi ha altes de rius registrades.', 'Nou riu'],
    fr: ['Dernières rivières ajoutées', 'Voir toutes les rivières', 'Voir toutes les rivières ajoutées', 'Chargement…', 'Impossible de charger les dernières rivières.', 'Aucune nouvelle rivière enregistrée.', 'Nouvelle rivière'],
    it: ['Ultimi fiumi aggiunti', 'Vedi tutti i fiumi', 'Vedi tutti i fiumi aggiunti', 'Caricamento…', 'Impossibile caricare gli ultimi fiumi.', 'Nessun nuovo fiume registrato.', 'Nuovo fiume'],
  };
  const labels = translations[lang] || translations.es;
  const section = document.createElement('section');
  section.className = 'idx-recent';
  section.setAttribute('aria-labelledby', 'idx-recent-heading');
  section.innerHTML = `<div class="idx-recent-head"><h2 id="idx-recent-heading">${labels[0]}</h2><a href="${esc(base + (full ? '' : '?ultimos=1'))}">${full ? labels[1] : labels[2]} →</a></div>
    <div class="idx-recent-results" aria-live="polite"><p class="muted">${labels[3]}</p></div>`;
  ($('#idx-tools') || listBox).before(section);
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
    for (const { row, date } of (full ? hits : hits.slice(0, 3))) {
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
