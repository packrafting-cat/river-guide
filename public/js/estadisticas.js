// 42 + 43 · Estadísticas y km personales: km remados, descensos, días, ríos y países, por año, mes, río,
// país y dificultad. Datos: /data/calendar.json. Solo cuentan los descensos reales: «n» = columna «#»
// (descensos de la fila) y «kp» = columna «Km1» (km remados). «cm» = aportado por la comunidad: cuenta 1 y los km
// del tramo, pero no para el objetivo anual. /data/descensos-aprox.json trae los que no tienen día exacto. Las visitas sin descenso («v») no suman.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const fmt = (k, d = 0) => (Math.round(k * 10 ** d) / 10 ** d).toLocaleString('es-ES', { maximumFractionDigits: d });
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Objetivos de km por año (se muestra la barra de progreso del año que tenga objetivo).
const GOALS = { 2026: 2000 };
const GRADES = [['1', 'I–II', '#2f9e5b'], ['3', 'III', '#2378c8'], ['4', 'IV', '#e0671f'], ['5', 'V o más', '#1b1b1b'], ['6', 'Aguas tranquilas', '#4fb3d9'], ['0', 'Sin grado', '#8a97a0']];
const gradeKey = (e) => (e.at ? 6 : !e.g1 ? 0 : e.g1 <= 2 ? 1 : e.g1 >= 5 ? 5 : e.g1);
const nOf = (e) => (e.v ? 0 : e.n ?? 1);
const kmOf = (e) => (e.v ? 0 : e.kp ?? e.k ?? 0);
const countriesOf = (e) => e.cs || String(e.c || '').split(/\s*,\s*/).filter(Boolean);
const cal = (q) => `/calendario/?${new URLSearchParams(q)}`;

const params = new URLSearchParams(location.search);
const st = { year: params.get('año') || '', at: params.get('tipo') || '', who: params.get('quien') || '' };
const isDay = (d) => d.length === 10;
const dayCount = (l) => new Set(l.map((e) => e.d).filter(isDay)).size;
let all = [];

function save() {
  const p = new URLSearchParams();
  if (st.year) p.set('año', st.year);
  if (st.at) p.set('tipo', st.at);
  if (st.who) p.set('quien', st.who);
  history.replaceState(null, '', p.toString() ? `?${p}` : location.pathname);
}

function summary(list) {
  const done = list.filter((e) => !e.v);
  return {
    km: done.reduce((a, e) => a + kmOf(e), 0),
    n: done.reduce((a, e) => a + nOf(e), 0),
    days: dayCount(done),
    rivers: new Set(done.filter(nOf).map((e) => norm(e.r))).size,
    countries: new Set(done.filter(nOf).flatMap(countriesOf).filter(Boolean)).size,
  };
}

/** Agrupa por una clave y suma km, descensos y días. */
function groupBy(list, keyOf, labelOf = (e, k) => k) {
  const m = new Map();
  for (const e of list) {
    if (e.v) continue;
    for (const k of [].concat(keyOf(e)).filter((x) => x != null && x !== '')) {
      if (!m.has(k)) m.set(k, { key: k, label: labelOf(e, k), km: 0, n: 0, days: new Set() });
      const g = m.get(k);
      g.km += kmOf(e); g.n += nOf(e); if (isDay(e.d)) g.days.add(e.d);
    }
  }
  return [...m.values()].map((g) => ({ ...g, days: g.days.size }));
}

const bar = (v, max, color = '') => `<span class="st-bar"><i style="width:${max ? Math.max(1.5, (v / max) * 100) : 0}%${color ? `;background:${color}` : ''}"></i></span>`;

function table(rows, { head, cols, max, link, color }) {
  if (!rows.length) return '<p class="idx-empty">Sin datos.</p>';
  return `<table class="st-table"><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>
    <th scope="row">${link && link(r) ? `<a href="${esc(link(r))}">${esc(r.label)}</a>` : esc(r.label)}${bar(r[max], Math.max(...rows.map((x) => x[max])), color && color(r))}</th>
    ${cols.map((c) => `<td class="num">${c(r)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function goalCard(list, year) {
  const goal = GOALS[year];
  if (!goal) return '';
  const km = summary(list.filter((e) => !e.cm && e.d.startsWith(`${year}-`))).km;
  const pct = Math.min(100, (km / goal) * 100);
  const now = new Date();
  const left = year === now.getFullYear() ? Math.max(0, Math.ceil((new Date(year, 11, 31) - now) / 864e5)) : 0;
  const msg = km >= goal
    ? `🎉 ¡Objetivo cumplido! ${fmt(km - goal, 1)} km de más.`
    : left ? `Faltan <b>${fmt(goal - km, 1)} km</b> y quedan ${left} día${left > 1 ? 's' : ''} del año.` : `Se quedó a ${fmt(goal - km, 1)} km.`;
  return `<section class="sect st-goal">
    <h2>Objetivo ${year}: ${fmt(goal)} km</h2>
    <div class="st-goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.round(km)}"><i style="width:${pct}%"></i><span>${fmt(km, 1)} km · ${fmt(pct, 1)} %</span></div>
    <p>${msg}</p>
  </section>`;
}

function render() {
  save();
  let list = all.filter((e) => !st.year || e.d.startsWith(st.year));
  if (st.who) list = list.filter((e) => (st.who === 'cm') === !!e.cm);
  if (st.at === 'at') list = list.filter((e) => e.at);
  if (st.at === 'ww') list = list.filter((e) => !e.at);
  const s = summary(list);
  for (const [k, v] of Object.entries({ km: fmt(s.km), n: fmt(s.n), days: fmt(s.days), rivers: fmt(s.rivers), countries: fmt(s.countries) })) {
    const el = document.querySelector(`#st-head [data-k="${k}"]`);
    if (el) el.textContent = v;
  }
  const done = list.filter((e) => !e.v);
  const visits = list.length - done.length;
  if (!done.length) { $('#st-out').innerHTML = '<p class="idx-empty">No hay descensos en este periodo.</p>'; return; }
  let html = st.who === 'cm' ? '' : goalCard(all, Number(st.year) || new Date().getFullYear());

  // Por año (con todos los años) o por mes (con un año)
  if (!st.year) {
    const years = groupBy(list, (e) => e.d.slice(0, 4) || 'sin', (e, k) => (k === 'sin' ? 'Sin fecha' : k)).sort((a, b) => b.key.localeCompare(a.key));
    for (const y of years) { const ys = summary(list.filter((e) => (y.key === 'sin' ? !e.d : e.d.startsWith(y.key)))); y.rivers = ys.rivers; y.countries = ys.countries; }
    html += `<section class="sect"><h2>Año a año</h2>${table(years, {
      head: ['Año', 'Km', 'Descensos', 'Días', 'Ríos', 'Países', 'Km/día'], max: 'km',
      link: (r) => (r.key === 'sin' ? '' : `?${new URLSearchParams({ año: r.key, ...(st.at ? { tipo: st.at } : {}), ...(st.who ? { quien: st.who } : {}) })}`),
      cols: [(r) => `<b>${fmt(r.km)}</b>`, (r) => fmt(r.n), (r) => fmt(r.days), (r) => fmt(r.rivers), (r) => fmt(r.countries), (r) => (r.days ? fmt(r.km / r.days, 1) : '–')],
    })}</section>`;
  }
  const months = MONTHS.map((m, i) => ({ i, km: 0, n: 0, days: new Set() }));
  for (const e of done) { const m = months[Number(e.d.slice(5, 7)) - 1]; if (!m) continue; m.km += kmOf(e); m.n += nOf(e); if (isDay(e.d)) m.days.add(e.d); }
  const maxM = Math.max(...months.map((m) => m.km));
  html += `<section class="sect"><h2>${st.year ? `Mes a mes en ${st.year}` : 'Por mes (todos los años)'}</h2>
    <div class="st-months">${months.map((m) => {
      const inner = `<span class="st-col"><i style="height:${maxM ? (m.km / maxM) * 100 : 0}%"></i></span><b>${m.km ? fmt(m.km) : '·'}</b><small>${MONTHS[m.i]}</small>`;
      const title = `${MONTHS_L[m.i]}: ${fmt(m.km, 1)} km · ${m.n} descensos · ${m.days.size} días`;
      return st.year && m.n ? `<a class="st-m" href="${cal({ año: st.year, mes: `${st.year}-${String(m.i + 1).padStart(2, '0')}` })}" title="${esc(title)}">${inner}</a>` : `<span class="st-m" title="${esc(title)}">${inner}</span>`;
    }).join('')}</div></section>`;

  // Ríos y países
  const rivers = groupBy(list, (e) => norm(e.r), (e) => e.r).sort((a, b) => b.km - a.km || b.n - a.n);
  const top = rivers.slice(0, 20);
  const riverTable = table(top, {
    head: ['Río', 'Km', 'Descensos', 'Días'], max: 'km',
    link: (r) => cal({ q: r.label, ambito: 'all', tipo: 'desc', ...(st.year ? { año: st.year, ambito: 'year' } : {}) }),
    cols: [(r) => `<b>${fmt(r.km, 1)}</b>`, (r) => fmt(r.n), (r) => fmt(r.days)],
  });
  const countries = groupBy(list, countriesOf).sort((a, b) => b.km - a.km || b.n - a.n);
  const countryTable = table(countries, {
    head: ['País', 'Km', 'Descensos', 'Días'], max: 'km',
    link: (r) => cal({ pais: r.label, ambito: st.year ? 'year' : 'all', tipo: 'desc', ...(st.year ? { año: st.year } : {}) }),
    cols: [(r) => `<b>${fmt(r.km, 1)}</b>`, (r) => fmt(r.n), (r) => fmt(r.days)],
  });
  html += `<div class="st-two">
    <section class="sect"><h2>Ríos con más km${rivers.length > top.length ? ` <small>(${top.length} de ${rivers.length})</small>` : ''}</h2>${riverTable}</section>
    <section class="sect"><h2>Países</h2>${countryTable}</section>
  </div>`;

  // Dificultad
  const grades = groupBy(list, (e) => String(gradeKey(e)), (e, k) => GRADES.find((g) => g[0] === k)?.[1] || k);
  const order = GRADES.map((g) => g[0]);
  grades.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  html += `<section class="sect"><h2>Por dificultad</h2>${table(grades, {
    head: ['Dificultad', 'Km', 'Descensos', 'Días'], max: 'km', color: (r) => GRADES.find((g) => g[0] === r.key)?.[2],
    link: (r) => cal({ g: r.key, ambito: st.year ? 'year' : 'all', tipo: 'desc', ...(st.year ? { año: st.year } : {}) }),
    cols: [(r) => `<b>${fmt(r.km, 1)}</b>`, (r) => fmt(r.n), (r) => fmt(r.days)],
  })}</section>`;

  // Récords
  const byDay = groupBy(list.filter((e) => isDay(e.d)), (e) => e.d).sort((a, b) => b.km - a.km);
  const longest = done.filter((e) => isDay(e.d)).sort((a, b) => kmOf(b) - kmOf(a))[0];
  const bestMonth = groupBy(list.filter((e) => e.d.length > 4), (e) => e.d.slice(0, 7)).sort((a, b) => b.km - a.km)[0];
  const most = rivers.slice().sort((a, b) => b.n - a.n || b.days - a.days)[0];
  const dLabel = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
  const recs = [
    byDay[0] && ['Día con más km', `${fmt(byDay[0].km, 1)} km`, `<a href="${cal({ dia: byDay[0].key })}">${esc(dLabel(byDay[0].key))}</a>`],
    longest && kmOf(longest) && ['Descenso más largo', `${fmt(kmOf(longest), 1)} km`, `${longest.id ? `<a href="/?t=${encodeURIComponent(longest.id)}">` : ''}${esc(longest.r)}${longest.s ? ` · ${esc(longest.s)}` : ''}${longest.id ? '</a>' : ''} <small>(${esc(dLabel(longest.d))})</small>`],
    bestMonth && ['Mes con más km', `${fmt(bestMonth.km)} km`, `<a href="${cal({ año: bestMonth.key.slice(0, 4), mes: bestMonth.key })}">${MONTHS_L[Number(bestMonth.key.slice(5)) - 1]} de ${bestMonth.key.slice(0, 4)}</a>`],
    most && ['Río más repetido', `${fmt(most.n)} descensos`, `<a href="${cal({ q: most.label, ambito: 'all', tipo: 'desc' })}">${esc(most.label)}</a> <small>(${fmt(most.days)} días)</small>`],
    s.days && ['Media por día remado', `${fmt(s.km / s.days, 1)} km`, `${fmt(s.n / s.days, 1)} descensos por día`],
  ].filter(Boolean);
  html += `<section class="sect"><h2>Récords</h2><div class="st-recs">${recs.map(([t, v, d]) => `<div class="st-rec"><small>${t}</small><b>${v}</b><span>${d}</span></div>`).join('')}</div></section>`;

  html += `<p class="note st-note">Los km son los remados de verdad (columna «Km1» de la hoja) y los descensos, los de la columna «#» (un tramo bajado dos veces cuenta dos).${visits ? ` ${visits} visita${visits > 1 ? 's' : ''} a ríos que no bajamos no cuenta${visits > 1 ? 'n' : ''}: <a href="${cal({ tipo: 'vis', ...(st.year ? { año: st.year } : { ambito: 'all' }) })}">verlas en el calendario</a>.` : ''} Solo salen los descensos con fecha.</p>`;
  const cm = done.filter((e) => e.cm).length;
  if (cm) html += '<p class="note st-note">Los descensos aportados por la comunidad suman uno cada uno, con los km del tramo, y no cuentan para el objetivo del año.</p>';
  $('#st-out').innerHTML = html;
}

async function init() {
  try { all = await (await fetch('/data/calendar.json', { cache: 'no-store' })).json(); } catch {
    $('#st-out').innerHTML = '<p class="idx-empty">No se pudieron cargar los datos.</p>'; return;
  }
  const approx = await fetch('/data/descensos-aprox.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  all = all.concat(approx);
  const years = [...new Set(all.filter((e) => !e.v && e.d).map((e) => e.d.slice(0, 4)))].sort().reverse();
  $('#st-year').innerHTML += years.map((y) => `<option>${y}</option>`).join('');
  if (st.year && !years.includes(st.year)) st.year = '';
  $('#st-year').value = st.year; $('#st-at').value = st.at;
  if ($('#st-who')) { $('#st-who').value = st.who; $('#st-who').addEventListener('change', (e) => { st.who = e.target.value; render(); }); }
  $('#st-year').addEventListener('change', (e) => { st.year = e.target.value; render(); });
  $('#st-at').addEventListener('change', (e) => { st.at = e.target.value; render(); });
  render();
}

init();

