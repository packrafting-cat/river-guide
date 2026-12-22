// Asistente de /proponer/ para quien no tiene GPX: una pregunta por pantalla (todas se pueden saltar
// menos el río) y la pantalla «Cuéntalo con tus palabras» (texto o audio). Los dos acaban en la ficha editable.
import { mountPicker } from '/js/point-picker.js?v=1';
import { TRANSPORTS } from '/js/ficha-editable.js?v=6';
import { countryPicker, riverPicker, countryLabel, canonicalCountry } from '/js/paises.js?v=2';
import { loadIndex, findSections, riverKey, whatIsNew } from '/js/tramo-existente.js?v=2';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const pointsOf = (f) => ({
  start: f.startLat && f.startLon ? [+f.startLat, +f.startLon] : null,
  end: f.endLat && f.endLon ? [+f.endLat, +f.endLon] : null,
});
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

/** Aviso «río nuevo» o «país nuevo»: qué se creará si se valida la ficha (vacío si ya están en la guía). */
export async function newHtml(f) {
  const n = whatIsNew(await loadIndex(), f), out = [], river = esc(f.river), country = esc(countryLabel(f.country));
  if (n.river === 'new') out.push(`<b>🆕 Río nuevo en la guía</b><p>Si se valida la ficha, crearemos la página del río ${river}.</p>${n.similar.length ? `<p>¿O es uno de estos?</p><div class="pp-sim">${n.similar.map((s) => `<button type="button" class="pp-btn alt" data-river="${esc(s.r)}" data-country="${esc(s.c)}">${esc(s.r)}</button>`).join('')}</div>` : ''}`);
  if (n.river === 'abroad') out.push(`<b>🆕 Río nuevo en este país</b><p>Ya hay un río con ese nombre en la guía, en: ${n.where.map((c) => esc(countryLabel(c))).join(', ')}.</p><p>Si es el mismo, revisa el país. Si es otro, crearemos su página cuando se valide la ficha.</p>`);
  if (n.country === 'new') out.push(`<b>🆕 País nuevo en la guía</b><p>Será el primer tramo en ${country}. El país se añadirá si se valida la ficha.</p>`);
  return out.map((h) => `<div class="pp-new">${h}</div>`).join('');
}

/** Aviso «este río o tramo ya está en la guía» (vacío si no hay nada que avisar). */
export async function existingHtml(f) {
  const { start, end } = pointsOf(f);
  const r = findSections(await loadIndex(), { river: f.river, country: f.country, start, end });
  const near = [...r.same, ...r.near.filter((s) => !r.same.includes(s))];
  const list = near.length ? near : r.river;
  if (!list.length) return '';
  const li = (s) => `<li><b>${esc(s.r)} · ${esc(s.s)}</b> <small>${[s.k && `${String(s.k).replace('.', ',')} km`, s.g].filter(Boolean).map(esc).join(' · ')}</small><span><a href="/t/${encodeURIComponent(s.id)}/" target="_blank" rel="noopener">Ver la ficha</a> <a href="/editar/?t=${encodeURIComponent(s.id)}" target="_blank" rel="noopener">Completarla</a></span></li>`;
  const title = r.same.length ? 'Parece que este tramo ya está en la guía' : near.length ? 'Hay un tramo que empieza o acaba en el mismo sitio' : 'Este río ya está en la guía';
  return `<div class="pp-dup${near.length ? ' strong' : ''}"><b>${title}</b>
    <p>${near.length ? 'Si es el mismo, entra en su ficha: allí puedes añadir tu descenso o completarla. Si no lo es, sigue adelante.' : '¿Tu tramo es uno de estos? Si no lo es, sigue adelante.'}</p>
    <ul>${list.slice(0, 5).map(li).join('')}</ul>
    ${list.length > 5 ? `<details><summary>Ver todos los tramos</summary><ul>${list.slice(5).map(li).join('')}</ul></details>` : ''}</div>`;
}

const GRADE_HELP = [
  ['AT (aguas tranquilas)', 'Lago, embalse o mar'], ['I', 'Corriente suave, sin obstáculos'], ['I-II', ''],
  ['II', 'Olas y pasos fáciles y claros'], ['II-III', ''], ['III', 'Olas irregulares; hay que maniobrar'], ['III-IV', ''],
  ['IV', 'Rápidos potentes; conviene mirarlos desde la orilla'], ['IV-V', ''], ['V', 'Muy difícil y expuesto; solo expertos'],
];
const field = (label, k, f, attrs = '') => `<label>${label}<input data-k="${k}" value="${esc(f[k] || '')}" maxlength="300" ${attrs}></label>`;
const area = (label, k, f, ph) => `<label class="wide">${label}<textarea data-k="${k}" rows="6" maxlength="3500" placeholder="${esc(ph)}">${esc(f[k] || '')}</textarea></label>`;

export const STEPS = {
  river: { title: '¿Qué río has bajado?', has: (f) => !!f.river,
    html: (f) => `<div class="pp-form">${field('Río', 'river', f, 'class="pp-pais" required')}${field('País', 'country', { country: countryLabel(f.country) }, 'class="pp-pais"')}${field('Nombre del tramo (si lo sabes)', 'section', f)}</div><div id="pp-dup" aria-live="polite"></div>`,
    async mount(root, f, read) {
      const box = root.querySelector('#pp-dup'), input = root.querySelector('[data-k="river"]'), country = root.querySelector('[data-k="country"]');
      let n = 0, timer = 0, shown = '';
      const check = async () => {
        clearTimeout(timer); read();
        const i = ++n, x = { river: f.river, country: f.country };
        const k = JSON.stringify(x);
        if (k === shown) return;
        const h = await newHtml(x) + (whatIsNew(await loadIndex(), x).river === 'abroad' ? '' : await existingHtml(x));
        if (i === n && box.isConnected) { shown = k; box.innerHTML = h; }
      };
      const put = (r, c) => { input.value = r; if (c && !sameCountry(r, c)) country.value = countryLabel(c); };
      // Un río transfronterizo puede estar en el país elegido aunque en la guía conste primero otro.
      const sameCountry = (r, c) => { const cur = canonicalCountry(country.value); return !!cur && index.some((s) => s.r === r && s.c === c && (s.cs || [s.c]).some((x) => riverKey(x) === riverKey(cur))); };
      let index = [];
      loadIndex().then((d) => { index = d; });
      countryPicker(country);
      riverPicker(input, { onPick: (o) => put(o.r, o.c) });
      // Mientras se escribe, para que se vea antes de pulsar «Siguiente».
      for (const el of [input, country]) { el.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(check, 500); }); el.addEventListener('change', check); }
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-river]'); if (b) { put(b.dataset.river, b.dataset.country); check(); input.focus({ preventScroll: true }); input.blur(); } });
      if (f.river) check();
    } },
  points: { title: '¿Dónde se entra y dónde se sale?', help: 'Con estos dos puntos dibujamos el recorrido por el río.', has: (f) => !!(f.startLat && f.endLat),
    html: () => '<div id="pp-pick"></div><div id="pp-dup"></div>',
    async mount(root, f) {
      const box = root.querySelector('#pp-dup');
      let n = 0;
      const pk = mountPicker(root.querySelector('#pp-pick'), { ...pointsOf(f), onChange: async (p) => {
        for (const k of ['start', 'end']) if (p[k]) { f[`${k}Lat`] = String(p[k][0]); f[`${k}Lon`] = String(p[k][1]); }
        if (!p.start || !p.end) return;
        const i = ++n;
        const r = findSections(await loadIndex(), { river: f.river, country: f.country, ...p });
        const h = r.same.length || r.near.length ? await existingHtml(f) : '';
        if (i === n && box.isConnected) box.innerHTML = h;
      } });
      const near = findSections(await loadIndex(), { river: f.river, country: f.country }).river.find((s) => s.p);
      if (near && root.isConnected) pk.lookAt(near.p);
    } },
  difficulty: { title: '¿Qué dificultad tiene?', help: 'La del tramo en general, con el nivel de agua que encontraste.', has: (f) => !!f.difficulty,
    html: (f) => `<div class="pp-grades" role="radiogroup" aria-label="Dificultad">${GRADE_HELP.map(([g, h]) => `<label><input type="radio" name="grade" data-k="difficulty" value="${esc(g)}"${f.difficulty === g ? ' checked' : ''}><b>${esc(g)}</b>${h ? `<small>${h}</small>` : ''}</label>`).join('')}</div>` },
  hazards: { title: '¿Qué hay que saber antes de bajarlo?', help: 'Rápidos, presas, porteos, árboles, sifones… Es lo que más ayuda a los demás.', has: (f) => !!f.highlights,
    html: (f) => `<div class="pp-form">${area('Rápidos, peligros y porteos', 'highlights', f, 'Por ejemplo: presa a mitad del tramo, porteo por la derecha; paso estrecho justo antes del puente')}${field('Caudal mínimo (m³/s, si lo sabes)', 'flowMin', f, 'inputmode="decimal"')}${field('Caudal máximo (m³/s, si lo sabes)', 'flowMax', f, 'inputmode="decimal"')}</div>` },
  logistics: { title: '¿Cómo te organizaste?', has: (f) => !!(f.transport || f.duration || f.logistics),
    html: (f) => `<div class="pp-form"><label>Cómo volver al coche<select data-k="transport"><option value="">Elige…</option>${Object.entries(TRANSPORTS).map(([v, l]) => `<option value="${esc(v)}"${f.transport === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      ${field('Duración', 'duration', f, 'placeholder="3 h"')}${field('Distancia (km)', 'km', f, 'inputmode="decimal"')}<label>Fecha del descenso<input type="date" data-k="date" max="${today()}" value="${esc(f.date || '')}"></label>
      ${area('Aparcamiento, lanzadera, permisos…', 'logistics', f, 'Dónde dejar el coche, si hace falta permiso, transporte público…')}</div>` },
  story: { title: 'Cuéntanos cómo es', help: 'Dos o tres frases bastan. Si tienes ruta de Wikiloc, fotos o vídeo, pega el enlace.', has: (f) => !!f.description,
    html: (f) => `<div class="pp-form">${area('Descripción', 'description', f, 'El paisaje, el carácter del río, para quién es…')}${field('Wikiloc', 'wikilocUrl', f, 'type="url" placeholder="https://…"')}${field('Álbum de fotos', 'photosUrl', f, 'type="url" placeholder="https://…"')}${field('Vídeo', 'videoUrl', f, 'type="url" placeholder="https://…"')}</div>` },
};

/** Lo importante que falta (el río siempre; y como mucho tres más). */
export function missingSteps(f) {
  const rest = ['points', 'difficulty', 'hazards', 'logistics'].filter((k) => !STEPS[k].has(f)).slice(0, 3);
  return [...(f.river ? [] : ['river']), ...rest];
}

/** Recorre los pasos sobre el objeto f (se modifica en sitio). onStep(k) al salir de cada paso. */
export function runWizard(root, f, { steps = Object.keys(STEPS), intro = '', onSave = () => {}, onStep = () => {}, onDone, onExit }) {
  let i = 0;
  const draw = () => {
    const k = steps[i], s = STEPS[k], last = i === steps.length - 1;
    root.innerHTML = `<section class="pp-step pp-wiz">
      ${intro && i === 0 ? `<p class="pp-msg">${intro}</p>` : ''}
      <div class="pp-prog" role="progressbar" aria-label="Progreso" aria-valuemin="1" aria-valuemax="${steps.length}" aria-valuenow="${i + 1}">${steps.map((_, n) => `<i class="${n <= i ? 'on' : ''}"></i>`).join('')}</div>
      <h2 tabindex="-1">${s.title}</h2>${s.help ? `<p>${s.help}</p>` : ''}
      <div class="pp-wiz-body">${s.html(f)}</div>
      <p class="pp-msg err" data-err role="alert" hidden></p>
      <div class="pp-wiz-nav"><button type="button" class="pp-btn alt" data-back>Atrás</button><span class="grow"></span>
        ${k === 'river' ? '' : '<button type="button" class="pp-btn alt" data-skip>Saltar</button>'}
        <button type="button" class="pp-btn" data-next>${last ? 'Ver la ficha' : 'Siguiente'}</button></div></section>`;
    const body = root.querySelector('.pp-wiz-body');
    const read = () => {
      body.querySelectorAll('[data-k]').forEach((el) => {
        if (el.type === 'radio') { if (el.checked) f[el.dataset.k] = el.value; return; }
        const v = el.dataset.k === 'country' ? canonicalCountry(el.value) : el.value.trim();
        if (v) f[el.dataset.k] = v; else delete f[el.dataset.k];
      });
      onSave(f);
    };
    body.addEventListener('input', () => { read(); root.querySelector('[data-err]').hidden = true; });
    s.mount?.(body, f, read);
    const go = (n) => { i = n; if (i >= steps.length) onDone(f); else draw(); };
    root.querySelector('[data-back]').onclick = () => { read(); if (i) go(i - 1); else onExit(); };
    root.querySelector('[data-skip]')?.addEventListener('click', () => { onSave(f); onStep(k, f); go(i + 1); });
    root.querySelector('[data-next]').onclick = () => {
      read(); onSave(f);
      const err = root.querySelector('[data-err]');
      if (k === 'river' && !f.river) { err.textContent = 'Escribe el nombre del río para seguir.'; err.hidden = false; body.querySelector('input').focus(); return; }
      const date = body.querySelector('input[type="date"]');
      if (date && date.value > today()) { err.textContent = 'La fecha no puede ser futura.'; err.hidden = false; date.focus(); return; }
      if (k === 'river') f.river = f.river.replace(/^(r[ií]o|riu)\s+(?=\S)/i, ''); // en la guía, sin «río»
      onStep(k, f); go(i + 1);
    };
    root.querySelector('h2').focus({ preventScroll: true });
    root.scrollIntoView({ block: 'start' });
  };
  draw();
}

const EXAMPLE = 'Bajamos el río Ejemplo en mayo, desde el puente del pueblo de arriba hasta la playa del camping: unos 9 km en 3 horas. Es un II con un par de pasos de III. A mitad hay una presa que se portea por la derecha. Dejamos un coche abajo, junto al camping, y subimos con el otro. Con poca agua se rasca mucho. Muy bonito el tramo del desfiladero.';
const REC_MAX = 180; // segundos
const AUDIO_MAX = 8e6;

/** «Cuéntalo con tus palabras»: texto o audio. onReady(texto) al pulsar «Crear la ficha». */
export function tellScreen(root, { text = '', onSave, onReady, onExit }) {
  const canRec = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  root.innerHTML = `<section class="pp-step pp-tell">
    <h2 tabindex="-1">Cuéntalo con tus palabras</h2>
    <p>Escribe o habla como se lo contarías a un amigo. La IA lo ordena en la ficha y después te preguntamos solo lo que falte.</p>
    <ul class="pp-tips"><li>Río y país</li><li>Dónde se entra y dónde se sale</li><li>Dificultad</li><li>Peligros y porteos</li><li>Kilómetros y horas</li><li>Coches o lanzadera</li><li>Nivel de agua</li></ul>
    <textarea id="tell" rows="9" maxlength="8000" aria-label="Tu descripción de la ruta" placeholder="Empieza por el río y por dónde se entra al agua…">${esc(text)}</textarea>
    <details class="pp-ex"><summary>Ver un ejemplo</summary><p>${EXAMPLE}</p></details>
    <div class="pp-audio">${canRec ? '<button type="button" class="pp-btn alt" id="rec">🎙️ Grabar audio</button>' : ''}<label class="pp-btn alt">📎 Subir una nota de voz<input type="file" id="aud" accept="audio/*,.ogg,.opus,.m4a,.mp3" class="pp-file"></label></div>
    <p class="pp-msg" id="tmsg" role="status" hidden></p>
    <p class="pp-note">El texto y el audio los procesa la IA de Cloudflare. El audio no se guarda. No pongas datos personales de otras personas.</p>
    <div class="pp-wiz-nav"><button type="button" class="pp-btn alt" id="tback">Atrás</button><span class="grow"></span><button type="button" class="pp-btn ai" id="tgo">Crear la ficha</button></div></section>`;
  const $ = (s) => root.querySelector(s);
  const ta = $('#tell'), m = $('#tmsg');
  const say = (t, err = false) => { m.hidden = !t; m.textContent = t; m.classList.toggle('err', err); };
  let rec = null, stream = null, timer = null, busy = false;
  const stopMic = () => { clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; };

  async function transcribe(blob) {
    if (!blob.size) { say('El audio está vacío. Prueba otra vez.', true); return; }
    if (blob.size > AUDIO_MAX) { say('El audio es demasiado grande (máximo 8 MB).', true); return; }
    busy = true; $('#tgo').disabled = true; say('Pasando el audio a texto…');
    try {
      const r = await fetch('/api/propuestas/transcribir', { method: 'POST', headers: { 'content-type': blob.type || 'application/octet-stream' }, body: blob });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { say(d.error || 'No se ha podido pasar el audio a texto. Puedes escribirlo.', true); return; }
      ta.value = [ta.value.trim(), d.text].filter(Boolean).join('\n\n');
      onSave(ta.value);
      say('Revisa el texto, sobre todo los nombres del río y de los pueblos.');
      ta.focus();
    } catch { say('No se ha podido pasar el audio a texto. Puedes escribirlo.', true); } finally { busy = false; if ($('#tgo')) $('#tgo').disabled = false; }
  }
  $('#rec')?.addEventListener('click', async () => {
    const b = $('#rec');
    if (rec?.state === 'recording') { rec.stop(); return; }
    if (busy) return;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { say('No hay permiso para usar el micrófono. Puedes escribirlo o subir una nota de voz.', true); return; }
    if (!root.contains(b)) { stopMic(); return; }
    const chunks = [];
    rec = new MediaRecorder(stream, { audioBitsPerSecond: 48000 });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => { stopMic(); if (!root.contains(b)) return; b.textContent = '🎙️ Grabar audio'; b.classList.remove('rec'); transcribe(new Blob(chunks, { type: rec.mimeType })); };
    rec.start();
    b.classList.add('rec'); say('');
    let s = 0;
    const tick = () => { b.textContent = `⏹ Parar ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (s++ >= REC_MAX) rec.stop(); if (!root.contains(b) && rec.state === 'recording') rec.stop(); };
    tick(); timer = setInterval(tick, 1000);
  });
  $('#aud').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f && !busy) transcribe(f); });
  ta.addEventListener('input', () => onSave(ta.value));
  $('#tback').onclick = () => { if (rec?.state === 'recording') { rec.onstop = null; rec.stop(); } stopMic(); onExit(); };
  $('#tgo').onclick = async () => {
    if (rec?.state === 'recording') { rec.stop(); return; }
    const t = ta.value.trim();
    if (t.length < 20) { say('Cuéntanos un poco más: al menos el río y por dónde se baja.', true); ta.focus(); return; }
    const b = $('#tgo'); b.disabled = true; b.textContent = '✨ Pensando…';
    await onReady(t);
  };
  $('h2').focus({ preventScroll: true });
}
