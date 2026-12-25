// Caudal en tiempo real (backlog 72): bloque de la ficha del mapa y de la página del tramo.
// Desplegable con las fuentes del tramo (una o varias en medidorUrl), valor actual con flecha de tendencia,
// estado frente al rango orientativo, gráfico del histórico (24 h … 1 año, 3 años y todo), estadísticas del periodo
// (mín., máx. y media) y enlaces a la fuente.
// Los datos salen de /api/flow/<fuente>/<estación> (functions/api/flow). Las fuentes sin API se muestran
// solo como enlace.
import { linkNote, starHtml } from './nota-caudal.js?v=1';
import { getSettings, fmtFlow } from './settings.js?v=3';
import { ebroNow } from './saih-ebro-directo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'rg-flow-src';           // fuente elegida por tramo (en este navegador)
const RANGES = [[1, '24 h'], [7, '7 días'], [30, '30 días'], [90, '3 meses'], [365, '1 año'], [1095, '3 años'], ['all', 'Todo']];
const DAYMS = 864e5;
// Fuentes que nuestro servidor solo lee en parte (functions/_lib/flow-rivermap.js). Con lecturas recientes nuestras, la ficha es la
// normal; si no, el valor actual lo pide el navegador de la visita (saih-ebro-directo.js) y el gráfico sale del histórico guardado.
const HISTORY = new Set(['saih-ebro']);
const fmtDate = (t) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const cache = new Map();
const SRC_NAME = { hubeau: "Hub'Eau · Vigicrues", usgs: 'USGS', sepa: 'SEPA', arso: 'ARSO', smhi: 'SMHI', ehyd: 'ehyd.gv.at', 'saih-ebro': 'SAIH Ebro', 'saih-jucar': 'SAIH Júcar', 'saih-cantabrico': 'SAI Cantábrico', 'saih-minosil': 'SAIH Miño-Sil', 'saih-duero': 'SAIH Duero', 'saih-guadalquivir': 'SAIH Guadalquivir', 'augas-galicia': 'MeteoGalicia', aca: 'ACA', syke: 'SYKE', nve: 'NVE', riverapp: 'RiverApp', rivermap: 'Rivermap' };
// Fuentes que solo dan la media diaria (SYKE): el valor vale más horas y se enseña el día, no la hora.
const dayMean = (x) => x?.source?.step === 'day';
const dayText = (t) => `Media diaria del ${new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`;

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
  // Sin máximo conocido no se dice que esté bien: podría ir en crecida (igual que levelOf).
  return r.max == null ? null : ['good', 'Dentro del rango orientativo'];
}

/** Opciones del desplegable: estaciones de la hoja (con datos o solo enlace) y la página del tramo en Rivermap. */
function optionsFor(d) {
  const f = d.flow || {};
  // Fichas generadas antes de la lista de fuentes: se usa el medidor principal (flow.station).
  const stations = f.stations || (f.station?.id ? [{ ...f.station, url: f.gaugeUrl, name: SRC_NAME[f.station.src] || f.station.src, label: f.gauge && !/^https?:/i.test(f.gauge) ? f.gauge : null }] : []);
  const toOption = (s) => ({
    key: s.api ? `${s.src}:${s.id}` : `link:${s.url}`, api: s.api, src: s.src, id: s.id, url: s.url, history: !s.api && !!s.id && HISTORY.has(s.src), reference: !!s.reference, note: s.note, unconfirmed: !!s.unconfirmed, direct: !!s.direct,
    label: `${s.label || s.name}${s.label ? ` · ${s.name}` : ''}${s.reference && !s.direct ? ' · Referencia orientativa' : ''}${s.api || (s.id && HISTORY.has(s.src)) ? '' : ' (solo enlace)'}`,
  });
  const list = stations.map(toOption);
  if (!list.some((o) => o.src !== 'rivermap' || !o.api) && f.gaugeUrl) list.push({ key: `link:${f.gaugeUrl}`, api: false, url: f.gaugeUrl, label: `${f.gauge || 'Medidor'} (solo enlace)` });
  list.push(...(f.references || []).map(s => toOption({ ...s, reference: true })));
  if (d.links?.rivermapGauge && !stations.some((s) => s.src === 'rivermap' && s.api)) list.push({ key: `link:${d.links.rivermapGauge}`, api: false, url: d.links.rivermapGauge, label: `RiverMap · nivel actual${d.rivermap?.indirect ? ' (medidor indirecto)' : ''} (solo enlace)` });
  if (d.links?.rivermap && !list.some((o) => o.url === d.links.rivermap)) list.push({ key: `link:${d.links.rivermap}`, api: false, url: d.links.rivermap, label: 'Rivermap · tramo (solo enlace)' });
  return list;
}

/** Lecturas recientes de nuestro servidor para una fuente de HISTORY, o null si no las tiene. */
async function ownReadings(o, days) {
  const k = `${o.src}:${o.id}|${days}`;
  if (!cache.has(k)) cache.set(k, fetch(`/api/flow/${encodeURIComponent(o.src)}/${encodeURIComponent(o.id)}?days=${days}`).then((r) => r.json()).catch(() => null));
  const x = await cache.get(k);
  if (!x) cache.delete(k);
  return x?.last && Date.now() - x.last.t < STALE_H * 36e5 ? x : null;
}
/** Valor actual de una fuente de HISTORY: el del navegador, que es el más reciente, o el guardado por la guía. */
const historyNow = async (o) => (await ebroNow(o.id)) || ownReadings(o, 1);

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
    opt: opts.find((o) => o.key === saved[d.id]) || opts.find((o) => o.api && !o.reference) || opts.find((o) => o.api) || opts.find((o) => o.history) || opts[0],
    days: 7, on: null,
  };
  // El rango es de la estación principal (la primera con datos abiertos): no sirve para las demás.
  const baseRange = rangeOf(d.flow || {});
  const mainKey = opts.find((o) => (o.api || o.history) && !o.reference)?.key;
  const referenceNote = o => o.direct ? `<p class="fl-msg">${esc(o.note || '')}</p>` : o.reference ? `<p class="fl-msg"><b>Medidor orientativo: ${o.unconfirmed ? 'sin confirmar para este tramo' : 'no mide el tramo'}.</b> ${esc(o.note || '')} No usar esta lectura para aplicar los rangos de navegación del tramo.</p>` : '';

  el.classList.add('fl');
  el.innerHTML = `
    <div class="fl-head">
      <span class="fl-live"${st.opt.api ? '' : ' hidden'}>● ${st.opt.reference && !st.opt.direct ? 'Referencia orientativa' : 'En directo'}</span>
      ${opts.length > 1 ? `<label class="fl-src">Fuente <select>${opts.map((o) => `<option value="${esc(o.key)}"${o === st.opt ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`
        : `<span class="fl-src1">${esc(st.opt.label)}</span>`}
    </div>
    <div class="fl-body" aria-live="polite"></div>`;
  const body = el.querySelector('.fl-body');
  el.querySelector('select')?.addEventListener('change', (e) => {
    st.opt = opts.find((o) => o.key === e.target.value) || opts[0];
    st.on = null;
    el.querySelector('.fl-live').hidden = !st.opt.api;
    el.querySelector('.fl-live').textContent = st.opt.reference && !st.opt.direct ? '● Referencia orientativa' : '● En directo';
    try { saved[d.id] = st.opt.key; localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* nada */ }
    load();
  });

  async function load() {
    const o = st.opt;
    if (!o.api && o.history) {
      if (!cache.has(`${o.src}:${o.id}|${st.days}`)) body.innerHTML = '<p class="fl-msg">Cargando el caudal…</p>';
      const x = await ownReadings(o, st.days);
      if (st.opt !== o) return;
      const live = el.querySelector('.fl-live');
      if (live) live.hidden = !x;
      if (x) render(o, x); else await loadHistory(o);
      return;
    }
    if (!o.api) { linkOnly(o); return; }
    const k = `${o.key}|${st.days}`;
    if (!cache.has(k)) {
      body.innerHTML = referenceNote(o) + '<p class="fl-msg">Cargando el caudal…</p>';
      cache.set(k, fetch(`/api/flow/${encodeURIComponent(o.src)}/${encodeURIComponent(o.id)}?days=${st.days}`).then((r) => r.json()).catch(() => ({ error: 'No se ha podido conectar' })));
    }
    const data = await cache.get(k);
    if (st.opt !== o) return; // han cambiado de fuente mientras cargaba
    if (data.error && !data.last) cache.delete(k);
    render(o, data);
  }

  function linkOnly(o) {
    body.innerHTML = `<p class="fl-msg">Esta fuente no ofrece datos abiertos que la guía pueda leer: consulta el valor actual en su web.</p>
      <p><a class="btn" href="${esc(o.url)}" target="_blank" rel="noopener">Abrir ${esc(o.label.replace(/ \(solo enlace\)$/, ''))} ↗</a></p>`;
  }

  /** Rango de esta estación del SAIH Ebro, con la forma de rangeOf. */
  function historyRange(o) {
    const r = rangesFor(d, o)[0];
    return r ? { on: r.on, min: r.min, max: r.max, good: r.gmin != null ? [r.gmin, r.gmax ?? r.gmin] : null } : null;
  }

  /** Valor leído por el navegador; '' si no hay dato de esa magnitud. */
  function nowHtml(now, on) {
    const v = now.last[on], t = now.last[on === 'q' ? 'tq' : 'th'], dir = now.trend[on]?.dir;
    if (v == null) return '';
    const old = Date.now() - t > STALE_H * 36e5;
    return `<div class="fl-now">
        <div class="fl-val"><strong>${on === 'q' ? fmtQ(v) : fmtH(v)}</strong>${dir && !old ? `<span class="fl-arrow ${dir}">${dir === 'up' ? '↗' : dir === 'down' ? '↘' : '→'}</span>` : ''}
          <small>${on === 'q' ? 'caudal' : 'nivel'} · <span class="fl-time${old ? ' old' : ''}">${old ? '⚠️ Dato antiguo: ' : ''}${esc(ago(t))} (${esc(clock(t, Date.now() - t > 20 * 36e5))})</span></small></div>
      </div>`;
  }

  /** Gráfico del histórico y, si el navegador consigue leerlo, el valor de ahora. El histórico nunca se enseña como caudal actual. */
  async function loadHistory(o) {
    const days = st.days === 'all' || st.days >= 365 ? st.days : 365;
    const k = `h|${o.src}:${o.id}|${days}`;
    if (!cache.has(k)) {
      body.innerHTML = '<p class="fl-msg">Cargando el histórico…</p>';
      cache.set(k, fetch(`/api/flow/${encodeURIComponent(o.src)}/${encodeURIComponent(o.id)}?days=${days}`).then((r) => r.json()).catch(() => null));
    }
    const [x, now] = await Promise.all([cache.get(k), ebroNow(o.id)]);
    if (st.opt !== o) return;
    if (!x?.daily || !x.series?.length) { // estación sin histórico guardado
      cache.delete(k);
      if (now) body.innerHTML = nowHtml(now, now.last.q != null ? 'q' : 'h') + `<p class="fl-foot">Fuente: <a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.label)} ↗</a>. <span>Datos provisionales, sin validar.</span></p>`;
      else linkOnly(o);
      return;
    }
    const hasQ = x.series.some((p) => p[1] != null), hasH = x.series.some((p) => p[2] != null);
    const range = historyRange(o);
    const on = st.on === 'h' && hasH ? 'h' : st.on === 'q' && hasQ ? 'q' : range?.on === 'h' && hasH ? 'h' : hasQ ? 'q' : 'h';
    W = Math.max(300, Math.round(body.clientWidth || 600)); H = W > 900 ? 240 : W > 600 ? 200 : 170;
    const until = `<span>Histórico hasta el ${esc(fmtDate(Math.max(x.daily.until, x.series.at(-1)[0])))}.</span>`;
    const value = now && nowHtml(now, on);
    body.innerHTML = `${value ? `${value}<p class="fl-note">${until}</p>` : `<p class="fl-msg"><b>Sin caudal en directo.</b> ${until} <a href="${esc(o.url)}" target="_blank" rel="noopener">Ver el valor de ahora ↗</a></p>`}
      <div class="fl-tools">
        <div class="fl-seg" role="group" aria-label="Periodo">${RANGES.filter(([n]) => n === 'all' || n >= 365).map(([n, t]) => `<button type="button" data-days="${n}" aria-pressed="${n === days}">${t}</button>`).join('')}</div>
        ${hasQ && hasH ? `<div class="fl-seg" role="group" aria-label="Magnitud"><button type="button" data-on="q" aria-pressed="${on === 'q'}">Caudal</button><button type="button" data-on="h" aria-pressed="${on === 'h'}">Nivel</button></div>` : ''}
      </div>
      ${chart(x.series, on, range?.on === on ? range : null, days, x.stats?.[on], Math.max(3, (x.step || 1) * 2.2) * DAYMS)}
      ${statsHtml(x.stats?.[on], on, x)}
      ${x.step > 1 ? `<p class="fl-note">Para que se lea bien, el gráfico muestra la media de cada ${x.step >= 28 ? 'mes' : 'semana'}; las estadísticas se calculan con los datos diarios.</p>` : ''}
      <p class="fl-foot">Fuente: <a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(x.station?.name || o.label)} ↗</a> · <span>${esc(x.source?.credit || '')}</span>. <span>Datos provisionales, sin validar.</span></p>`;
    body.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => { st.days = b.dataset.days === 'all' ? 'all' : Number(b.dataset.days); load(); }));
    body.querySelectorAll('[data-on]').forEach((b) => b.addEventListener('click', () => { st.on = b.dataset.on; load(); }));
    bindChart(body.querySelector('.fl-chart'), x.series, on, x.step || 1);
  }

  function render(o, x) {
    const range = o.history || o.src === 'rivermap' ? historyRange(o) : !o.reference && o.key === mainKey ? baseRange : null;
    const pageUrl = x.station?.url || o.url;
    const srcLink = `<a href="${esc(pageUrl)}" target="_blank" rel="noopener">${esc(x.station?.name || o.label)} ↗</a>`;
    if (!x.last) {
      body.innerHTML = referenceNote(o) + `<p class="fl-msg">Ahora mismo no hay datos de esta estación${x.error ? ` <small>(${esc(x.error)})</small>` : ''}.</p><p class="fl-foot">Fuente: ${srcLink}</p>`;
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
    body.innerHTML = referenceNote(o) + `
      <div class="fl-now">
        <div class="fl-val"><strong>${st.on === 'q' ? fmtQ(L.q) : fmtH(L.h)}</strong>${arrow ? `<span class="fl-arrow ${esc(tr.dir)}" title="${esc(trText)}">${arrow}</span>` : ''}
          <small>${st.on === 'q' ? 'caudal' : 'nivel'}${other.v != null ? ` · ${other.n} ${other.f(other.v)}${other.t && Math.abs(other.t - tMain) > 20 * 60e3 ? ` (${clock(other.t)})` : ''}` : ''}</small></div>
        <div class="fl-meta">
          ${trText ? `<span class="fl-trend ${esc(tr.dir)}">${arrow} ${esc(trText)}</span>` : ''}
          ${stt ? `<span class="fl-status ${stt[0]}">${esc(stt[1])}</span>` : ''}
          <span class="fl-time${Date.now() - tMain > (x.source?.staleHours || 6) * 36e5 ? ' old' : ''}" title="${esc(new Date(tMain).toLocaleString('es-ES'))}">${Date.now() - tMain > (x.source?.staleHours || 6) * 36e5 ? '⚠️ Dato antiguo: ' : ''}${dayMean(x) && Date.now() - tMain <= x.source.staleHours * 36e5 ? esc(dayText(tMain)) : `${esc(ago(tMain))} (${esc(clock(tMain, Date.now() - tMain > 20 * 36e5))})`}</span>
        </div>
      </div>
      <div class="fl-tools">
        <div class="fl-seg" role="group" aria-label="Periodo">${RANGES.map(([n, t]) => `<button type="button" data-days="${n}" aria-pressed="${n === st.days}">${t}</button>`).join('')}</div>
        ${hasQ && hasH ? `<div class="fl-seg" role="group" aria-label="Magnitud"><button type="button" data-on="q" aria-pressed="${st.on === 'q'}">Caudal</button><button type="button" data-on="h" aria-pressed="${st.on === 'h'}">Nivel</button></div>` : ''}
      </div>
      ${(W = Math.max(300, Math.round(body.clientWidth || 600)), H = W > 900 ? 240 : W > 600 ? 200 : 170, chart(x.series, st.on, range && range.on === st.on ? range : null, st.days, x.stats?.[st.on], x.daily ? Math.max(x.daily.gapTo ? 3 : 30, (x.step || 1) * 2.2) * DAYMS : Infinity))}
      ${statsHtml(x.stats?.[st.on], st.on, x)}
      ${x.daily ? `<p class="fl-note">Hasta el ${esc(new Date(x.daily.until).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }))}, medias diarias (${esc(x.daily.credit || 'fuente oficial')}); ${x.daily.gapTo ? `sin datos hasta el ${esc(new Date(x.daily.gapTo).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }))}, cuando la guía empezó a guardar lecturas` : 'desde entonces, las lecturas que guarda la guía'}.</p>`
        : x.since && (st.days === 'all' || Date.now() - x.since < st.days * DAYMS * 0.9) ? `<p class="fl-note">Histórico disponible desde el ${esc(new Date(x.since).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }))}: la guía va guardando las lecturas (las de cada 30 min durante 400 días y, después, el resumen de cada día).</p>` : ''}
      ${x.step && x.step > 1 ? `<p class="fl-note">Para que se lea bien, el gráfico muestra la media de cada ${x.step >= 28 ? 'mes' : 'semana'}; las estadísticas se calculan con los datos diarios.</p>` : ''}
      <p class="fl-foot">Fuente: ${srcLink} · Datos de ${x.source?.home ? `<a href="${esc(x.source.home)}" target="_blank" rel="noopener">${esc(x.source.credit)}</a>` : esc(x.source?.credit || '')}${x.source?.license ? ` <span class="fl-lic">(${x.source.licenseUrl ? `<a href="${esc(x.source.licenseUrl)}" target="_blank" rel="noopener license">${esc(x.source.license)}</a>` : esc(x.source.license)})</span>${x.source.changes ? `. <span>${esc(x.source.changes.replace(/\.$/, ''))}</span>` : ''}` : ''}.
        Valores en tiempo real sin validar: compruébalos en la fuente oficial antes de embarcar.</p>`;
    body.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => { st.days = b.dataset.days === 'all' ? 'all' : Number(b.dataset.days); load(); }));
    body.querySelectorAll('[data-on]').forEach((b) => b.addEventListener('click', () => { st.on = b.dataset.on; render(o, x); }));
    bindChart(body.querySelector('.fl-chart'), x.series, st.on, x.step);
  }

  load();
}

/** Mínimo, media y máximo del periodo que se ve, con la fecha de los extremos (49). */
function statsHtml(s, on, x) {
  if (!s) return '';
  const f = on === 'q' ? fmtQ : fmtH;
  // Con medias diarias de la fuente oficial, los extremos de esa parte son medias del día, no picos.
  const dailyPart = x.daily && !x.daily.extremes && (s.tmin < x.daily.until || s.tmax < x.daily.until);
  return `<dl class="fl-stats">
    <div class="min"><dt>Mínimo</dt><dd>${esc(f(s.min))}</dd><small>${esc(fmtDate(s.tmin))}</small></div>
    <div class="mean"><dt>Media</dt><dd>${esc(f(s.mean))}</dd><small title="Media de las medias diarias">en ${s.days.toLocaleString('es-ES')} días</small></div>
    <div class="max"><dt>Máximo</dt><dd>${esc(f(s.max))}</dd><small>${esc(fmtDate(s.tmax))}</small></div>
  </dl>${dailyPart ? '<p class="fl-note">Antes de que la guía guardara lecturas, el mínimo y el máximo son medias diarias: los picos reales pudieron ser más extremos.</p>' : ''}`;
}

// ------------------------------------------------------------------ gráfico (SVG, sin librerías)
const P = { l: 44, r: 10, t: 10, b: 22 };
let W = 600, H = 170; // se ajustan al ancho real del bloque en cada dibujo

function chart(series, on, range, days, sts, gap = Infinity) {
  const i = on === 'q' ? 1 : 2;
  const pts = series.filter((p) => p[i] != null).map((p) => [p[0], conv(p[i], on)]);
  if (pts.length < 2) return '<p class="fl-note">Todavía no hay suficientes lecturas para dibujar el gráfico.</p>';
  const t0 = days === 'all' ? pts[0][0] : Date.now() - days * DAYMS, t1 = Math.max(Date.now(), pts.at(-1)[0]);
  const span = (t1 - t0) / DAYMS;
  let lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  const bands = range ? [range.min, range.max, ...(range.good || [])].filter((v) => v != null).map((v) => conv(v, on)) : [];
  // El rango orientativo se ve si está cerca de los valores (no aplasta el gráfico si está muy lejos).
  for (const b of bands) if (b <= hi * 2.5 && b >= lo / 2.5) { lo = Math.min(lo, b); hi = Math.max(hi, b); }
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
  lo = Math.max(on === 'q' ? 0 : -Infinity, lo - pad); hi += pad;
  const x = (t) => P.l + ((t - t0) / (t1 - t0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const clampY = (v) => Math.min(Math.max(y(v), P.t), H - P.b);
  // Huecos sin datos más largos que `gap`: la línea se corta, para no pintar un caudal que nadie midió.
  const segs = [];
  for (const p of pts) if (p[0] >= t0) { const g = segs.at(-1); if (g && p[0] - g.at(-1)[0] <= gap) g.push(p); else segs.push([p]); }
  const trace = (g) => g.map((p, k) => `${k ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const line = segs.map(trace).join('');
  const area = segs.map((g) => `${trace(g)}L${x(g.at(-1)[0]).toFixed(1)},${H - P.b}L${x(g[0][0]).toFixed(1)},${H - P.b}Z`).join('');
  let zones = '';
  if (range) {
    const c = (v) => (v == null ? null : conv(v, on));
    const [mn, mx] = [c(range.min), c(range.max)];
    const g = range.good ? range.good.map(c) : null;
    if (mn != null) zones += `<rect class="z-low" x="${P.l}" width="${W - P.l - P.r}" y="${clampY(mn)}" height="${Math.max(H - P.b - clampY(mn), 0)}"/>`;
    if (mx != null) zones += `<rect class="z-high" x="${P.l}" width="${W - P.l - P.r}" y="${P.t}" height="${Math.max(clampY(mx) - P.t, 0)}"/>`;
    if (g) zones += `<rect class="z-good" x="${P.l}" width="${W - P.l - P.r}" y="${clampY(g[1])}" height="${Math.max(clampY(g[0]) - clampY(g[1]), 1)}"/>`;
  }
  // Media del periodo (línea discontinua) y puntos de mínimo y máximo.
  let marks = '';
  if (sts) {
    const m = conv(sts.mean, on);
    if (m >= lo && m <= hi) marks += `<line class="mean" x1="${P.l}" x2="${W - P.r}" y1="${y(m).toFixed(1)}" y2="${y(m).toFixed(1)}"/>`;
    for (const [t, v, c] of [[sts.tmin, sts.min, 'min'], [sts.tmax, sts.max, 'max']]) {
      const cv = conv(v, on);
      if (t >= t0 && t <= t1) marks += `<circle class="ext ${c}" r="3.5" cx="${x(t).toFixed(1)}" cy="${clampY(cv).toFixed(1)}"/>`;
    }
  }
  const ticksY = [lo, (lo + hi) / 2, hi].map((v) => `<text x="${P.l - 6}" y="${y(v) + 4}" text-anchor="end">${nf(v, Math.abs(hi - lo) < 3 ? 2 : Math.abs(hi) < 30 ? 1 : 0)}</text><line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}"/>`).join('');
  const nT = Math.max(3, Math.min(span <= 1.1 ? Math.round(W / 90) : span <= 7.5 ? Math.round(span) : Math.round(W / 110), 12));
  const ticksX = Array.from({ length: nT + 1 }, (_, k) => t0 + ((t1 - t0) * k) / nT).slice(1, -1)
    .map((t) => `<text x="${x(t)}" y="${H - 6}" text-anchor="middle">${esc(span <= 1.1 ? clock(t) : new Date(t).toLocaleDateString('es-ES', span > 2000 ? { year: 'numeric' } : span > 120 ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }))}</text>`).join('');
  return `<div class="fl-chart" data-t0="${t0}" data-t1="${t1}" data-lo="${lo}" data-hi="${hi}">
    <svg viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="${on === 'q' ? 'Caudal' : 'Nivel'} ${days === 'all' ? 'de todo el histórico' : `de los últimos ${days} días`}">
      <g class="grid">${ticksY}</g>${zones}
      <path class="area" d="${area}"/><path class="line" d="${line}"/>${marks}
      <g class="ax">${ticksX}</g>
      <line class="cur" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}" visibility="hidden"/><circle class="dot" r="4" visibility="hidden"/>
    </svg>
    <div class="fl-tip" hidden></div>
    <p class="fl-units">${on === 'q' ? qUnit() : cfs() ? 'ft' : 'm'}${range ? ' · <i class="k-good"></i> óptimo <i class="k-low"></i> bajo <i class="k-high"></i> alto' : ''}${sts ? ' · <i class="k-mean"></i> media' : ''}</p>
  </div>`;
}

function bindChart(box, series, on, step) {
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
    const when = !step ? clock(best[0], true) : step >= 28 ? new Date(best[0]).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }) : step >= 7 ? `semana del ${fmtDate(best[0] - 3 * DAYMS)}` : fmtDate(best[0]);
    tip.innerHTML = `<b>${on === 'q' ? fmtQ(best[1]) : fmtH(best[2])}</b> ${step > 1 ? 'media · ' : step === 1 ? 'media del día · ' : ''}${esc(when)}`;
    tip.style.left = `${Math.min(Math.max((px / W) * 100, 12), 88)}%`;
  };
  const out = () => { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', out);
  svg.addEventListener('touchmove', move, { passive: true });
}

// ------------------------------------------------------------------ estado de navegación (resumen arriba)
// Lo más importante de la ficha: ¿hay agua para navegarlo ahora? Valor actual (o el último, con aviso si es
// antiguo), estado según el rango de navegación (colores como Rivermap) y cómo cambia la dificultad.
// Si hay rangos de varias fuentes que no coinciden, se puede elegir cuál usar.
const RKEY = 'rg-flow-range';
const STALE_H = 3; // a partir de 3 h sin lecturas, el valor ya no es «actual»
const staleH = (x) => x?.source?.staleHours || STALE_H;
const LEVELS = {
  vlow: { c: 'vlow', t: 'Por debajo del mínimo', d: 'Seguramente no navegable: demasiado poca agua' },
  low: { c: 'low', t: 'Bajo · navegable', d: 'En el mínimo: más técnico y con más roca; la dificultad suele bajar un grado' },
  good: { c: 'good', t: 'Nivel ideal', d: 'En su rango ideal: la dificultad es la de la guía' },
  high: { c: 'high', t: 'Alto', d: 'Más agua y más empuje que lo ideal: pide más experiencia' },
  vhigh: { c: 'vhigh', t: 'Por encima de lo recomendado', d: 'Más alto que el máximo recomendado: la dificultad suele subir un grado y puede ser peligroso' },
  in: { c: 'good', t: 'Dentro del rango', d: 'Entre el mínimo y el máximo recomendados' },
};
/** Grado con un paso menos o más: «IV» → «IV−» / «IV+», «III-IV» → «III-IV−». */
const shift = (g, dir) => (g ? `${String(g).replace(/[+−-]$/, '')}${dir < 0 ? '−' : '+'}` : '');
function levelOf(v, r) {
  if (v == null || !r) return null;
  if (r.min != null && v < r.min) return 'vlow';
  if (r.max != null && v > r.max) return 'vhigh';
  if (r.gmin != null && v < r.gmin) return 'low';
  if (r.gmax != null && v > r.gmax) return 'high';
  // Sin ningún tope conocido no se puede decir que esté bien: podría ir en crecida.
  if (r.max == null && r.gmax == null) return null;
  if (r.gmin != null || r.gmax != null) return 'good';
  return 'in';
}
/** Rangos del tramo: los de cada fuente (flow.ranges) o, en fichas antiguas, el combinado de la hoja. */
function rangesOf(f) {
  if (f?.ranges?.length) return f.ranges;
  const r = rangeOf(f || {});
  return r ? [{ src: 'Rivermap', on: r.on, min: r.min, gmin: r.good?.[0] ?? null, gmax: r.good?.[1] ?? null, max: r.max }] : [];
}
/**
 * SAIH Ebro: solo valen el rango de la hoja (de Packrafting.cat o del libro que cita) y el de RiverMap si es de esta misma estación (flow.rangeStation, que pone
 * scripts/range-gauge.mjs). Los de otras guías no dicen de qué estación son: podrían dar por bueno un río en crecida.
 */
// Con el medidor de RiverMap solo vale el rango de RiverMap, que es el que se dio para él.
const SHEET_SRC = ['Packrafting.cat', 'Al sur del Pirineo']; // los mismos que en scripts/flow-ranges.mjs (lo comprueba la prueba)
const rangesFor = (d, o) => (o.src === 'rivermap' ? rangesOf(d.flow).filter((r) => r.src === 'Rivermap') : !o.history ? rangesOf(d.flow) : (d.flow?.ranges || []).filter((r) => (SHEET_SRC.includes(r.src) && d.flow.stations?.[0]?.id === o.id) || (r.src === 'Rivermap' && d.flow.rangeStation === `${o.src}:${o.id}`)));
const fmtV = (v, on) => (on === 'q' ? fmtQ(v) : fmtH(v));
/** Partes del rango con el nivel al que corresponde cada una (mismos colores que LEVELS y el mapa). */
const rangeParts = (r) => [
  r.min != null && ['low', `mín. ${fmtV(r.min, r.on)}`],
  r.gmin != null && ['good', `ideal ${r.gmin === r.gmax ? fmtV(r.gmin, r.on) : `${fmtV(r.gmin, r.on).replace(/ \S+$/, '')}–${fmtV(r.gmax, r.on)}`}`],
  r.max != null && ['vhigh', `máx. ${fmtV(r.max, r.on)}`],
].filter(Boolean);
const rangeText = (r) => rangeParts(r).map(([, t]) => t).join(' · ');
const rangeHtml = (r) => rangeParts(r).map(([c, t]) => `<span class="fs-r ${c}">${esc(t)}</span>`).join(' · ');

// Versión reducida (Sergi, 24/12): solo valor, tendencia y rango. La elección vale para todos los tramos, en este navegador.
const CKEY = 'rg-flow-compact';
let compact = false;
try { compact = localStorage.getItem(CKEY) === '1'; } catch { /* sin almacenamiento */ }
/** Rango sin palabras: «≥ 10 · 20–70 · ≤ 200». Los signos dicen qué es cada tope también a quien no distingue los colores. */
const rangeMini = (r) => {
  const n = (v) => fmtV(v, r.on).replace(/ \S+$/, '');
  return [r.min != null && ['low', `≥ ${n(r.min)}`],
    r.gmin != null && ['good', r.gmin === r.gmax || r.gmax == null ? n(r.gmin) : `${n(r.gmin)}–${n(r.gmax)}`],
    r.max != null && ['vhigh', `≤ ${n(r.max)}`],
  ].filter(Boolean).map(([c, t]) => `<span class="fs-r ${c}">${esc(t)}</span>`).join(' · ');
};
/** Barra del rango con una marca en el valor de ahora. Es un dibujo de lo que ya dice el texto; solo se ve en la página del tramo. */
const barHtml = (r, v) => {
  if (r.gmin == null || (r.gmax ?? r.max) == null) return '';
  const top = Math.max(r.max ?? r.gmax * 1.5, r.gmax ?? 0, r.gmin) * 1.1;
  if (!(top > 0)) return '';
  const steps = [['vlow', r.min ?? 0], ['low', r.gmin], ['good', r.gmax ?? r.max], ['high', r.max ?? top], ['vhigh', top]];
  let from = 0;
  const parts = steps.map(([c, to]) => { const w = Math.max(0, to - from); from = Math.max(from, to); return w ? `<i class="${c}" style="flex-grow:${+(w / top).toFixed(4)}"></i>` : ''; }).join('');
  return `<div class="fs-bar" aria-hidden="true">${parts}<b style="left:${Math.min(100, Math.max(0, (v / top) * 100)).toFixed(1)}%"></b></div>`;
};
const toggleHtml = (on) => `<button type="button" class="fs-toggle" aria-expanded="${!on}" aria-label="${on ? 'Ver el caudal con detalle' : 'Ver el caudal reducido'}" title="${on ? 'Ver el caudal con detalle' : 'Ver el caudal reducido'}"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="${on ? 'M5 8l5 5 5-5' : 'M5 12l5-5 5 5'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;

/** Resumen del estado de navegación en `el` (un <div data-flow-status>) para el tramo `d`. */
export async function mountFlowStatus(el, d) {
  if (!el) return;
  if (d.kind && d.kind !== 'river') { el.remove(); return; }
  el.className = 'fs';
  const opts = optionsFor(d);
  // Las que lee el navegador (SAIH Ebro) cuentan como fuente si contestan; si no, se quedan en enlace.
  if (opts.some((o) => o.history)) el.innerHTML = '<div class="fs-row"><span class="fs-dot none"></span><div><b>Consultando el caudal…</b></div></div>';
  const direct = new Set((await Promise.all(opts.filter((o) => o.history).map(async (o) => ((await historyNow(o)) ? o : null)))).filter(Boolean));
  const api = opts.filter((o) => o.api || direct.has(o));
  const ranges = rangesOf(d.flow);
  const links = opts.filter((o) => !o.api && !direct.has(o));
  const ownLinks = links.filter(l => !/^river ?map · /i.test(l.label));
  const linkHtml = (list) => (list.length ? `<span class="fs-links">${list.map((o) => `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.label.replace(/ \(solo enlace\)$/, ''))} ↗</a>`).join(' · ')}</span>` : '');

  if (!api.length) {
    el.innerHTML = `<div class="fs-row"><span class="fs-dot none"></span><div><b>Sin información de caudal en tiempo real</b>
      <small>${ranges.length ? `Rango recomendado (${esc(ranges[0].src)}): ${esc(rangeText(ranges[0]))}. ` : ''}${links.length ? 'Consulta el caudal en: ' : ''}</small>${linkHtml(links)}</div></div>`;
    return;
  }
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* nada */ }
  // Primero la estación elegida en el bloque «Caudal» (si la hay); si no da datos, las demás con API.
  const ownApi = api.filter(x => !x.reference);
  const orientativeApi = api.filter(x => x.reference);
  const order = [...ownApi.filter(x => x.key === saved[d.id]), ...ownApi.filter(x => x.key !== saved[d.id]), ...orientativeApi];
  el.innerHTML = '<div class="fs-row"><span class="fs-dot none"></span><div><b>Consultando el caudal…</b></div></div>';
  const get = (o) => {
    if (o.history) return historyNow(o);
    const k = `${o.key}|1`;
    if (!cache.has(k)) cache.set(k, fetch(`/api/flow/${encodeURIComponent(o.src)}/${encodeURIComponent(o.id)}?days=1`).then((r) => r.json()).catch(() => ({ error: 'No se ha podido conectar' })));
    return cache.get(k);
  };
  let o = order[0], x = await get(o);
  for (const alt of order.slice(1)) {
    if (x.last && (x.last.q != null || x.last.h != null) && Date.now() - x.last.t < staleH(x) * 36e5) break;
    const y = await get(alt);
    // Se queda con la que tenga el dato más reciente.
    if (y.last && (!x.last || y.last.t > x.last.t)) { o = alt; x = y; }
  }
  const k = `${o.key}|1`;
  const L = x.last;
  if (!L || (L.q == null && L.h == null)) {
    cache.delete(k);
    el.innerHTML = `<div class="fs-row"><span class="fs-dot none"></span><div><b>${o.reference && !o.direct ? "Referencia orientativa sin lecturas" : "Ahora no hay datos de caudal"}</b>
      <small>${o.reference ? esc(o.note || "") + " " : ""}La estación (${esc(o.label)}) no ha dado lecturas${x.error ? ` (${esc(x.error)})` : ''}. Consúltala en su web: </small>${linkHtml([{ ...o, url: x.station?.url || o.url }, ...links])}</div></div>`;
    return;
  }
  // Magnitud: caudal si hay (preferido), salvo que los rangos solo estén en nivel y haya nivel.
  // El rango solo vale para la estación principal; con otra se enseña el valor, sin estado.
  const mine = rangesFor(d, o);
  const other = o.reference || (ranges.length > 0 && ((o.key !== ownApi[0]?.key && o.src !== 'rivermap') || !mine.length));
  const own = other ? [] : mine;
  const qR = own.filter((r) => r.on === 'q'), hR = own.filter((r) => r.on === 'h');
  // Si el primero es el de Packrafting.cat, manda también en la magnitud (igual que judge de _lib/flow-alerts.js).
  const lead = own[0]?.src === 'Packrafting.cat' && L[own[0].on] != null ? own[0].on : null;
  const on = lead || (L.q != null && (qR.length || !hR.length || L.h == null) ? 'q' : 'h');
  const v = on === 'q' ? L.q : L.h;
  const t = (on === 'q' ? L.tq : L.th) || L.t;
  const stale = Date.now() - t > staleH(x) * 36e5;
  const usable = on === 'q' ? qR : hR;
  let rsaved = {};
  try { rsaved = JSON.parse(localStorage.getItem(RKEY)) || {}; } catch { /* nada */ }
  let r = usable.find((x) => x.src === rsaved[d.id]) || usable[0] || null;

  const T = x.trend?.[on];
  const tr = T && T.dir ? (T.dir === 'up' ? '↗ sube' : T.dir === 'down' ? '↘ baja' : '→ estable') : '';
  const stName = o.src === 'rivermap' ? x.station?.name || o.label : o.label;
  const gaugeUrl = x.station?.url || o.url; // la página de la estación que da esta lectura
  const bindToggle = () => el.querySelector('.fs-toggle')?.addEventListener('click', () => {
    compact = !compact;
    try { localStorage.setItem(CKEY, compact ? '1' : '0'); } catch { /* nada */ }
    document.dispatchEvent(new CustomEvent('rg:flow-compact')); // en la página de un río hay varios: cambian todos
    el.querySelector('.fs-toggle')?.focus({ preventScroll: true });
  });
  const draw = () => {
    const lv = levelOf(v, r);
    const L2 = lv ? LEVELS[lv] : null;
    const grade = d.grade || d.g || '';
    const gTxt = lv === 'low' && grade ? ` (aprox. ${shift(grade, -1)})` : lv === 'vhigh' && grade ? ` (aprox. ${shift(grade, +1)})` : lv === 'good' && grade ? ` (${grade})` : '';
    // ¿Las fuentes de rango dicen cosas distintas para este valor? Entonces se ofrece elegir.
    const verdicts = new Set(usable.map((x) => levelOf(v, x)));
    const pick = usable.length > 1 ? `<span class="fs-pick"><label>Rango según <select>${usable.map((x) => `<option${x === r ? ' selected' : ''}>${esc(x.src)}</option>`).join('')}</select></label>${starHtml}${verdicts.size > 1 ? ' <span class="fs-diff" title="Las fuentes no coinciden en el estado para este valor">las fuentes no coinciden</span>' : ''}</span>` : '';
    // Solo se reduce una lectura con estado: sin rango o con una estación de referencia, el texto es lo que avisa.
    const canMini = !!L2 && !o.reference;
    if (canMini && compact) {
      // Lo que afecta a la seguridad no se pierde: dato antiguo, río por encima del máximo o una fuente que lo da por encima.
      const risk = lv === 'vhigh' || verdicts.has('vhigh');
      const arrow = T?.dir ? (T.dir === 'up' ? '↗' : T.dir === 'down' ? '↘' : '→') : '';
      el.innerHTML = `
      <div class="fs-row fs-mini ${L2.c}${stale ? ' stale' : ''}">
        <span class="fs-dot ${L2.c}" role="img" aria-label="${esc(L2.t)}" title="${esc(L2.t)}"></span>
        <div class="fs-line"><span class="fs-now"><b class="fs-val">${esc(fmtV(v, on))}</b>${arrow ? `<span class="fs-trend" role="img" aria-label="${esc(tr.slice(2))}" title="${esc(tr.slice(2))}">${arrow}</span>` : ''}${risk ? `<span role="img" aria-label="${esc(LEVELS.vhigh.t)}" title="${esc(LEVELS.vhigh.t)}">⚠️</span>` : ''}</span>
          <span class="fs-lims">${rangeMini(r)}${starHtml}</span>${stale ? `<small class="fs-warn">⚠️ ${esc(ago(t))}</small>` : ''}</div>
        ${toggleHtml(true)}
      </div>`;
      bindToggle(); linkNote(el);
      return;
    }
    el.innerHTML = `
      <div class="fs-row ${L2 ? L2.c : 'none'}${stale ? ' stale' : ''}">
        <span class="fs-dot ${L2 ? L2.c : 'none'}"></span>
        <div class="fs-main">
          <div class="fs-top"><b class="fs-state">${o.direct ? 'Medido en el tramo' : o.reference ? 'Referencia orientativa' : L2 ? esc(L2.t) : r ? 'Máximo desconocido' : 'Sin rango recomendado'}</b><span class="fs-val" title="${on === 'q' ? 'Caudal' : 'Nivel'}">${esc(fmtV(v, on))}</span></div>
          ${L2 && r && !o.reference ? barHtml(r, v) : ''}
          <small class="fs-desc">${o.reference ? esc(o.note || 'La estación no mide este tramo.') + ' No determina la navegabilidad.' : L2 ? `${esc(L2.d)}${esc(gTxt)}.` : r ? 'No tenemos el máximo de este tramo: no sabemos si ahora lleva demasiada agua.' : other ? 'El rango de este tramo es de otra estación y no sirve para esta lectura.' : 'No tenemos rango de navegación para este tramo: valora el caudal con la fuente o con tu experiencia.'}</small>
          ${stale ? `<small class="fs-warn">⚠️ Valor no actualizado: es del ${esc(new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))} (${esc(ago(t))}).</small>` : `<small class="fs-time">${dayMean(x) ? esc(dayText(t)) : `${on === 'q' ? 'Caudal' : 'Nivel'} ${esc(ago(t))}`}${tr ? ` · <span class="fs-trend">${tr}</span>` : ''} · ${gaugeUrl ? `<a href="${esc(gaugeUrl)}" target="_blank" rel="noopener">${esc(stName)} ↗</a>` : esc(stName)}${o.src === 'rivermap' && x.source?.credit ? ` · ${esc(x.source.short || x.source.credit)}` : ''}</small>`}
          ${r ? `<small class="fs-range">${rangeHtml(r)}${pick ? '' : ` <span class="fs-src"><span>según</span> <span>${esc(r.src)}</span>${starHtml}</span>`}</small>` : ''}
          ${!ranges.length && !o.reference && !/^rm-/.test(d.id) ? `<small><a href="/editar/?t=${encodeURIComponent(d.id)}#rango">¿Sabes con cuánta agua se baja? Pon su rango</a></small>` : ''}
          ${pick}
          ${o.reference && d.links?.rivermapGauge ? `<small>Medidor que usa RiverMap: ${linkHtml(links.filter((l) => l.url === d.links.rivermapGauge))}</small>` : ''}
          ${o.reference && ownLinks.length ? `<small>Medidor propio: ${linkHtml(ownLinks)}</small>` : ""}
        </div>
        ${canMini ? toggleHtml(false) : ''}
      </div>`;
    bindToggle(); linkNote(el);
    el.querySelector('select')?.addEventListener('change', (e) => {
      r = usable.find((x) => x.src === e.target.value) || r;
      try { rsaved[d.id] = r.src; localStorage.setItem(RKEY, JSON.stringify(rsaved)); } catch { /* nada */ }
      draw();
    });
  };
  draw();
  if (typeof document === 'undefined') return;
  document.addEventListener('rg:flow-compact', function sync() {
    if (el.isConnected) draw(); else document.removeEventListener('rg:flow-compact', sync); // ficha del mapa ya cerrada
  });
}
