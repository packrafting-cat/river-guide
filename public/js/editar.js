// /editar/?t=<id>: mejorar una ficha publicada editándola en sitio. Se ve cómo queda, lo cambiado se
// marca en amarillo y se envía como propuesta de mejora; no cambia nada hasta que Packrafting.cat la valida.
import { mountFicha, sectionToFields, diffFields, otherRanges, LABELS } from '/js/ficha-editable.js?v=14';
import { contactHtml, mountContact, rememberContact, formErrors, contactErrors } from '/js/form-envio.js?v=1';
import { FLOW_KEYS, rangeError } from '/js/rango.js?v=1';
import { creditHtml, mountCredit, readCredit } from '/js/credits.js?v=2';
import { montarSubida } from '/js/fotos.js?v=9';
import { readGpx, computeStats, thin } from '/js/gpx-stats.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const root = $('#editar');
const MINE = 'rg-propuestas';
const remember = (p) => { try { const l = JSON.parse(localStorage.getItem(MINE)) || []; localStorage.setItem(MINE, JSON.stringify([p, ...l.filter((x) => x.id !== p.id)].slice(0, 50))); } catch { /* nada */ } };

let sube = null, sec = null, orig = {}, ficha = null, gpxText = null, stats = null;
const q = new URLSearchParams(location.search);
const sid = q.get('t') || '';

function say(t, err = false) { const m = $('#msg'); if (!m) return; m.hidden = !t; m.textContent = t || ''; m.classList.toggle('err', err); if (t) m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
const changes = () => { const f = ficha.get(); return diffFields(orig, f); };

async function start() {
  if (!/^[a-z0-9-]+$/.test(sid)) { root.innerHTML = '<p class="pp-msg err">Falta el tramo. Entra desde el botón «✏️ Editar la ficha» de cualquier tramo.</p>'; return; }
  sec = await fetch(`/data/sections/${sid}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!sec) { root.innerHTML = '<p class="pp-msg err">No encontramos este tramo.</p>'; return; }
  const tr = await fetch(`/data/tracks/${sid}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const track = tr?.coords ? tr.coords.map((c, i) => [c[0], c[1], tr.ele?.[i] ?? null]) : [];
  orig = sectionToFields(sec);
  document.title = `Mejorar ${sec.river} · ${sec.section} · The River Guide`;
  root.innerHTML = `
    <p class="pp-msg">Estás editando <b>${esc(sec.river)} · ${esc(sec.section)}</b>. Pulsa sobre cualquier apartado para corregirlo o completarlo: lo que cambies se marca en amarillo. No se publica nada hasta que lo revisemos. <a href="${esc(sec.page || `/?t=${sid}`)}">Volver a la ficha</a></p>
    <p class="pp-msg"><span>Aquí se cambia la ficha del tramo. ¿Solo quieres apuntar un día que lo bajaste?</span> <a href="/proponer/?descenso=${esc(sid)}">Añadir un descenso</a></p>
    <p class="pp-msg" id="msg" hidden></p>
    <div id="ficha"></div>
    <section class="pp-step" style="margin-top:16px">
      <h2>¿Tienes un GPX mejor de este tramo?</h2>
      <p>Opcional: si el trazado o el embarque no están bien, súbelo y lo revisamos.</p>
      <label class="pp-drop" id="drop"><b>⬆️ Arrastra aquí el GPX</b>o pulsa para elegirlo<input type="file" id="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden></label>
      <p id="gpxinfo"></p>
    </section>
    <section class="pp-step">
      <h2>¿Tienes fotos de este tramo?</h2>
      <p>Opcional. Si las tienes en un álbum, pega su enlace arriba, en «Enlaces».</p>
      <div id="fotos"></div>
    </section>
    <section class="pp-step">
      <h2>Tus datos</h2>
      ${contactHtml('Tu nombre o alias')}
      ${creditHtml()}
      <label class="pp-check"><input type="checkbox" id="consent"> <span>Acepto que Packrafting.cat revise mis cambios y los use en The River Guide. Mi email no se publica.</span></label>
    </section>
    <div class="pp-bar"><span class="grow" id="meter">Sin cambios todavía.</span><button type="button" class="pp-btn" id="send">Enviar la mejora</button></div>`;
  ficha = mountFicha($('#ficha'), {
    fields: orig, track, onChange: meter, ranges: otherRanges(sec),
    storyTitle: '📝 Comentario para el equipo', storyPh: 'Explica qué has cambiado y por qué (cuándo lo bajaste, con qué caudal…). No se publica.',
    changed: (k, f) => k in diffFields({ [k]: orig[k] }, { [k]: f[k] }, [k]),
  });
  sube = montarSubida($('#fotos'), { enForm: true, alCambiar: () => { if (sube) meter(); } });
  const drop = $('#drop'), input = $('#file');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) loadGpx(e.dataTransfer.files[0]); });
  input.addEventListener('change', () => input.files[0] && loadGpx(input.files[0]));
  mountContact(root);
  mountCredit(root);
  $('#send').addEventListener('click', send);
  if (location.hash === '#rango') $('#rango').scrollIntoView({ block: 'start' });
}

function meter() {
  if (!$('#meter')) return; // ya se ha enviado
  const c = changes();
  const fotos = !!sube?.hay(), n = Object.keys(c).length + (gpxText ? 1 : 0) + (fotos ? 1 : 0);
  $('#meter').textContent = n ? `${n} cambio${n > 1 ? 's' : ''}: ${[...Object.keys(c).map((k) => LABELS[k] || k), ...(gpxText ? ['GPX'] : []), ...(fotos ? ['fotos'] : [])].join(', ')}` : 'Sin cambios todavía.';
}

async function loadGpx(file) {
  try {
    const text = await file.text();
    const g = readGpx(text);
    stats = computeStats(g);
    gpxText = text;
    $('#gpxinfo').innerHTML = `✓ <b>${esc(file.name)}</b>: ${stats.km} km${stats.ele ? `, de ${stats.ele.start} m a ${stats.ele.end} m` : ''}. Lo revisaremos junto con tus cambios.`;
    ficha.set({ startLat: String(stats.start[0]), startLon: String(stats.start[1]), endLat: String(stats.end[0]), endLon: String(stats.end[1]) });
    meter();
  } catch (e) { $('#gpxinfo').textContent = e.message || 'No se ha podido leer el GPX.'; }
}

/** El rango va entero y con su fuente, pero solo si se ha tocado. */
function rangeErrors() {
  const f = ficha.get(), c = changes();
  if (!f.flowSource && !FLOW_KEYS.some((k) => k in c)) return [];
  const e = FLOW_KEYS.some((k) => f[k]) || FLOW_KEYS.some((k) => k in c) ? rangeError(f) : { key: 'flowMin', text: 'Completa el rango: mínimo, ideal desde, ideal hasta y máximo.' };
  if (!e) return [];
  const el = $(`#ficha [data-f="${e.key}"]`);
  return [{ id: 'range', el, box: el.closest('.pf-grid'), text: e.text }];
}
const errors = formErrors(() => [...rangeErrors(), ...contactErrors(root)]);
root.addEventListener('change', () => errors.update());
root.addEventListener('input', () => errors.update());

async function send() {
  const f = ficha.get();
  const c = changes();
  const cambia = Object.keys(c).length || gpxText;
  if (!cambia && !sube.hay()) { say('No has cambiado nada todavía: pulsa sobre un apartado para editarlo.', true); return; }
  say('');
  if (!errors.run()) return;
  for (const k of Object.keys(c)) if (!c[k]) c[k] = '(vacío)'; // borrado a propósito
  if (f.story) c.story = f.story;
  if (f.flowSource && FLOW_KEYS.some((k) => k in c)) c.flowSource = f.flowSource;
  const before = Object.fromEntries(Object.keys(c).filter((k) => k !== 'story' && k !== 'flowSource').map((k) => [k, orig[k] ?? '']));
  const b = $('#send'), firma = readCredit(root) || '', vuelve = `<p><a class="pp-btn" href="${esc(sec.page || `/?t=${sid}`)}">Volver a la ficha</a> <a class="pp-btn alt" href="/mi/">Ver mis aportaciones</a></p>`; b.disabled = true;
  // Las fotos se suben al terminar: no dependen de que se acepten los cambios.
  const subir = () => { if (!sube.hay()) return; root.querySelector('[data-subida]').append(caja); sube.enviar(`tramo:${sid}`, firma); };
  const caja = $('#fotos');
  if (!cambia) { root.innerHTML = `<section class="pp-step pp-done"><h2>¡Gracias! 🛶</h2><p><b>${esc(sec.river)} · ${esc(sec.section)}</b></p><div data-subida></div>${vuelve}</section>`; subir(); root.scrollIntoView({ block: 'start' }); return; }
  try {
    const r = await fetch('/api/propuestas', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'edit', sid, fields: c, orig: before, gpx: gpxText || undefined, stats: stats || undefined, credit: firma, contact: { name: $('#cname').value.trim(), email: $('#cmail').value.trim() } }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { say(d.error || 'No se ha podido enviar. Inténtalo más tarde.', true); b.disabled = false; return; }
    rememberContact({ name: $('#cname').value.trim(), email: $('#cmail').value.trim() }, $('#cremember').checked);
    remember({ id: d.id, key: d.key, name: `Mejora: ${sec.river} · ${sec.section}`, date: new Date().toISOString(), kind: 'edit', sid });
    root.innerHTML = `<section class="pp-step pp-done"><h2>¡Gracias! 🛶</h2><p>Hemos recibido tu mejora de <b>${esc(sec.river)} · ${esc(sec.section)}</b> (${Object.keys(c).filter((k) => k !== 'story' && k !== 'flowSource').length + (gpxText ? 1 : 0)} cambios). La revisaremos y, si todo cuadra, la verás en la ficha.</p>
      <div data-subida></div>${vuelve}</section>`;
    subir();
  } catch { say('No se ha podido enviar. Inténtalo más tarde.', true); b.disabled = false; }
}

start();
