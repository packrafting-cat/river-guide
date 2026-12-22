// Calendario de descensos: año navegable (qué días se ha remado) + lista cronológica con filtros.
// Datos: /data/calendar.json (lo genera la sincronización a partir de la columna «Dia»).
// 45 · Cifras reales: «n» = descensos (columna «#»), «kp» = km remados (columna «Km1»), «v» = visita sin descenso.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmtKm = (k) => (Math.round(k * 10) / 10).toLocaleString('es-ES');
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const AT = '#4fb3d9';
function gradeColor(g) {
  if (!g) return '#8a97a0';
  if (g <= 2) return '#2f9e5b';
  if (g === 3) return '#2378c8';
  if (g === 4) return '#e0671f';
  return '#1b1b1b';
}
const gradeKey = (e) => (e.at ? 6 : !e.g1 ? 0 : e.g1 <= 2 ? 1 : e.g1 >= 5 ? 5 : e.g1);
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const today = new Date();
const todayIso = iso(today.getFullYear(), today.getMonth(), today.getDate());

const params = new URLSearchParams(location.search);
const st = {
  year: Number(params.get('año')) || null,
  day: params.get('dia') || '',
  month: params.get('mes') || '', // «aaaa-mm»
  q: params.get('q') || '',
  scope: params.get('ambito') === 'todos' ? 'all' : params.get('ambito') || 'year',
  country: params.get('pais') || '',
  grade: params.get('g') || '',
  blog: params.get('blog') || '',
  order: params.get('orden') || 'desc',
  img: params.get('imagen') === 'con' ? '1' : params.get('imagen') === 'sin' ? '0' : '',
  who: params.get('quien') || '', // '' todos · 'pc' Packrafting.cat · 'cm' comunidad
  kind: params.get('tipo') || '', // '' todo · 'desc' descensos · 'vis' visitas
};
const isVisit = (e) => !!e.v;
const nOf = (e) => (e.v ? 0 : e.n ?? 1);
const kmOf = (e) => (e.kp ?? e.k ?? 0);
const LOGO = 'https://lh3.googleusercontent.com/pw/AP1GczMbyVIaEg66EuyBcaIvfmK1DaDV_a0zKVnZNWZWVtnQ2V6OBhNVhBTzUtIFigpEf0QMAyd3rey52GXdgfukbllnYhdEiRv1J7rxD2DgmMBJsDO2ll-a6w1zeUEsGhp4dDyLjxvE8F2d-9LEuFh4-Ag85g';
const thumbOf = (e) => (e.im ? (/^https:\/\/lh3\./.test(e.im) ? `${e.im}=w160-h160-c` : e.im) : `${LOGO}=w160-h160-c`);
let all = [], years = [];

function saveUrl() {
  const p = new URLSearchParams();
  p.set('vista', 'descensos');
  if (st.year) p.set('año', st.year);
  if (st.day) p.set('dia', st.day);
  if (st.month) p.set('mes', st.month);
  if (st.q) p.set('q', st.q);
  if (st.scope !== 'year') p.set('ambito', st.scope);
  if (st.country) p.set('pais', st.country);
  if (st.grade) p.set('g', st.grade);
  if (st.blog) p.set('blog', st.blog);
  if (st.order !== 'desc') p.set('orden', st.order);
  if (st.img) p.set('imagen', st.img === '1' ? 'con' : 'sin');
  if (st.kind) p.set('tipo', st.kind);
  if (st.who) p.set('quien', st.who);
  history.replaceState(null, '', p.toString() ? `?${p}` : location.pathname);
}

// Filtros de la lista que también se aplican al calendario (texto, país, dificultad, artículo).
function matchesFilters(e) {
  if (st.kind === 'desc' && isVisit(e)) return false;
  if (st.kind === 'vis' && !isVisit(e)) return false;
  if (st.who && (st.who === 'cm') !== !!e.cm) return false;
  if (st.country && e.c !== st.country && !(e.cs || []).includes(st.country)) return false;
  if (st.grade !== '' && String(gradeKey(e)) !== st.grade) return false;
  if (st.blog !== '' && String(e.b || 0) !== st.blog) return false;
  if (st.img !== '' && (e.im ? '1' : '0') !== st.img) return false;
  if (st.q) {
    const hay = norm([e.r, e.s, e.c, ...(e.cs || []), e.rg].join(' '));
    if (!norm(st.q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w))) return false;
  }
  return true;
}

// ------------------------------------------------------------------ calendario anual
function renderYear() {
  const y = st.year;
  $('#cal-title').textContent = y;
  $('#cal-prev').disabled = y <= years[0];
  $('#cal-next').disabled = y >= years[years.length - 1];
  $('#cal-years').value = String(y);

  const inYear = all.filter((e) => e.d.startsWith(`${y}-`) && matchesFilters(e));
  const byDay = new Map();
  for (const e of inYear) byDay.set(e.d, (byDay.get(e.d) || []).concat(e));

  const done = inYear.filter((e) => !isVisit(e));
  const stats = {
    days: new Set(done.map((e) => e.d)).size,
    n: done.reduce((a, e) => a + nOf(e), 0),
    km: fmtKm(done.reduce((a, e) => a + kmOf(e), 0)),
    rivers: new Set(done.filter((e) => nOf(e)).map((e) => norm(e.r))).size,
    vis: inYear.length - done.length,
  };
  for (const [k, v] of Object.entries(stats)) { const el = document.querySelector(`#cal-stats [data-k="${k}"]`); if (el) el.textContent = v; }

  let html = '';
  for (let m = 0; m < 12; m++) {
    const first = new Date(y, m, 1);
    const days = new Date(y, m + 1, 0).getDate();
    const offset = (first.getDay() + 6) % 7; // lunes = 0
    const mKey = `${y}-${pad(m + 1)}`;
    const mIn = inYear.filter((e) => e.d.startsWith(mKey));
    const mCount = mIn.reduce((a, e) => a + nOf(e), 0);
    const mVis = mIn.filter(isVisit).length;
    let cells = DOW.map((d) => `<span class="dow">${d}</span>`).join('') + '<span></span>'.repeat(offset);
    for (let d = 1; d <= days; d++) {
      const k = iso(y, m, d);
      const list = byDay.get(k) || [];
      const nd = list.reduce((a, e) => a + nOf(e), 0);
      const paddled = list.some((e) => !isVisit(e));
      const lvl = paddled ? `l${Math.max(1, Math.min(nd, 3))}` : 'vis';
      const title = list.length ? `${d} de ${MONTHS[m]}: ${list.map((e) => `${e.r}${e.s ? ` · ${e.s}` : ''}${isVisit(e) ? ' (visita)' : nOf(e) > 1 ? ` ×${nOf(e)}` : ''}`).join(' / ')}` : `${d} de ${MONTHS[m]}`;
      cells += list.length
        ? `<button type="button" class="day ${lvl}${st.day === k ? ' sel' : ''}${k === todayIso ? ' today' : ''}" data-day="${k}" title="${esc(title)}">${d}</button>`
        : `<span class="day${k === todayIso ? ' today' : ''}">${d}</span>`;
    }
    html += `<div class="cal-month${st.month === mKey ? ' sel' : ''}">
      <button type="button" class="cal-mname" data-month="${mKey}" ${mIn.length ? '' : 'disabled'}>${cap(MONTHS[m])}<small>${mCount ? `${mCount} descenso${mCount > 1 ? 's' : ''}` : mVis ? `${mVis} visita${mVis > 1 ? 's' : ''}` : ''}</small></button>
      <div class="cal-grid">${cells}</div>
    </div>`;
  }
  $('#cal-months').innerHTML = html;
}

// ------------------------------------------------------------------ lista cronológica
function renderList() {
  let list = all.filter(matchesFilters);
  let title = 'Todos los descensos';
  if (st.day) {
    list = list.filter((e) => e.d === st.day);
    const [y, m, d] = st.day.split('-').map(Number);
    title = `Descensos del ${d} de ${MONTHS[m - 1]} de ${y}`;
  } else if (st.month) {
    list = list.filter((e) => e.d.startsWith(st.month));
    const [y, m] = st.month.split('-').map(Number);
    title = `Descensos de ${MONTHS[m - 1]} de ${y}`;
  } else if (st.scope === 'year') {
    list = list.filter((e) => e.d.startsWith(`${st.year}-`));
    title = `Descensos de ${st.year}`;
  }
  if (st.order === 'asc') list = [...list].reverse();
  $('#list-title').textContent = `${title} · ${list.length}`;
  $('#cal-clear').hidden = !(st.day || st.month || st.q || st.country || st.grade || st.blog || st.img || st.kind || st.who);

  if (!list.length) { $('#cal-out').innerHTML = '<p class="idx-empty">No hay descensos con estos filtros.</p>'; return; }
  let html = '', cur = '';
  for (const e of list) {
    const mk = e.d.slice(0, 7);
    if (mk !== cur) {
      if (cur) html += '</ol>';
      const [y, m] = mk.split('-').map(Number);
      const n = list.filter((x) => x.d.startsWith(mk)).length;
      html += `<h3 class="cal-mhead">${cap(MONTHS[m - 1])} ${y} <small>${n}</small></h3><ol class="cal-items">`;
      cur = mk;
    }
    const dt = new Date(`${e.d}T12:00:00`);
    const dayLabel = dt.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' });
    const color = e.at ? AT : gradeColor(e.g1);
    const blog = e.u ? `<a class="bm ${e.b === 1 ? 'pub' : 'draft'}" href="${esc(e.u)}" target="_blank" rel="noopener">${e.b === 1 ? 'blog' : 'blog · en construcción'}</a>` : '';
    const main = `<img class="th${e.im ? '' : ' th-logo'}" src="${esc(thumbOf(e))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='${LOGO}=w160-h160-c';this.classList.add('th-logo')"><i class="gb" style="background:${color}">${esc(e.at ? 'AT' : e.g || '–')}</i><span><b>${esc(e.r)}</b>${e.s ? ` · ${esc(e.s)}` : ''}<small>${esc([[e.rg, e.c].filter(Boolean).join(', '), isVisit(e) ? '' : kmOf(e) ? `${fmtKm(kmOf(e))} km remados` : '', nOf(e) > 1 ? `${nOf(e)} descensos` : ''].filter(Boolean).join(' · '))}</small></span>${isVisit(e) ? '<em class="vis-tag" title="Fuimos al río, pero no lo bajamos: hay información de primera mano, pero no cuenta como descenso ni suma km">👀 Visita</em>' : ''}${e.cm ? '<em class="vis-tag" title="Descenso aportado por la comunidad">Comunidad</em>' : ''}`;
    html += `<li${isVisit(e) ? ' class="is-vis"' : ''}><time datetime="${e.d}">${esc(dayLabel)}</time>${e.id ? `<a class="cal-item" href="/?t=${encodeURIComponent(e.id)}">${main}</a>` : `<div class="cal-item">${main}</div>`}${blog}</li>`;
  }
  $('#cal-out').innerHTML = html + '</ol>';
}

function render() { renderYear(); renderList(); saveUrl(); }

// ------------------------------------------------------------------ eventos
function bind() {
  $('#cal-prev').addEventListener('click', () => { st.year--; st.day = st.month = ''; render(); });
  $('#cal-next').addEventListener('click', () => { st.year++; st.day = st.month = ''; render(); });
  $('#cal-years').addEventListener('change', (e) => { st.year = Number(e.target.value); st.day = st.month = ''; render(); });
  $('#cal-months').addEventListener('click', (e) => {
    const d = e.target.closest('[data-day]');
    const m = e.target.closest('[data-month]');
    if (d) { st.day = st.day === d.dataset.day ? '' : d.dataset.day; st.month = ''; }
    else if (m) { st.month = st.month === m.dataset.month ? '' : m.dataset.month; st.day = ''; }
    else return;
    render();
    if (st.day || st.month) $('#list-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const on = (id, k, ev = 'change') => $(id).addEventListener(ev, (e) => { st[k] = e.target.value; render(); });
  on('#cal-q', 'q', 'input'); on('#cal-scope', 'scope'); on('#cal-country', 'country'); on('#cal-grade', 'grade'); on('#cal-blog', 'blog'); on('#cal-order', 'order'); on('#cal-img', 'img'); on('#cal-kind', 'kind'); if ($('#cal-who')) on('#cal-who', 'who');
  $('#cal-clear').addEventListener('click', () => {
    Object.assign(st, { day: '', month: '', q: '', country: '', grade: '', blog: '', img: '', kind: '', who: '' });
    for (const id of ['#cal-q', '#cal-country', '#cal-grade', '#cal-blog', '#cal-img', '#cal-kind', '#cal-who']) if ($(id)) $(id).value = '';
    render();
  });
}

async function init() {
  try {
    const res = await fetch('/data/calendar.json', { cache: 'no-store' });
    all = await res.json();
  } catch {
    $('#cal-out').innerHTML = '<p class="idx-empty">No se pudo cargar el calendario.</p>';
    return;
  }
  years = [...new Set(all.map((e) => Number(e.d.slice(0, 4))))].sort((a, b) => a - b);
  if (!years.length) { $('#cal-out').innerHTML = '<p class="idx-empty">Todavía no hay descensos con fecha.</p>'; return; }
  if (!st.year || !years.includes(st.year)) st.year = st.day ? Number(st.day.slice(0, 4)) : years[years.length - 1];
  if (st.year < years[0] || st.year > years[years.length - 1]) st.year = years[years.length - 1];
  $('#cal-years').innerHTML = years.slice().reverse().map((y) => `<option value="${y}">${y}</option>`).join('');
  const countries = [...new Set(all.flatMap((e) => e.cs || [e.c]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  $('#cal-country').innerHTML += countries.map((c) => `<option>${esc(c)}</option>`).join('');
  $('#cal-q').value = st.q; $('#cal-scope').value = st.scope; $('#cal-country').value = st.country;
  $('#cal-grade').value = st.grade; $('#cal-blog').value = st.blog; $('#cal-order').value = st.order; $('#cal-img').value = st.img; $('#cal-kind').value = st.kind; if ($('#cal-who')) $('#cal-who').value = st.who;
  bind();
  render();
}

init();

