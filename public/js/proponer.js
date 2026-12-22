// /proponer/: aportar una ruta nueva a partir de un GPX. Se calcula todo lo posible, se completa la
// ficha editándola directamente (o con ayuda de la IA) y se envía para que Packrafting.cat la valide.
import { readGpx, computeStats, thin, wikilocLink, guessRiver, placeNames } from '/js/gpx-stats.js?v=1';
import { mountFicha, fieldsFromStats, LABELS } from '/js/ficha-editable.js?v=3';

import { enable, pushState, pushSupport, invalidatePushState } from '/js/push.js?v=4';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const root = $('#proponer');
const MINE = 'rg-propuestas';
const mine = () => { try { return JSON.parse(localStorage.getItem(MINE)) || []; } catch { return []; } };
const remember = (p) => { try { localStorage.setItem(MINE, JSON.stringify([p, ...mine().filter((x) => x.id !== p.id)].slice(0, 50))); } catch { /* nada */ } };

let state = { gpxText: null, stats: null, track: [], ficha: null, usedAi: false, id: null, key: null, status: 'pending' };

const STATUS = { pending: 'Pendiente de revisión', approved: 'Validada', rejected: 'Descartada', imported: 'Incorporada a la hoja' };
const badge = status => `<span class="pp-status pp-${STATUS[status] ? status : 'unknown'}">${STATUS[status] || 'Consultando estado…'}</span>`;
const statusUrl = p => `/api/propuestas/${encodeURIComponent(p.id)}/avisos?key=${encodeURIComponent(p.key)}`;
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
async function mountProposal(row, p) {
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
  try {
    show(await proposalStatus(p));
    const st = await Promise.race([pushState().catch(() => ({})), new Promise(resolve => setTimeout(() => resolve({}), 2000))]);
    if (st.endpoint) show(await proposalStatus(p, st.endpoint));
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
      invalidatePushState();
      feedback.textContent = subscribed ? 'Avisos activados en este dispositivo.' : 'Avisos desactivados.';
    } catch (e) {
      feedback.textContent = e.message === 'denied' || e.message === 'dismissed' ? 'No se ha concedido permiso para los avisos.' : 'No se han podido cambiar los avisos. Inténtalo de nuevo.';
    } finally { btn.disabled = false; }
  };
}
function intro() {
  const list = mine();
  root.innerHTML = `
  <section class="pp-step">
    <h2>1 · Sube el GPX de tu descenso</h2>
    <p>Con el GPX calculamos casi toda la ficha: distancia, embarque y desembarque, desnivel, pendiente, tiempos, etapas, país y región. Después solo tienes que revisar y completar lo que falte (o pedir ayuda a la IA).</p>
    <label class="pp-drop" id="drop"><b>⬆️ Arrastra aquí el GPX</b>o pulsa para elegirlo (de Wikiloc, Strava, Garmin, tu móvil…)<input type="file" id="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden></label>
    <p class="pp-msg" id="msg" hidden></p>
  </section>
  <section class="pp-step">
    <h2>Cómo funciona</h2>
    <ol class="pp-steps-list">
      <li><b>Subes el GPX</b> y ves al momento la ficha como quedaría en la guía.</li>
      <li><b>Completas lo que falte</b> pulsando sobre cada apartado (o escribe la ruta con tus palabras y pulsa «✨ Ayúdame con la IA»).</li>
      <li><b>La enviamos a revisión:</b> nadie la ve hasta que Packrafting.cat la valida. Te damos un enlace para seguir editándola mientras tanto.</li>
    </ol>
  </section>
  ${list.length ? `<section class="pp-step"><h2>Tus propuestas</h2><div id="pp-mine">${list.map(p => proposalRow(p, `<a href="/proponer/?id=${encodeURIComponent(p.id)}&key=${encodeURIComponent(p.key)}">${esc(p.name || `Propuesta ${p.id}`)}</a><small>Enviada: ${esc((p.date || '').slice(0, 10))}</small>`)).join('')}</div></section>` : ''}`;
  if (list.length) document.querySelectorAll('#pp-mine .pp-proposal').forEach((row, i) => mountProposal(row, list[i]));
  const drop = $('#drop'), input = $('#file');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
  input.addEventListener('change', () => input.files[0] && load(input.files[0]));
}

function say(t, err = false) {
  const m = $('#msg') || $('#msg2');
  if (!m) return;
  m.hidden = !t; m.textContent = t || ''; m.classList.toggle('err', err);
}

async function load(file) {
  say('Leyendo el GPX…');
  try {
    const text = await file.text();
    const g = readGpx(text);
    const stats = computeStats(g);
    state = { ...state, gpxText: text, stats, track: thin(g.pts) };
    const fields = fieldsFromStats(stats, {
      river: guessRiver(g.name), story: [g.name, g.desc].filter(Boolean).join('\n\n'),
      wikilocUrl: wikilocLink(g) || '',
    });
    editor(fields);
    // Nombres de lugar (OpenStreetMap): solo rellenan lo que esté vacío.
    placeNames(stats, state.track).then((pl) => {
      const cur = state.ficha.get();
      const add = Object.fromEntries(Object.entries(pl).filter(([k, v]) => v && !cur[k]));
      if (Object.keys(add).length) state.ficha.set(add);
    });
  } catch (e) { say(e.message || 'No se ha podido leer el archivo.', true); }
}

function editor(fields) {
  const editing = !!state.id;
  root.innerHTML = `
    <p class="pp-msg" id="msg2" hidden></p>
    ${editing ? `<section class="pp-step" id="pp-existing"><h2>Estado de tu propuesta</h2>${proposalRow({ id: state.id, key: state.key })}<p><a href="/proponer/">← Tus propuestas</a></p></section>` : ''}
    ${editing && state.status !== 'pending' ? '<p class="pp-msg">Esta propuesta ya se ha revisado. Ya no se puede cambiar; escríbenos si hay que corregir algo.</p>' : ''}
    <p class="pp-msg">Pulsa sobre cualquier apartado para escribir o corregir. Lo que está en gris y cursiva está vacío. ¿Prefieres contarlo con tus palabras? Escríbelo en «Texto original» (al final) y pulsa <b>✨ Ayúdame con la IA</b> (el texto lo procesa la IA de Cloudflare y solo rellena lo que esté vacío).</p>
    <div id="ficha"></div>
    <section class="pp-step" style="margin-top:16px">
      <h2>${editing ? 'Tus datos' : '2 · Tus datos'}</h2>
      <div class="pp-form">
        <label>Tu nombre o alias (saldrá como autor de la ruta)<input id="cname" maxlength="80" autocomplete="name"></label>
        <label>Email (opcional, solo para dudas; no se publica)<input id="cmail" type="email" maxlength="120" autocomplete="email"></label>
      </div>
      ${editing ? '' : `<label class="pp-check"><input type="checkbox" id="consent"> <span>Acepto que Packrafting.cat revise, edite y publique esta ruta (con el GPX) en The River Guide. Mi email no se publica.</span></label>`}
    </section>
    <div class="pp-bar">
      <span class="grow" id="meter"></span>
      <button type="button" class="pp-btn ai" id="ai">✨ Ayúdame con la IA</button>
      <button type="button" class="pp-btn" id="send" ${editing && state.status !== 'pending' ? 'disabled' : ''}>${editing ? 'Guardar cambios' : 'Enviar a revisión'}</button>
    </div>`;
  state.ficha = mountFicha($('#ficha'), { fields, stats: state.stats, track: state.track, onChange: meter });
  meter();
  if (editing) mountProposal($('#pp-existing .pp-proposal'), { id: state.id, key: state.key });
  $('#ai').addEventListener('click', ai);
  $('#send').addEventListener('click', send);
}

function meter() {
  if (!state.ficha) return;
  const c = state.ficha.completeness();
  $('#meter').innerHTML = c.missing.length ? `Ficha al ${Math.round((c.ok / c.total) * 100)} %. Falta: ${c.missing.map((k) => LABELS[k]).join(', ')}` : '✓ Ficha completa';
}

async function ai() {
  const b = $('#ai');
  const f = state.ficha.get();
  b.disabled = true; b.textContent = '✨ Pensando…';
  try {
    const r = await fetch('/api/propuestas/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: f.story || '', stats: state.stats, fields: f }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { say(d.error || 'La IA no ha podido ayudar ahora mismo.', true); return; }
    // La IA solo rellena lo que está vacío (lo que ya has escrito manda).
    const add = Object.fromEntries(Object.entries(d.fields || {}).filter(([k, v]) => v && !f[k] && k !== 'story'));
    state.ficha.set(add);
    state.usedAi = true;
    say(Object.keys(add).length ? `La IA ha rellenado ${Object.keys(add).length} apartados. Revísalos: puedes cambiar cualquier cosa.` : 'La IA no ha encontrado nada nuevo que añadir.');
  } catch { say('La IA no ha podido ayudar ahora mismo.', true); }
  finally { b.disabled = false; b.textContent = '✨ Ayúdame con la IA'; }
}

async function send() {
  const f = state.ficha.get();
  const contact = { name: $('#cname').value.trim(), email: $('#cmail').value.trim() };
  if (!state.id && !$('#consent').checked) { say('Marca la casilla de aceptación para poder enviarla.', true); $('#consent').focus(); return; }
  if (!f.river && !f.section) { say('Pon al menos el río o el nombre del tramo.', true); return; }
  const b = $('#send'); b.disabled = true;
  try {
    let r;
    if (state.id) r = await fetch(`/api/propuestas/${state.id}?key=${encodeURIComponent(state.key)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fields: f, contact, ai: state.usedAi }) });
    else r = await fetch('/api/propuestas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ gpx: state.gpxText, fields: f, stats: state.stats, contact, ai: state.usedAi }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { say(d.error || 'No se ha podido enviar. Inténtalo más tarde.', true); b.disabled = false; return; }
    if (state.id) { say('✓ Cambios guardados.'); b.disabled = false; return; }
    const name = [f.river, f.section].filter(Boolean).join(' · ');
    remember({ id: d.id, key: d.key, name, date: new Date().toISOString() });
    const link = `${location.origin}/proponer/?id=${d.id}&key=${d.key}`;
    root.innerHTML = `<section class="pp-step pp-done"><h2>¡Gracias! 🛶</h2><p>Hemos recibido <b>${esc(name || 'tu ruta')}</b>. La revisaremos y, cuando esté validada, aparecerá en The River Guide.</p>
      <p>Guarda este enlace para ver o seguir editando tu propuesta mientras está en revisión:</p><code>${esc(link)}</code>
      <div id="pp-confirm">${proposalRow({ id: d.id, key: d.key })}</div>
      <p><button type="button" class="pp-btn" id="copy">Copiar el enlace</button> <a class="pp-btn alt" href="/proponer/">Aportar otra ruta</a></p></section>`;
    mountProposal($('#pp-confirm .pp-proposal'), { id: d.id, key: d.key });
    $('#copy').addEventListener('click', () => navigator.clipboard?.writeText(link).then(() => { $('#copy').textContent = '✓ Copiado'; }));
  } catch { say('No se ha podido enviar. Inténtalo más tarde.', true); b.disabled = false; }
}

async function openExisting(id, key) {
  root.innerHTML = '<p class="loading">Cargando tu propuesta…</p>';
  const r = await fetch(`/api/propuestas/${id}?key=${encodeURIComponent(key)}`);
  if (!r.ok) { root.innerHTML = '<p class="pp-msg err">No encontramos esta propuesta o el enlace no es correcto.</p>'; return; }
  const p = await r.json();
  remember({ id: p.id, key, name: mine().find(x => x.id === p.id)?.name || [p.fields.river, p.fields.section].filter(Boolean).join(' · ') || `Propuesta ${p.id}`, date: p.created, kind: p.kind, sid: p.sid });
  const t = p.gpx ? await fetch(`/api/gpx/${p.gpx}.json`).then((x) => (x.ok ? x.json() : { pts: [] })).catch(() => ({ pts: [] })) : { pts: [] };
  state = { ...state, id, key, status: p.status, stats: p.stats, track: thin(t.pts || []) };
  editor(p.fields);
  if (p.name) $('#cname').value = p.name;
}

const q = new URLSearchParams(location.search);
if (q.get('id') && q.get('key')) openExisting(Number(q.get('id')), q.get('key'));
else intro();
