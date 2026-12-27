// Panel de estadísticas de visitas (tarea 75). Datos de /api/stats (Web Analytics + contador propio de fichas).
import { api, gate } from '/admin/session.js?v=1';
import { GROUPS, SOURCES, groupOf, nameOf, sourceOfHost } from '/js/origen-modelo.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Number(n || 0).toLocaleString('es-ES');
const LANGS = ['en', 'ca', 'fr', 'it', 'pl'];
const DEVICE = { desktop: 'Ordenador', mobile: 'Móvil', tablet: 'Tableta', smarttv: 'Televisor', '': 'Desconocido' };

const params = new URLSearchParams(location.search);
if (params.get('dias')) $('#days').value = params.get('dias');

$('#team').checked = params.get('equipo') === '1';

let names = new Map(), guide = 0;
async function loadNames() {
  try {
    const idx = await fetch('/data/index.json').then((r) => r.json());
    names = new Map(idx.map((s) => [s.id, `${s.r} · ${s.s}`]));
    // Los importados de RiverMap también se abren; no cuentan en «de N en la guía».
    guide = names.size;
    const rm = await fetch('/data/rivermap.json').then((r) => r.json());
    for (const s of rm.sections || []) if (!names.has(s.id)) names.set(s.id, `${s.r} · ${s.s}`);
  } catch { /* sin nombres */ }
}

/** /en/rios/aar/thun-berna/ → { lang: 'en', base: '/rios/aar/thun-berna/', id, label } */
function describePath(p) {
  const parts = String(p || '/').split('/').filter(Boolean);
  const lang = LANGS.includes(parts[0]) ? parts.shift() : 'es';
  const base = `/${parts.join('/')}${parts.length ? '/' : ''}`;
  let id = null;
  if (parts[0] === 'rios' && parts.length === 3) {
    id = names.has(`${parts[1]}-${parts[2]}`) ? `${parts[1]}-${parts[2]}` : names.has(parts[2]) ? parts[2] : null;
  }
  if (parts[0] === 't' && parts[1]) id = names.has(parts[1]) ? parts[1] : null;
  const label = id ? names.get(id) : base === '/' ? 'Mapa (portada)' : parts[0] === 'rios' && parts.length === 2 ? `Río: ${parts[1]}` : base;
  return { lang, base, id, label };
}

function table(rows, cols, { max = 25 } = {}) {
  if (!rows?.length) return '<p class="muted">Sin datos en este periodo.</p>';
  const top = Math.max(...rows.map((r) => r[cols[1].k] || 0), 1);
  const head = `<tr>${cols.map((c, i) => `<th${i ? ' class="n"' : ''}>${esc(c.t)}</th>`).join('')}</tr>`;
  const body = rows.slice(0, max).map((r) => `<tr>${cols.map((c, i) => (i
    ? `<td class="n">${fmt(r[c.k])}</td>`
    : `<td>${c.html ? c.html(r) : esc(r[c.k])}${i === 0 ? `<div class="bar" style="width:${Math.round(100 * (r[cols[1].k] || 0) / top)}%"></div>` : ''}</td>`)).join('')}</tr>`).join('');
  const more = rows.length > max ? `<p class="muted">… y ${rows.length - max} más.</p>` : '';
  return `<table>${head}${body}</table>${more}`;
}

function chart(days, since, web, tramos) {
  const start = new Date(`${since}T00:00:00Z`);
  const series = [];
  for (let i = 0; i <= days; i++) {
    const d = new Date(start.getTime() + i * 864e5).toISOString().slice(0, 10);
    series.push({ d, v: 0, t: 0 });
  }
  const at = new Map(series.map((x) => [x.d, x]));
  for (const r of web?.daily || []) if (at.has(r.k)) at.get(r.k).v = r.visits;
  for (const r of tramos?.daily || []) if (at.has(r.day)) at.get(r.day).t = r.n;
  const W = 1040; const H = 200; const L = 36; const B = 22; const n = series.length;
  const max = Math.max(1, ...series.map((x) => Math.max(x.v, x.t)));
  const step = (W - L - 6) / n; const y = (v) => H - B - (v / max) * (H - B - 10);
  const bars = series.map((x, i) => `<rect x="${L + i * step + 1}" y="${y(x.v)}" width="${Math.max(1, step - 2)}" height="${H - B - y(x.v)}" fill="#2378c8" opacity=".8"><title>${x.d}: ${x.v} visitas · ${x.t} fichas</title></rect>`).join('');
  const line = series.map((x, i) => `${i ? 'L' : 'M'}${(L + i * step + step / 2).toFixed(1)},${y(x.t).toFixed(1)}`).join(' ');
  const ticks = [0, 0.5, 1].map((f) => { const v = Math.round(max * f); return `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text><line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#e3ebef"/>`; }).join('');
  const every = Math.ceil(n / 10);
  const labels = series.map((x, i) => (i % every ? '' : `<text x="${L + i * step + step / 2}" y="${H - 6}" text-anchor="middle">${x.d.slice(8)}/${x.d.slice(5, 7)}</text>`)).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Visitas y fichas abiertas por día">${ticks}${bars}<path d="${line}" fill="none" stroke="#e8862a" stroke-width="2"/>${labels}</svg>`;
}

function setupHtml(r) {
  const w = r.web || {};
  if (!w.error) return '';
  const c = r.config || {};
  const missing = [!c.token && 'CF_API_TOKEN', !c.account && 'CF_ACCOUNT_ID'].filter(Boolean);
  return `<div class="warn"><b>Web Analytics todavía no está conectado.</b> ${esc(w.error)}
    ${missing.length ? `<br>Faltan en Cloudflare Pages: ${missing.map((m) => `<code>${m}</code>`).join(' y ')}. Los pasos están abajo, en «Cómo funciona».` : ''}
    <br>Mientras tanto, «Tramos más vistos» ya funciona con el contador propio.</div>`;
}

const pct = (n, all) => (all ? `${Math.round((100 * n) / all)} %` : '');
const chip = (src, n) => `<span class="src g-${groupOf(src)}">${esc(nameOf(src))} <b>${fmt(n)}</b></span>`;

/** De dónde viene la gente: por grupos y por fuente. Lo de antes del contador propio sale de Web Analytics. */
function renderSources(r, w) {
  const own = r.sources || { visits: [], opened: [] }, el = $('#sources');
  // Un contador recién estrenado diría menos de lo que hay: hasta que cubra el periodo, mandan los datos de Cloudflare.
  const covers = own.first && own.first <= r.since, rows = new Map();
  const at = (k) => rows.get(k) || rows.set(k, { k, n: 0, opened: 0, direct: 0 }).get(k);
  const cf = !covers && w?.referers?.length;
  if (cf) for (const x of w.referers) { const k = sourceOfHost(x.k); if (k !== 'guia') at(k).n += x.visits; } else for (const x of own.visits) at(x.src).n += x.n;
  for (const x of own.opened) if (x.src !== 'guia') Object.assign(at(x.src), { opened: x.n, direct: x.direct });
  const list = [...rows.values()].filter((x) => x.n || x.opened).sort((a, b) => b.n - a.n || b.opened - a.opened), all = list.reduce((n, x) => n + x.n, 0);
  if (!list.length) { el.innerHTML = '<p class="muted">Todavía no hay datos en este periodo.</p>'; return; }
  const groups = Object.keys(GROUPS).filter((g) => g !== 'guia').map((g) => [g, list.filter((x) => groupOf(x.k) === g).reduce((n, x) => n + x.n, 0)]);
  el.innerHTML = `<div class="groups">${groups.map(([g, n]) => `<div class="g-${g}"><b>${fmt(n)}</b><span>${GROUPS[g]}</span><small>${pct(n, all) || '0 %'}</small></div>`).join('')}</div>
    ${table(list.map((x) => ({ ...x, name: nameOf(x.k) })), [
    { t: 'Fuente', k: 'name', html: (x) => `<span class="dot g-${groupOf(x.k)}"></span>${esc(x.name)} <span class="muted">${SOURCES[x.k] ? '' : 'web'}</span>` },
    { t: 'Visitas', k: 'n' }, { t: 'Fichas', k: 'opened' }, { t: 'Entran por ficha', k: 'direct' },
  ], { max: 30 })}
    <p class="muted">${cf ? `Las visitas de este periodo son de Cloudflare, que no siempre reconoce Instagram ni WhatsApp. ${own.first ? `El contador propio empezó el ${own.first.split('-').reverse().join('/')}.` : 'El contador propio aún no tiene datos.'} ` : ''}«Directo» incluye enlaces abiertos desde WhatsApp y otras apps que no dicen de dónde vienen.</p>`;
}

/** Tramos más vistos, con cómo se abren y de qué fuente llegan. */
function renderTramos(r, t) {
  const by = new Map();
  for (const x of r.sources?.tramos || []) {
    const c = by.get(x.id) || by.set(x.id, { fuera: 0, enMapa: 0, guia: 0, src: {} }).get(x.id);
    c[x.how === 'mapa' ? 'enMapa' : x.how] += x.n; if (x.how === 'fuera') c.src[x.src] = (c.src[x.src] || 0) + x.n;
  }
  const only = $('#only').value;
  const rows = (t?.top || []).map((x) => ({ fuera: 0, enMapa: 0, guia: 0, src: {}, ...x, ...by.get(x.id), name: names.get(x.id) || x.id }))
    .map((x) => (only ? { ...x, picked: Object.entries(x.src).filter(([k]) => groupOf(k) === only).reduce((n, [, v]) => n + v, 0) } : x)).filter((x) => !only || x.picked);
  if (only) rows.sort((a, b) => b.picked - a.picked);
  $('#tramos').innerHTML = table(rows, [
    { t: 'Tramo', k: 'name', html: (x) => `<a href="/?t=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">${esc(x.name)}</a>${Object.keys(x.src).length ? `<div class="srcs">${Object.entries(x.src).filter(([k]) => !only || groupOf(k) === only).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => chip(k, n)).join('')}</div>` : ''}` },
    ...(only ? [{ t: GROUPS[only], k: 'picked' }] : []), { t: 'Total', k: 'total' }, { t: 'Mapa', k: 'enMapa' }, { t: 'Otra página', k: 'guia' }, { t: 'Enlace', k: 'fuera' },
  ], { max: 50 });
}

let last = null;
$('#only').addEventListener('change', () => { if (last) renderTramos(last, last.tramos?.error ? null : last.tramos); });
function render(r) {
  last = r;
  const w = r.web?.error ? null : r.web;
  const t = r.tramos?.error ? null : r.tramos;
  const sk = w?.skipped || [];
  const skipped = sk.length ? `<div class="warn">Web Analytics no da datos de ${esc(sk[0].slice(0, 10))} a ${esc(sk[sk.length - 1].slice(11, 21))}: seguramente es más antiguo de lo que guarda Cloudflare. Las cifras son solo del resto del periodo.<br><span class="muted">${esc(sk[0].slice(23))}</span></div>` : '';
  $('#setup').innerHTML = setupHtml(r) + skipped + (r.tramos?.error ? `<div class="warn">${esc(r.tramos.error)}</div>` : '');
  const kpi = (n, label, sub = '') => `<div class="kpi"><b>${n == null ? '–' : fmt(n)}</b><small>${esc(label)}${sub ? `<br>${esc(sub)}` : ''}</small></div>`;
  // El día empieza a las 00:00 UTC, como en los contadores: la 1:00 en España, o las 2:00 en verano.
  const start = new Date(`${r.since}T00:00:00Z`).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Madrid' });
  const perDay = (n) => (n == null ? '' : !r.days ? `hoy, desde ${start.startsWith('1:') ? 'la' : 'las'} ${start}` : `${fmt(Math.round(n / r.days))} al día`);
  $('#kpis').innerHTML = [
    kpi(w?.totals.visits, 'Visitas', perDay(w?.totals.visits)),
    kpi(w?.totals.views, 'Páginas vistas', w?.totals.visits ? `${(w.totals.views / w.totals.visits).toFixed(1).replace('.', ',')} por visita` : ''),
    kpi(t?.total, 'Fichas de tramo abiertas', perDay(t?.total)),
    kpi(t?.distinct, 'Tramos distintos vistos', guide ? `la guía tiene ${fmt(guide)}, más los de RiverMap` : ''),
  ].join('');
  $('#daily').hidden = !r.days; // un solo día no hace gráfico
  if (r.days) $('#chart').innerHTML = chart(r.days, r.since, w, t);

  const g = r.team, parts = g ? [[g.visits, 'visita', 'visitas'], [g.opened, 'ficha', 'fichas']].filter(([n]) => n).map(([n, one, many]) => `${fmt(n)} ${n === 1 ? one : many}`).join(' y ') : '';
  $('#teamInfo').textContent = !g ? '' : [parts ? `${g.shown ? 'Incluidas' : 'Ocultas'}: ${parts}.` : 'Ninguna en este periodo.',
    g.first && g.first > r.since ? `Se separan desde el ${g.first.split('-').reverse().join('/')}; las anteriores están mezcladas.` : '',
    !g.shown && w?.admin ? 'Cloudflare no ha dejado quitar las páginas de /admin/.' : ''].filter(Boolean).join(' ');

  renderSources(r, w);
  renderTramos(r, t);

  if (!w) { for (const k of ['pages', 'countries', 'devices']) $(`#${k}`).innerHTML = '<p class="muted">Necesita Web Analytics.</p>'; return; }

  // Páginas: se juntan los idiomas de la misma página y se muestran como columnas.
  const pages = new Map();
  for (const p of w.pages) {
    const d = describePath(p.k);
    const cur = pages.get(d.base) || { ...d, views: 0, visits: 0, langs: {} };
    cur.views += p.views; cur.visits += p.visits; cur.langs[d.lang] = (cur.langs[d.lang] || 0) + p.views;
    pages.set(d.base, cur);
  }
  $('#pages').innerHTML = table([...pages.values()].sort((a, b) => b.views - a.views), [
    { t: 'Página', k: 'label', html: (x) => `<a href="${esc(x.base)}" target="_blank" rel="noopener">${esc(x.label)}</a>${Object.keys(x.langs).some((l) => l !== 'es') ? ` <span class="muted">(${Object.entries(x.langs).map(([l, n]) => `${l} ${n}`).join(' · ')})</span>` : ''}` },
    { t: 'Vistas', k: 'views' }, { t: 'Visitas', k: 'visits' },
  ]);
  $('#countries').innerHTML = table(w.countries, [{ t: 'País', k: 'k' }, { t: 'Visitas', k: 'visits' }, { t: 'Vistas', k: 'views' }]);
  $('#devices').innerHTML = table(w.devices.map((x) => ({ ...x, k: DEVICE[x.k] ?? x.k })), [{ t: 'Dispositivo', k: 'k' }, { t: 'Visitas', k: 'visits' }])
    + table(w.browsers.map((x) => ({ ...x, k: x.k || 'Desconocido' })), [{ t: 'Navegador', k: 'k' }, { t: 'Visitas', k: 'visits' }], { max: 8 });
}

async function loadAccountActivity() {
  const box = $('#account-activity'), table = $('#account-activity-table');
  const r = await api('/api/actividad/admin').catch(() => null);
  if (!r || r.status === 401 || r.status === 403) { box.hidden = true; table.replaceChildren(); return; }
  box.hidden = false;
  if (!r.ok) { table.textContent = 'No se ha podido cargar la actividad de las cuentas.'; return; }
  const d = await r.json();
  $('#activity-year').textContent = d.year;
  const n = x => x == null ? '—' : fmt(x);
  const people = d.people || [];
  table.innerHTML = `<p>${fmt(people.filter(x => x.counting).length)} de ${fmt(people.length)} cuentas con conteo activado · ${fmt(people.filter(x => x.public).length)} visibles en el top</p>
    <div style="overflow:auto"><table><thead><tr><th>Cuenta</th><th>Conteo</th><th>Top público</th><th class="n">Ríos</th><th class="n">Tramos</th><th class="n">Días</th></tr></thead><tbody>${people.map(x => `<tr><td>${esc(x.name)}</td><td>${x.counting ? 'Activo' : 'Desactivado'}</td><td>${x.public ? 'Visible' : 'No visible'}</td><td class="n">${n(x.rios)}</td><td class="n">${n(x.tramos)}</td><td class="n">${n(x.dias)}</td></tr>`).join('')}</tbody></table></div>`;
}

let asked = 0;
async function load() {
  const days = $('#days').value;
  const mine = ++asked;
  const r = await api(`/api/stats?days=${days}${$('#team').checked ? '&team=1' : ''}`).catch(() => null);
  if (mine !== asked) return; // ya se ha pedido otra cosa
  const ok = r?.ok;
  $('#panel').hidden = !ok; $('#err').textContent = '';
  if (!ok) {
    $('#err').textContent = r ? `Error ${r.status}: ${(await r.json().catch(() => ({}))).error || ''}` : 'Sin conexión. Recarga la página.';
    return;
  }
  render(await r.json());
}

for (const s of ['#days', '#team']) $(s).addEventListener('change', () => {
  const u = new URL(location.href); u.searchParams.set('dias', $('#days').value);
  if ($('#team').checked) u.searchParams.set('equipo', '1'); else u.searchParams.delete('equipo');
  history.replaceState(null, '', u);
  load();
});
loadNames().then(() => gate('estadisticas', async () => { await Promise.all([load(), loadAccountActivity()]); }));
