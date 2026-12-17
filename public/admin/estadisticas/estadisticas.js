// Panel de estadísticas de visitas (tarea 75). Datos de /api/stats (Web Analytics + contador propio de fichas).
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Number(n || 0).toLocaleString('es-ES');
const KEY = 'rg-fotos-v2';
let token = (() => { try { return JSON.parse(localStorage.getItem(KEY))?.token || ''; } catch { return ''; } })();
const saveToken = (t) => { try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); s.token = t; localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nada */ } };
const LANGS = ['en', 'ca', 'fr', 'it'];
const DEVICE = { desktop: 'Ordenador', mobile: 'Móvil', tablet: 'Tableta', smarttv: 'Televisor', '': 'Desconocido' };

const params = new URLSearchParams(location.search);
if (params.get('dias')) $('#days').value = params.get('dias');

let names = new Map();
async function loadNames() {
  try {
    const idx = await fetch('/data/index.json').then((r) => r.json());
    names = new Map(idx.map((s) => [s.id, `${s.r} · ${s.s}`]));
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

function render(r) {
  const w = r.web?.error ? null : r.web;
  const t = r.tramos?.error ? null : r.tramos;
  const sk = w?.skipped || [];
  const skipped = sk.length ? `<div class="warn">Web Analytics no da datos de ${esc(sk[0].slice(0, 10))} a ${esc(sk[sk.length - 1].slice(11, 21))}: seguramente es más antiguo de lo que guarda Cloudflare. Las cifras son solo del resto del periodo.<br><span class="muted">${esc(sk[0].slice(23))}</span></div>` : '';
  $('#setup').innerHTML = setupHtml(r) + skipped + (r.tramos?.error ? `<div class="warn">${esc(r.tramos.error)}</div>` : '');
  const kpi = (n, label, sub = '') => `<div class="kpi"><b>${n == null ? '–' : fmt(n)}</b><small>${esc(label)}${sub ? `<br>${esc(sub)}` : ''}</small></div>`;
  const perDay = (n) => (n == null ? '' : `${fmt(Math.round(n / r.days))} al día`);
  $('#kpis').innerHTML = [
    kpi(w?.totals.visits, 'Visitas', perDay(w?.totals.visits)),
    kpi(w?.totals.views, 'Páginas vistas', w?.totals.visits ? `${(w.totals.views / w.totals.visits).toFixed(1).replace('.', ',')} por visita` : ''),
    kpi(t?.total, 'Fichas de tramo abiertas', perDay(t?.total)),
    kpi(t?.distinct, 'Tramos distintos vistos', names.size ? `de ${fmt(names.size)} en la guía` : ''),
  ].join('');
  $('#chart').innerHTML = chart(r.days, r.since, w, t);

  $('#tramos').innerHTML = table((t?.top || []).map((x) => ({ ...x, name: names.get(x.id) || x.id })), [
    { t: 'Tramo', k: 'name', html: (x) => `<a href="/?t=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">${esc(x.name)}</a>` },
    { t: 'Total', k: 'total' }, { t: 'Mapa', k: 'mapa' }, { t: 'Ficha completa', k: 'ficha' },
  ], { max: 50 });

  if (!w) { for (const k of ['pages', 'referers', 'countries', 'devices']) $(`#${k}`).innerHTML = '<p class="muted">Necesita Web Analytics.</p>'; return; }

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
  $('#referers').innerHTML = table(w.referers.map((x) => ({ ...x, k: x.k || '(directo o sin procedencia)' })), [
    { t: 'Desde', k: 'k' }, { t: 'Visitas', k: 'visits' }, { t: 'Vistas', k: 'views' },
  ]);
  $('#countries').innerHTML = table(w.countries, [{ t: 'País', k: 'k' }, { t: 'Visitas', k: 'visits' }, { t: 'Vistas', k: 'views' }]);
  $('#devices').innerHTML = table(w.devices.map((x) => ({ ...x, k: DEVICE[x.k] ?? x.k })), [{ t: 'Dispositivo', k: 'k' }, { t: 'Visitas', k: 'visits' }])
    + table(w.browsers.map((x) => ({ ...x, k: x.k || 'Desconocido' })), [{ t: 'Navegador', k: 'k' }, { t: 'Visitas', k: 'visits' }], { max: 8 });
}

async function load() {
  const days = $('#days').value;
  const r = token ? await fetch(`/api/stats?days=${days}`, { headers: { authorization: `Bearer ${token}` } }).catch(() => null) : null;
  const ok = r?.ok;
  $('#conn').className = ok ? 'on' : 'off';
  $('#conn').textContent = ok ? '● Conectado' : '○ Sin conectar';
  $('#lock').hidden = !!ok; $('#panel').hidden = !ok;
  if (!ok) {
    if (r) $('#err').textContent = r.status === 401 ? 'La clave no es correcta.' : `Error ${r.status}: ${(await r.json().catch(() => ({}))).error || ''}`;
    return;
  }
  render(await r.json());
}

$('#unlock').addEventListener('click', () => {
  const t = prompt('Clave de administración (la variable ADMIN_TOKEN de Cloudflare):', token || '');
  if (t == null) return;
  token = t.trim(); saveToken(token); load();
});
$('#conn').addEventListener('click', () => $('#unlock').click());
$('#days').addEventListener('change', () => {
  const u = new URL(location.href); u.searchParams.set('dias', $('#days').value); history.replaceState(null, '', u);
  load();
});
loadNames().then(load);
