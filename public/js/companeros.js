// /companeros/: ficha de cada compañero de ruta con selector arriba, datos, mapa de sus tramos y cronología.
// Solo salen los compañeros que han aceptado aparecer (Publicar = s en la pestaña «Compañeros»; /data/companeros.json).
import { proposeCompanion } from './companion-proposals.js';
import { gradeColor } from './config.js';
import { loadIndex, esc } from './data.js';
import { companionPath, companionRoute, directoryResults, monthGrid, shiftMonth } from './companion-directory.js';

const box = document.getElementById('cp');
const params = new URLSearchParams(location.search);
const route = companionRoute(location.pathname);
const profileHref = (id) => companionPath(id, route.lang);
const ORDERS = [['descents','Más descensos'],['surname','Apellido (A–Z)'],['name','Nombre (A–Z)'],['recent','Último descenso juntos'],['km','Más kilómetros juntos']];
const PREF_KEY = 'rg-companeros-directory';
function readPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; } }
function savePrefs(prefs) { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch { /* sin almacenamiento */ } }
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fmtDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
const fmtKm = (k) => (Math.round(k * 10) / 10).toLocaleString('es-ES');
const safePhoto = value => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
const riverSlug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80) || 'rio';
const photothumb = (url, width=320) => /^https:\/\/lh3\.googleusercontent\.com\//.test(url) ? url.replace(/=[^/=]*$/,'')+'=w'+width : url;
const avatarUrl = (u, px) => (/googleusercontent\.com/.test(u) ? `${u.replace(/=[^/=]*$/, '')}=w${px}-h${px}-p` : u);
const avatar = (c, px = 96, cls = 'cp-av') => (c.avatar
  ? `<img class="${cls}" src="${esc(avatarUrl(c.avatar, px * 2))}" alt="" width="${px}" height="${px}" referrerpolicy="no-referrer">`
  : `<span class="${cls} cp-ini" style="width:${px}px;height:${px}px;font-size:${Math.round(px / 2.4)}px">${esc(c.name.charAt(0))}</span>`);

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = '/vendor/leaflet/leaflet.js'; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
}

async function main() {
  const [roster, cal, index, photos] = await Promise.all([
    fetch('/data/companeros.json').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch('/data/calendar.json').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    loadIndex().catch(() => []),
    fetch('/api/companions/public-photos', {cache:'no-store'}).then(r => r.ok ? r.json() : {}).catch(() => ({})),
  ]);
  const people = roster.map(c => { const p=photos[c.id]||{}; return {...c,...(Object.hasOwn(p,'avatar') ? {avatar:p.avatar?.url||null} : {}),gallery:Array.isArray(p.gallery)?p.gallery:[]}; });
  if (!people.length) {
    box.innerHTML = '<p class="muted">Todavía no hay compañeros públicos. Cada compañero sale aquí cuando acepta aparecer en la guía.</p>';
    return;
  }
  const byId = new Map(index.map((s) => [s.id, s]));
  const requested = route.id || params.get('c');
  const cur = requested ? people.find((c) => c.id === requested) : people[0];
  if (!cur) {
    box.innerHTML = `<p class="muted">Este perfil no está disponible. <a href="${route.lang === 'es' ? '' : '/' + route.lang}/companeros/">Ver compañeros de ruta</a>.</p>`;
    return;
  }
  // Enlaces antiguos siguen funcionando y pasan a la URL canónica, también en otros idiomas.
  if (!route.id && params.has('c')) { location.replace(profileHref(cur.id) + location.hash); return; }
  const prefs = readPrefs();
  let view = prefs.view === 'list' ? 'list' : 'avatars';
  let order = ORDERS.some(([id]) => id === prefs.order) ? prefs.order : 'descents';
  let query = '';
  function renderPicker() {
    const list = directoryResults(people, query, order);
    const picker = document.getElementById('cp-results');
    picker.className = `cp-pick${view === 'list' ? ' cp-list' : ' cp-avatars'}`;
    picker.innerHTML = list.map((c) => `<a href="${profileHref(c.id)}"${c.id === cur.id ? ' aria-current="page"' : ''} title="${esc(c.name)}">${avatar(c, 44)}<span>${esc(c.name)}</span>${view === 'list' ? `<small>${c.descents || 0} descensos</small>` : ''}</a>`).join('');
    document.getElementById('cp-count').textContent = `${list.length} de ${people.length} compañeros`;
    document.getElementById('cp-empty').hidden = !!list.length;
    document.getElementById('cp-sel').innerHTML = `<option value="">Elegir compañero…</option>` + list.map((c) => `<option value="${esc(c.id)}"${c.id === cur.id ? ' selected' : ''}>${esc(c.name)} (${c.descents || 0})</option>`).join('');
    document.getElementById('cp-select-label').hidden = view === 'list' || !list.length;
    document.querySelectorAll('[data-cp-view]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.cpView === view)));
  }
  const render = () => {
    const days = cal.filter((e) => !e.v && (e.p || []).includes(cur.id)).sort((a, b) => b.d.localeCompare(a.d));
    const secs = [...new Map(days.filter((e) => e.id && byId.has(e.id)).map((e) => [e.id, byId.get(e.id)])).values()];
    const knownRivers = new Set(index.map(s=>riverSlug(s.r)));
    const riverHref = r => knownRivers.has(riverSlug(r)) ? '/rios/'+riverSlug(r)+'/' : '/?'+new URLSearchParams({q:r});
    const rivers = [...new Set(days.map((e) => e.r).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const years = [...new Set(days.map((e) => e.d.slice(0, 4)))];
    const km = days.reduce((t, e) => t + (e.kp ?? e.k ?? 0), 0);
    const countries = [...new Set(days.map((e) => e.c).filter(Boolean))];
    // Con quién más ha remado (entre los públicos)
    const mates = new Map();
    for (const e of days) for (const o of e.p || []) if (o !== cur.id) mates.set(o, (mates.get(o) || 0) + 1);
    const pById = new Map(people.map((c) => [c.id, c]));
    box.innerHTML = `
      <div class="cp-directory">
      <div class="cp-tools">
        <label class="cp-search"><span>Buscar compañero</span><input id="cp-q" type="search" placeholder="Nombre o apellido…" autocomplete="off"></label>
        <label class="cp-sort"><span>Ordenar por</span><select id="cp-sort">${ORDERS.map(([id,label]) => `<option value="${id}"${id===order?' selected':''}>${label}</option>`).join('')}</select></label>
        <div class="cp-views" role="group" aria-label="Vista de compañeros"><button type="button" data-cp-view="avatars" aria-pressed="${view==='avatars'}">Avatares</button><button type="button" data-cp-view="list" aria-pressed="${view==='list'}">Lista</button></div>
        <output id="cp-count" aria-live="polite"></output>
      </div>
      <nav id="cp-results" class="cp-pick" aria-label="Elegir compañero"></nav>
      <p class="muted" id="cp-empty" hidden>No se han encontrado compañeros.</p>
      <label id="cp-select-label" class="cp-select">Compañero <select id="cp-sel"></select></label>
      </div>
      <section class="sect cp-head">
        <div class="cp-avatar-actions">${avatar(cur, 112, 'cp-av cp-big')}<button type="button" class="btn cp-avatar-change" data-propose="avatar">Proponer nuevo avatar</button></div>
        <div><h2>${esc(cur.name)}</h2>
          <dl class="stats cp-stats"><div><dt>Descensos</dt><dd>${days.length}</dd></div><div><dt>Días en el río</dt><dd>${new Set(days.map((e) => e.d)).size}</dd></div><div><dt>Ríos</dt><dd>${rivers.length}</dd></div><div><dt>Km juntos</dt><dd>${fmtKm(km)}</dd></div><div><dt>Países</dt><dd>${countries.length}</dd></div></dl>
          ${days.length ? `<p class="muted">De ${fmtDate(days.at(-1).d)} a ${fmtDate(days[0].d)}${countries.length ? ` · ${esc(countries.join(', '))}` : ''}</p>` : ''}
          ${cur.expert?.length ? `<p>🧭 <b>Experto local</b> en ${cur.expert.map((r) => `<a href="/?${new URLSearchParams({ q: r })}">${esc(r)}</a>`).join(', ')}</p>` : ''}
          ${cur.boats?.length ? `<p>🛶 ${cur.boats.map((b) => (b.id ? `<a href="/material/#${encodeURIComponent(b.id)}">${esc(b.name)}</a>` : esc(b.name))).join(', ')}</p>` : ''}
          <p class="cp-actions"><button type="button" class="btn" id="cp-share">Compartir perfil</button> <button type="button" class="btn" data-propose="other">Proponer cambios</button> <a class="btn" href="/tramos/?con=${encodeURIComponent(cur.id)}">Sus tramos en el índice</a> <a class="btn" href="/rios/?con=${encodeURIComponent(cur.id)}">Sus ríos</a></p><p id="cp-share-status" role="status" class="muted" hidden></p>
        </div>
      </section>
      <section class="sect"><h2>Mapa de sus tramos <small>${secs.length}</small></h2><div id="cp-map" class="cp-map"></div></section>
      ${mates.size ? `<section class="sect"><h2>Con quién más ha remado</h2><p class="cp-mates">${[...mates].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id, n]) => pById.get(id) && `<a class="cp-chip" href="${profileHref(id)}">${avatar(pById.get(id), 24)}${esc(pById.get(id).name)} <small>${n}</small></a>`).filter(Boolean).join('')}</p></section>` : ''}
      <section class="sect cp-gallery"><div class="cp-gallery-head"><h2>Galería${cur.gallery.length ? ` <small>${cur.gallery.length}</small>` : ''}</h2><div class="cp-actions"><button class="btn" type="button" data-propose="add-photo">+ Proponer foto</button>${cur.gallery.length ? '<button class="btn" type="button" data-propose="remove-photo">Solicitar retirar foto</button>' : ''}</div></div>${cur.gallery.length ? `<div class="cp-gallery-grid">${cur.gallery.filter(p=>safePhoto(p.url)).map(p=>`<figure><a href="${esc(photothumb(safePhoto(p.url),1600))}" target="_blank" rel="noopener"><img src="${esc(photothumb(safePhoto(p.url),650))}" alt="${esc(p.title||cur.name)}" loading="lazy" referrerpolicy="no-referrer"></a>${p.title||p.credit?`<figcaption>${esc(p.title||'')}${p.credit&&p.credit!==p.title?`<small>${esc(p.credit)}</small>`:''}</figcaption>`:''}</figure>`).join('')}</div>` : '<p class="muted">Todavía no hay fotos destacadas.</p>'}</section>
      <section class="sect" id="cp-calendar"><h2>Calendario de descensos</h2><div id="cp-calendar-body"></div></section>
      <section class="sect"><h2>Cronología</h2>
        ${years.map((y) => `<h3>${y}</h3><ol class="cp-tl">${days.filter((e) => e.d.startsWith(y)).map((e) => {
          const s = e.id && byId.get(e.id);
          const others = (e.p || []).filter((o) => o !== cur.id).map((o) => pById.get(o)).filter(Boolean);
          const image=safePhoto(e.im||s?.im);
          const href=s ? '/?t='+encodeURIComponent(e.id) : null;
          return `<li class="cp-ride"><div class="cp-ride-photo">${image ? (href ? `<a href="${href}" tabindex="-1">` : '')+`<img src="${esc(photothumb(image,360))}" alt="" loading="lazy" referrerpolicy="no-referrer">`+(href?'</a>':'') : '<span aria-hidden="true">≈</span>'}</div>
            <div class="cp-ride-content"><div class="cp-ride-meta"><time datetime="${e.d}">${fmtDate(e.d)}</time>${e.c ? `<span>${esc(e.c)}</span>`:''}${e.g?`<i class="gb" style="background:${e.at ? '#4fb3d9' : gradeColor(e.g1)}">${esc(e.g)}</i>`:''}${(e.kp ?? e.k)?`<span>${fmtKm(e.kp ?? e.k)} km</span>`:''}</div>
            <a class="cp-ride-river" href="${esc(riverHref(e.r))}">${esc(e.r)}</a>
            <div class="cp-ride-title">${href?`<a href="${href}">${esc(e.s || e.r)}</a>`:esc(e.s || e.r)}</div>
            ${others.length ? `<div class="cp-ride-mates">Con ${others.map(o=>`<a href="${profileHref(o.id)}">${esc(o.name)}</a>`).join(', ')}</div>` : ''}
            ${e.u && e.b === 1 ? `<a class="cp-ride-blog" href="${esc(e.u)}" target="_blank" rel="noopener">Leer crónica ↗</a>` : ''}</div></li>`;
        }).join('')}</ol>`).join('')}
      </section>
      <section class="sect"><h2>Ríos <small>${rivers.length}</small></h2><div class="cp-river-tags">${rivers.map(r=>`<a href="${esc(riverHref(r))}">${esc(r)}</a>`).join('')}</div></section>`;
    if (!route.id) document.title = `${cur.name} · Compañeros de ruta · The River Guide`;
    renderPicker();
    renderCalendar(days);
    drawMap(secs).catch(() => { const el = document.getElementById('cp-map'); if (el) el.textContent = 'No se pudo cargar el mapa.'; });
  };
  box.addEventListener('input', (e) => { if (e.target.id === 'cp-q') { query = e.target.value; renderPicker(); } });
  box.addEventListener('change', (e) => {
    if (e.target.id === 'cp-sort') { order = e.target.value; savePrefs({view,order}); renderPicker(); }
    if (e.target.id === 'cp-sel' && e.target.value) location.href = profileHref(e.target.value);
  });
  box.addEventListener('click', async (e) => {
    const proposal = e.target.closest('[data-propose]'); if(proposal){proposeCompanion(cur,proposal.dataset.propose);return;}
    const viewButton = e.target.closest('[data-cp-view]');
    if (viewButton) { view = viewButton.dataset.cpView; savePrefs({view,order}); renderPicker(); return; }
    if (!e.target.closest('#cp-share')) return;
    const url = new URL(profileHref(cur.id), location.origin).href;
    const status = document.getElementById('cp-share-status');
    try {
      if (navigator.share) { await navigator.share({ title: `${cur.name} · The River Guide`, url }); return; }
      if (!navigator.clipboard) throw new Error('clipboard');
      await navigator.clipboard.writeText(url); status.textContent = 'Enlace copiado';
    } catch (error) {
      if (error?.name === 'AbortError') return;
      status.innerHTML = `Enlace del perfil: <a href="${esc(url)}">${esc(url)}</a>`;
    }
    status.hidden = false;
  });
  render();

}

// Calendario mensual (solo fechas de descensos reales del calendario público).
const monthLabel = (month) => new Date(`${month}-01T12:00:00Z`).toLocaleDateString('es-ES', {month:'long',year:'numeric',timeZone:'UTC'});
function renderCalendar(days) {
  const body = document.getElementById('cp-calendar-body');
  const dated = days.filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.d || ''));
  const groups = new Map();
  for (const e of dated) { if (!groups.has(e.d)) groups.set(e.d,[]); groups.get(e.d).push(e); }
  const dates = [...groups.keys()].sort();
  if (!dates.length) { body.innerHTML = '<p class="muted">Aún no hay fechas registradas.</p>'; return; }
  const months = [...new Set(dates.map(d=>d.slice(0,7)))].reverse();
  let month = months[0], selected = dates.at(-1);
  const draw = () => {
    const choices = [...new Set([month,...months])].sort().reverse();
    const monthlyDates = dates.filter(d=>d.startsWith(month));
    body.innerHTML = `<div class="cp-cal-head"><button type="button" data-shift="-1" aria-label="Mes anterior">‹</button><label><span class="cp-sr">Mes de descensos</span><select id="cp-month">${choices.map(m=>`<option value="${m}"${m===month?' selected':''}>${esc(monthLabel(m))}</option>`).join('')}</select></label><button type="button" data-shift="1" aria-label="Mes siguiente">›</button><span class="muted">${monthlyDates.length} días con descensos</span></div>
      <div class="cp-cal-grid" aria-label="${esc(monthLabel(month))}">${['L','M','X','J','V','S','D'].map(d=>`<span class="cp-weekday">${d}</span>`).join('')}${monthGrid(month).map(d=>{ if (!d) return '<span></span>'; const n=groups.get(d)?.length||0; return n ? `<button type="button" class="cp-cal-day has-rides" aria-pressed="${d===selected}" data-day="${d}" aria-label="${fmtDate(d)}: ${n} descensos">${Number(d.slice(-2))}${n>1?`<small>${n}</small>`:''}</button>` : `<span class="cp-cal-day">${Number(d.slice(-2))}</span>`; }).join('')}</div>
      <div class="cp-cal-detail" aria-live="polite">${selected && groups.has(selected) ? `<h3>${fmtDate(selected)}</h3><ul>${groups.get(selected).map(e=>`<li>${e.id ? `<a href="/?t=${encodeURIComponent(e.id)}">${esc(e.r)} · ${esc(e.s || '')}</a>` : `${esc(e.r)} · ${esc(e.s || '')}`}</li>`).join('')}</ul>` : '<p class="muted">Selecciona un día resaltado para ver sus descensos.</p>'}</div>`;
  };
  const setMonth = m => { month=m; selected=dates.filter(d=>d.startsWith(month)).at(-1)||null; draw(); };
  body.addEventListener('click', e=>{ const shift=e.target.closest('[data-shift]'); if(shift) { setMonth(shiftMonth(month,Number(shift.dataset.shift))); return; } const day=e.target.closest('[data-day]'); if(day){ selected=day.dataset.day;draw();body.querySelector(`[data-day="${selected}"]`)?.focus(); } });
  body.addEventListener('change', e=>{ if(e.target.id==='cp-month') setMonth(e.target.value); });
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
  L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '&copy; OpenStreetMap, SRTM | OpenTopoMap (CC-BY-SA)' }).addTo(map);
  const pts = [];
  for (const s of secs) {
    if (!s.p) continue;
    const color = s.at ? '#4fb3d9' : gradeColor(s.g1);
    L.circleMarker(s.p, { radius: 7, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 })
      .bindTooltip(`${s.r} · ${s.s}`).on('click', () => { location.href = `/?t=${encodeURIComponent(s.id)}`; }).addTo(map);
    if (s.e) L.polyline([s.p, s.e], { color, weight: 3, opacity: 0.8 }).addTo(map);
    pts.push(s.p);
  }
  if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 11 }); else if (pts.length) map.setView(pts[0], 10); else map.setView([40, 0], 4);
  map.on('focus click', () => map.scrollWheelZoom.enable());
}

main().catch((e) => { box.innerHTML = `<p class="muted">No se pudo cargar (${esc(e.message)}).</p>`; });

