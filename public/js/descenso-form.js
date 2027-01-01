// Datos de un descenso (un día concreto en que alguien bajó un tramo). El mismo formulario se usa desde la ficha
// del tramo, en /proponer/ → «Añadir un descenso» y al dar de alta un tramo nuevo.
import { enviar } from './humano.js?v=1';
import { getMe } from './me.js?v=1';
import { getSettings } from './settings.js?v=3';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pad = (n) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** Fecha legible: día, «mayo 2024», «2024» o «Fecha sin indicar» (en trozos sueltos, para que se traduzcan). */
export function dateHtml(d) {
  const [y, m, x] = String(d || '').split('-').map(Number);
  if (!y) return '<span>Fecha sin indicar</span>';
  if (!m) return `<span>${y}</span>`;
  return x ? `<span>${x} de ${MONTHS[m - 1]} de ${y}</span>` : `<span>${MONTHS[m - 1]}</span> <span>${y}</span>`;
}
export const FEEL = { low: '🟦 Poca agua', ok: '🟩 En su punto', high: '🟥 Mucha agua' };
export const CRAFT = { packraft: 'Packraft', kayak: 'Kayak', raft: 'Raft', canoe: 'Canoa', other: 'Otra' };
export const durationText = (min) => { const h = Math.floor(min / 60), m = min % 60; return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' '); };
const cfs = () => getSettings().units?.flow === 'cfs';
const nf = (n) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: Math.abs(n) < 10 ? 2 : Math.abs(n) < 100 ? 1 : 0, useGrouping: false });
const CFS = 35.3147;
export const flowText = (on, v) => (on === 'h' ? `${Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2 })} m` : cfs() ? `${nf(v * CFS)} cfs` : `${nf(v)} m³/s`);
export const isVideo = (u) => { try { return /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/.test(new URL(u).hostname); } catch { return false; } };

const key = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
let people = null;
const loadPeople = () => (people ||= fetch('/data/companeros.json').then((r) => (r.ok ? r.json() : [])).catch(() => []));

const MODES = [['day', 'Día exacto'], ['month', 'Mes y año'], ['year', 'Solo el año'], ['none', 'No la recuerdo']];
const modeOf = (d, unknown) => (unknown ? 'none' : d?.length === 4 ? 'year' : d?.length === 7 ? 'month' : 'day');
let seq = 0;

/**
 * Pinta el formulario en root. sid: tramo de la guía (con él se busca el caudal en el histórico; sin él, no).
 * optional: la fecha puede quedar vacía (alta de un tramo). → { get(), check(), setDate(d) }
 */
export function mountDescentForm(root, { sid = null, value = {}, optional = false, onChange = () => {} } = {}) {
  const n = ++seq, now = today(), year = now.slice(0, 4);
  const st = { mode: modeOf(value.date, value.unknown), crew: [...(value.companions || [])], use: '', readings: null };
  const f0 = value.flow?.v != null ? value.flow : {};
  const unit = f0.on === 'h' ? 'h' : cfs() ? 'cfs' : 'q';
  root.innerHTML = `<div class="ds">
    <fieldset class="ds-date"><legend>¿Cuándo lo bajaste?</legend>
      <div class="ds-chips">${MODES.map(([k, t]) => `<label><input type="radio" name="ds-mode-${n}" value="${k}"${st.mode === k ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>
      <div class="ds-row">
        <label data-m="day"><span>Fecha</span><input type="date" data-d="day" min="1950-01-01" max="${now}" value="${value.date?.length === 10 ? esc(value.date) : ''}"></label>
        ${sid ? `<label data-m="day"><span>Hora de inicio (opcional)</span><input type="time" data-d="time" value="${esc(value.time || '')}"></label>` : ''}
        <label data-m="month"><span>Mes</span><select data-d="month"><option value="">Elige…</option>${MONTHS.map((m, i) => `<option value="${pad(i + 1)}"${value.date?.length === 7 && value.date.slice(5) === pad(i + 1) ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
        <label data-m="month year"><span>Año</span><input type="number" inputmode="numeric" data-d="year" min="1950" max="${year}" placeholder="${year}" value="${value.date && value.date.length < 10 ? esc(value.date.slice(0, 4)) : ''}"></label>
      </div></fieldset>
    <div class="ds-f"><label for="ds-crew-${n}">¿Con quién? (opcional)</label>
      <div class="ds-crew" data-crew></div>
      <div class="ds-add"><input id="ds-crew-${n}" type="text" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" maxlength="60" placeholder="Busca o escribe un nombre"><button type="button" class="ds-btn" data-addname>Añadir</button></div>
      <div class="ds-sug" data-sug></div>
      <small>Añádete también a ti. En la guía solo salen con su nombre quienes ya tienen ficha pública de compañero; los demás se cuentan sin nombrarlos.</small> <small>Si tienen cuenta en la guía, les avisaremos cuando lo aprobemos.</small></div>
    <fieldset class="ds-flow"><legend>¿Con cuánta agua? (opcional)</legend>
      <div class="ds-hist" data-hist aria-live="polite" hidden></div>
      <div class="ds-row"><label><span>Caudal o nivel, si lo sabes</span><input type="text" inputmode="decimal" data-d="flow" value="${f0.v != null ? esc(nf(f0.on !== 'h' && cfs() ? f0.v * CFS : f0.v)) : ''}"></label>
        <label><span>Unidad</span><select data-d="unit">${[['q', 'm³/s'], ['cfs', 'cfs'], ['h', 'metros (nivel)']].map(([k, t]) => `<option value="${k}"${k === unit ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <p class="ds-warn" data-warn role="status" hidden></p>
      <div class="ds-chips" role="group" aria-label="Sensación de agua">${Object.entries(FEEL).map(([k, t]) => `<button type="button" data-feel="${k}" aria-pressed="${value.feel === k}">${t}</button>`).join('')}</div></fieldset>
    <fieldset><legend>¿Hubo que portear? (opcional)</legend>
      <div class="ds-chips" role="group" aria-label="Porteos">${[['no', 'No'], ['yes', 'Sí']].map(([k, t]) => `<button type="button" data-portage="${k}" aria-pressed="${value.portage === k}">${t}</button>`).join('')}</div>
      <div class="ds-row" data-times${value.portage === 'yes' ? '' : ' hidden'}><label><span>¿Cuántas veces?</span><input type="number" inputmode="numeric" min="1" max="50" data-d="portages" value="${esc(value.portages || '')}"></label></div>
      <div class="ds-row"><label><span>Obstáculos o peligros</span><textarea rows="2" maxlength="600" data-d="hazards" placeholder="Árbol cruzado, presa, sifón… Di dónde está y por qué orilla se portea">${esc(value.hazards || '')}</textarea></label></div>
      <small>Solo si hubo alguno: sale destacado como aviso. El nivel del agua, el ecoflow y lo demás, en «Notas».</small></fieldset>
    <fieldset><legend>Duración y embarcación (opcional)</legend>
      <div class="ds-row ds-dur"><label><span>Horas</span><input type="number" inputmode="numeric" min="0" max="1440" data-d="hours" value="${value.minutes ? Math.floor(value.minutes / 60) : ''}"></label>
        <label><span>Minutos</span><input type="number" inputmode="numeric" min="0" max="59" data-d="mins" value="${value.minutes ? value.minutes % 60 : ''}"></label></div>
      <small>Tiempo en el río, con paradas y porteos y sin la lanzadera.</small>
      <div class="ds-chips" role="group" aria-label="Embarcación">${Object.entries(CRAFT).map(([k, t]) => `<button type="button" data-craft="${k}" aria-pressed="${(value.craft || []).includes(k)}">${t}</button>`).join('')}</div></fieldset>
    <label class="ds-f"><span>Notas del descenso (opcional)</span><textarea rows="3" maxlength="1500" data-d="notes" placeholder="Cómo fue, qué ambiente había, qué recomendarías…">${esc(value.notes || '')}</textarea></label>
    <div class="ds-f"><span class="ds-t">Fotos (opcional)</span><div data-fotos></div></div>
    <details class="ds-url"${value.albums ? ' open' : ''}><summary>¿Tienes un álbum o un vídeo? Pega el enlace</summary><textarea rows="2" aria-label="Enlaces a álbumes o vídeos" maxlength="5000" data-d="albums" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="Un enlace por línea: Google Fotos, YouTube, Instagram…">${esc(value.albums || '')}</textarea></details>
  </div>`;
  const $ = (s) => root.querySelector(s), d = (k) => $(`[data-d="${k}"]`);
  const crewIn = $(`#ds-crew-${n}`), sug = $('[data-sug]'), hist = $('[data-hist]'), warn = $('[data-warn]');
  let feel = value.feel || '', portage = value.portage || '';
  const craft = new Set(value.craft || []);

  // ---------- Fecha
  const readDate = () => {
    if (st.mode === 'none') return '';
    if (st.mode === 'day') return d('day').value;
    const y = /^\d{4}$/.test(d('year').value) ? d('year').value : '';
    return st.mode === 'year' ? y : y && d('month').value ? `${y}-${d('month').value}` : '';
  };
  const showMode = () => root.querySelectorAll('[data-m]').forEach((el) => { el.hidden = !el.dataset.m.split(' ').includes(st.mode); });

  // ---------- Compañeros
  const has = (name) => st.crew.some((x) => key(x) === key(name));
  function drawCrew(list = []) {
    const me = list.find((p) => p.id === getMe());
    $('[data-crew]').innerHTML = st.crew.map((x, i) => {
      const known = list.find((p) => key(p.name) === key(x));
      return `<span class="ds-p"><span>${esc(x)}</span>${me && known === me ? ' <small>tú</small>' : list.length && !known ? ' <small>nuevo</small>' : ''}<button type="button" data-del="${i}" aria-label="Quitar">×</button></span>`;
    }).join('');
  }
  async function add(name) {
    const x = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (x && !has(x) && st.crew.length < 30) st.crew.push(x);
    crewIn.value = ''; sug.innerHTML = '';
    drawCrew(await loadPeople()); changed();
  }
  async function suggest() {
    const k = key(crewIn.value), list = await loadPeople();
    if (k !== key(crewIn.value)) return;
    sug.innerHTML = !k ? '' : list.filter((p) => !has(p.name) && ` ${key(p.name)}`.includes(` ${k}`)).slice(0, 6).map((p) => `<button type="button" data-pick="${esc(p.name)}">${esc(p.name)}</button>`).join('');
  }
  const flushName = () => { // lo escrito y no añadido también cuenta
    for (const x of crewIn.value.split(/[,;\n]/)) { const t = x.replace(/\s+/g, ' ').trim().slice(0, 60); if (t && !has(t)) st.crew.push(t); }
    if (crewIn.value.trim()) { crewIn.value = ''; sug.innerHTML = ''; loadPeople().then(drawCrew); }
  };
  loadPeople().then((list) => {
    const me = !value.companions && list.find((p) => p.id === getMe());
    if (me && !has(me.name)) st.crew.unshift(me.name);
    drawCrew(list);
  });
  drawCrew();

  // ---------- Caudal: histórico de los medidores del tramo
  const readFlow = () => {
    const raw = d('flow').value.trim().replace(/\s/g, '').replace(',', '.');
    if (!raw) return null;
    const v = Number(raw), u = d('unit').value;
    return { on: u === 'h' ? 'h' : 'q', v: u === 'cfs' ? v / CFS : v };
  };
  let asked = '', call = 0;
  async function lookup() {
    if (!sid) return;
    const day = readDate();
    if (day.length !== 10 || day < '1950-01-01' || day > today()) {
      asked = ''; st.readings = null; st.use = ''; call++;
      hist.hidden = false; hist.innerHTML = '<p>Con el día exacto buscamos el caudal en el histórico de los medidores del tramo.</p>';
      return drawWarn();
    }
    const t = d('time').value, k = `${day}|${t}`;
    if (k === asked) return;
    asked = k;
    const i = ++call;
    hist.hidden = false; hist.innerHTML = '<p>Buscando el caudal de ese día…</p>';
    const r = await fetch(`/api/flow/day?t=${encodeURIComponent(sid)}&d=${day}${t ? `&h=${t}` : ''}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (i !== call) return;
    st.readings = r?.readings || [];
    if (!st.readings.some((x) => x.key === st.use)) st.use = '';
    drawHist(r);
    onChange();
  }
  function drawHist(r) {
    const list = st.readings || [];
    if (!list.length) {
      hist.innerHTML = !r ? '<p>Ahora no hemos podido consultar el histórico. Si sabes el caudal, escríbelo.</p>' : r.stations ? '<p>No tenemos el histórico de ese día. Si sabes el caudal, escríbelo.</p>' : '<p>Este tramo no tiene un medidor con datos. Si sabes el caudal, escríbelo.</p>';
      return drawWarn();
    }
    hist.innerHTML = `<p><b>Esto marcaba el medidor ese día</b></p>${list.map((x) => {
      const on = x.q ? 'q' : 'h', o = x[on], used = st.use === x.key;
      return `<div class="ds-h"><div><b>${esc(flowText(on, o.v))}</b> <span>${o.at ? `lectura de las ${esc(new Date(o.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }))}` : 'media del día'}</span>
        ${o.min !== o.max ? `<small>${esc(`entre ${flowText(on, o.min)} y ${flowText(on, o.max)}`)}</small>` : ''}<small>${esc(x.name)}</small>${x.reference ? '<small>Medidor orientativo: no mide el tramo.</small>' : ''}</div>
        <button type="button" class="ds-btn" data-use="${esc(x.key)}" aria-pressed="${used}">${used ? '✓ Usado' : 'Usar este'}</button></div>`;
    }).join('')}`;
    drawWarn();
  }
  function drawWarn() {
    const f = readFlow();
    let t = '';
    if (f && !Number.isFinite(f.v)) t = 'Escribe solo el número.';
    else if (f && !st.use) {
      const r = (st.readings || []).find((x) => !x.reference && x[f.on]), o = r?.[f.on];
      if (o && (f.on === 'q' ? f.v < o.min * 0.7 || f.v > o.max * 1.3 : f.v < o.min - 0.2 || f.v > o.max + 0.2)) {
        t = o.min === o.max ? `No coincide con el histórico: ese día la media fue de ${flowText(f.on, o.v)}. Revisa el valor y la fecha.` : `No coincide con el histórico: ese día hubo entre ${flowText(f.on, o.min)} y ${flowText(f.on, o.max)}. Revisa el valor y la fecha.`;
      }
    }
    warn.hidden = !t; warn.textContent = t;
  }

  const changed = () => { drawWarn(); onChange(); };
  root.addEventListener('input', (e) => {
    if (e.target === crewIn) { suggest(); return; }
    if (e.target.dataset.d === 'flow' && st.use) { st.use = ''; drawHist({ stations: 1 }); }
    if (e.target.name === `ds-mode-${n}`) { st.mode = e.target.value; showMode(); }
    changed();
  });
  root.addEventListener('change', (e) => { if (['day', 'time'].includes(e.target.dataset.d) || e.target.name === `ds-mode-${n}`) lookup(); });
  crewIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(crewIn.value); } });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('addname' in b.dataset) { add(crewIn.value); crewIn.focus(); }
    else if (b.dataset.pick) add(b.dataset.pick);
    else if (b.dataset.del) { st.crew.splice(Number(b.dataset.del), 1); loadPeople().then(drawCrew); changed(); }
    else if (b.dataset.feel) { feel = feel === b.dataset.feel ? '' : b.dataset.feel; root.querySelectorAll('[data-feel]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.feel === feel))); changed(); }
    else if (b.dataset.portage) {
      portage = portage === b.dataset.portage ? '' : b.dataset.portage;
      root.querySelectorAll('[data-portage]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.portage === portage)));
      $('[data-times]').hidden = portage !== 'yes'; changed();
    } else if (b.dataset.craft) {
      const k = b.dataset.craft;
      if (craft.has(k)) craft.delete(k); else craft.add(k);
      b.setAttribute('aria-pressed', String(craft.has(k))); changed();
    }
    else if (b.dataset.use) {
      st.use = st.use === b.dataset.use ? '' : b.dataset.use;
      if (st.use) { // el valor elegido se ve en el campo
        const r = st.readings.find((x) => x.key === st.use), on = r.q ? 'q' : 'h', v = r[on].v;
        d('unit').value = on === 'h' ? 'h' : cfs() ? 'cfs' : 'q';
        d('flow').value = nf(on === 'q' && cfs() ? v * CFS : v);
      } else d('flow').value = '';
      drawHist({ stations: 1 });
      changed();
    }
  });
  showMode(); lookup();

  // ---------- Fotos: se eligen aquí y se suben después de enviar el descenso.
  const caja = $('[data-fotos]');
  let subida = null;
  if (!document.querySelector('link[data-fotos-css]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/fotos.css?v=6'; l.dataset.fotosCss = ''; document.head.append(l); }
  import('./fotos.js?v=11').then((m) => { subida = m.montarSubida(caja, { enForm: true }); }).catch(() => { caja.innerHTML = '<p>Ahora no se pueden subir fotos.</p>'; });

  return {
    /** Sube las fotos elegidas. ctx: a qué van · donde: el hueco de la pantalla de «¡Gracias!», donde se ve cómo va · firma: el nombre con el que salen, o '' si no quiere salir. */
    subirFotos(ctx, donde, firma) { if (!subida?.hay()) return; donde?.append(caja); subida.enviar(ctx, firma); },
    get() {
      flushName();
      const r = st.use && st.readings?.find((x) => x.key === st.use), date = readDate();
      return { date, unknown: st.mode === 'none', time: (st.mode === 'day' && d('time')?.value) || '', companions: [...st.crew], feel,
        flow: r ? { station: r.key, on: r.q ? 'q' : 'h' } : readFlow(), portage, portages: portage === 'yes' ? Number(d('portages').value) || null : null, hazards: d('hazards').value.trim(),
        minutes: (Number(d('hours').value) || 0) * 60 + (Number(d('mins').value) || 0) || null, craft: [...craft], notes: d('notes').value.trim(), albums: d('albums').value.trim() };
    },
    /** → null o { el, box, text } con lo primero que hay que arreglar. */
    check() {
      const v = readDate(), box = $('.ds-date'), el = st.mode === 'day' ? d('day') : st.mode === 'month' && !d('month').value ? d('month') : d('year');
      const blank = st.mode === 'day' ? !d('day').value && !d('day').validity.badInput : !d('year').value && !d('month').value;
      if (st.mode !== 'none' && !v && !(optional && blank)) return { el, box, text: st.mode === 'day' ? 'Pon la fecha o elige otra opción si no recuerdas el día.' : 'Completa la fecha.' };
      if (v && v < '1950') return { el, box, text: 'La fecha no es válida.' };
      if (v > today().slice(0, v.length)) return { el, box, text: 'La fecha no puede ser futura.' };
      const f = st.use ? null : readFlow();
      if (f && !Number.isFinite(f.v)) return { el: d('flow'), box: $('.ds-flow'), text: 'Escribe solo el número.' };
      return null;
    },
    setDate(v) {
      st.mode = modeOf(v, false);
      root.querySelector(`input[value="${st.mode}"]`).checked = true;
      if (v.length === 10) d('day').value = v; else { d('year').value = v.slice(0, 4); if (v.length === 7) d('month').value = v.slice(5); }
      showMode(); lookup();
    },
  };
}

/** Envía el descenso. → { ok, pending } (pending false: ya publicado, de una persona de confianza) o { error } */
export async function sendDescent(sid, v, cid, web = '') {
  const r = await enviar('/api/community/descent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...v, sid, cid, web }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  return r?.ok ? { ok: true, pending: j.pending !== false } : { error: j.error || 'No se ha podido enviar. Inténtalo más tarde.' };
}
