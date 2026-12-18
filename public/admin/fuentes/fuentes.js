// Panel de auditorías externas (iteración 4): /data/externos.json, generado por la Action «Auditorías externas».
import { approveBtn, refreshBar } from '/admin/aprobar.js?v=1';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SHEET = 'https://docs.google.com/spreadsheets/d/1RXR_Hx4leKZh3PU_EkwU9W48viuQ7mtRHdenoV47L-E/edit#gid=198795228';
const tramo = (x) => `<a href="/?t=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">${esc(x.r)} · ${esc(x.s)}</a>${x.row ? ` <a class="muted" href="${SHEET}&range=A${x.row}" target="_blank" rel="noopener">fila ${x.row}</a>` : ''}`;
const conf = (c) => `<span class="tag ${c}">${c}</span>`;
const copy = (u) => `<button type="button" class="copy" data-copy="${esc(u)}">Copiar enlace</button>`;
const fmt = (d) => (d ? new Date(d).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' }) : '–');

const x = await fetch('/data/externos.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
$('#when').textContent = x.at ? `Última auditoría: ${fmt(x.at)}` : 'Todavía no se ha ejecutado ninguna auditoría.';
$('#errors').innerHTML = Object.entries(x.errors || {}).map(([k, e]) => `<div class="warn">⚠️ ${esc(k)}: ${esc(e)}</div>`).join('');

function confFilter(list, key) {
  const st = (window.__f ||= {});
  const v = st[key] || 'all';
  const counts = { alta: 0, media: 0, baja: 0 };
  list.forEach((p) => counts[p.conf]++);
  const html = `<div class="filters">Confianza: ${['all', 'alta', 'media', 'baja'].map((c) => `<label><input type="radio" name="${key}" value="${c}" ${v === c ? 'checked' : ''}> ${c === 'all' ? 'todas' : `${c} (${counts[c]})`}</label>`).join(' ')}</div>`;
  return [html, v === 'all' ? list : list.filter((p) => p.conf === v)];
}

const TABS = {
  evRivers: ['Eaux-Vives · ríos', () => {
    const e = x.eauxvives;
    if (!e) return '<p class="muted">Sin datos.</p>';
    const kp = [[e.total, 'ríos en Eaux-Vives'], [e.ours, 'ríos nuestros'], [e.found, 'están en Eaux-Vives'], [e.missing.length, 'no están (dar de alta)'], [e.unlinked.length, 'están pero sin enlace en la hoja'], [e.broken?.length ?? 0, 'enlaces que no están en la lista']];
    const byC = {};
    e.missing.forEach((m) => (byC[m.country || '—'] ||= []).push(m));
    return `<div class="kpis">${kp.map(([n, t]) => `<div class="kpi"><b>${n}</b><small>${t}</small></div>`).join('')}</div>
      <h2>Ríos que tenemos y Eaux-Vives no (tareas 86 y 89)</h2><div class="box"><p class="muted">Comparado con la lista completa de Eaux-Vives, nombre a nombre. «Parecidos» son nombres de Eaux-Vives casi iguales: si es el mismo río, va a la lista de abajo poniendo el enlace en la hoja.</p>
      ${Object.entries(byC).map(([c, ms]) => `<h3 style="font-size:14px;margin:12px 0 4px">${esc(c)} (${ms.length})</h3><table>${ms.map((m) => `<tr><td style="width:28%"><b>${esc(m.river)}</b> <span class="muted">${m.n} tramo${m.n > 1 ? 's' : ''}</span></td><td>${m.near.length ? `Parecidos: ${m.near.map((n) => `<a href="https://www.eauxvives.org/fr/rivieres/voir/${esc(n.slug)}" target="_blank" rel="noopener">${esc(n.name)}</a> <span class="muted">${esc(n.loc)}</span>`).join(' · ')}` : '<span class="muted">—</span>'}</td></tr>`).join('')}</table>`).join('')}</div>
      ${e.broken?.length ? `<h2>Enlaces de la hoja a ríos que no están en la lista de Eaux-Vives (¿rotos?)</h2><div class="box"><p class="muted">El río enlazado en <b>Eaux Vives Topo</b> no aparece en la lista: puede que Eaux-Vives haya cambiado la dirección o quitado el río.</p><table>${e.broken.map((b) => `<tr><td><b>${esc(b.river)}</b> <span class="muted">${esc(b.country || '')} · ${b.ids.length} tramos</span></td><td><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.url.replace(/^https:\/\/www\./, ''))}</a></td><td>${b.near.length ? `Parecidos: ${b.near.map((n) => `<a href="https://www.eauxvives.org/fr/rivieres/voir/${esc(n.slug)}" target="_blank" rel="noopener">${esc(n.name)}</a>`).join(' · ')}` : '<span class="muted">—</span>'}</td></tr>`).join('')}</table></div>` : ''}
      <h2>Ríos que están en Eaux-Vives pero sin enlace en la hoja</h2><div class="box"><p class="muted">Columna <b>Eaux Vives Topo</b> de cada tramo del río.</p><table>${e.unlinked.map((u) => `<tr><td><b>${esc(u.river)}</b> <span class="muted">${esc(u.country || '')} · ${u.ids.length} tramos</span></td><td><a href="${esc(u.url)}" target="_blank" rel="noopener">${esc(u.name)}</a></td><td>${approveBtn({ rows: u.rows, col: 'Eaux Vives Topo', url: u.url, label: `${u.river} (todos sus tramos)` })} ${copy(u.url)}</td></tr>`).join('') || '<tr><td class="muted">Ninguno.</td></tr>'}</table></div>`;
  }],
  evParcours: ['Eaux-Vives · recorridos', () => {
    const e = x.eauxvives;
    if (!e) return '<p class="muted">Sin datos.</p>';
    const [f, list] = confFilter(e.proposals, 'evp');
    return `<h2>Recorridos (parcours) propuestos para los tramos que no lo tienen (tarea 87)</h2><div class="box"><p class="muted">Emparejados por los nombres de embarque, desembarque y tramo, y por la distancia. Columna <b>Eaux Vives Topo 2</b>.</p>${f}
      <table><tr><th>Tramo</th><th>Recorrido de Eaux-Vives</th><th>Confianza</th><th></th></tr>${list.map((p) => `<tr><td>${tramo(p)} <span class="muted">${p.km ? `${p.km} km` : ''}</span></td>
      <td><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.p.name)}</a> <span class="muted">${p.p.km ? `${p.p.km} km` : ''} ${p.p.cl ? `· ${esc(p.p.cl)}` : ''} ${p.p.e ? `· ${p.p.e}` : ''}</span>${p.alt?.length ? `<br><span class="muted">Otros: ${p.alt.map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a>${approveBtn({ rows: p.row, col: 'Eaux Vives Topo 2', url: a.url, label: `${p.r} · ${p.s} → ${a.name}`, sm: true })}`).join(' · ')}</span>` : ''}</td>
      <td>${conf(p.conf)}</td><td>${approveBtn({ rows: p.row, col: 'Eaux Vives Topo 2', url: p.url, label: `${p.r} · ${p.s} → ${p.p.name}` })} ${copy(p.url)}</td></tr>`).join('')}</table></div>`;
  }],
  evExposure: ['Eaux-Vives · engagement', () => {
    const e = x.eauxvives;
    if (!e) return '<p class="muted">Sin datos.</p>';
    const rows = Object.entries(e.exposure || {});
    const c = {};
    rows.forEach(([, v]) => { c[v.e || 'sin dato'] = (c[v.e || 'sin dato'] || 0) + 1; });
    return `<h2>Engagement (E1–E4) leído de Eaux-Vives (tarea 27)</h2><div class="box"><p class="muted">De los tramos que ya tienen recorrido. La sincronización lo añadirá a la ficha. ${Object.entries(c).map(([k, n]) => `${esc(k)}: ${n}`).join(' · ')}</p>
      <table><tr><th>Tramo</th><th>Recorrido</th><th>Clase EV</th><th>Engagement</th><th>Estado</th></tr>${rows.map(([id, v]) => `<tr><td><a href="/?t=${encodeURIComponent(id)}" target="_blank" rel="noopener">${esc(id)}</a></td><td>${esc(v.name)}</td><td>${esc(v.cl || '')}</td><td>${esc(v.e || '—')}</td><td class="muted">${esc(v.status || '')}</td></tr>`).join('')}</table></div>`;
  }],
  ww: ['whitewater.guide', () => {
    const w = x.wwguide;
    if (!w) return '<p class="muted">Sin datos.</p>';
    const [f, list] = confFilter(w.proposals, 'ww');
    return `<div class="kpis"><div class="kpi"><b>${w.total}</b><small>tramos en whitewater.guide</small></div><div class="kpi"><b>${w.proposals.length}</b><small>tramos nuestros con uno suyo cerca</small></div></div>
      <h2>Tramos de whitewater.guide cerca de los nuestros</h2><div class="box"><p class="muted">Emparejados por la distancia entre embarques (y desembarques) y el nombre del río. Hoy la columna <b>WW Guide</b> solo tiene una casilla: habrá que guardar el enlace en una columna nueva (por ejemplo <code>wwGuideUrl</code>).</p>${f}
      <table><tr><th>Tramo</th><th>whitewater.guide</th><th class="n">Embarque</th><th class="n">Desembarque</th><th>Confianza</th><th></th></tr>${list.map((p) => `<tr><td>${tramo(p)}</td>
      <td><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.w.name)}</a> <span class="muted">${esc(p.w.region)}${p.w.km ? ` · ${p.w.km} km` : ''}</span></td>
      <td class="n">${p.da} km</td><td class="n">${p.db == null ? '—' : `${p.db} km`}</td><td>${conf(p.conf)}</td><td>${approveBtn({ rows: p.row, col: 'wwGuideUrl', url: p.url, label: `${p.r} · ${p.s}` })} ${copy(p.url)}</td></tr>`).join('')}</table></div>`;
  }],
  ra: ['RiverApp', () => {
    const r = x.riverapp;
    if (!r) return '<p class="muted">Sin datos.</p>';
    const [f, list] = confFilter(r.matches, 'ra');
    const ideas = {};
    r.ideas.forEach((i) => (ideas[i.cc] ||= []).push(i));
    return `<div class="kpis"><div class="kpi"><b>${r.matches.length}</b><small>ríos nuestros con página en RiverApp</small></div><div class="kpi"><b>${r.ideas.length}</b><small>ríos suyos con estación que no tenemos</small></div></div>
      ${r.skipped?.length ? `<div class="warn">Países que no se pudieron leer: ${esc(r.skipped.join(' · '))}</div>` : ''}
      <h2>Página de RiverApp de nuestros ríos (tarea 90)</h2><div class="box"><p class="muted">La web de RiverApp muestra los ríos y sus estaciones, no los tramos (esos solo están en la app). Las de confianza alta (mismo nombre) ya salen como botón «RiverApp · río» en las fichas; para otra, columna nueva <code>riverAppUrl</code>.</p>${f}
      <table><tr><th>Río</th><th>RiverApp</th><th class="n">Estaciones</th><th>Confianza</th><th></th></tr>${list.map((m) => `<tr><td><b>${esc(m.river)}</b> <span class="muted">${esc(m.cc)} · ${m.ids.length} tramos</span></td><td><a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.name)}</a></td><td class="n">${m.gauges ?? ''}</td><td>${conf(m.conf)}</td><td>${approveBtn({ rows: m.rows, col: 'riverAppUrl', url: m.url, label: `${m.river} (todos sus tramos)` })} ${copy(m.url)}</td></tr>`).join('')}</table></div>
      <h2>Ríos de RiverApp con estación que no tenemos (ideas de tramos pendientes)</h2><div class="box">${Object.entries(ideas).map(([cc, is]) => `<details><summary>${esc(cc.toUpperCase())} (${is.length})</summary><p>${is.map((i) => `<a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.name)}</a> <span class="muted">${i.gauges}</span>`).join(' · ')}</p></details>`).join('')}</div>`;
  }],
  tc: ['The Trail Code', () => {
    const t = x.trailcode;
    if (!t) return '<p class="muted">Sin datos.</p>';
    const [f, list] = confFilter(t.proposals, 'tc');
    return `<div class="kpis"><div class="kpi"><b>${t.total}</b><small>tramos en The Trail Code</small></div><div class="kpi"><b>${t.proposals.length}</b><small>tramos nuestros en ríos que tiene</small></div></div>
      <h2>Tramos de The Trail Code (tarea 4)</h2><div class="box"><p class="muted">Emparejados por la distancia entre embarques y desembarques (coordenadas de sus fichas) dentro del mismo río. Los de confianza alta ya salen como botón en la ficha; para otro, columna nueva <code>trailCodeUrl</code>.</p>${f}
      <table><tr><th>Tramo</th><th>The Trail Code</th><th class="n">Embarque</th><th class="n">Desembarque</th><th>Confianza</th><th></th></tr>${list.map((p) => `<tr><td>${tramo(p)}</td><td><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a>${p.alt?.length ? `<br><span class="muted">Otros: ${p.alt.map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a> (${a.da} km)`).join(' · ')}</span>` : ''}</td><td class="n">${p.da ?? '—'} km</td><td class="n">${p.db == null ? '—' : `${p.db} km`}</td><td>${conf(p.conf)}</td><td>${approveBtn({ rows: p.row, col: 'trailCodeUrl', url: p.url, label: `${p.r} · ${p.s}` })} ${copy(p.url)}</td></tr>`).join('')}</table></div>`;
  }],
};

let tab = location.hash.slice(1) in TABS ? location.hash.slice(1) : 'evRivers';
function render() {
  $('#tabs').innerHTML = Object.entries(TABS).map(([k, [t]]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('');
  $('#panel').innerHTML = TABS[tab][1]();
  refreshBar();
}
render();
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-tab]');
  if (t) { tab = t.dataset.tab; history.replaceState(null, '', `#${tab}`); render(); return; }
  const b = e.target.closest('[data-copy]');
  if (b) { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copiado ✓'; } catch { prompt('Copia el enlace:', b.dataset.copy); } }
});
document.addEventListener('change', (e) => {
  if (e.target.matches('input[type=radio]')) { (window.__f ||= {})[e.target.name] = e.target.value; render(); }
});
