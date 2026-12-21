// /companeros/: ficha de cada compañero de ruta con selector arriba, datos, mapa de sus tramos y cronología.
// Solo salen los compañeros que han aceptado aparecer (Publicar = s en la pestaña «Compañeros»; /data/companeros.json).
import { gradeColor } from './config.js';
import { loadIndex, esc } from './data.js';

const box = document.getElementById('cp');
const params = new URLSearchParams(location.search);
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fmtDate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
const fmtKm = (k) => (Math.round(k * 10) / 10).toLocaleString('es-ES');
const avatarUrl = (u, px) => (/googleusercontent\.com/.test(u) ? `${u.replace(/=[^/=]*$/, '')}=w${px}-h${px}-p` : u);
const avatar = (c, px = 96, cls = 'cp-av') => (c.avatar
  ? `<img class="${cls}" src="${esc(avatarUrl(c.avatar, px * 2))}" alt="" width="${px}" height="${px}" referrerpolicy="no-referrer">`
  : `<span class="${cls} cp-ini" style="width:${px}px;height:${px}px;font-size:${Math.round(px / 2.4)}px">${esc(c.name.charAt(0))}</span>`);

function loadLeaflet() {
  if (window.L) return Promise.resolve();
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = '/vendor/leaflet/leaflet.js'; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
}

async function main() {
  const [people, cal, index] = await Promise.all([
    fetch('/data/companeros.json').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    fetch('/data/calendar.json').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    loadIndex().catch(() => []),
  ]);
  if (!people.length) {
    box.innerHTML = '<p class="muted">Todavía no hay compañeros públicos. Cada compañero sale aquí cuando acepta aparecer en la guía.</p>';
    return;
  }
  const byId = new Map(index.map((s) => [s.id, s]));
  let cur = people.find((c) => c.id === params.get('c')) || people[0];
  const render = () => {
    const days = cal.filter((e) => !e.v && (e.p || []).includes(cur.id)).sort((a, b) => b.d.localeCompare(a.d));
    const secs = [...new Map(days.filter((e) => e.id && byId.has(e.id)).map((e) => [e.id, byId.get(e.id)])).values()];
    const rivers = [...new Set(days.map((e) => e.r))].sort((a, b) => a.localeCompare(b, 'es'));
    const years = [...new Set(days.map((e) => e.d.slice(0, 4)))];
    const km = days.reduce((t, e) => t + (e.kp ?? e.k ?? 0), 0);
    const countries = [...new Set(days.map((e) => e.c).filter(Boolean))];
    // Con quién más ha remado (entre los públicos)
    const mates = new Map();
    for (const e of days) for (const o of e.p || []) if (o !== cur.id) mates.set(o, (mates.get(o) || 0) + 1);
    const pById = new Map(people.map((c) => [c.id, c]));
    box.innerHTML = `
      <nav class="cp-pick" aria-label="Elegir compañero">${people.map((c) => `<a href="?c=${encodeURIComponent(c.id)}" data-c="${esc(c.id)}"${c.id === cur.id ? ' aria-current="page"' : ''} title="${esc(c.name)}">${avatar(c, 44)}<span>${esc(c.name)}</span></a>`).join('')}</nav>
      <label class="cp-select">Compañero <select id="cp-sel">${people.map((c) => `<option value="${esc(c.id)}"${c.id === cur.id ? ' selected' : ''}>${esc(c.name)} (${c.descents})</option>`).join('')}</select></label>
      <section class="sect cp-head">
        ${avatar(cur, 112, 'cp-av cp-big')}
        <div><h2>${esc(cur.name)}</h2>
          <dl class="stats cp-stats"><div><dt>Descensos</dt><dd>${days.length}</dd></div><div><dt>Días en el río</dt><dd>${new Set(days.map((e) => e.d)).size}</dd></div><div><dt>Ríos</dt><dd>${rivers.length}</dd></div><div><dt>Km juntos</dt><dd>${fmtKm(km)}</dd></div><div><dt>Países</dt><dd>${countries.length}</dd></div></dl>
          ${days.length ? `<p class="muted">De ${fmtDate(days.at(-1).d)} a ${fmtDate(days[0].d)}${countries.length ? ` · ${esc(countries.join(', '))}` : ''}</p>` : ''}
          ${cur.expert?.length ? `<p>🧭 <b>Experto local</b> en ${cur.expert.map((r) => `<a href="/?${new URLSearchParams({ q: r })}">${esc(r)}</a>`).join(', ')}</p>` : ''}
          ${cur.boats?.length ? `<p>🛶 ${cur.boats.map((b) => (b.id ? `<a href="/material/#${encodeURIComponent(b.id)}">${esc(b.name)}</a>` : esc(b.name))).join(', ')}</p>` : ''}
          <p><a class="btn" href="/tramos/?con=${encodeURIComponent(cur.id)}">Sus tramos en el índice</a> <a class="btn" href="/rios/?con=${encodeURIComponent(cur.id)}">Sus ríos</a></p>
        </div>
      </section>
      <section class="sect"><h2>Mapa de sus tramos <small>${secs.length}</small></h2><div id="cp-map" class="cp-map"></div></section>
      ${mates.size ? `<section class="sect"><h2>Con quién más ha remado</h2><p class="cp-mates">${[...mates].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id, n]) => pById.get(id) && `<a class="cp-chip" href="?c=${encodeURIComponent(id)}" data-c="${esc(id)}">${avatar(pById.get(id), 24)}${esc(pById.get(id).name)} <small>${n}</small></a>`).filter(Boolean).join('')}</p></section>` : ''}
      <section class="sect"><h2>Cronología</h2>
        ${years.map((y) => `<h3>${y}</h3><ol class="cp-tl">${days.filter((e) => e.d.startsWith(y)).map((e) => {
          const s = e.id && byId.get(e.id);
          const others = (e.p || []).filter((o) => o !== cur.id).map((o) => pById.get(o)).filter(Boolean);
          return `<li><time datetime="${e.d}">${fmtDate(e.d)}</time> <i class="gb" style="background:${e.at ? '#4fb3d9' : gradeColor(e.g1)}">${esc(e.g || '–')}</i>
            ${s ? `<a href="/?t=${encodeURIComponent(e.id)}">${esc(e.r)} · ${esc(e.s || '')}</a>` : `${esc(e.r)} · ${esc(e.s || '')}`}${(e.kp ?? e.k) ? ` <small>${fmtKm(e.kp ?? e.k)} km</small>` : ''}
            ${others.length ? `<span class="muted"> · con ${others.map((o) => `<a href="?c=${encodeURIComponent(o.id)}" data-c="${esc(o.id)}">${esc(o.name)}</a>`).join(', ')}</span>` : ''}
            ${e.u && e.b === 1 ? ` <a class="bm pub" href="${esc(e.u)}" target="_blank" rel="noopener">blog</a>` : ''}</li>`;
        }).join('')}</ol>`).join('')}
      </section>
      <section class="sect"><h2>Ríos <small>${rivers.length}</small></h2><p>${rivers.map((r) => esc(r)).join(' · ')}</p></section>`;
    document.title = `${cur.name} · Compañeros de ruta · The River Guide`;
    drawMap(secs);
  };
  const go = (id) => {
    cur = people.find((c) => c.id === id) || cur;
    history.replaceState(null, '', `?c=${encodeURIComponent(cur.id)}`);
    render();
    window.scrollTo({ top: box.offsetTop - 80, behavior: 'smooth' });
  };
  box.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-c]');
    if (!a || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); go(a.dataset.c);
  });
  box.addEventListener('change', (e) => { if (e.target.id === 'cp-sel') go(e.target.value); });
  render();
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
  if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 11 }); else map.setView(pts[0], 10);
  map.on('focus click', () => map.scrollWheelZoom.enable());
}

main().catch((e) => { box.innerHTML = `<p class="muted">No se pudo cargar (${esc(e.message)}).</p>`; });
