// Caudal en tiempo real (backlog 72): bloque de la ficha del mapa y de la página del tramo.
// Desplegable con las fuentes del tramo (una o varias en medidorUrl), valor actual con flecha de tendencia,
// estado frente al rango orientativo, gráfico del histórico (24 h · 7 días · 30 días) y enlaces a la fuente.
// Los datos salen de /api/flow/<fuente>/<estación> (functions/api/flow). Las fuentes sin API se muestran
// solo como enlace.
import { getSettings, fmtFlow } from './settings.js?v=2';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'rg-flow-src';           // fuente elegida por tramo (en este navegador)
const RANGES = [[1, '24 h'], [7, '7 días'], [30, '30 días']];
const cache = new Map();
const SRC_NAME = { hubeau: "Hub'Eau · Vigicrues", usgs: 'USGS', sepa: 'SEPA', arso: 'ARSO', smhi: 'SMHI', 'saih-ebro': 'SAIH Ebro', riverapp: 'RiverApp', rivermap: 'Rivermap' };

const cfs = () => getSettings().units.flow === 'cfs';
const nf = (n, d) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d });
const fmtQ = (q) => (q == null ? '—' : fmtFlow(q));
const fmtH = (h) => (h == null ? '—' : cfs() ? `${nf(h * 3.28084, 2)} ft` : `${nf(h, 2)} m`);
const qUnit = () => (cfs() ? 'cfs' : 'm³/s');
const conv = (v, on) => (v == null ? null : on === 'q' ? (cfs() ? v * 35.3147 : v) : (cfs() ? v * 3.28084 : v));

function ago(t) {
  const m = Math.round((Date.now() - t) / 60e3);
  if (m < 2) return 'ahora mismo';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}
const clock = (t, withDay) => new Date(t).toLocaleString('es-ES', withDay ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' });

/** Números del rango orientativo de la hoja: «20-70» → [20, 70]; «6» → [6, 6]. */
function nums(v) {
  const m = String(v ?? '').replace(/,/g, '.').match(/\d+(?:\.\d+)?/g);
  return m ? m.map(Number) : null;
}
/** Rango del tramo en la magnitud que mide (caudal en m³/s o nivel en m, si la hoja dice «cm»). */
function rangeOf(flow) {
  const min = nums(flow.min)?.[0], max = nums(flow.max)?.at(-1);
  const g = nums(flow.good);
  if (min == null && max == null && !g) return null;
  const on = /cm/i.test(flow.units || '') ? 'h' : /^m$|metro/i.test(flow.units || '') ? 'h' : 'q';
  const k = on === 'h' && /cm/i.test(flow.units || '') ? 0.01 : 1;
  const s = (v) => (v == null ? null : v * k);
  return { on, min: s(min), max: s(max), good: g ? [s(g[0]), s(g.at(-1))] : null };
}
function status(v, r) {
  if (v == null || !r) return null;
  if (r.min != null && v < r.min) return ['low', 'Por debajo del mínimo'];
  if (r.max != null && v > r.max) return ['high', 'Por encima del máximo'];
  if (r.good) {
    if (v < r.good[0]) return ['fair', 'Justo: entre el mínimo y el óptimo'];
    if (v > r.good[1]) return ['fair-high', 'Alto: entre el óptimo y el máximo'];
    return ['good', 'En el rango óptimo'];
  }
  return ['good', 'Dentro del rango orientativo'];
}

/** Opciones del desplegable: estaciones de la hoja (con datos o solo enlace) y la página del tramo en Rivermap. */
function optionsFor(d) {
  const f = d.flow || {};
  // Fichas generadas antes de la lista de fuentes: se usa el medidor principal (flow.station).
  const stations = f.stations || (f.station?.id ? [{ ...f.station, url: f.gaugeUrl, name: SRC_NAME[f.station.src] || f.station.src, label: f.gauge && !/^https?:/i.test(f.gauge) ? f.gauge : null }] : []);
  const list = stations.map((s) => ({
    key: s.api ? `${s.src}:${s.id}` : `link:${s.url}`, api: s.api, src: s.src, id: s.id, url: s.url,
    label: `${s.label || s.name}${s.label ? ` · ${s.name}` : ''}${s.api ? '' : ' (solo enlace)'}`,
  }));
  if (!list.length && f.gaugeUrl) list.push({ key: `link:${f.gaugeUrl}`, api: false, url: f.gaugeUrl, label: `${f.gauge || 'Medidor'} (solo enlace)` });
  if (d.links?.rivermap && !list.some((o) => o.url === d.links.rivermap)) list.push({ key: `link:${d.links.rivermap}`, api: false, url: d.links.rivermap, label: 'Rivermap · tramo (solo enlace)' });
  return list;
}

/** ¿Hay algo que mostrar en el bloque en vivo? */
export const hasLiveFlow = (d) => optionsFor(d).length > 0;

/** Monta el bloque en `el` (un <div data-flow-live>) para el tramo `d` (con d.flow y d.links). */
export function mountFlow(el, d) {
  if (!el) return;
  const opts = optionsFor(d);
  if (!opts.length) { el.remove(); return; }
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* nada */ }
  const st = {
    opt: opts.find((o) => o.key === saved[d.id]) || opts.find((o) => o.api) || opts[0],
    days: 7, on: null,
  };
  const range = rangeOf(d.flow || {});

  el.classList.add('fl');
  el.innerHTML = `
    <div class="fl-head">
      <span class="fl-live"${st.opt.api ? '' : ' hidden'}>● En directo</span>
      ${opts.length > 1 ? `<label class="fl-src">Fuente <select>${opts.map((o) => `<option value="${esc(o.key)}"${o === st.opt ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`
        : `<span class="fl-src1">${esc(st.opt.label)}</span>`}
    </div>
    <div class="fl-body" aria-live="polite"></div>`;
  const body = el.querySelector('.fl-body');
  el.querySelector('select')?.addEventListener('change', (e) => {
    st.opt = opts.find((o) => o.key === e.target.value) || opts[0];
    st.on = null;
    el.querySelector('.fl-live').hidden = !st.opt.api;
    try { saved[d.id] = st.opt.key; localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* nada */ }
    load();
  });

  async function load() {
    const o = st.opt;
    if (!o.api) {
      body.innerHTML = `<p class="fl-msg">Esta fuente no ofrece datos abiertos que la guía pueda leer: consulta el valor actual en su web.</p>
        <p><a class="btn" href="${esc(o.url)}" target="_blank" rel="noopener">Abrir ${esc(o.label.replace(/ \(solo enlace\)$/, ''))} ↗</a></p>`;
      return;
    }
    const k = `${o.key}|${st.days}`;
    if (!cache.has(k)) {
      body.innerHTML = '<p class="fl-msg">Cargando el caudal…</p>';
      cache.set(k, fetch(`/api/flow/${encodeURIComponent(o.src)}/${encodeURIComponent(o.id)}?days=${st.days}`).then((r) => r.json()).catch(() => ({ error: 'No se ha podido conectar' })));
    }
    const data = await cache.get(k);
    if (st.opt !== o) return; // han cambiado de fuente mientras cargaba
    if (data.error && !data.last) cache.delete(k);
    render(o, data);
  }

  function render(o, x) {
    const pageUrl = x.station?.url || o.url;
    const srcLink = `<a href="${esc(pageUrl)}" target="_blank" rel="noopener">${esc(x.station?.name || o.label)} ↗</a>`;
    if (!x.last) {
      body.innerHTML = `<p class="fl-msg">Ahora mismo no hay datos de esta estación${x.error ? ` <small>(${esc(x.error)})</small>` : ''}.</p><p class="fl-foot">Fuente: ${srcLink}</p>`;
      return;
    }
    const L = x.last;
    const hasQ = x.series.some((p) => p[1] != null), hasH = x.series.some((p) => p[2] != null);
    st.on ||= range?.on === 'h' && hasH ? 'h' : range?.on === 'q' && hasQ ? 'q' : hasQ || L.q != null ? 'q' : 'h';
    const main = st.on === 'q' ? L.q : L.h;
    // Tendencia y hora de la magnitud que se está viendo (caudal o nivel), cada una con su última lectura.
    const tr = x.trend && ('q' in x.trend || 'h' in x.trend) && !('dir' in x.trend) ? x.trend[st.on] : x.trend?.on === st.on ? x.trend : null;
    const tMain = (st.on === 'q' ? L.tq : L.th) || L.t;
    const other = st.on === 'q' ? { v: L.h, t: L.th, f: fmtH, n: 'nivel' } : { v: L.q, t: L.tq, f: fmtQ, n: 'caudal' };
    const arrow = !tr ? '' : tr.dir === 'up' ? '↗' : tr.dir === 'down' ? '↘' : '→';
    const trText = !tr ? '' : tr.dir === 'flat' ? `estable en las últimas ${nf(tr.hours, 0)} h`
      : `${tr.dir === 'up' ? 'subiendo' : 'bajando'} ${tr.on === 'q' ? (tr.pct != null ? `${tr.pct > 0 ? '+' : ''}${tr.pct} %` : fmtQ(Math.abs(tr.delta))) : `${tr.delta > 0 ? '+' : '−'}${cfs() ? nf(Math.abs(tr.delta) * 3.28084, 2) + ' ft' : Math.round(Math.abs(tr.delta) * 100) + ' cm'}`} en ${nf(tr.hours, 0)} h`;
    const stt = range && range.on === st.on ? status(main, range) : null;
    body.innerHTML = `
      <div class="fl-now">
        <div class="fl-val"><strong>${st.on === 'q' ? fmtQ(L.q) : fmtH(L.h)}</strong>${arrow ? `<span class="fl-arrow ${esc(tr.dir)}" title="${esc(trText)}">${arrow}</span>` : ''}
          <small>${st.on === 'q' ? 'caudal' : 'nivel'}${other.v != null ? ` · ${other.n} ${other.f(other.v)}${other.t && Math.abs(other.t - tMain) > 20 * 60e3 ? ` (${clock(other.t)})` : ''}` : ''}</small></div>
        <div class="fl-meta">
          ${trText ? `<span class="fl-trend ${esc(tr.dir)}">${arrow} ${esc(trText)}</span>` : ''}
          ${stt ? `<span class="fl-status ${stt[0]}">${esc(stt[1])}</span>` : ''}
          <span class="fl-time${Date.now() - tMain > 6 * 36e5 ? ' old' : ''}" title="${esc(new Date(tMain).toLocaleString('es-ES'))}">${Date.now() - tMain > 6 * 36e5 ? '⚠️ Dato antiguo: ' : ''}${esc(ago(tMain))} (${esc(clock(tMain, Date.now() - tMain > 20 * 36e5))})</span>
        </div>
      </div>
      <div class="fl-tools">
        <div class="fl-seg" role="group" aria-label="Periodo">${RANGES.map(([n, t]) => `<button type="button" data-days="${n}" aria-pressed="${n === st.days}">${t}</button>`).join('')}</div>
        ${hasQ && hasH ? `<div class="fl-seg" role="group" aria-label="Magnitud"><button type="button" data-on="q" aria-pressed="${st.on === 'q'}">Caudal</button><button type="button" data-on="h" aria-pressed="${st.on === 'h'}">Nivel</button></div>` : ''}
      </div>
      ${(W = Math.max(300, Math.round(body.clientWidth || 600)), H = W > 900 ? 240 : W > 600 ? 200 : 170, chart(x.series, st.on, range && range.on === st.on ? range : null, st.days))}
      ${x.since && Date.now() - x.since < st.days * 864e5 * 0.9 ? `<p class="fl-note">Histórico disponible desde el ${esc(new Date(x.since).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }))}: la guía va guardando las lecturas.</p>` : ''}
      <p class="fl-foot">Fuente: ${srcLink} · Datos de ${x.source?.home ? `<a href="${esc(x.source.home)}" target="_blank" rel="noopener">${esc(x.source.credit)}</a>` : esc(x.source?.credit || '')}${x.source?.license ? ` <span class="fl-lic">(${esc(x.source.license)})</span>` : ''}.
        Valores en tiempo real sin validar: compruébalos en la fuente oficial antes de embarcar.</p>`;
    body.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => { st.days = Number(b.dataset.days); load(); }));
    body.querySelectorAll('[data-on]').forEach((b) => b.addEventListener('click', () => { st.on = b.dataset.on; render(o, x); }));
    bindChart(body.querySelector('.fl-chart'), x.series, st.on);
  }

  load();
}

// ------------------------------------------------------------------ gráfico (SVG, sin librerías)
const P = { l: 44, r: 10, t: 10, b: 22 };
let W = 600, H = 170; // se ajustan al ancho real del bloque en cada dibujo

function chart(series, on, range, days) {
  const i = on === 'q' ? 1 : 2;
  const pts = series.filter((p) => p[i] != null).map((p) => [p[0], conv(p[i], on)]);
  if (pts.length < 2) return '<p class="fl-note">Todavía no hay suficientes lecturas para dibujar el gráfico.</p>';
  const t0 = Date.now() - days * 864e5, t1 = Math.max(Date.now(), pts.at(-1)[0]);
  let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const bands = range ? [range.min, range.max, ...(range.good || [])].filter((v) => v != null).map((v) => conv(v, on)) : [];
  // El rango orientativo se ve si está cerca de los valores (no aplasta el gráfico si está muy lejos).
  for (const b of bands) if (b <= hi * 2.5 && b >= lo / 2.5) { lo = Math.min(lo, b); hi = Math.max(hi, b); }
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
  lo = Math.max(on === 'q' ? 0 : -Infinity, lo - pad); hi += pad;
  const x = (t) => P.l + ((t - t0) / (t1 - t0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const clampY = (v) => Math.min(Math.max(y(v), P.t), H - P.b);
  const line = pts.filter((p) => p[0] >= t0).map((p, k) => `${k ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const area = `${line}L${x(pts.at(-1)[0]).toFixed(1)},${H - P.b}L${x(Math.max(pts.find((p) => p[0] >= t0)?.[0] ?? t0, t0)).toFixed(1)},${H - P.b}Z`;
  let zones = '';
  if (range) {
    const c = (v) => (v == null ? null : conv(v, on));
    const [mn, mx] = [c(range.min), c(range.max)];
    const g = range.good ? range.good.map(c) : null;
    if (mn != null) zones += `<rect class="z-low" x="${P.l}" width="${W - P.l - P.r}" y="${clampY(mn)}" height="${Math.max(H - P.b - clampY(mn), 0)}"/>`;
    if (mx != null) zones += `<rect class="z-high" x="${P.l}" width="${W - P.l - P.r}" y="${P.t}" height="${Math.max(clampY(mx) - P.t, 0)}"/>`;
    if (g) zones += `<rect class="z-good" x="${P.l}" width="${W - P.l - P.r}" y="${clampY(g[1])}" height="${Math.max(clampY(g[0]) - clampY(g[1]), 1)}"/>`;
  }
  const ticksY = [lo, (lo + hi) / 2, hi].map((v) => `<text x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${nf(v, Math.abs(hi - lo) < 3 ? 2 : Math.abs(hi) < 30 ? 1 : 0)}</text><line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}"/>`).join('');
  const nT = Math.max(3, Math.min(days <= 1 ? Math.round(W / 90) : days <= 7 ? days : Math.round(W / 110), 12));
  const ticksX = Array.from({ length: nT + 1 }, (_, k) => t0 + ((t1 - t0) * k) / nT).slice(1, -1)
    .map((t) => `<text x="${x(t)}" y="${H - 6}" text-anchor="middle">${esc(days <= 1 ? clock(t) : new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }))}</text>`).join('');
  return `<div class="fl-chart" data-t0="${t0}" data-t1="${t1}" data-lo="${lo}" data-hi="${hi}">
    <svg viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="${on === 'q' ? 'Caudal' : 'Nivel'} de los últimos ${days} días">
      <g class="grid">${ticksY}</g>${zones}
      <path class="area" d="${area}"/><path class="line" d="${line}"/>
      <g class="ax">${ticksX}</g>
      <line class="cur" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}" visibility="hidden"/><circle class="dot" r="4" visibility="hidden"/>
    </svg>
    <div class="fl-tip" hidden></div>
    <p class="fl-units">${on === 'q' ? qUnit() : cfs() ? 'ft' : 'm'}${range ? ' · <i class="k-good"></i> óptimo <i class="k-low"></i> bajo <i class="k-high"></i> alto' : ''}</p>
  </div>`;
}

function bindChart(box, series, on) {
  if (!box) return;
  const svg = box.querySelector('svg'), tip = box.querySelector('.fl-tip');
  const cur = svg.querySelector('.cur'), dot = svg.querySelector('.dot');
  const t0 = +box.dataset.t0, t1 = +box.dataset.t1, lo = +box.dataset.lo, hi = +box.dataset.hi;
  const i = on === 'q' ? 1 : 2;
  const pts = series.filter((p) => p[i] != null && p[0] >= t0);
  const move = (ev) => {
    const r = svg.getBoundingClientRect();
    const cx = ((ev.touches?.[0]?.clientX ?? ev.clientX) - r.left) / r.width * W;
    const t = t0 + ((cx - P.l) / (W - P.l - P.r)) * (t1 - t0);
    let best = pts[0];
    for (const p of pts) if (Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
    if (!best) return;
    const v = conv(best[i], on);
    const px = P.l + ((best[0] - t0) / (t1 - t0)) * (W - P.l - P.r);
    const py = P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
    cur.setAttribute('x1', px); cur.setAttribute('x2', px); cur.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', px); dot.setAttribute('cy', py); dot.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.innerHTML = `<b>${on === 'q' ? fmtQ(best[1]) : fmtH(best[2])}</b> ${esc(clock(best[0], true))}`;
    tip.style.left = `${Math.min(Math.max((px / W) * 100, 12), 88)}%`;
  };
  const out = () => { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', out);
  svg.addEventListener('touchmove', move, { passive: true });
}
