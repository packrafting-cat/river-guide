// /proponer/: aportar una ruta nueva. Cuatro entradas que acaban en la misma ficha editable: con el GPX
// (se calcula casi todo), paso a paso, contándolo por texto o audio (lo ordena la IA) o ficha en blanco.
// La ficha se guarda en el navegador mientras se escribe y se envía para que Packrafting.cat la valide.
import { enviar } from './humano.js?v=1';
import { editarWait } from '/js/silueta.js?v=1';
import { readGpx, computeStats, thin, wikilocLink, guessRiver, placeNames } from '/js/gpx-stats.js?v=2';
import { mountFicha, fieldsFromStats, diffFields, FIELD_HEADERS, LABELS } from '/js/ficha-editable.js?v=16';
import { runWizard, tellScreen, existingHtml, newHtml, rmButtons, missingSteps, pointsOf, today, flowError } from '/js/ruta-asistente.js?v=12';
import { loadIndex, findSections, countriesOf, riverKey } from '/js/tramo-existente.js?v=5';
import { mountSources, keepSource, setSource } from '/js/puntos-fuentes.js?v=4';
import { mountDescentForm } from '/js/descenso-form.js?v=3';
import { descentScreen } from '/js/descenso-asistente.js?v=6';
import { contactHtml, mountContact, readMail, rememberContact, formErrors, contactErrors } from '/js/form-envio.js?v=2';

import { originOf } from '/js/origen-campos.js?v=2';
import { enable, pushState, pushSupport, invalidatePushState } from '/js/push.js?v=3';
import { autoEndpoint, keepOff } from '/js/community-notices.js?v=3';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const root = $('#proponer');
const MINE = 'rg-propuestas';
const mine = () => { try { return JSON.parse(localStorage.getItem(MINE)) || []; } catch { return []; } };
/** Dirección de una propuesta; sin clave se abre con la cuenta de quien la envió. */
const linkOf = (p) => `/proponer/?id=${encodeURIComponent(p.id)}${p.key ? `&key=${encodeURIComponent(p.key)}` : ''}`;
const apiOf = (p, more = '') => `/api/propuestas/${encodeURIComponent(p.id)}${more}${p.key ? `?key=${encodeURIComponent(p.key)}` : ''}`;
const remember = (p) => { try { localStorage.setItem(MINE, JSON.stringify([p, ...mine().filter((x) => x.id !== p.id)].slice(0, 50))); } catch { /* nada */ } };

const fresh = () => ({ gpxText: null, gpxNew: false, stats: null, track: [], ficha: null, usedAi: false, aiSafety: [], auto: {}, contact: {}, id: null, key: null, status: 'pending' });
let state = fresh();
/** Apunta lo que se rellena solo y de dónde sale: al revisar la ruta se distingue de lo que ha escrito el autor. */
const filled = (values, s) => { for (const [k, v] of Object.entries(values)) if (v) state.auto[k] = { v, s }; };
/** Lo que se envía. Lo cambiado después por el autor cuenta como suyo; el agua sale puesta en «Río» sin que nadie lo elija. */
function origins(f) {
  const ext = Object.fromEntries(Object.entries(f._ext?.put || {}).map(([k, v]) => [k, { v, s: 'guia' }]));
  return originOf(f, { water: { v: 'river', s: 'defecto' }, ...(state.stats?.loop ? { loop: { v: 's', s: 'gpx' } } : {}), ...ext, ...state.auto });
}

// ---------- Borrador en este navegador (solo rutas nuevas sin enviar) ----------
const DRAFT = 'rg-propuesta-borrador';
const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } };
const dropDraft = () => { clearTimeout(draftTimer); try { localStorage.removeItem(DRAFT); } catch { /* nada */ } };
let draftTimer = 0;
function saveDraft(fields, now = false) {
  if (state.id) return;
  clearTimeout(draftTimer);
  const put = () => {
    const d = { fields, contact: state.contact, usedAi: state.usedAi, aiSafety: state.aiSafety, auto: state.auto, gpx: state.gpxText, date: new Date().toISOString() };
    // Un GPX muy grande puede no caber: se guarda al menos lo escrito.
    for (const x of [d, { ...d, gpx: null }]) { try { localStorage.setItem(DRAFT, JSON.stringify(x)); return; } catch { /* sin sitio */ } }
  };
  if (now) put(); else draftTimer = setTimeout(put, 400);
}
/** Cuenta de uso por opción, sin cookies ni identificador, para saber si las opciones funcionan. */
const track = (e) => { try { navigator.sendBeacon?.('/api/propuestas/uso', JSON.stringify({ e })); } catch { /* nada */ } };

const STATUS = { pending: 'Pendiente de revisión', approved: 'Validada', rejected: 'Descartada', imported: 'Incorporada a la hoja' };
const badge = status => `<span class="pp-status pp-${STATUS[status] ? status : 'unknown'}">${STATUS[status] || 'Consultando estado…'}</span>`;
const statusUrl = p => apiOf(p, '/avisos');
async function proposalStatus(p, endpoint, on) {
  const r = await fetch(statusUrl(p), { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint, ...(typeof on === 'boolean' ? { on } : {}) }), cache: 'no-store' });
  if (!r.ok) throw new Error('status');
  return r.json();
}
function proposalRow(p, extra = '') {
  return `<div class="pp-proposal"><div class="pp-proposal-info">${extra}<span data-status>${badge()}</span><small data-updated></small></div>
    <div class="pp-notify"><button type="button" class="pp-btn alt" data-notify hidden>Activar avisos</button><small data-feedback role="status"></small></div></div>`;
}
/** recien: se acaba de enviar. Los avisos van encendidos de serie (community-notices.js). */
async function mountProposal(row, p, recien = false) {
  if (!row) return;
  const btn = row.querySelector('[data-notify]'), feedback = row.querySelector('[data-feedback]');
  let subscribed = false;
  function show(d) {
    row.querySelector('[data-status]').innerHTML = badge(d.status);
    row.querySelector('[data-updated]').textContent = d.updated ? 'Actualizada: ' + new Date(d.updated).toLocaleDateString('es-ES') : '';
    subscribed = d.subscribed;
    btn.textContent = subscribed ? 'Desactivar avisos' : '🔔 Avisarme de cambios';
    btn.hidden = pushSupport() !== 'ok';
    if (pushSupport() === 'ios') feedback.textContent = 'Para recibir avisos en iPhone/iPad, añade la web a la pantalla de inicio.';
    else if (pushSupport() === 'no') feedback.textContent = 'Este navegador no admite notificaciones.';
  }
  const mine = recien ? autoEndpoint(true).catch(() => '') : null; // antes de esperar a nada: el permiso solo se puede pedir recién pulsado
  try {
    show(await proposalStatus(p));
    const auto = await mine;
    if (auto) { show(await proposalStatus(p, auto, true)); invalidatePushState(); feedback.textContent = 'Avisos activados en este dispositivo.'; }
    const st = await Promise.race([pushState().catch(() => ({})), new Promise(resolve => setTimeout(() => resolve({}), 2000))]);
    if (!auto && st.endpoint) show(await proposalStatus(p, st.endpoint));
  } catch {
    row.querySelector('[data-status]').innerHTML = '<span class="pp-status pp-unknown">Estado no disponible</span>';
    return;
  }
  btn.onclick = async () => {
    btn.disabled = true;
    feedback.textContent = '';
    try {
      const endpoint = subscribed ? (await pushState()).endpoint : (await enable(false)).endpoint;
      if (!endpoint) throw new Error('server');
      show(await proposalStatus(p, endpoint, !subscribed));
      keepOff(!subscribed);
      invalidatePushState();
      feedback.textContent = subscribed ? 'Avisos activados en este dispositivo.' : 'Avisos desactivados.';
    } catch (e) {
      feedback.textContent = e.message === 'denied' || e.message === 'dismissed' ? 'No se ha concedido permiso para los avisos.' : 'No se han podido cambiar los avisos. Inténtalo de nuevo.';
    } finally { btn.disabled = false; }
  };
}
const OPTIONS = [
  ['gpx', '📍', 'Tengo el GPX', 'Lo más rápido: calculamos casi toda la ficha.'],
  ['guiado', '🧭', 'Guíame paso a paso', 'Seis preguntas cortas. Puedes saltarte casi todas.'],
  ['texto', '💬', 'Cuéntalo con tus palabras', 'Escribe o graba un audio y la IA prepara la ficha.'],
  ['blanco', '📝', 'Ficha en blanco', 'Rellena la ficha tal como se verá en la guía.'],
];
function intro() {
  placesFor = ''; dupKey = ''; lookedAt = '';
  const draft = readDraft();
  const dname = draft && ([draft.fields?.river, draft.fields?.section].filter(Boolean).join(' · ') || (draft.fields?.story || '').slice(0, 60));
  state = fresh();
  root.innerHTML = `
  ${draft && dname ? `<section class="pp-step pp-draft"><div><b>Tienes una ruta a medias</b><span>${esc(dname)}</span></div><div><button type="button" class="pp-btn" id="dgo">Continuar</button> <button type="button" class="pp-btn alt" id="ddel">Borrar</button></div></section>` : ''}
  <section class="pp-step">
    <h2>¿Qué quieres aportar?</h2>
    <h3 class="pp-kind">Un descenso</h3><p>Un día en que bajaste un tramo que ya está en la guía.</p>
    <div class="pp-opts"><button type="button" class="main" data-opt="descenso"><span aria-hidden="true">🛶</span><span><b>Añadir un descenso</b><small>Elige el río y el tramo, y cuéntanos cuándo, con quién y con cuánta agua.</small></span></button></div>
    <h3 class="pp-kind">Un tramo nuevo</h3><p>Una parte de un río, de un embarque a un desembarque, que aún no está en la guía. No hace falta tener el GPX.</p>
    <div class="pp-opts">${OPTIONS.map(([k, i, t, d]) => `<button type="button" data-opt="${k}"><span aria-hidden="true">${i}</span><span><b>${t}</b><small>${d}</small></span></button>`).join('')}</div>
    <label class="pp-drop" id="drop" hidden><b>⬆️ Arrastra aquí el GPX</b>o pulsa para elegirlo (de Wikiloc, Strava, Garmin, tu móvil…)<input type="file" id="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" class="pp-file"></label>
    <p class="pp-msg" id="msg" role="status" hidden></p>
  </section>
  <section class="pp-step">
    <h2>Qué pasa después</h2>
    <ol class="pp-steps-list">
      <li>Revisas la ficha y la envías.</li>
      <li>Packrafting.cat la valida. Hasta entonces no la ve nadie.</li>
      <li>Te damos un enlace para seguir editándola o añadir el GPX más adelante.</li>
    </ol>
  </section>
  <div id="pp-list"></div>`;
  showMine(mine());
  accountProposals().then((own) => {
    const list = $('#pp-list');
    if (own.length && list) showMine([...mine(), ...own]);
    else if (list && !withAccount()) { // sin sesión en este navegador: sus rutas no se ven y no se sabe por qué
      list.insertAdjacentHTML('beforeend', '<p class="pp-msg"><span>¿Ya nos enviaste alguna ruta? Entra con tu cuenta para verla y editarla.</span> <button type="button" class="btn-link" data-enter>Entrar</button> <a href="/mi/#cuenta">¿No puedes entrar?</a></p>');
      enter(() => intro());
    }
  });
  $('#dgo')?.addEventListener('click', () => resume(draft));
  $('#ddel')?.addEventListener('click', () => { dropDraft(); intro(); });
  root.querySelectorAll('[data-opt]').forEach((b) => b.addEventListener('click', () => choose(b.dataset.opt)));
  bindDrop($('#drop'), $('#file'), load);
}
function showMine(list) {
  if (!list.length) return;
  $('#pp-list').innerHTML = `<section class="pp-step"><h2>Tus propuestas</h2><p>Puedes cambiarlas cuando quieras, también después de aprobarlas. Revisaremos lo que cambies.</p><div id="pp-mine">${list.map((p) => proposalRow(p, `<a href="${esc(linkOf(p))}">${esc(p.name || `Propuesta ${p.id}`)}</a><small>Enviada: ${esc((p.date || '').slice(0, 10))}</small>`)).join('')}</div></section>`;
  document.querySelectorAll('#pp-mine .pp-proposal').forEach((row, i) => mountProposal(row, list[i]));
}
const withAccount = () => { try { return !!localStorage.getItem('rg-con-cuenta'); } catch { return false; } };
/** «Entrar» sin salir de la página (entrar.js) y, al terminar, sigue donde estaba. */
function enter(then) {
  const b = $('[data-enter]'), box = b.closest('.pp-msg');
  b.onclick = async () => {
    b.disabled = true;
    try {
      const { entrar } = await import('./entrar.js?v=3');
      if (!await entrar()) { b.disabled = false; return; }
      try { localStorage.setItem('rg-con-cuenta', '1'); } catch { /* sin almacenamiento */ }
      then();
    } catch (x) {
      b.disabled = false; box.classList.add('err');
      box.querySelector('span').textContent = x.message || 'Ahora mismo no se puede entrar. Prueba más tarde.';
    }
  };
}
/** Las de la cuenta que no están en este navegador: enviadas desde otro, o asignadas por el equipo. */
async function accountProposals() {
  if (!withAccount()) return [];
  const d = await fetch('/api/propuestas/mias', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const known = new Set(mine().map((p) => p.id));
  return (d?.proposals || []).filter((p) => !known.has(p.id)).map((p) => {
    const name = [p.river, p.section].filter(Boolean).join(' · ') || p.sid || '';
    return { id: p.id, name: p.kind === 'edit' ? `Mejora: ${name}` : name, date: p.created };
  });
}
function bindDrop(drop, input, fn) {
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) fn(e.dataTransfer.files[0]); });
  input.addEventListener('change', () => { const f = input.files[0]; input.value = ''; if (f) fn(f); });
}

function choose(opt) {
  track(opt);
  if (opt === 'descenso') { descent(); return; }
  if (opt === 'gpx') { $('#drop').hidden = false; $('#drop').scrollIntoView({ block: 'nearest' }); $('#file').click(); return; }
  if (opt === 'blanco') { editor({}); top(); return; }
  if (opt === 'guiado') { wizard({}); return; }
  tell('');
}
const descent = (sid = '', day = '') => descentScreen(root, { sid, day, onExit: () => { intro(); top(); }, onNew: (river) => wizard(river ? { river } : {}) });
const top = () => root.scrollIntoView({ block: 'start' });

function wizard(f, opts = {}) {
  runWizard(root, f, { ...opts,
    onSave: (x) => saveDraft(x),
    onStep: (k, x) => { if (k === 'points') addPlaces(x); },
    onDone: (x) => {
      // La dificultad de otra guía es un dato de seguridad: se confirma como la de la IA.
      if (x._ext?.put.difficulty && x._ext.put.difficulty === x.difficulty) state.aiSafety = [...new Set([...state.aiSafety, 'difficulty'])];
      sectionName(x); editor(x); saveDraft(x, true); top(); },
    onExit: opts.onExit || intro });
}
function tell(text) {
  let f = { story: text };
  tellScreen(root, { text, onExit: intro, onSave: (t) => { f = { story: t }; saveDraft(f); },
    onReady: async (t) => {
      f = { story: t };
      const d = await askAi(f);
      applyAi(f, d.fields || {});
      saveDraft(f, true);
      const steps = missingSteps(f);
      const intro1 = d.error ? `${esc(d.error)} Puedes seguir a mano: tu texto está guardado.` : 'Ya tenemos la base. Nos falta esto:';
      if (steps.length) wizard(f, { steps, intro: intro1, onExit: () => tell(t) });
      else { sectionName(f); editor(f); top(); }
    } });
}
function resume(d) {
  state = { ...fresh(), usedAi: !!d.usedAi, aiSafety: d.aiSafety || [], auto: d.auto || {}, contact: d.contact || {} };
  if (d.gpx) { try { const g = readGpx(d.gpx); Object.assign(state, { gpxText: d.gpx, stats: computeStats(g), track: thin(g.pts) }); } catch { /* sin GPX */ } }
  const f = d.fields || {};
  editor(f); addPlaces(f); top();
}

/** Nombres de lugar (OpenStreetMap) para lo que esté vacío, a partir de los dos puntos. */
let placesFor = '';
function addPlaces(f) {
  const { start, end } = pointsOf(f);
  const id = JSON.stringify([start, end]);
  if (!start || !end || placesFor === id) return;
  placesFor = id;
  placeNames({ start, end }, state.track.length ? state.track : [start]).then((pl) => {
    if (placesFor !== id) return;
    const cur = state.ficha ? state.ficha.get() : f;
    const add = Object.fromEntries(Object.entries(pl).filter(([k, v]) => v && !cur[k]));
    if (!cur.section && (cur.putIn || add.putIn) && (cur.takeOut || add.takeOut)) add.section = `${cur.putIn || add.putIn} – ${cur.takeOut || add.takeOut}`;
    if (!Object.keys(add).length) return;
    filled(add, 'mapa');
    Object.assign(f, add);
    if (state.ficha) state.ficha.set(add);
  });
}
function sectionName(f) {
  if (f.section || !f.putIn || !f.takeOut) return;
  f.section = `${f.putIn} – ${f.takeOut}`;
  if (state.auto.putIn?.s === 'mapa' && state.auto.takeOut?.s === 'mapa') filled({ section: f.section }, 'mapa');
}

function say(t, err = false) {
  const m = $('#msg') || $('#msg2');
  if (!m) return;
  m.hidden = !t; m.textContent = t || ''; m.classList.toggle('err', err);
  if (t && m.id === 'msg2') m.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

async function load(file) {
  say('Leyendo el GPX…');
  try {
    const text = await file.text();
    const g = readGpx(text);
    const stats = computeStats(g);
    state = { ...fresh(), gpxText: text, stats, track: thin(g.pts), contact: state.contact };
    const fields = fieldsFromStats(stats, {
      river: guessRiver(g.name), story: [g.name, g.desc].filter(Boolean).join('\n\n'),
      wikilocUrl: wikilocLink(g) || '',
    });
    filled(fields, 'gpx');
    editor(fields);
    saveDraft(fields, true);
    addPlaces(fields);
  } catch (e) { say(e.message || 'No se ha podido leer el archivo.', true); }
}

/** Añadir (o cambiar) el GPX de una ficha ya empezada: manda en distancia y puntos; lo escrito se conserva. */
async function addGpx(file) {
  try {
    const text = await file.text();
    const g = readGpx(text), stats = computeStats(g);
    const cur = state.ficha.get(), calc = fieldsFromStats(stats, { wikilocUrl: wikilocLink(g) || '' });
    if (state.told && state.told === cur.duration && stats.movingHours) delete cur.duration; // era a falta de horas en el otro GPX
    const f = { ...calc, ...cur, ...Object.fromEntries(['km', 'startLat', 'startLon', 'endLat', 'endLon'].map((k) => [k, calc[k]])) };
    delete f.loop; // lo dice el GPX nuevo
    filled(Object.fromEntries(Object.entries(calc).filter(([k, v]) => f[k] === v && cur[k] !== v)), 'gpx');
    Object.assign(state, { gpxText: text, gpxNew: true, stats, track: thin(g.pts) });
    editor(f); saveDraft(f, true); addPlaces(f);
    say('GPX añadido. Hemos actualizado la distancia y los puntos.');
  } catch (e) { say(e.message || 'No se ha podido leer el archivo.', true); }
}

function editor(fields) {
  srcKey = ''; picked = null; lockedTo = '';
  const editing = !!state.id, open = !editing || state.status !== 'rejected';
  root.innerHTML = `
    <p class="pp-msg" id="msg2" hidden></p>
    ${editing ? `<section class="pp-step" id="pp-existing"><h2>Estado de tu propuesta</h2>${proposalRow({ id: state.id, key: state.key })}<p><a href="/proponer/">← Tus propuestas</a></p></section>` : ''}
    ${open ? '' : '<p class="pp-msg">Esta propuesta se descartó y ya no se puede cambiar. Escríbenos si crees que es un error.</p>'}
    ${editing && ['approved', 'imported'].includes(state.status) ? '<p class="pp-msg">Tu ruta ya está aprobada y puedes seguir cambiándola. Revisaremos los cambios antes de publicarlos.</p>' : ''}
    ${open ? `<p class="pp-msg">Pulsa sobre cualquier apartado para escribir o corregir. Lo que está en gris y cursiva está vacío.</p>
    <div class="pp-tools">${editing ? '' : '<button type="button" class="pp-btn alt" id="back">← Empezar de otra forma</button>'}<label class="pp-btn alt">📍 ${state.track.length ? 'Cambiar el GPX' : 'Añadir el GPX (opcional)'}<input type="file" id="gpx2" accept=".gpx,application/gpx+xml,application/xml,text/xml" class="pp-file"></label></div>` : ''}
    <div id="clock"></div>
    <div id="notime"></div>
    <div id="dup" aria-live="polite"></div>
    <div id="srcs"></div>
    <div id="ficha"></div>
    <section class="pp-step" style="margin-top:16px" id="mydescent">
      <h2>🛶 Tu descenso (opcional)</h2>
      <p>La ficha de arriba describe el tramo y sirve para todos. Aquí va el día que lo bajaste tú.</p>
      <div data-ds></div>
    </section>
    <section class="pp-step">
      <h2>Tus datos</h2>
      ${contactHtml('Tu nombre o alias (saldrá como autor de la ruta)', state.contact, editing, true)}
      ${editing ? '' : `<label class="pp-check"><input type="checkbox" id="consent"> <span>Acepto que Packrafting.cat revise, edite y publique esta ruta en The River Guide. Mi email no se publica.</span></label>`}
    </section>
    <div id="aicheck"></div>
    <div class="pp-bar">
      <span class="grow" id="meter"></span>
      <button type="button" class="pp-btn ai" id="ai">✨ Ayúdame con la IA</button>
      <button type="button" class="pp-btn" id="send" ${open ? '' : 'disabled'}>${editing ? 'Guardar cambios' : 'Enviar a revisión'}</button>
    </div>`;
  state.ficha = mountFicha($('#ficha'), { fields, stats: state.stats, track: state.track, pick: open, onChange: changed,
    storyPh: 'Cuéntanos la ruta con tus palabras y pulsa «✨ Ayúdame con la IA»: rellena lo que esté vacío. Esto no se publica tal cual.' });
  mountMine(fields, open);
  if (open) askTime();
  meter(); aiCheck(); lockCountry(); duplicates(); sources(); lookAtRiver();
  $('#dup').addEventListener('click', (e) => { const b = e.target.closest('[data-river]'); if (b) state.ficha.set({ river: b.dataset.river, country: b.dataset.country }); });
  // Se cambia una copia y se pinta en la ficha, también lo que se queda vacío.
  rmButtons($('#dup'), () => ({ ...state.ficha.get() }), (f) => {
    const now = state.ficha.get();
    delete now._ext;
    state.ficha.set({ ...Object.fromEntries(['section', 'country', 'km', 'startLat', 'startLon', 'endLat', 'endLon', 'pointsFrom', 'sources'].filter((k) => (now[k] || '') !== (f[k] || '')).map((k) => [k, f[k] || ''])), ...(f._ext ? { _ext: f._ext } : {}) });
    dupKey = ''; duplicates();
  });
  if (open) $('#gpx2').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) addGpx(f); });
  $('#back')?.addEventListener('click', () => { saveDraft(state.ficha.get(), true); intro(); top(); });
  for (const [k, sel] of [['name', '#cname'], ['email', '#cmail']]) $(sel).addEventListener('input', (e) => { state.contact[k] = e.target.value; saveDraft(state.ficha.get()); });
  mountContact(root);
  if (editing) mountProposal($('#pp-existing .pp-proposal'), { id: state.id, key: state.key });
  $('#ai').addEventListener('click', ai);
  $('#send').addEventListener('click', send);
}

/** GPX sin horas (p. ej. el que da Suunto al exportar la ruta en vez de la actividad): se pregunta cuánto tardó y va a «Duración». */
function askTime() {
  const box = $('#notime');
  if (!box || !state.stats || state.stats.movingHours || state.ficha.get().duration) return;
  box.innerHTML = `<div class="pp-msg pp-time"><p><b>⏱️ Tu GPX no trae horas.</b> <span>¿Cuánto tardaste, más o menos?</span></p>
    <div><label><span>Horas</span><input type="number" inputmode="numeric" min="0" max="99" data-h></label><label><span>Minutos</span><input type="number" inputmode="numeric" min="0" max="59" data-m></label></div>
    <small>Suele pasar al exportar la ruta en vez de la actividad grabada. Si tienes la actividad, cambia el GPX y lo calculamos.</small></div>`;
  const val = (k) => Math.max(0, Number(box.querySelector(k).value) || 0);
  box.addEventListener('input', () => {
    const t = Math.min(99 * 60, Math.round(val('[data-h]') * 60 + val('[data-m]'))), h = Math.floor(t / 60), m = t % 60;
    state.told = [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
    state.ficha.set({ duration: state.told });
  });
}
/** El descenso de quien da de alta el tramo: la fecha va en «date» y el resto, junto, en «descent». */
let mineForm = null, mineDate = '';
function mountMine(f, open) {
  let v = {};
  try { v = JSON.parse(f.descent || '{}'); } catch { /* nada */ }
  if (!open) { $('#mydescent').remove(); mineForm = null; return; }
  mineDate = f.date || '';
  mineForm = mountDescentForm($('#mydescent [data-ds]'), { value: { ...v, date: mineDate }, optional: true, onChange: () => { if (mineForm) { readMine(); saveDraft(state.ficha.get()); errors.update(); } } });
}
function readMine() {
  if (!mineForm) return;
  const f = state.ficha.get(), { date, unknown, time, ...rest } = mineForm.get();
  mineDate = date;
  if (date) f.date = date; else if (state.id) f.date = ''; else delete f.date;
  // «Tú» sale marcado solo: sin nada más escrito, no hay descenso que guardar.
  const any = date || unknown || rest.feel || rest.flow || rest.notes || rest.albums || rest.portage || rest.hazards || rest.minutes || rest.craft.length || rest.companions.length > 1;
  if (any) f.descent = JSON.stringify(rest); else if (state.id) f.descent = ''; else delete f.descent;
}

let pointsKey = '', dupTimer = 0;
function changed(f) {
  if (!state.ficha) return; // la ficha aún se está montando
  if (mineForm && f.date && f.date !== mineDate) { mineDate = f.date; mineForm.setDate(f.date); } // la ha puesto la IA
  meter(); aiCheck(); saveDraft(f); errors.update();
  clearTimeout(dupTimer); dupTimer = setTimeout(() => { lockCountry(); duplicates(); sources(); lookAtRiver(); }, 600);
  if (picked && f.startLat && f.endLat) keepSource(f, picked);
  const p = JSON.stringify(pointsOf(f));
  if (p !== pointsKey) { pointsKey = p; addPlaces(f); }
}
let dupKey = '';
async function duplicates() {
  const box = $('#dup');
  if (!box || state.id) return;
  const f = state.ficha.get(), k = JSON.stringify([f.river, f.country, f.sources, pointsOf(f)]);
  if (k === dupKey && box.innerHTML) return;
  dupKey = k;
  const h = await newHtml(f) + await existingHtml(f);
  if (dupKey === k && box.isConnected) box.innerHTML = h;
}
/** Río que ya está en la guía: el país es el suyo, salvo que se diga que es otro río (con GPX manda el track). */
let lockedTo = '';
async function lockCountry() {
  const box = $('#clock');
  if (!box || state.id || state.track.length) return;
  const index = await loadIndex();
  if (!box.isConnected || !state.ficha) return;
  const f = state.ficha.get(), key = riverKey(f.river), list = countriesOf(index, f.river), el = $('#ficha [data-f="country"]');
  const on = list.length === 1 && f._other !== key && (!f.country || f.country === list[0] || lockedTo);
  el.setAttribute('contenteditable', on ? 'false' : 'plaintext-only');
  if (!on) {
    if (lockedTo && f.country === lockedTo) { lockedTo = ''; state.ficha.set({ country: '' }); }
    lockedTo = ''; box.innerHTML = ''; return;
  }
  lockedTo = list[0];
  if (f.country !== list[0]) { filled({ country: list[0] }, 'guia'); state.ficha.set({ country: list[0] }); }
  if (box.innerHTML) return;
  box.innerHTML = '<p class="pp-msg pp-lock"><span>🔒 Este río ya está en la guía y su país no se cambia.</span> <button type="button" class="pp-link">Es otro río, en otro país</button></p>';
  box.querySelector('button').onclick = async () => { state.ficha.get()._other = riverKey(state.ficha.get().river); await lockCountry(); $('#ficha [data-f="country"]').focus(); };
}
/** Sin GPX ni puntos: sugiere los de otras guías para ese río. */
let srcKey = '', picked = null;
function sources() {
  const box = $('#srcs');
  if (!box || state.id || state.track.length) return;
  const f = state.ficha.get();
  if (!srcKey && f.startLat && f.endLat) return;
  const k = JSON.stringify([f.river, f.country, f.section]);
  if (k === srcKey || (picked && f.startLat)) return;
  srcKey = k;
  mountSources(box, f, state.ficha, (x) => {
    const src = { sources: f.sources }; setSource(src, x.source, picked?.source);
    picked = x;
    const ends = { startLat: String(x.start[0]), startLon: String(x.start[1]), endLat: String(x.end[0]), endLon: String(x.end[1]) };
    filled(ends, 'guia');
    state.ficha.set({ sources: src.sources, ...ends, pointsFrom: x.from });
    $('#pf-pick').scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}
/** Sin puntos todavía: acerca el mapa a los tramos que ya hay de ese río. */
let lookedAt = '';
async function lookAtRiver() {
  const f = state.ficha?.get();
  if (!f?.river || f.startLat || lookedAt === f.river) return;
  lookedAt = f.river;
  const s = findSections(await loadIndex(), { river: f.river, country: f.country }).river.find((x) => x.p);
  if (s) state.ficha.lookAt(s.p);
}

/** Dificultad, peligros y caudal son datos de seguridad: si los ha puesto la IA, hay que confirmarlos. */
const SAFETY = ['difficulty', 'highlights', 'flowMin', 'flowGoodMin', 'flowGoodMax', 'flowMax'];
function aiCheck() {
  const box = $('#aicheck');
  if (!box) return;
  const f = state.ficha.get(), list = state.aiSafety.filter((k) => f[k]);
  const key = JSON.stringify(list.map((k) => [k, f[k]]));
  if (box.dataset.key === key) return;
  box.dataset.key = key; // si cambia un valor, hay que volver a confirmarlo
  box.innerHTML = list.length ? `<section class="pp-step pp-safety"><h2>⚠️ Comprueba estos datos</h2><p>Los ha rellenado la IA o vienen de otra guía, y son importantes para la seguridad.</p>
    <dl>${list.map((k) => `<dt>${esc(LABELS[k])}</dt><dd>${esc(f[k])}</dd>`).join('')}</dl>
    <label class="pp-check"><input type="checkbox" id="aiok"> <span>He comprobado que estos datos son correctos.</span></label></section>` : '';
}

function meter() {
  if (!state.ficha) return;
  const c = state.ficha.completeness();
  if (!$('#meter')) return;
  $('#meter').innerHTML = c.missing.length ? `Ficha al ${Math.round((c.ok / c.total) * 100)} %. Falta: ${c.missing.map((k) => LABELS[k]).join(', ')}` : '✓ Ficha completa';
}

async function askAi({ descent: _, ...f }) { // los compañeros y las notas del descenso no se envían a la IA
  try {
    const r = await enviar('/api/propuestas/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: f.story || '', stats: state.stats, fields: f }) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? d : { error: d.error || 'La IA no ha podido ayudar ahora mismo.' };
  } catch { return { error: 'La IA no ha podido ayudar ahora mismo.' }; }
}
/** La IA solo rellena lo que está vacío (lo que ya has escrito manda). Devuelve lo añadido. */
function applyAi(f, fields) {
  const add = Object.fromEntries(Object.entries(fields).filter(([k, v]) => v && !f[k] && k !== 'story' && !/(Lat|Lon)$/.test(k)));
  if (add.date && !(/^\d{4}-\d{2}-\d{2}$/.test(add.date) && add.date <= today())) delete add.date;
  Object.assign(f, add);
  filled(add, 'ia');
  if (Object.keys(add).length) state.usedAi = true;
  state.aiSafety = [...new Set([...state.aiSafety, ...SAFETY.filter((k) => add[k])])];
  return add;
}
async function ai() {
  const b = $('#ai');
  b.disabled = true; b.textContent = '✨ Pensando…';
  const d = await askAi(state.ficha.get());
  if (d.error) say(d.error, true);
  else {
    const add = applyAi({ ...state.ficha.get() }, d.fields || {});
    state.ficha.set(add);
    say(Object.keys(add).length ? `La IA ha rellenado ${Object.keys(add).length} apartados. Revísalos: puedes cambiar cualquier cosa.` : 'La IA no ha encontrado nada nuevo que añadir.');
  }
  b.disabled = false; b.textContent = '✨ Ayúdame con la IA';
}

/** Todo lo que impide enviar, con el campo donde se arregla. */
const errors = formErrors(() => {
  const f = state.ficha.get(), out = [], at = (k) => $(`#ficha [data-f="${k}"]`);
  if (!f.river) out.push({ id: 'river', el: at('river'), box: at('river').closest('h2'), text: 'Falta el nombre del río.' });
  const bad = mineForm?.check();
  if (bad) out.push({ id: 'descent', ...bad });
  const told = ['story', 'description', 'highlights', 'logistics'].reduce((n, k) => n + (f[k] || '').length, 0);
  if (!state.id && !state.gpxText && !(f.startLat && f.endLat) && told < 40) out.push({ id: 'points', el: $('#pf-pick button, #pf-pick input') || $('#pf-pick'), box: $('#pf-pick'), text: 'Marca en el mapa dónde se entra y dónde se sale, o cuéntanos la ruta en un par de frases.' });
  if (flowError(f)) out.push({ id: 'flow', el: at('flowMin'), box: at('flowMin').closest('.pf-grid') || at('flowMin').closest('label'), text: flowError(f) });
  out.push(...contactErrors(root));
  if ($('#aiok') && !$('#aiok').checked) out.push({ id: 'aiok', el: $('#aiok'), box: $('#aiok').closest('label'), text: 'Comprueba los datos señalados y marca la casilla.' });
  return out;
});
root.addEventListener('change', () => errors.update());
root.addEventListener('input', () => errors.update());

async function send() {
  readMine();
  const f = state.ficha.get();
  const contact = { name: $('#cname').value.trim(), email: $('#cmail').value.trim() };
  say('');
  if (!errors.run()) return;
  const b = $('#send'); b.disabled = true;
  try {
    let r;
    // Ya está en la hoja, pero aún no en la guía: va como mejora de su ficha.
    if (state.status === 'imported') {
      const keys = [...Object.keys(FIELD_HEADERS), 'water'], c = diffFields(state.sent, f, keys);
      if (!Object.keys(c).length && !state.gpxNew) { say('No has cambiado nada todavía: pulsa sobre un apartado para editarlo.', true); b.disabled = false; return; }
      const orig = Object.fromEntries(Object.keys(c).map((k) => [k, state.sent[k] ?? '']));
      for (const k of Object.keys(c)) if (!c[k]) c[k] = '(vacío)';
      r = await enviar('/api/propuestas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'edit', sid: state.sid, fields: c, orig, contact, ...(state.gpxNew ? { gpx: state.gpxText, stats: state.stats } : {}) }) });
    } else if (state.id) r = await fetch(apiOf(state), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fields: { ...Object.fromEntries(Object.keys(state.sent).map((k) => [k, ''])), ...f }, origin: origins(f), contact, ai: state.usedAi, ...(state.gpxNew ? { gpx: state.gpxText, stats: state.stats } : {}) }) });
    else r = await enviar('/api/propuestas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gpx: state.gpxText || undefined, fields: f, origin: origins(f), stats: state.stats || undefined, contact, mail: readMail(root), ai: state.usedAi }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { say(d.error || 'No se ha podido enviar. Inténtalo más tarde.', true); b.disabled = false; return; }
    rememberContact(contact, $('#cremember').checked, !!state.id);
    if (state.id) {
      const again = state.status === 'imported' || (state.status === 'approved' && d.status === 'pending');
      if (state.status === 'imported') remember({ id: d.id, key: d.key, name: `Mejora: ${[f.river, f.section].filter(Boolean).join(' · ')}`, date: new Date().toISOString(), kind: 'edit', sid: state.sid });
      else state.status = d.status || state.status;
      state.gpxNew = false; state.sent = sentFields(f); b.disabled = false;
      say(again ? '✓ Cambios enviados. Los revisaremos antes de publicarlos.' : '✓ Cambios guardados.');
      mountProposal($('#pp-existing .pp-proposal'), { id: state.id, key: state.key });
      mineForm?.subirFotos(`propuesta:${state.id}`); return;
    }
    dropDraft();
    const name = [f.river, f.section].filter(Boolean).join(' · ');
    remember({ id: d.id, key: d.key, name, date: new Date().toISOString() });
    const link = `${location.origin}/proponer/?id=${d.id}&key=${d.key}`;
    root.innerHTML = `<section class="pp-step pp-done"><h2>¡Gracias! 🛶</h2><p>Hemos recibido <b>${esc(name || 'tu ruta')}</b>. La revisaremos y, cuando esté validada, aparecerá en The River Guide.</p><div data-subida></div>
      <p>Guarda este enlace para ver o seguir editando tu propuesta cuando quieras:</p><code>${esc(link)}</code>
      <div id="pp-confirm">${proposalRow({ id: d.id, key: d.key })}</div>
      <p><button type="button" class="pp-btn" id="copy">Copiar el enlace</button> <a class="pp-btn alt" href="/proponer/">Aportar otra ruta</a></p></section>`;
    mineForm?.subirFotos(`propuesta:${d.id}`, $('[data-subida]'));
    mountProposal($('#pp-confirm .pp-proposal'), { id: d.id, key: d.key }, true);
    $('#copy').addEventListener('click', () => navigator.clipboard?.writeText(link).then(() => { $('#copy').textContent = '✓ Copiado'; }));
  } catch { say('No se ha podido enviar. Inténtalo más tarde.', true); b.disabled = false; }
}

const sentFields = (f) => Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith('_')));
/** La ficha publicada de una ruta ya incorporada. */
async function published(p) {
  if (p.sid) return fetch(`/data/sections/${encodeURIComponent(p.sid)}.json`).then((r) => (r.ok ? p.sid : null)).catch(() => null);
  const n = (v) => riverKey(v || ''), same = (await loadIndex()).filter((s) => s.ok && n(s.r) === n(p.fields.river) && n(s.s) === n(p.fields.section));
  return same.length === 1 ? same[0].id : null;
}

async function openExisting(id, key) {
  root.innerHTML = editarWait();
  const r = await fetch(apiOf({ id, key }), { cache: 'no-store' });
  if (r.status === 401 && !key) { root.innerHTML = '<p class="pp-msg"><span>Entra con tu cuenta para ver y editar esta ruta.</span> <button type="button" class="btn-link" data-enter>Entrar</button> <a href="/mi/#cuenta">¿No puedes entrar?</a></p>'; enter(() => openExisting(id, key)); return; }
  if (!r.ok) { root.innerHTML = '<p class="pp-msg err">No encontramos esta propuesta o el enlace no es correcto.</p>'; return; }
  const p = await r.json();
  if (key) remember({ id: p.id, key, name: mine().find(x => x.id === p.id)?.name || [p.fields.river, p.fields.section].filter(Boolean).join(' · ') || `Propuesta ${p.id}`, date: p.created, kind: p.kind, sid: p.sid });
  // Lo que ya está en la guía se edita en su ficha, con lo que hay publicado.
  const sid = p.kind === 'edit' ? p.sid : p.status === 'imported' ? await published(p) : null;
  if (sid) { location.replace(`/editar/?t=${encodeURIComponent(sid)}`); return; }
  const t = p.gpx ? await fetch(`/api/gpx/${p.gpx}.json`, key ? { headers: { 'x-proposal-key': key } } : {}).then((x) => (x.ok ? x.json() : { pts: [] })).catch(() => ({ pts: [] })) : { pts: [] };
  state = { ...fresh(), id, key, status: p.status, sid: p.sid, sent: p.fields, contact: { name: p.name || '' }, stats: p.stats, track: thin(t.pts || []) };
  for (const [k, s] of Object.entries(p.origin || {})) if (s !== 'autor') filled({ [k]: p.fields[k] }, s);
  editor(p.fields);
}

const q = new URLSearchParams(location.search);
if (q.get('id')) openExisting(Number(q.get('id')), q.get('key') || '');
else if (q.has('descenso')) { track('descenso'); descent(q.get('descenso'), /^\d{4}-\d{2}-\d{2}$/.test(q.get('dia') || '') ? q.get('dia') : ''); }
else { intro(); track('abrir'); }
