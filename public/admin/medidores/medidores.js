// Panel de medidores (tarea 34): datos de /data/auditoria.json → gauges (sincronización).
import { approveBtn, refreshBar } from '/admin/aprobar.js?v=1';
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tramo = (x) => `<a href="/?t=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">${esc(x.r)} · ${esc(x.s)}</a>`;
const short = (u) => { try { const x = new URL(u); return x.host.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.slice(0, 40) : ''); } catch { return u; } };

const a = await fetch('/data/auditoria.json', { cache: 'no-store' }).then((r) => r.json());
const g = a.gauges || {};
const withId = Object.values(g.bySource || {}).reduce((n, b) => n + b.estaciones, 0);
// withApi cuenta cada tramo una sola vez, aunque tenga medidores de varias fuentes.
const apiTramos = g.withApi ?? Object.values(g.bySource || {}).filter((b) => b.api).reduce((n, b) => n + b.tramos, 0);
$('#kpis').innerHTML = [
  [g.withGauge, 'tramos con enlace de medidor'],
  [apiTramos, 'tramos con medidor propio con API'],
  [g.withReference ?? 0, 'tramos con medidor orientativo'],
  [g.referenceOnlyApi ?? 0, 'tramos con API solo orientativa'],
  [withId, 'estaciones distintas identificadas'],
  [(g.generic?.length || 0) + (g.unknown?.length || 0), 'enlaces sin estación concreta'],
  [g.missing, 'tramos verificados de río sin medidor'],
  [g.suggest?.length ?? '–', 'estaciones propuestas (Francia, Cataluña, Eslovenia)'],
].map(([n, t]) => `<div class="kpi"><b>${esc(n ?? 0)}</b><small>${esc(t)}</small></div>`).join('');

const refs = g.references || [];
$('#references').innerHTML = refs.length ? `<table><tr><th>Tramo</th><th>Medidor orientativo</th><th>Motivo y límites</th></tr>${refs.map(x => `<tr><td>${tramo(x)}</td><td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label || x.code)}</a> <span class="muted">${esc(x.code)}</span>${x.sourceSection ? `<br><a href="/?t=${encodeURIComponent(x.sourceSection)}">Tramo de referencia ↗</a>` : ''}</td><td>${esc(x.note)}<br><span class="muted">Sin rangos ni alertas de navegación.</span></td></tr>`).join('')}</table>` : '<p class="muted">No hay referencias orientativas configuradas.</p>';
const sug = g.suggest || [];
$('#suggest').innerHTML = sug.length ? `<table><tr><th>Tramo</th><th>Estación propuesta</th><th class="n">Distancia</th><th>Confianza</th><th>Ahora</th><th></th></tr>${sug.map((x) => `<tr>
  <td>${tramo(x)}</td>
  <td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a> <span class="muted">${esc(x.code)}</span>${x.alt?.length ? `<br><span class="muted">Otras: ${x.alt.map((o) => `${esc(o.name)} (${o.km} km)`).join(' · ')}</span>` : ''}</td>
  <td class="n">${x.km} km</td><td><span class="tag ${x.conf}">${x.conf}</span></td>
  <td class="muted">${x.now ? `<a href="${esc(x.now)}" target="_blank" rel="noopener">${esc(x.nowSrc || short(x.now))}</a>` : 'sin medidor'}</td>
  <td>${approveBtn({ rows: x.row, col: 'medidorUrl', url: x.url, label: `${x.r} · ${x.s} → ${x.name}` })} <button type="button" data-copy="${esc(x.url)}">Copiar enlace</button></td></tr>`).join('')}</table>`
  : '<p class="muted">No hay propuestas pendientes.</p>';

$('#sources').innerHTML = `<table><tr><th>Fuente</th><th class="n">Tramos propios</th><th class="n">Orientativos</th><th class="n">Estaciones</th><th>API abierta</th></tr>${Object.entries(g.bySource || {}).map(([k, b]) => `<tr><td>${esc(b.name || k)}</td><td class="n">${b.tramos}</td><td class="n">${b.orientativos || 0}</td><td class="n">${b.estaciones}</td><td>${b.api ? '✅' : '—'}</td></tr>`).join('')}</table>`;

const gen = [...(g.generic || []), ...(g.unknown || [])];
$('#generic').innerHTML = gen.length ? `<table><tr><th>Tramo</th><th>Fuente</th><th>Enlace actual</th></tr>${gen.map((x) => `<tr><td>${tramo(x)}</td><td>${esc(x.src || '¿?')}</td><td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(short(x.url))}</a></td></tr>`).join('')}</table>` : '<p class="muted">Ninguno.</p>';

function renderMissing() {
  const q = $('#q').value.trim().toLowerCase();
  const list = (g.missingList || []).filter((x) => !q || `${x.r} ${x.s} ${x.c}`.toLowerCase().includes(q));
  const byC = {};
  for (const x of list) (byC[x.c || '—'] ||= []).push(x);
  $('#missing').innerHTML = Object.entries(byC).sort((p, q2) => q2[1].length - p[1].length)
    .map(([c, xs]) => `<h3 style="font-size:14px;margin:12px 0 4px">${esc(c)} <span class="muted">(${xs.length})</span></h3><div class="muted" style="font-size:14px;color:inherit">${xs.map(tramo).join(' · ')}</div>`).join('') || '<p class="muted">Ninguno.</p>';
}
$('#q').addEventListener('input', renderMissing);
renderMissing();
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copiado ✓'; } catch { prompt('Copia el enlace:', b.dataset.copy); }
});

const rg = a.riverGuruGeneric || [];
$('#rg').innerHTML = rg.length ? rg.map((x) => `${tramo(x)}${x.row ? ` <span class="muted">(fila ${x.row})</span>` : ''}`).join(' · ') : '<p class="muted">Ninguno (o la sincronización aún no lo ha calculado).</p>';

refreshBar();
