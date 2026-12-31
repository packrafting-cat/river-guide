// /companeros/: directorio de compañeros de ruta (vista general).
// /companeros/<id>/: ficha dedicada de un compañero (cabecera, cifras, lo más destacado, mapa, calendario, cronología…).
// Solo salen los compañeros que han aceptado aparecer (Publicar = s en la pestaña «Compañeros»; /data/companeros.json).
import { reportButton, reportDialog } from './denuncia.js?v=1';
import { proposeCompanion, publishLists } from './companion-proposals.js';
import { profileWizard } from './companion-wizard.js';
import { shareProfile } from './companion-share.js';
import { gradeColor, gradeClass } from './config.js';
import { baseLayer } from './fondos.js';
import { loadIndex, esc } from './data.js';
import { countryList } from './places.js';
import { companionPath, companionRoute, directoryResults } from './companion-directory.js';
import { chroniclesHtml, latestHtml } from './cronicas.js';
import { getMe, setMe, meIsLinked, descentsOf } from './me.js?v=2';
import { CATS, riverId } from './preferidos-modelo.js?v=3';

const box = document.getElementById('cp');
/** Top 5 de la ficha abierta y los nombres para pintarlo. */
let chron = null, blogs = {}, picks = {}, byTop = new Map(), riverNames = new Map(), tripNames = new Map();
const params = new URLSearchParams(location.search);
const route = companionRoute(location.pathname);
const profileHref = (id) => companionPath(id, route.lang);
const ORDERS = [['descents', 'Más descensos'], ['recent', 'Remado hace menos'], ['km', 'Más kilómetros'], ['surname', 'Apellido (A–Z)'], ['name', 'Nombre (A–Z)']];
const PREF_KEY = 'rg-companeros-directory';
function readPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; } }
function savePrefs(prefs) { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* sin almacenamiento */ } }
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fmtDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
const fmtKm = (k) => (Math.round(k * 10) / 10).toLocaleString('es-ES');
const kmOf = (e) => e.kp ?? e.k ?? 0;
const firstName = (n) => String(n || '').split(/\s+/)[0];
const safePhoto = (value) => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
const riverSlug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'rio';
const photothumb = (url, width = 320) => (/^https:\/\/lh3\.googleusercontent\.com\//.test(url) ? url.replace(/=[^/=]*$/, '') + '=w' + width : url);
const avatarUrl = (u, px) => (/googleusercontent\.com/.test(u) ? `${u.replace(/=[^/=]*$/, '')}=w${px}-h${px}-p` : u);
const avatar = (c, px = 96, cls = 'cp-av') => (c.avatar
  ? `<img class="${cls}" src="${esc(avatarUrl(c.avatar, px * 2))}" alt="" width="${px}" height="${px}" loading="lazy" referrerpolicy="no-referrer">`
  : `<span class="${cls} cp-ini" style="width:${px}px;height:${px}px;font-size:${Math.round(px / 2.4)}px">${esc(c.name.charAt(0))}</span>`);
const ROLES = { honor: ['🏅', 'Colaborador de honor'], destacado: ['⭐', 'Colaborador destacado'], socio: ['🤝', 'Socio de Packrafting.cat'] };
const isSocio = (c) => c.socio || c.role === 'socio';
const roleKey = (c) => (c.role === 'honor' || c.role === 'destacado' ? c.role : isSocio(c) ? 'socio' : 'companero');
const badges = (c, small = false) => {
  const out = [];
  if (c.role && ROLES[c.role] && c.role !== 'socio') out.push(`<span class="cp-badge cp-badge-${c.role}">${ROLES[c.role][0]} ${ROLES[c.role][1]}</span>`);
  if (isSocio(c)) out.push(`<span class="cp-badge cp-badge-socio">🤝 ${small ? 'Socio' : 'Socio de Packrafting.cat'}</span>`);
  return out.join('');
};
const LINKS = [['instagram', 'Instagram', '<path d="M12 7.3a4.7 4.7 0 100 9.4 4.7 4.7 0 000-9.4zm0 7.7a3 3 0 110-6 3 3 0 010 6zm6-7.9a1.1 1.1 0 11-2.2 0 1.1 1.1 0 012.2 0zM21.9 8c0-1.6-.4-3-1.6-4.2S17.6 2.2 16 2.1C14.4 2 9.6 2 8 2.1 6.4 2.2 5 2.6 3.8 3.8S2.2 6.4 2.1 8C2 9.6 2 14.4 2.1 16c.1 1.6.5 3 1.7 4.2S6.4 21.8 8 21.9c1.6.1 6.4.1 8 0 1.6-.1 3-.5 4.2-1.7s1.6-2.6 1.7-4.2c.1-1.6.1-6.4 0-8zm-2.1 9.7a3.3 3.3 0 01-1.9 1.9c-1.3.5-4.4.4-5.9.4s-4.6.1-5.9-.4a3.3 3.3 0 01-1.9-1.9c-.5-1.3-.4-4.4-.4-5.9s-.1-4.6.4-5.9a3.3 3.3 0 011.9-1.9C7.4 3.5 10.5 3.6 12 3.6s4.6-.1 5.9.4a3.3 3.3 0 011.9 1.9c.5 1.3.4 4.4.4 5.9s.1 4.6-.4 5.9z"/>'],
  ['youtube', 'YouTube', '<path d="M23 7.2a3 3 0 00-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 001 7.2 31 31 0 00.5 12a31 31 0 00.5 4.8 3 3 0 002.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 002.1-2.1 31 31 0 00.5-4.8 31 31 0 00-.5-4.8zM9.7 15V9l5.8 3-5.8 3z"/>'],
  ['wikiloc', 'Wikiloc', '<path d="M12 2a7 7 0 00-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6.5a2.5 2.5 0 010 5z"/>'],
  ['web', 'Web / blog', '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm6.9 6h-2.9a15.7 15.7 0 00-1.4-3.6A8 8 0 0118.9 8zM12 4a14 14 0 011.9 4h-3.8A14 14 0 0112 4zM4.3 14a8.2 8.2 0 010-4h3.4a16.5 16.5 0 000 4H4.3zm.8 2H8a15.7 15.7 0 001.4 3.6A8 8 0 015.1 16zM8 8H5.1a8 8 0 014.3-3.6A15.7 15.7 0 008 8zm4 12a14 14 0 01-1.9-4h3.8A14 14 0 0112 20zm2.3-6H9.7a14.7 14.7 0 010-4h4.6a14.7 14.7 0 010 4zm.3 5.6a15.7 15.7 0 001.4-3.6h2.9a8 8 0 01-4.3 3.6zm1.7-5.6a16.5 16.5 0 000-4h3.4a8.2 8.2 0 010 4h-3.4z"/>']];
const linksHTML = (c) => {
  const l = c.links || {};
  const items = LINKS.filter(([k]) => safePhoto(l[k])).map(([k, label, svg]) => `<a class="cp-link cp-link-${k}" href="${esc(safePhoto(l[k]))}" target="_blank" rel="noopener me"><svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg>${k === 'instagram' ? esc('@' + safePhoto(l[k]).replace(/\/$/, '').split('/').pop()) : label}</a>`);
  return items.length ? `<p class="cp-links">${items.join('')}</p>` : '';
};

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = '/vendor/leaflet/leaflet.js'; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
}

async function main() {
  const [roster, cal, index, photos, lists] = await Promise.all([
    fetch('/data/companeros.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    fetch('/data/calendar.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    loadIndex().catch(() => []),
    fetch('/api/companions/public-photos', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    route.id ? fetch('/api/companions/public-lists', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})) : {},
  ]);
  // Top 5 de la ficha abierta (/participa/), si su dueño ha querido enseñarlo.
  const getJson = (u) => fetch(u, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  blogs = await getJson('/data/blogs.json') || {};
  chron = route.id ? await getJson('/data/cronicas.json') : null;
  picks = route.id ? (await getJson(`/api/preferidos/ficha/${encodeURIComponent(route.id)}`))?.picks || {} : {};
  byTop = new Map(index.map((s) => [s.id, s])); riverNames = new Map(index.map((s) => [riverId(s.r), s.r]));
  if (picks.expedicion?.length) for (const e of await getJson('/data/expediciones.json') || []) tripNames.set(e.id, e.name);
  if (Object.entries(picks).some(([k, l]) => k !== 'expedicion' && l.some((x) => !(k === 'rio' ? riverNames : byTop).has(x)))) for (const s of (await getJson('/data/rivermap.json'))?.sections || []) { if (!byTop.has(s.id)) byTop.set(s.id, s); if (!riverNames.has(riverId(s.r))) riverNames.set(riverId(s.r), s.r); }
  if (!roster) { box.innerHTML = '<p>No se ha podido cargar. Inténtalo más tarde.</p>'; return; }
  const people = roster.map((c) => { const p = photos[c.id] || {}; return { ...c, ...(Object.hasOwn(p, 'avatar') ? { avatar: p.avatar?.url || null } : {}), gallery: Array.isArray(p.gallery) ? p.gallery : [], lists: lists[c.id] || {} }; });
  if (!people.length) {
    box.innerHTML = '<p class="muted">Todavía no hay compañeros públicos. Cada compañero sale aquí cuando acepta aparecer en la guía.</p>';
    return;
  }
  // Enlaces antiguos (?c=) pasan a la URL canónica, también en otros idiomas.
  if (!route.id && params.has('c') && people.some((c) => c.id === params.get('c'))) { location.replace(profileHref(params.get('c')) + location.hash); return; }
  if (!route.id) { renderDirectory(people); return; }
  const cur = people.find((c) => c.id === route.id);
  if (!cur) {
    box.innerHTML = `<p class="muted">Este perfil no está disponible. <a href="${route.lang === 'es' ? '' : '/' + route.lang}/companeros/">Ver compañeros de ruta</a>.</p>`;
    return;
  }
  renderProfile(cur, people, cal, index);
}

// ------------------------------------------------------------------ buscador (directorio y «otros compañeros»)
function pickerTools(people, { compact = false } = {}) {
  const prefs = readPrefs();
  const st = {
    view: prefs.view === 'list' ? 'list' : (compact ? 'avatars' : 'cards'),
    order: ORDERS.some(([id]) => id === prefs.order) ? prefs.order : 'descents',
    role: '', query: '',
  };
  const counts = { socio: people.filter((c) => roleKey(c) === 'socio').length, colab: people.filter((c) => ['honor', 'destacado'].includes(roleKey(c))).length };
  const roleChips = compact ? '' : `<div class="cp-roles" role="group" aria-label="Filtrar por rol">${[['', `Todos <small>${people.length}</small>`], ['socio', `🤝 Socios <small>${counts.socio}</small>`], ['colab', `⭐ Colaboradores <small>${counts.colab}</small>`], ['companero', `Compañeros de viaje <small>${people.length - counts.socio - counts.colab}</small>`]].filter(([k]) => k !== 'colab' || counts.colab).map(([k, l]) => `<button type="button" data-cp-role="${k}" aria-pressed="${k === ''}">${l}</button>`).join('')}</div>`;
  const html = `<div class="cp-tools">
      <label class="cp-search"><span>Buscar</span><input id="cp-q" type="search" placeholder="Nombre o apellido…" autocomplete="off"></label>
      <label class="cp-sort"><span>Ordenar por</span><select id="cp-sort">${ORDERS.map(([id, label]) => `<option value="${id}"${id === st.order ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
      <div class="cp-views" role="group" aria-label="Vista">${(compact ? [['avatars', 'Avatares'], ['list', 'Lista']] : [['cards', 'Fichas'], ['list', 'Lista']]).map(([k, l]) => `<button type="button" data-cp-view="${k}" aria-pressed="${st.view === k}">${l}</button>`).join('')}</div>
      <output id="cp-count" aria-live="polite"></output>
    </div>${roleChips}
    <nav id="cp-results" aria-label="Compañeros"></nav>
    <p class="muted" id="cp-empty" hidden>No se han encontrado compañeros.</p>`;
  const paint = (curId = null) => {
    let list = directoryResults(people, st.query, st.order);
    if (st.role) list = list.filter((c) => (st.role === 'colab' ? ['honor', 'destacado'].includes(roleKey(c)) : roleKey(c) === st.role));
    const el = document.getElementById('cp-results');
    el.className = `cp-pick cp-${st.view}`;
    el.innerHTML = list.map((c) => {
      const cur = c.id === curId ? ' aria-current="page"' : '';
      if (st.view === 'cards') return `<a class="cp-card" href="${profileHref(c.id)}">${avatar(c, 64)}<span class="cp-card-body"><b>${esc(c.name)}</b>${badges(c, true) ? `<span class="cp-card-badges">${badges(c, true)}</span>` : ''}<span class="cp-card-stats"><b>${c.descents || 0}</b> descensos · <b>${(c.km || 0).toLocaleString('es-ES')}</b> km</span><small>${c.rivers || 0} ríos${c.last ? ` · último ${fmtDate(c.last)}` : ''}</small></span></a>`;
      if (st.view === 'list') return `<a href="${profileHref(c.id)}"${cur} title="${esc(c.name)}">${avatar(c, 32)}<span>${esc(c.name)}${isSocio(c) ? ' <i class="cp-dot" title="Socio">🤝</i>' : ''}</span><small>${c.descents || 0} descensos</small></a>`;
      return `<a href="${profileHref(c.id)}"${cur} title="${esc(c.name)}">${avatar(c, 44)}<span>${esc(c.name)}</span></a>`;
    }).join('');
    document.getElementById('cp-count').textContent = `${list.length} de ${people.length}`;
    document.getElementById('cp-empty').hidden = !!list.length;
    document.querySelectorAll('[data-cp-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cpView === st.view)));
    document.querySelectorAll('[data-cp-role]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cpRole === st.role)));
  };
  const bind = (root, curId) => {
    root.addEventListener('input', (e) => { if (e.target.id === 'cp-q') { st.query = e.target.value; paint(curId); } });
    root.addEventListener('change', (e) => { if (e.target.id === 'cp-sort') { st.order = e.target.value; savePrefs({ ...readPrefs(), order: st.order }); paint(curId); } });
    root.addEventListener('click', (e) => {
      const v = e.target.closest('[data-cp-view]');
      if (v) { st.view = v.dataset.cpView; savePrefs({ ...readPrefs(), view: st.view === 'list' ? 'list' : '' }); paint(curId); return; }
      const r = e.target.closest('[data-cp-role]');
      if (r) { st.role = r.dataset.cpRole; paint(curId); }
    });
    paint(curId);
  };
  return { html, bind };
}

// ------------------------------------------------------------------ vista general
function renderDirectory(people) {
  const tools = pickerTools(people);
  const socios = people.filter(isSocio).length;
  // Alternando blogs, para que se vean todos aunque uno publique más.
  const byBlog = people.map((p) => (blogs.latest || []).filter((x) => x.a === p.id));
  const latest = byBlog.flatMap((l) => l.slice(0, 4).map((x, i) => [i, x])).sort((p, q) => p[0] - q[0]).map(([, x]) => x);
  const countries = new Set(people.flatMap((c) => c.countries || [])).size;
  const since = people.map((c) => c.first).filter(Boolean).sort()[0];
  box.innerHTML = `
    <dl class="cp-kpis cp-kpis-dir"><div><dt>Compañeros</dt><dd>${people.length}</dd></div><div><dt>Socios</dt><dd>${socios}</dd></div><div><dt>Países</dt><dd>${countries}</dd></div>${since ? `<div><dt>Remando desde</dt><dd>${since.slice(0, 4)}</dd></div>` : ''}</dl>
    ${latest.length ? `<section class="cr-latest"><h2>Lo último de sus blogs</h2>${latestHtml(latest)}</section>` : ''}
    <div class="cp-directory">${tools.html}</div>
    ${ctaBlock()}`;
  tools.bind(box.querySelector('.cp-directory'));
}

function ctaBlock(c = null) {
  const fn = c && firstName(c.name);
  const items = [
    c ? ['🗺️', `¿Has remado con ${fn}?`, 'Aporta la ruta y saldrá en su ficha y en la tuya.', '/proponer/', 'Aportar una ruta'] : ['🙋', '¿Has remado con nosotros y no sales?', 'Escríbenos y te añadimos a la guía con tu ficha, tus ríos y tu calendario.', 'mailto:info@packrafting.cat?subject=Quiero%20aparecer%20en%20Compa%C3%B1eros%20de%20ruta', 'Quiero aparecer'],
    c && !isSocio(c) ? ['🤝', 'Hazte socio', 'Apoya The River Guide y la Asociación Packrafting.cat.', 'https://www.packrafting.cat/hazte-socio/', 'Hazte socio'] : ['📅', 'Próximas salidas', 'Encuentros, cursos y viajes de la comunidad: apúntate al siguiente.', '/eventos/', 'Ver eventos'],
    ['💬', 'Comunidad de WhatsApp', 'Quedadas, caudales y dudas con la comunidad de packrafters.', 'https://blog.packrafting.cat/comunidad-whatsapp-sobre-packraft', 'Unirme'],
  ];
  return `<section class="cp-cta">${items.map(([i, t, d, h, b]) => `<div><span class="cp-cta-ico" aria-hidden="true">${i}</span><h3>${esc(t)}</h3><p>${esc(d)}</p><a class="btn" href="${h}"${/^https/.test(h) ? ' target="_blank" rel="noopener"' : ''}>${esc(b)}</a></div>`).join('')}</section>`;
}

// ------------------------------------------------------------------ ficha de un compañero
function renderProfile(cur, people, cal, index) {
  const byId = new Map(index.map((s) => [s.id, s]));
  const pById = new Map(people.map((c) => [c.id, c]));
  const fn = firstName(cur.name);
  const days = descentsOf(cal, cur).sort((a, b) => b.d.localeCompare(a.d));
  const secs = [...new Map(days.filter((e) => e.id && byId.has(e.id)).map((e) => [e.id, byId.get(e.id)])).values()];
  const knownRivers = new Set(index.map((s) => riverSlug(s.r)));
  const riverHref = (r) => (knownRivers.has(riverSlug(r)) ? '/rios/' + riverSlug(r) + '/' : '/?' + new URLSearchParams({ q: r }));
  const riverCount = new Map(); for (const e of days) if (e.r) riverCount.set(e.r, (riverCount.get(e.r) || 0) + 1);
  const rivers = [...riverCount.keys()].sort((a, b) => a.localeCompare(b, 'es'));
  const topRivers = [...riverCount].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
  const years = [...new Set(days.map((e) => e.d.slice(0, 4)))];
  const km = days.reduce((t, e) => t + kmOf(e), 0);
  const countries = [...new Set(days.flatMap((e) => countryList(e.c, e.cs)))];
  const nDays = new Set(days.map((e) => e.d)).size;
  const mates = new Map();
  for (const e of days) for (const o of e.p || []) if (o !== cur.id && pById.has(o)) mates.set(o, (mates.get(o) || 0) + 1);
  const topMates = [...mates].sort((a, b) => b[1] - a[1]);
  const others = people.filter((c) => c.id !== cur.id);
  const tools = pickerTools(people, { compact: true });

  // Lo más destacado
  const longest = days.reduce((m, e) => (kmOf(e) > kmOf(m || {}) ? e : m), null);
  const hardest = days.filter((e) => !e.at && e.g1).reduce((m, e) => (Number(e.g1) > Number(m?.g1 || 0) ? e : m), null);
  const byYear = years.map((y) => [y, days.filter((e) => e.d.startsWith(y))]).sort((a, b) => b[1].length - a[1].length);
  const sec = (e) => (e.id && byId.has(e.id) ? `<a href="/?t=${encodeURIComponent(e.id)}">${esc(e.r)}${e.s ? ` · ${esc(e.s)}` : ''}</a>` : `${esc(e.r)}${e.s ? ` · ${esc(e.s)}` : ''}`);
  const hl = [
    topRivers[0] && ['🏞️', 'Su río', `<a href="${esc(riverHref(topRivers[0][0]))}">${esc(topRivers[0][0])}</a>`, `${topRivers[0][1]} descenso${topRivers[0][1] > 1 ? 's' : ''}`],
    days.length && ['🌱', 'Primer descenso', sec(days.at(-1)), fmtDate(days.at(-1).d)],
    days.length && ['🛶', 'Último descenso', sec(days[0]), fmtDate(days[0].d)],
    longest && kmOf(longest) && ['📏', 'El más largo', sec(longest), `${fmtKm(kmOf(longest))} km`],
    hardest && ['🌊', 'Agua más brava', sec(hardest), `<i class="gb ${gradeClass(hardest)}">${esc(hardest.g || '')}</i>`],
    byYear[0] && years.length > 1 && ['📆', 'Su mejor año', `<a href="#cp-calendar" data-year="${byYear[0][0]}">${byYear[0][0]}</a>`, `${byYear[0][1].length} descensos · ${fmtKm(byYear[0][1].reduce((t, e) => t + kmOf(e), 0))} km`],
    topMates[0] && ['🧑‍🤝‍🧑', 'Compañero habitual', `<a href="${profileHref(topMates[0][0])}">${esc(pById.get(topMates[0][0]).name)}</a>`, `${topMates[0][1]} descensos juntos`],
  ].filter(Boolean);

  // Descensos y km: los de companeros.json (cuentan también filas sin fecha); si faltan, los del calendario.
  const nDesc = Math.max(days.length, Number(cur.descents) || 0), kmAll = Math.max(km, Number(cur.km) || 0);
  const kpis = [['Descensos', nDesc], ['Días de río', nDays], ['Ríos', rivers.length], ['Km', Math.round(kmAll).toLocaleString('es-ES')], ['Países', countries.length], ['Años', years.length]];
  const hasCard = cur.about || Object.keys(cur.links || {}).length;
  // Ríos favoritos y ríos donde quiere ir: solo los que la persona ha publicado. En su propia ficha, además, el botón.
  const isMe = getMe() === cur.id;
  const fav = (cur.lists.fav || []).map((id) => byId.get(id)).filter(Boolean), go = (cur.lists.go || []).map((id) => byId.get(id)).filter(Boolean);
  const listBox = (title, items, empty) => `<div class="cp-list-box"><h3><span>${title}</span> <small>${items.length}</small></h3>${items.length ? `<ul>${items.map((s) => `<li><a href="/?t=${encodeURIComponent(s.id)}"><b>${esc(s.r)}</b> · ${esc(s.s)}</a><small>${esc([s.rg, s.c].filter(Boolean).join(', '))}${s.g ? ` · ${esc(s.g)}` : ''}</small></li>`).join('')}</ul>` : `<p class="muted">${empty}</p>`}</div>`;
  const topName = (c, x) => (c.type === 'river' ? riverNames.get(x) : c.type === 'expedition' ? tripNames.get(x) : byTop.has(x) ? `${byTop.get(x).r} · ${byTop.get(x).s}` : '');
  const topHref = (c, x) => (c.type === 'river' ? `/rios/${x}/` : c.type === 'expedition' ? `/expediciones/${x}/` : `/?t=${encodeURIComponent(x)}`);
  const topCats = CATS.map((c) => [c, (picks[c.id] || []).filter((x) => topName(c, x))]).filter(([, l]) => l.length);
  const topHTML = topCats.length ? `<section class="sect" id="cp-top"><h2>Su top 5</h2><div class="cp-lists">${topCats.map(([c, l]) => `<div class="cp-list-box"><h3><span>${c.title}</span></h3><ol>${l.map((x) => `<li><a href="${esc(topHref(c, x))}">${esc(topName(c, x))}</a></li>`).join('')}</ol></div>`).join('')}</div>${isMe ? '<p class="cp-more"><a class="btn" href="/participa/#pa-elige">Cambiar mi top 5</a></p>' : ''}</section>` : '';
  const hasLists = fav.length || go.length || isMe;
  const listsHTML = hasLists ? `<section class="sect" id="cp-listas"><h2>Sus listas de ríos</h2><div class="cp-lists">${listBox('★ Ríos favoritos', fav, 'Todavía no ha publicado esta lista.')}${listBox('📌 Ríos donde quiere ir', go, 'Todavía no ha publicado esta lista.')}</div>${isMe ? '<p class="cp-more"><button type="button" class="btn" data-publish-lists>📤 Publicar mis listas en mi ficha</button></p>' : ''}</section>` : '';
  // Su blog: botón y crónicas de la guía, por río (/data/cronicas.json).
  const blog = chron?.authors?.find((a) => a.id === cur.id);
  const mine = (chron?.items || []).filter((c) => c.a === cur.id);
  const riversOf = (c) => [...new Set(c.secs.map((id) => byId.get(id)?.r).filter(Boolean))].join(', ');
  const chronHTML = blog && mine.length ? `<section class="sect" id="cp-cronicas"><h2>Sus crónicas <small>${mine.length}</small></h2>${chroniclesHtml(mine, { max: 6, author: false, thumbs: blogs.items, note: riversOf })}</section>` : '';
  const last = (blogs.latest || []).filter((x) => x.a === cur.id && !mine.some((c) => c.url === x.url));
  const lastHTML = last.length ? `<section class="sect" id="cp-blog"><h2>Lo último de su blog</h2>${latestHtml(last, { author: false })}</section>` : '';
  const jump = [chronHTML && ['cp-cronicas', 'Crónicas'], topCats.length && ['cp-top', 'Top 5'], hasLists && ['cp-listas', 'Listas'], ['cp-mapa', 'Mapa'], ['cp-calendar', 'Calendario'], ['cp-crono', 'Cronología'], ['cp-rios', 'Ríos'], mates.size && ['cp-mates', 'Compañeros'], ['cp-galeria', 'Galería']].filter(Boolean);

  box.innerHTML = `
    <details class="cp-others">
      <summary><span class="cp-stack" aria-hidden="true">${others.filter((c) => c.avatar).concat(others.filter((c) => !c.avatar)).slice(0, 6).map((c) => avatar(c, 28)).join('')}</span><span>Otros compañeros de ruta <small>${others.length}</small></span><span class="cp-others-hint">Buscar ▾</span></summary>
      <div class="cp-others-body">${tools.html}<p class="cp-others-all"><a href="${route.lang === 'es' ? '' : '/' + route.lang}/companeros/">Ver el directorio completo →</a></p></div>
    </details>
    <section class="cp-profile">
      <div class="cp-profile-av">${avatar(cur, 128, 'cp-av cp-big')}<button type="button" class="cp-av-edit" data-propose="avatar" title="${cur.avatar ? 'Proponer otra foto de perfil' : 'Proponer foto de perfil'}" aria-label="${cur.avatar ? 'Proponer otra foto de perfil' : 'Proponer foto de perfil'}">📷</button></div>
      <div class="cp-profile-main">
        <h2>${esc(cur.name)}</h2>
        ${badges(cur) || cur.expert?.length ? `<p class="cp-badges">${badges(cur)}${cur.expert?.length ? `<span class="cp-badge cp-badge-expert">🏡 Juega en casa: ${cur.expert.map((r) => `<a href="${esc(riverHref(r))}">${esc(r)}</a>`).join(', ')}</span>` : ''}</p>` : ''}
        ${cur.about ? `<p class="cp-about">${esc(cur.about)}</p>` : ''}
        ${cur.boats?.length ? `<p class="cp-boats">🛶 ${cur.boats.map((b) => (b.id ? `<a href="/material/#${encodeURIComponent(b.id)}">${esc(b.name)}</a>` : esc(b.name))).join(', ')}</p>` : ''}
        ${linksHTML(cur)}
        ${blog && safePhoto(blog.url) ? `<p class="cp-links"><a class="cp-link" href="${esc(safePhoto(blog.url))}" target="_blank" rel="noopener"><span>Leer su blog:</span> <b>${esc(blog.blog)}</b></a></p>` : ''}
        ${days.length ? `<p class="muted cp-since">Remando con Packrafting.cat desde ${MONTHS_L[Number(days.at(-1).d.slice(5, 7)) - 1]} de ${days.at(-1).d.slice(0, 4)}${countries.length ? ` · ${esc(countries.join(', '))}` : ''}</p>` : ''}
        <p class="cp-actions"><button type="button" class="btn cp-btn-main" id="cp-share">↗ Compartir ficha</button>${days.length ? `<a class="btn" href="/wrapped/?quien=${encodeURIComponent(cur.id)}">🎁 Su Wrapped del año</a>` : ''}${getMe() === cur.id ? '<a class="btn" href="/mi/#yo">👤 Es mi ficha · Mi guía</a>' : meIsLinked() ? '' : `<button type="button" class="btn btn-ghost" data-soy-yo title="Se guarda solo en este navegador">🙋 Soy ${esc(fn)}</button>`}<button type="button" class="btn" data-wizard>✏️ ${hasCard ? 'Actualizar' : 'Completar'} ficha</button><button type="button" class="btn btn-ghost" data-propose="other">Proponer cambios</button></p>
        ${getMe() === cur.id ? '' : `<p>${reportButton()}</p>`}
      </div>
      <dl class="cp-kpis">${kpis.map(([l, v]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>
    </section>
    ${hasCard ? '' : `<aside class="cp-nudge"><span aria-hidden="true">👋</span><p><b>¿Eres ${esc(fn)}?</b> Añade una presentación corta y tus redes (Instagram, Wikiloc, YouTube…) para que la gente que rema contigo te encuentre.</p><button type="button" class="btn cp-btn-main" data-wizard>Completar mi ficha</button></aside>`}
    ${hl.length ? `<section class="sect"><h2>Lo más destacado</h2><div class="cp-hl">${hl.map(([i, t, v, s]) => `<div class="cp-hl-item"><span class="cp-hl-ico" aria-hidden="true">${i}</span><span class="cp-hl-t">${t}</span><span class="cp-hl-v">${v}</span><span class="cp-hl-s">${s}</span></div>`).join('')}</div></section>` : ''}
    <nav class="cp-jump" aria-label="En esta ficha">${jump.map(([id, l]) => `<a href="#${id}">${l}</a>`).join('')}</nav>
    ${lastHTML}
    ${chronHTML}
    ${topHTML}
    ${listsHTML}
    <section class="sect" id="cp-mapa"><h2>Mapa de sus tramos <small>${secs.length}</small></h2><div id="cp-map" class="cp-map"></div>${cur.owner ? '' : `<p class="cp-more"><a href="/tramos/?con=${encodeURIComponent(cur.id)}">Sus tramos en el índice →</a></p>`}</section>
    <section class="sect" id="cp-calendar"><h2>Cuándo rema</h2><div id="cp-calendar-body"></div></section>
    ${mates.size ? `<section class="sect" id="cp-mates"><h2>Con quién más ha remado</h2><p class="cp-mates">${topMates.slice(0, 12).map(([id, n]) => `<a class="cp-chip" href="${profileHref(id)}">${avatar(pById.get(id), 24)}${esc(pById.get(id).name)} <small>${n}</small></a>`).join('')}</p></section>` : ''}
    <section class="sect" id="cp-crono"><h2>Cronología <small>${days.length}</small></h2>
      ${years.map((y, yi) => { const ds = days.filter((e) => e.d.startsWith(y)); return `<details class="cp-year"${yi === 0 ? ' open' : ''} data-y="${y}"><summary><b>${y}</b><span>${ds.length} descenso${ds.length > 1 ? 's' : ''} · ${fmtKm(ds.reduce((t, e) => t + kmOf(e), 0))} km · ${new Set(ds.map((e) => e.r)).size} ríos</span></summary><ol class="cp-tl">${ds.map((e) => ride(e, cur, byId, pById, riverHref)).join('')}</ol></details>`; }).join('')}
    </section>
    <section class="sect" id="cp-rios"><h2>Ríos <small>${rivers.length}</small></h2><div class="cp-river-tags">${topRivers.map(([r, n]) => `<a href="${esc(riverHref(r))}">${esc(r)}${n > 1 ? ` <small>×${n}</small>` : ''}</a>`).join('')}</div>${cur.owner ? '' : `<p class="cp-more"><a href="/rios/?con=${encodeURIComponent(cur.id)}">Ver sus ríos en el índice A–Z →</a></p>`}</section>
    <section class="sect cp-gallery" id="cp-galeria">${galleryHTML(cur, fn)}</section>
    ${ctaBlock(cur)}`;

  tools.bind(box.querySelector('.cp-others'), cur.id);
  renderCalendar(days, cur);
  drawMap(secs).catch(() => { const el = document.getElementById('cp-map'); if (el) el.textContent = 'No se pudo cargar el mapa.'; });

  // Fotos en las que el equipo ha dicho que sale: se piden al acercarse a la galería.
  const gal = document.getElementById('cp-galeria'), paintGallery = () => { gal.innerHTML = galleryHTML(cur, fn); };
  const more = () => fetch(`/api/companions/salen/${encodeURIComponent(cur.id)}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.fotos?.length) { cur.gallery = [...cur.gallery, ...j.fotos]; paintGallery(); } }).catch(() => {});
  if ('IntersectionObserver' in window) new IntersectionObserver((es, io) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); more(); } }, { rootMargin: '600px' }).observe(gal); else more();
  gal.addEventListener('click', (e) => { if (!e.target.closest('[data-more-photos]')) return; cur.allPhotos = true; paintGallery(); gal.querySelectorAll('.cp-gallery-grid a')[FIRST_PHOTOS]?.focus(); });

  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-report]')) { reportDialog({ what: `Ficha de ${cur.name}`, quote: cur.about || '' }); return; }
    const proposal = e.target.closest('[data-propose]'); if (proposal) { proposeCompanion(cur, proposal.dataset.propose); return; }
    if (e.target.closest('[data-publish-lists]')) { publishLists(cur); return; }
    if (e.target.closest('[data-wizard]')) { profileWizard(cur); return; }
    if (e.target.closest('[data-soy-yo]')) { setMe(cur.id); location.href = '/mi/#yo'; return; }
    const y = e.target.closest('.cp-hl [data-year]'); if (y) document.dispatchEvent(new CustomEvent('cp-year', { detail: y.dataset.year }));
    if (!e.target.closest('#cp-share')) return;
    shareProfile({
      name: cur.name, url: new URL(profileHref(cur.id), location.origin).href,
      avatar: cur.avatar ? avatarUrl(cur.avatar, 400) : null,
      eyebrow: document.querySelector('.hero-guide .eyebrow')?.textContent || 'Compañero de ruta',
      stats: [['Descensos', nDesc], ['Km', fmtKm(kmAll)], ['Ríos', rivers.length], ['Países', countries.length]],
      rivers: fav.length ? [...new Set(fav.map((s) => s.r))] : topRivers.map(([r]) => r),
    });
  });
}

const FIRST_PHOTOS = 12;
function galleryHTML(cur, fn) {
  const all = cur.gallery.filter((p) => safePhoto(p.url)), n = all.length, list = cur.allPhotos ? all : all.slice(0, FIRST_PHOTOS);
  const figure = (p) => `<figure><a href="${esc(photothumb(safePhoto(p.url), 1600))}" target="_blank" rel="noopener"><img src="${esc(photothumb(safePhoto(p.url), 650))}" alt="${esc(p.title || cur.name)}" loading="lazy" referrerpolicy="no-referrer"></a>${p.title || p.credit ? `<figcaption>${esc(p.title || '')}${p.credit && p.credit !== p.title ? `<small>${esc(p.credit)}</small>` : ''}</figcaption>` : ''}</figure>`;
  return `<div class="cp-gallery-head"><h2>Galería${n ? ` <small>${n}</small>` : ''}</h2><div class="cp-actions"><button class="btn" type="button" data-propose="add-photo">+ Proponer foto</button>${n ? '<button class="btn btn-ghost" type="button" data-propose="remove-photo">Solicitar retirar foto</button>' : ''}</div></div>${n ? `<div class="cp-gallery-grid">${list.map(figure).join('')}</div>${n > list.length ? `<p class="cp-more"><button type="button" class="btn" data-more-photos>Ver más fotos (${n - list.length})</button></p>` : ''}` : `<p class="muted">Todavía no hay fotos de ${esc(fn)}. ¿Tienes alguna de un descenso juntos? Propónla.</p>`}`;
}

function ride(e, cur, byId, pById, riverHref) {
  const s = e.id && byId.get(e.id);
  const others = (e.p || []).filter((o) => o !== cur.id).map((o) => pById.get(o)).filter(Boolean);
  const image = safePhoto(e.im || s?.im);
  const href = s ? '/?t=' + encodeURIComponent(e.id) : null;
  return `<li class="cp-ride"><div class="cp-ride-photo">${image ? (href ? `<a href="${href}" tabindex="-1">` : '') + `<img src="${esc(photothumb(image, 360))}" alt="" loading="lazy" referrerpolicy="no-referrer">` + (href ? '</a>' : '') : '<span aria-hidden="true">≈</span>'}</div>
    <div class="cp-ride-content"><div class="cp-ride-meta"><time datetime="${e.d}">${fmtDate(e.d)}</time>${e.c ? `<span>${esc(e.c)}</span>` : ''}${e.g ? `<i class="gb ${gradeClass(e)}">${esc(e.g)}</i>` : ''}${kmOf(e) ? `<span>${fmtKm(kmOf(e))} km</span>` : ''}</div>
    <a class="cp-ride-river" href="${esc(riverHref(e.r))}">${esc(e.r)}</a>
    <div class="cp-ride-title">${href ? `<a href="${href}">${esc(e.s || e.r)}</a>` : esc(e.s || e.r)}</div>
    ${others.length ? `<div class="cp-ride-mates">Con ${others.map((o) => `<a href="${profileHref(o.id)}">${esc(o.name)}</a>`).join(', ')}</div>` : ''}
    ${e.u && e.b === 1 ? `<a class="cp-ride-blog" href="${esc(e.u)}" target="_blank" rel="noopener">Leer crónica ↗</a>` : ''}</div></li>`;
}

// ------------------------------------------------------------------ «Cuándo rema»: años, estacionalidad y calendario anual
// Mismo aspecto que /calendario/ (clases cal-month, cal-grid, day l1–l3 de guia.css).
function renderCalendar(days, cur) {
  const body = document.getElementById('cp-calendar-body');
  const dated = days.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.d || ''));
  if (!dated.length) { body.innerHTML = '<p class="muted">Aún no hay fechas registradas.</p>'; return; }
  const byDay = new Map(); for (const e of dated) byDay.set(e.d, (byDay.get(e.d) || []).concat(e));
  const years = [...new Set(dated.map((e) => e.d.slice(0, 4)))].sort();
  const perMonth = (list) => { const m = Array(12).fill(0); for (const e of list) m[Number(e.d.slice(5, 7)) - 1]++; return m; };
  const season = perMonth(dated), smax = Math.max(...season);
  let year = years.at(-1), selected = null;
  const firstY = Number(years[0]), lastY = Number(years.at(-1));
  const allYears = Array.from({ length: lastY - firstY + 1 }, (_, i) => String(firstY + i));
  const yearCard = (y) => {
    const ds = dated.filter((e) => e.d.startsWith(y)), m = perMonth(ds), mx = Math.max(1, ...m);
    return `<button type="button" class="cp-ycard" data-y="${y}" aria-pressed="${y === year}"${ds.length ? '' : ' disabled'}><b>${y}</b><span class="cp-spark" aria-hidden="true">${m.map((v) => `<i style="height:${v ? Math.max(12, Math.round((v / mx) * 100)) : 4}%"${v ? '' : ' class="z"'}></i>`).join('')}</span><small>${ds.length} descensos · ${fmtKm(ds.reduce((t, e) => t + kmOf(e), 0))} km</small></button>`;
  };
  const draw = () => {
    const inYear = dated.filter((e) => e.d.startsWith(year));
    let months = '';
    for (let m = 0; m < 12; m++) {
      const mk = `${year}-${String(m + 1).padStart(2, '0')}`;
      const first = new Date(Number(year), m, 1), nd = new Date(Number(year), m + 1, 0).getDate(), off = (first.getDay() + 6) % 7;
      const mIn = inYear.filter((e) => e.d.startsWith(mk));
      let cells = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => `<span class="dow">${d}</span>`).join('') + '<span></span>'.repeat(off);
      for (let d = 1; d <= nd; d++) {
        const k = `${mk}-${String(d).padStart(2, '0')}`, list = byDay.get(k) || [];
        cells += list.length ? `<button type="button" class="day l${Math.min(list.length, 3)}${selected === k ? ' sel' : ''}" data-day="${k}" title="${esc(`${d} ${MONTHS[m]}: ${list.map((e) => e.r).join(' / ')}`)}">${d}</button>` : `<span class="day">${d}</span>`;
      }
      months += `<div class="cal-month${mIn.length ? '' : ' cp-empty-m'}"><span class="cal-mname">${MONTHS_L[m][0].toUpperCase() + MONTHS_L[m].slice(1)}<small>${mIn.length ? `${mIn.length} desc.` : ''}</small></span><div class="cal-grid">${cells}</div></div>`;
    }
    const sel = selected && byDay.get(selected);
    body.innerHTML = `
      <div class="cp-cal-top">
        <div class="cp-years" role="group" aria-label="Años">${allYears.map(yearCard).join('')}</div>
        ${years.length > 1 || dated.length > 4 ? `<div class="cp-season"><h3>Sus meses <small>todas las temporadas</small></h3><div class="cp-season-bars">${season.map((v, i) => `<span title="${MONTHS_L[i]}: ${v} descensos"><i style="height:${v ? Math.max(8, Math.round((v / smax) * 100)) : 2}%"></i><b>${MONTHS[i][0].toUpperCase()}</b></span>`).join('')}</div></div>` : ''}
      </div>
      <div class="cp-cal-yhead"><h3>${year} <small>${inYear.length} descensos · ${new Set(inYear.map((e) => e.d)).size} días · ${fmtKm(inYear.reduce((t, e) => t + kmOf(e), 0))} km</small></h3><span class="cal-legend">Menos <i class="l1"></i><i class="l2"></i><i class="l3"></i> Más</span></div>
      <div class="cal-months cp-cal-months">${months}</div>
      <div class="cp-cal-detail" aria-live="polite">${sel ? `<h3>${fmtDate(selected)}</h3><ul>${sel.map((e) => `<li>${e.id ? `<a href="/?t=${encodeURIComponent(e.id)}">${esc(e.r)}${e.s ? ` · ${esc(e.s)}` : ''}</a>` : `${esc(e.r)}${e.s ? ` · ${esc(e.s)}` : ''}`}${kmOf(e) ? ` <small>${fmtKm(kmOf(e))} km</small>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Pulsa un día marcado para ver qué remó.</p>'}</div>
      <p class="cp-more"><a href="/calendario/?año=${year}">Ver ${year} en el calendario general de la guía →</a></p>`;
  };
  body.addEventListener('click', (e) => {
    const y = e.target.closest('[data-y]'); if (y) { year = y.dataset.y; selected = null; draw(); return; }
    const d = e.target.closest('[data-day]'); if (d) { selected = d.dataset.day; draw(); body.querySelector(`[data-day="${selected}"]`)?.focus(); }
  });
  document.addEventListener('cp-year', (e) => { if (years.includes(e.detail)) { year = e.detail; selected = null; draw(); } });
  draw();
}

let map = null;
async function drawMap(secs) {
  const el = document.getElementById('cp-map');
  if (!el) return;
  if (!secs.length) { el.outerHTML = '<p class="muted">Sus descensos no tienen tramo en el mapa.</p>'; return; }
  await loadLeaflet();
  if (map) { map.remove(); map = null; }
  map = L.map(el, { scrollWheelZoom: false });
  baseLayer(L).addTo(map);
  // Cada tramo por su cauce (o su track GPS), como en el mapa general. Mientras llega, o si no hay, discontinua de embarque a desembarque.
  const lines = L.featureGroup().addTo(map), pins = L.featureGroup().addTo(map);
  const tracks = secs.some((s) => s.tr) ? fetch('/data/tracks-all.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})) : null;
  const pts = [];
  for (const s of secs) {
    if (!s.p) continue;
    const color = s.at ? '#4fb3d9' : gradeColor(s.g1), name = `${esc(s.r)} · ${esc(s.s)}`;
    const go = () => { location.href = `/?t=${encodeURIComponent(s.id)}`; };
    L.circleMarker(s.p, { radius: 7, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 })
      .bindTooltip(name).on('click', go).addTo(pins);
    const dash = s.e && L.polyline([s.p, s.e], { color, weight: 3, opacity: 0.8, dashArray: '8 7' }).bindTooltip(name, { sticky: true }).on('click', go).addTo(lines);
    if (s.tr) tracks.then((all) => {
      const c = all[s.id]?.c;
      if (!c?.length) return;
      if (dash) lines.removeLayer(dash);
      L.polyline(c, { color: '#fff', weight: 7, opacity: 0.85, interactive: false }).addTo(lines);
      L.polyline(c, { color, weight: 4, opacity: 0.95 }).bindTooltip(name, { sticky: true }).on('click', go).addTo(lines);
      pins.bringToFront();
    });
    pts.push(s.p, ...(s.e ? [s.e] : []));
  }
  if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 11 }); else if (pts.length) map.setView(pts[0], 10); else map.setView([40, 0], 4);
  map.on('focus click', () => map.scrollWheelZoom.enable());
}

main().catch((e) => { box.innerHTML = `<p class="muted">No se pudo cargar (${esc(e.message)}).</p>`; });

