// /wrapped/: cada compañero ve su año en láminas, cambia fotos, colores y titulares, y las comparte.
// Las cifras no se editan. Lo que se cambia se guarda en este navegador; las fotos del móvil no se suben a ningún sitio.
import { getMe, setMe, meIsLinked } from '/js/me.js?v=2';
import { ALL, GOALS, SLIDES, goalOf, PERSONAS, wrapped, rowsOf, yearsOf, defaultYear, slidesFor, titleOf, shareText, photosFor, cleanDesign, arranged, bare, example, isUsable, portraits } from '/js/wrapped-modelo.js';
import { W, H, PALETTES, fmt, setLanguage, draw, loadFonts, loadImage, photoUrl, flagUrl } from '/js/wrapped-lienzo.js';
import { HOLD, canRecord, frame, makeVideo, seconds } from '/js/wrapped-video.js';
import { MUSIC, compose } from '/js/wrapped-musica.js';

const box = document.querySelector('#wrapped'), $ = (s) => box.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const get = (f) => fetch(`/data/${f}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const params = new URLSearchParams(location.search);
let cal, people, trips, me = null, w = null, slides = [], at = 0, design = cleanDesign(), files = [], job = 0, timer = 0, note = 0;
const lang = window.RG_LANG || 'es', prefix = lang === 'es' ? '' : `/${lang}`; let tr = (t) => t;
const local = new Map(); // fotos del móvil: solo mientras la página está abierta

const key = () => `rg-wrapped-${me.id}-${w.year}`;
const load = () => { try { return cleanDesign(JSON.parse(localStorage.getItem(key()))); } catch { return cleanDesign(); } };
const save = () => { try { localStorage.setItem(key(), JSON.stringify(design)); } catch { /* sin almacenamiento */ } };
const say = (t) => { const m = $('#wr-msg'); if (!m) return; m.textContent = t; clearTimeout(note); if (t) note = setTimeout(() => { m.textContent = ''; }, 6000); };
/** De entrada van todas; cada uno quita las que no quiera. */
const isOn = (s) => design.on[s.id] ?? true;
const shown = () => slides.filter(isOn);

/** Foto de un hueco: la elegida, o la que se propone sin repetir. */
function slot(id, i) {
  const k = `${id}-${i}`; if (local.has(k)) return local.get(k);
  if (design.photos[k]) return design.photos[k];
  // Primero, fotos en las que sale: las de la galería de su ficha.
  const mine = portraits(me), k2 = { portada: 0, persona: 1, reto: 2 }[id]; if (k2 !== undefined && mine.length) return { src: mine[k2 % mine.length], x: 0.5, y: 0.35, z: 1 };
  const rows = id === 'aventuras' ? w.adventures[i].rows : id === 'rios' ? w.top[0].rows : id === 'mejor' ? [w.best.row] : w.rows, list = photosFor(rows), order = { persona: 1, reto: 2 }[id] || 0;
  return list.length ? { src: list[Math.min(order, list.length - 1)].src, x: 0.5, y: 0.45, z: 1 } : null;
}
async function scene(s) {
  const n = s.photos(w), slots = Array.from({ length: n }, (_, i) => slot(s.id, i));
  const who = ['equipo', 'invita'].includes(s.id) ? w.crew.slice(0, 11) : [], faceOf = async (id, u) => [id, u && isUsable(u) ? await loadImage(photoUrl(/^\//.test(u) ? u : bare(u))) : null];
  const [imgs, flags, faces] = await Promise.all([Promise.all(slots.map((p) => (p ? loadImage(photoUrl(p.src)) : null))),
    ['lugares', 'estrenos'].includes(s.id) ? Promise.all(w.places.map(async (p) => [p.name, await loadImage(flagUrl(p.name))])).then(Object.fromEntries) : {},
    Promise.all([faceOf('me', me.avatar), ...who.map((c) => faceOf(c.id, people.find((p) => p.id === c.id)?.avatar))]).then(Object.fromEntries)]);
  return { lost: slots.some((p, i) => p && !imgs[i]), id: s.id, w, palette: design.palette, tint: design.tint, title: design.titles[s.id], persona: design.persona || w.personas[0], goal: design.goal, faces, imgs, pos: slots.map((p) => p || {}), flags, index: SLIDES.indexOf(s) };
}
async function paint(cv, s) { const x = await scene(s); draw(cv, x); return x.lost; }
async function preview() {
  const s = slides[at], cv = $('#wr-cv'), tmp = Object.assign(document.createElement('canvas'), { width: cv.width, height: cv.height }), mine = ++job;
  cv.parentElement.setAttribute('aria-busy', 'true');
  const lost = await paint(tmp, s); if (mine !== job) return;
  cv.getContext('2d').drawImage(tmp, 0, 0); cv.setAttribute('aria-label', `${s.label}. ${design.titles[s.id] || titleOf(s.id, w)}`); cv.parentElement.removeAttribute('aria-busy');
  const mini = document.querySelector('.wr-dlg canvas'); if (mini) mini.getContext('2d').drawImage(cv, 0, 0, mini.width, mini.height);
  if (lost) say('Alguna foto no se ha podido abrir. Elige otra en «Fotos».');
}
/** Las imágenes se preparan antes de tocar «Compartir»: el móvil solo deja compartir justo después del toque. */
function prepare() {
  clearTimeout(timer); files = []; buttons();
  timer = setTimeout(async () => {
    const mine = prepare.n = (prepare.n || 0) + 1, out = [];
    for (const [i, s] of shown().entries()) {
      const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }); await paint(cv, s);
      const blob = await new Promise((ok) => { cv.toBlob(ok, 'image/jpeg', 0.92); }); cv.width = 0;
      if (mine !== prepare.n) return;
      if (blob) out.push({ id: s.id, file: new File([blob], `wrapped-${w.year}-${me.id}-${i + 1}-${s.id}.jpg`, { type: 'image/jpeg' }) });
    }
    files = out; buttons();
  }, 500);
}
const canShare = (list) => { try { return !!navigator.canShare?.({ files: list }); } catch { return false; } };
function buttons() {
  const b = $('#wr-all'); if (!b) return; const ready = files.length > 0, native = ready ? canShare(files.map((f) => f.file)) : !!navigator.canShare;
  const n = shown().length; b.disabled = !ready || !n; b.textContent = !n ? 'Todas las láminas están quitadas' : !ready ? 'Preparando las láminas…' : native ? `Compartir las ${n} láminas` : `Descargar las ${n} láminas`;
  if (n === 1 && ready) b.textContent = native ? 'Compartir la lámina' : 'Descargar la lámina';
  const one = files.find((f) => f.id === slides[at].id); $('#wr-one').hidden = !navigator.canShare; $('#wr-one').disabled = !one; $('#wr-down').disabled = !one;
}
const download = (list) => list.forEach((f, i) => setTimeout(() => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); }, i * 350));
const link = () => `${location.origin}${prefix}/wrapped/?${new URLSearchParams({ quien: me.id, ano: w.year })}`;
async function send(list) {
  if (!list.length) return;
  if (!canShare(list)) { download(list); say(list.length > 1 ? 'Se están descargando. Si el navegador pregunta, permite varias descargas.' : 'Lámina descargada.'); return; }
  try { await navigator.share({ files: list }); } catch (e) { if (e.name !== 'AbortError') { download(list); say('No se ha podido abrir el menú de compartir, así que se han descargado.'); } }
}

// ------------------------------------------------------------- vídeo
let film = null, making = null, playing = null;
const hush = () => { try { playing?.src?.stop(); playing?.ctx.close(); } catch { /* ya estaba parada */ } playing = null; const b = $('[data-try]'); if (b) b.textContent = '▶ Escuchar la música'; };
/** Un trozo de la música, antes de hacer el vídeo. */
async function listen(b) {
  if (playing) { hush(); return; }
  const mine = playing = { ctx: new AudioContext() }; b.textContent = '■ Parar';
  try { const buf = await compose(w, design.music, HOLD * 4 + 0.8, HOLD); if (playing !== mine) return; mine.src = mine.ctx.createBufferSource(); mine.src.buffer = buf; mine.src.connect(mine.ctx.destination); mine.src.onended = () => { if (playing === mine) hush(); }; mine.src.start(); } catch { hush(); say('Este navegador no puede tocar la música.'); }
}
/** El vídeo hecho deja de valer en cuanto cambia algo. */
function dropVideo() {
  hush();
  making?.abort(); making = null; if (film) URL.revokeObjectURL(film.url); film = null;
  const v = $('#wr-video'); if (!v) return; v.innerHTML = '';
  v.hidden = !canRecord() || !shown().length; if (v.hidden) return;
  v.innerHTML = `<h2>🎬 Tu vídeo para reel</h2><p>Tus láminas en movimiento, en vertical. Dura ${seconds(shown().length)} segundos.</p>
    <fieldset class="wr-music"><legend>Música</legend>${Object.entries(MUSIC).map(([k, n]) => `<label><input type="radio" name="wr-music" value="${k}"${design.music === k ? ' checked' : ''}>${n}</label>`).join('')}</fieldset>
    <p class="wr-song"><button type="button" class="btn-link" data-try${design.music === 'no' ? ' hidden' : ''}>▶ Escuchar la música</button></p>
    <button type="button" class="btn wr-make">Crear vídeo</button><p class="wr-tip">La música se compone aquí con los km de tus meses: es solo tuya y no tiene derechos de nadie.</p>`;
  v.querySelector('.wr-make').onclick = record; v.querySelector('[data-try]').onclick = (e) => listen(e.target);
  v.querySelectorAll('[name=wr-music]').forEach((r) => { r.onchange = () => { design.music = r.value; save(); hush(); v.querySelector('[data-try]').hidden = r.value === 'no'; }; });
}
async function record() {
  const v = $('#wr-video'), ctl = making = new AbortController(), who = me, y = w.year, music = design.music; hush();
  const ctx = music !== 'no' && 'AudioContext' in window ? new AudioContext() : null; // se abre con el toque: luego el móvil no deja
  v.innerHTML = '<p>Creando el vídeo… <b>0 %</b></p><progress max="1" value="0" aria-label="Creando el vídeo"></progress><p class="muted">Se hace en tu dispositivo. No cierres ni cambies de pantalla.</p><button type="button" class="btn">Cancelar</button>';
  v.querySelector('button').onclick = dropVideo; const lock = await navigator.wakeLock?.request('screen').catch(() => null);
  try {
    const { blob, sound } = await makeVideo(await Promise.all(shown().map(scene)), { signal: ctl.signal, music, ctx, progress: (p) => { if (making !== ctl) return; v.querySelector('b').textContent = `${Math.round(p * 100)} %`; v.querySelector('progress').value = p; } });
    if (making !== ctl) return; making = null;
    const file = new File([blob], `wrapped-${y}-${who.id}.${/mp4/.test(blob.type) ? 'mp4' : 'webm'}`, { type: blob.type }), can = canShare([file]); film = { url: URL.createObjectURL(blob) };
    v.innerHTML = `<video src="${film.url}" controls playsinline${sound ? '' : ' muted'} loop></video><div class="wr-row"><button type="button" class="btn primary"${can ? '' : ' hidden'}>Compartir vídeo</button><button type="button" class="btn">Descargar vídeo</button></div><p class="muted">${sound ? 'Lleva tu música: puedes publicarlo tal cual.' : 'Va sin audio: puedes ponerle música en Instagram o TikTok al publicarlo.'}</p>${/webm/.test(blob.type) || ['opus', 'otro'].includes(sound) ? '<p class="muted">Este navegador lo guarda en un formato que Instagram puede rechazar. Si te pasa, hazlo desde el móvil con Chrome o Safari.</p>' : ''}<button type="button" class="btn-link" data-again>Hacer otro</button>`;
    v.querySelector('video').play().catch(() => {}); v.querySelector('[data-again]').onclick = dropVideo;
    const [a, b] = v.querySelectorAll('.wr-row button'); a.onclick = () => send([file]); b.onclick = () => download([file]);
  } catch (e) { if (making === ctl) { dropVideo(); if (e.name !== 'AbortError') say('Este navegador no ha podido crear el vídeo. Prueba con Chrome o Safari, o comparte las láminas.'); } } finally { lock?.release?.().catch(() => {}); ctx?.close().catch(() => {}); }
}

// ------------------------------------------------------------- pantalla
function head() {
  return `<div class="wr-who"><div class="wr-find"><input id="wr-person" role="combobox" aria-label="Buscar compañero" aria-expanded="false" aria-controls="wr-people" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="Nombre o apellido…" value="${esc(me?.name)}"><ul id="wr-people" role="listbox" aria-label="Compañeros" hidden></ul></div>
    <select id="wr-year" aria-label="Año">${yearsOf(rowsOf(cal, me)).map((y) => `<option${y === w?.year ? ' selected' : ''}>${y}</option>`).join('')}${yearsOf(rowsOf(cal, me)).length > 1 ? `<option value="${ALL}"${w?.all ? ' selected' : ''}>Todos los años</option>` : ''}</select></div>`;
}
const fix = () => `<p class="wr-fix">¿Falta un descenso o hay un dato mal? Las cifras salen del registro y aquí no se cambian. <a href="/proponer/?descenso">Añade el descenso</a> o corrígelo en la ficha del tramo: cuando se apruebe, saldrá en tu Wrapped.</p>`;
function editor() {
  const say1 = tr(shareText(w, fmt)), text = `${say1} ${link()}`, e = encodeURIComponent;
  box.innerHTML = `${banner()}${head()}<div class="wr-grid">
    <div class="wr-stage"><div class="wr-card"><canvas id="wr-cv" width="720" height="1280" role="img"></canvas></div>
      <div class="wr-nav"><button type="button" class="btn" id="wr-prev" aria-label="Lámina anterior">←</button><span id="wr-pos" aria-live="polite"></span><button type="button" class="btn" id="wr-next" aria-label="Lámina siguiente">→</button></div></div>
    <div class="wr-side">
      <section class="wr-video" id="wr-video"></section>
      <section class="wr-share"><button type="button" class="btn primary" id="wr-all" disabled>Preparando las láminas…</button>
        <div class="wr-row"><button type="button" class="btn" id="wr-one">Compartir solo esta</button><button type="button" class="btn" id="wr-down">Descargar esta</button></div>
        <p class="wr-msg" id="wr-msg" role="status"></p>
        <p class="muted">En Instagram, elige «Historias» y salen todas seguidas. Etiqueta a <b>@packrafting_cat</b> y las compartimos.</p>
        <div class="share-row"><a class="sh sh-wa" href="https://wa.me/?text=${e(text)}" target="_blank" rel="noopener">WhatsApp</a><a class="sh sh-tg" href="https://t.me/share/url?url=${e(link())}&text=${e(say1)}" target="_blank" rel="noopener">Telegram</a><a class="sh sh-fb" href="https://www.facebook.com/sharer/sharer.php?u=${e(link())}" target="_blank" rel="noopener">Facebook</a><button type="button" class="sh" id="wr-copy">Copiar texto y enlace</button></div>
        <p class="muted">El enlace enseña tu resumen tal como lo propone la guía. Tus cambios van en las imágenes.</p></section>
      <section class="wr-edit"><h2>Esta lámina: <span id="wr-label"></span></h2><div id="wr-slide"></div></section>
      <section class="wr-edit"><h2>Elige tus láminas</h2><p class="muted" id="wr-count"></p><p class="muted">Marca las que quieras y arrástralas para cambiar el orden.</p><ul class="wr-picks" id="wr-picks"></ul></section>
      <section class="wr-edit"><h2>Diseño</h2><fieldset class="wr-pals"><legend>Colores</legend>${Object.entries(PALETTES).map(([k, p]) => `<label><input type="radio" name="wr-pal" value="${k}"${(design.palette || 'noche') === k ? ' checked' : ''}><span class="wr-sw" style="background:linear-gradient(90deg,${p.bg[0]} 0 34%,${p.a} 34% 67%,${p.b} 67%)"></span>${p.name}</label>`).join('')}</fieldset>
        <label class="wr-check"><input type="checkbox" id="wr-tint"${design.tint ? ' checked' : ''}> Teñir las fotos con el color</label>
        <button type="button" class="btn-link" id="wr-reset">Volver a la propuesta inicial</button></section>
      ${fix()}</div></div>`;
  bindHead();
  // Se pasa por las incluidas; las demás se ven al tocarlas en la lista.
  const step = (d) => { const n = slides.length; let k = at; do k = (k + d + n) % n; while (k !== at && !isOn(slides[k])); at = k; slide(); };
  $('#wr-prev').onclick = () => step(-1); $('#wr-next').onclick = () => step(1);
  let x0 = null; const card = $('.wr-card');
  card.onpointerdown = (ev) => { x0 = ev.clientX; }; card.onpointerup = (ev) => { if (x0 !== null && Math.abs(ev.clientX - x0) > 45) step(ev.clientX < x0 ? 1 : -1); x0 = null; }; card.onpointercancel = () => { x0 = null; };
  $('#wr-all').onclick = () => send(files.map((f) => f.file)); $('#wr-one').onclick = () => send(files.filter((f) => f.id === slides[at].id).map((f) => f.file)); $('#wr-down').onclick = () => download(files.filter((f) => f.id === slides[at].id).map((f) => f.file));
  $('#wr-copy').onclick = async () => { try { await navigator.clipboard.writeText(text); say('Texto y enlace copiados.'); } catch { say('No se ha podido copiar.'); } };
  box.querySelectorAll('[name=wr-pal]').forEach((r) => { r.onchange = () => { design.palette = r.value; changed(); }; });
  $('#wr-tint').onchange = (ev) => { design.tint = ev.target.checked; changed(); };
  $('#wr-reset').onclick = () => { design = cleanDesign(); slides = slidesFor(w); at = 0; local.clear(); save(); editor(); say('Has vuelto a la propuesta inicial.'); };
  dropVideo(); slide(); prepare();
}
const changed = () => { dropVideo(); save(); preview(); prepare(); };
const thumb = (u, n) => (/^(blob:|\/)/.test(u) ? u : `${bare(u)}=w${n}-h${n}-c`);
const goalForm = () => { const g = goalOf(w, design.goal), place = g.kind === 'destino'; return `<div class="wr-goal"><label class="wr-field"><span>Tu reto</span><select id="wr-goal">${Object.entries(GOALS).map(([k, n]) => `<option value="${k}"${k === g.kind ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="wr-field"><span>${place ? 'Dónde' : 'Cuántos'}</span><input id="wr-goal-v" ${place ? 'maxlength="40" placeholder="Remar en Nepal"' : 'inputmode="numeric" maxlength="6"'} value="${esc(g.value)}"></label></div>`; };
/** Todas las láminas disponibles: la casilla la pone o la quita; el nombre la enseña. */
function picks() {
  const box2 = $('#wr-picks'); box2.innerHTML = slides.map((s, i) => `<li${i === at ? ' class="now"' : ''}><span class="wr-grip" data-grip="${i}" aria-hidden="true">⠿</span><input type="checkbox" data-k="${i}" aria-label="${esc(s.label)}"${isOn(s) ? ' checked' : ''}><button type="button" data-go="${i}">${esc(s.label)}</button><button type="button" class="wr-move" data-up="${i}" aria-label="Subir"${i ? '' : ' disabled'}>↑</button><button type="button" class="wr-move" data-down="${i}" aria-label="Bajar"${i < slides.length - 1 ? '' : ' disabled'}>↓</button></li>`).join('');
  $('#wr-count').textContent = `${shown().length} de ${slides.length} incluidas`;
  box2.querySelectorAll('[data-k]').forEach((c) => { c.onchange = () => { const i = Number(c.dataset.k); design.on[slides[i].id] = c.checked; if (c.checked) at = i; changed(); slide(); box2.querySelector(`[data-k="${i}"]`)?.focus({ preventScroll: true }); }; });
  box2.querySelectorAll('.wr-move').forEach((b) => { b.onclick = () => { const up = b.dataset.up !== undefined, i = Number(up ? b.dataset.up : b.dataset.down), k = i + (up ? -1 : 1); move(i, k); (box2.querySelector(`[data-${up ? 'up' : 'down'}="${k}"]:not(:disabled)`) || box2.querySelector(`[data-go="${k}"]`)).focus({ preventScroll: true }); }; });
  box2.querySelectorAll('[data-grip]').forEach((g) => { g.onpointerdown = (e) => drag(e, g, box2); });
  box2.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { at = Number(b.dataset.go); slide(); $('.wr-stage').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }; });
}
/** Cambia una lámina de sitio, en las imágenes y en el vídeo. */
function move(from, to) {
  if (from === to || to < 0 || to >= slides.length) return;
  const now = slides[at], list = [...slides]; list.splice(to, 0, ...list.splice(from, 1)); slides = list; at = slides.indexOf(now); design.order = slides.map((s) => s.id); changed(); slide();
}
function drag(e, grip, ul) {
  e.preventDefault(); const li = grip.closest('li'), from = Number(grip.dataset.grip); li.classList.add('drag');
  // Se mueven las vecinas, no la que se arrastra: si saliera de la página un instante, el dedo la soltaría.
  const go = (m) => {
    for (let n = li.nextElementSibling; n && m.clientY > n.getBoundingClientRect().top + n.offsetHeight / 2; n = li.nextElementSibling) ul.insertBefore(n, li);
    for (let n = li.previousElementSibling; n && m.clientY < n.getBoundingClientRect().top + n.offsetHeight / 2; n = li.previousElementSibling) ul.insertBefore(n, li.nextSibling);
    if (m.clientY > innerHeight - 70) scrollBy(0, 12); else if (m.clientY < 120) scrollBy(0, -12);
  };
  const end = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); li.classList.remove('drag'); const to = [...ul.children].indexOf(li); if (to === from) picks(); else move(from, to); };
  addEventListener('pointermove', go); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
function slide() {
  const s = slides[at], off = !isOn(s), n = s.photos(w), fits = PERSONAS.filter((p) => w.personas.includes(p.id));
  $('#wr-pos').textContent = off ? 'No incluida' : `${shown().indexOf(s) + 1} de ${shown().length}`; picks(); $('#wr-label').textContent = s.label; $('.wr-card').classList.toggle('off', off);
  $('#wr-slide').innerHTML = `<label class="wr-field"><span>Titular de la lámina</span><input id="wr-title" maxlength="40" value="${esc(design.titles[s.id] || '')}" placeholder="${esc(titleOf(s.id, w))}"></label>
    ${s.id === 'persona' && fits.length > 1 ? `<label class="wr-field"><span>Personalidades que encajan con tu año</span><select id="wr-persona">${fits.map((p) => `<option value="${p.id}"${p.id === (design.persona || w.personas[0]) ? ' selected' : ''}>${p.name}</option>`).join('')}</select></label>` : ''}
    ${n ? `<div class="wr-field"><span>${n > 1 ? 'Fotos' : 'Foto'}</span><div class="wr-slots">${Array.from({ length: n }, (_, i) => { const p = slot(s.id, i), src = p && thumb(p.src, 200); return `<button type="button" data-slot="${i}">${src ? `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : '<i aria-hidden="true">＋</i>'}<span>${esc(n > 1 ? w.adventures[i].name : p ? 'Cambiar' : 'Poner foto')}</span></button>`; }).join('')}</div></div>` : ''}
    ${s.id === 'reto' ? goalForm() : ''}
    <label class="wr-check"><input type="checkbox" id="wr-on"${off ? '' : ' checked'}> Incluir esta lámina</label>`;
  let wait = 0; $('#wr-title').oninput = (e) => { clearTimeout(wait); const v = e.target.value.trim(); if (v) design.titles[s.id] = v; else delete design.titles[s.id]; wait = setTimeout(changed, 250); };
  const p = $('#wr-persona'); if (p) p.onchange = () => { design.persona = p.value; changed(); };
  $('#wr-on').onchange = (e) => { design.on[s.id] = e.target.checked; changed(); slide(); };
  const gk = $('#wr-goal'), gv = $('#wr-goal-v'); if (gk) { gk.onchange = () => { design.goal = { kind: gk.value, value: '' }; changed(); slide(); }; gv.oninput = () => { clearTimeout(wait); design.goal = { kind: gk.value, value: gv.value.trim() }; wait = setTimeout(changed, 250); }; }
  box.querySelectorAll('[data-slot]').forEach((b) => { b.onclick = () => picker(s, Number(b.dataset.slot)); });
  preview(); buttons();
}

// ------------------------------------------------------------- fotos
const albums = new Map();
const album = (u) => { if (!albums.has(u)) albums.set(u, fetch(`/api/album?u=${encodeURIComponent(u)}`).then((r) => (r.ok ? r.json() : null)).then((d) => (d?.photos || []).filter((p) => !p.v)).catch(() => [])); return albums.get(u); };
const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' });
function picker(s, i) {
  const k = `${s.id}-${i}`, rows = (s.id === 'aventuras' ? w.adventures[i].rows : s.id === 'mejor' ? [w.best.row] : w.rows).filter((e) => e.f?.length || photosFor([e]).length), before = slot(s.id, i);
  let cur = before ? { ...before } : null;
  const d = document.createElement('dialog'); d.className = 'wr-dlg';
  d.innerHTML = `<header><h2>Elegir foto</h2><button type="button" class="btn" data-x aria-label="Cerrar">×</button></header>
    <div class="wr-crop"${cur ? '' : ' hidden'}><canvas width="270" height="480" aria-hidden="true"></canvas><div><label>Zoom<input type="range" data-p="z" min="1" max="3" step="0.02"></label><label>Horizontal<input type="range" data-p="x" min="0" max="1" step="0.01"></label><label>Vertical<input type="range" data-p="y" min="0" max="1" step="0.01"></label><button type="button" class="btn" data-x>Listo</button></div></div>
    <label class="btn wr-file">Usar una foto de mi móvil<input type="file" accept="image/*"></label><p class="muted">La foto no se sube: solo se usa en este dispositivo y mientras tengas la página abierta.</p>
    <p class="wr-sub">Fotos en las que sales</p><div class="wr-thumbs" data-me></div><p class="muted"><a href="/companeros/${encodeURIComponent(me.id)}/#cp-galeria">Añade fotos tuyas a tu ficha</a> y saldrán aquí.</p>
    ${rows.length ? `<label class="wr-field"><span>Fotos de tus descensos</span><select data-row>${rows.map((e, n) => `<option value="${n}">${esc(`${day(e.d)}${w.all ? ` ${e.d.slice(0, 4)}` : ''} · ${e.r}${e.s ? ` · ${e.s}` : ''}`)}</option>`).join('')}</select></label>` : ''}<div class="wr-thumbs" data-rides aria-live="polite"></div>`;
  document.body.append(d); d.showModal(); d.onclose = () => { d.remove(); slide(); };
  d.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => d.close(); });
  const sync = () => { d.querySelector('.wr-crop').hidden = !cur; if (cur) d.querySelectorAll('[data-p]').forEach((r) => { r.value = cur[r.dataset.p]; }); }; sync(); preview();
  const put = () => { if (/^blob:/.test(cur.src)) local.set(k, cur); else { local.delete(k); design.photos[k] = cur; } changed(); };
  const pick = (src) => { cur = { src, x: 0.5, y: 0.45, z: 1 }; put(); sync(); };
  d.querySelectorAll('[data-p]').forEach((r) => { r.oninput = () => { cur = { ...cur, [r.dataset.p]: Number(r.value) }; put(); }; });
  d.querySelector('input[type=file]').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const u = URL.createObjectURL(f); if (await loadImage(u)) pick(u); else { URL.revokeObjectURL(u); d.querySelector('[data-rides]').textContent = 'Este navegador no puede abrir esa foto. Prueba con un JPG.'; } };
  const sel = d.querySelector('[data-row]'), out = d.querySelector('[data-rides]'), own = d.querySelector('[data-me]'), faces = [...portraits(me), ...(me.avatar && isUsable(me.avatar) ? [me.avatar] : [])];
  const grid = (el, list, none) => { el.innerHTML = list.map((u) => `<button type="button" data-u="${esc(u)}"><img src="${esc(thumb(u, 240))}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('') || none; el.querySelectorAll('[data-u]').forEach((b) => { b.onclick = () => { pick(b.dataset.u); d.scrollTo({ top: 0 }); }; }); };
  grid(own, faces, 'Todavía no hay ninguna.');
  let turn = 0;
  const show = async () => {
    const e = rows[sel.value], mine = ++turn; out.textContent = 'Buscando fotos…';
    const got = (await Promise.all((e.f || []).filter((u) => /^https:\/\/photos\./.test(u)).map(album))).flat(); if (mine !== turn) return;
    // Un tramo lleva también los álbumes de otros años: primero las del día; si ninguna tiene fecha, todas.
    const same = got.filter((p) => p.t && new Date(p.t).toISOString().slice(0, 10) === e.d), list = [...new Set([...photosFor([e]).map((p) => p.src), ...(same.length ? same : got.filter((p) => !p.t || new Date(p.t).toISOString().slice(0, 4) === e.d.slice(0, 4))).map((p) => bare(p.u))])].slice(0, 120);
    grid(out, list, 'De este descenso no hay fotos compartidas.');
  };
  if (sel) { sel.onchange = show; show(); }
}

// ------------------------------------------------------------- entrada
/** Desplegable en el que se puede escribir: filtra por nombre o apellido, sin mirar tildes. */
function finder(p, ul) {
  const all = [...people].sort((a, b) => a.name.localeCompare(b.name, 'es')); let on = -1;
  const mark = (n) => { const o = ul.querySelectorAll('[data-id]'); if (!o.length) { on = -1; p.removeAttribute('aria-activedescendant'); return; } on = (n + o.length) % o.length; o.forEach((x, i) => x.setAttribute('aria-selected', String(i === on))); p.setAttribute('aria-activedescendant', o[on].id); o[on].scrollIntoView({ block: 'nearest' }); };
  const list = (q) => { const hit = all.filter((x) => plain(q).split(/\s+/).every((t) => plain(x.name).includes(t))); ul.innerHTML = hit.map((x) => `<li role="option" id="wr-o-${esc(x.id)}" data-id="${esc(x.id)}">${esc(x.name)}</li>`).join('') || '<li class="muted">Nadie con ese nombre.</li>'; ul.hidden = false; p.setAttribute('aria-expanded', 'true'); mark(q ? 0 : Math.max(0, hit.findIndex((x) => x.id === me.id))); };
  const close = () => { ul.hidden = true; p.setAttribute('aria-expanded', 'false'); p.removeAttribute('aria-activedescendant'); p.value = me.name; };
  const pick = (id) => { if (id === me.id) { p.blur(); close(); } else open(id); };
  p.onfocus = () => { p.value = ''; list(''); }; p.onclick = () => { if (ul.hidden) { p.value = ''; list(''); } }; p.oninput = () => list(p.value.trim()); p.onblur = close;
  ul.onpointerdown = (e) => e.preventDefault(); // que tocar la lista no le quite el foco al campo
  ul.onclick = (e) => { const o = e.target.closest('[data-id]'); if (o) pick(o.dataset.id); };
  p.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (ul.hidden) list(''); else mark(on + (e.key === 'ArrowDown' ? 1 : -1)); } else if (e.key === 'Enter') { e.preventDefault(); const o = ul.querySelector('[aria-selected=true]'); if (o && !ul.hidden) pick(o.dataset.id); } else if (e.key === 'Escape') p.blur(); };
}
function bindHead() {
  const p = $('#wr-person'), ul = $('#wr-people'); if (p) finder(p, ul);
  const y = $('#wr-year'); if (y) y.onchange = () => open(me.id, y.value);
}
function open(id, year) {
  me = people.find((p) => p.id === id); if (!me) { landing(); return; }
  const ys = yearsOf(rowsOf(cal, me)), y = ys.includes(year) || (year === ALL && ys.length > 1) ? year : defaultYear(ys);
  w = wrapped(cal, me, people, trips || [], y); at = 0; local.clear();
  history.replaceState(null, '', `?${new URLSearchParams({ quien: me.id, ano: y })}`);
  if (!w) { box.innerHTML = `${head()}<section class="sect"><h2>Aún no hay descensos con fecha a este nombre</h2>${fix()}</section>`; bindHead(); return; }
  slides = slidesFor(w); design = load(); slides = arranged(slides, design.order); editor();
}
/** Presentación: qué es, cómo se consigue el tuyo y la invitación a entrar. Sale a quien no sabemos quién es, y en ?presentacion. */
async function landing() {
  history.replaceState(null, '', params.has('presentacion') ? '?presentacion' : location.pathname);
  const step = (n, t, p, a) => `<li><b>${n}</b><h3>${t}</h3><p>${p}</p>${a}</li>`, mine = getMe() && people.find((p) => p.id === getMe());
  box.innerHTML = `<div class="wl-hero"><div><h2>Tu año en el río, para compartir</h2><p>Tus km, tus ríos, tus aventuras y tu gente en unas láminas y un vídeo con tu propia música. Sale de los descensos que tienes apuntados en la guía.</p>
      <p class="wl-acts">${mine ? `<a class="btn primary" href="/wrapped/?quien=${encodeURIComponent(mine.id)}">Ver mi Wrapped</a>` : '<a class="btn primary" href="#wr-q">Buscar el mío</a>'}<a class="btn" href="/proponer/?descenso">Apuntar un descenso</a></p></div>
      <figure><canvas id="wl-cv" width="540" height="960" role="img" aria-label="Ejemplo de Wrapped en movimiento"></canvas><figcaption>Ejemplo con datos inventados</figcaption></figure></div>
    <section class="sect wr-hello"><h2>¿Has remado con nosotros?</h2><p>Busca tu nombre: puede que tu Wrapped ya esté hecho.</p><input type="search" id="wr-q" placeholder="Nombre o apellido…" autocomplete="off" aria-label="Buscar tu nombre"><div class="wr-names" id="wr-names"></div>
      <p class="muted">¿No sales? Solo están quienes tienen ficha pública. Escríbenos a <a href="mailto:info@packrafting.cat">info@packrafting.cat</a> y te añadimos.</p></section>
    <section class="sect"><h2>Cómo tener el tuyo</h2><ol class="wl-steps">${step(1, 'Entra en la guía', 'Crea tu cuenta gratis con la huella, la cara o el PIN del móvil. Sin contraseñas.', '<a href="/mi/">Entrar o crear mi cuenta</a>')}${step(2, 'Apunta tus descensos', 'Río, fecha y con quién ibas. Cuando se aprueban, cuentan en tu Wrapped.', '<a href="/proponer/?descenso">Apuntar un descenso</a>')}${step(3, 'Compártelo', 'Pon tus fotos, elige colores y música, y súbelo a Instagram o mándalo por WhatsApp.', '<a href="https://www.instagram.com/packrafting_cat/" target="_blank" rel="noopener">@packrafting_cat</a>')}</ol></section>
    <section class="wl-invite" id="wl-invite"><h2>¿Eres socio y aún no has entrado?</h2><p>Puede que ya tengas la cuenta preparada. Busca en tu correo el mensaje «Tu cuenta de socio en The River Guide» y pulsa «Aceptar la invitación».</p><p>El enlace caduca a los 14 días. Si no lo encuentras, mira en el correo no deseado o pídenos otro.</p>
      <p class="wl-acts"><a class="btn primary" href="mailto:info@packrafting.cat?subject=${encodeURIComponent('Invitación de socio a The River Guide')}">Pedir mi invitación</a><a class="btn" href="https://www.packrafting.cat/hazte-socio/" target="_blank" rel="noopener">Hacerme socio</a></p></section>`;
  const list = () => { const q = plain($('#wr-q').value.trim()); $('#wr-names').innerHTML = people.filter((p) => plain(p.name).includes(q)).sort((a, b) => (b.descents || 0) - (a.descents || 0)).slice(0, q ? 30 : 12).map((p) => `<button type="button" class="btn" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join('') || 'Nadie con ese nombre.'; };
  $('#wr-q').oninput = list; list(); $('#wr-names').onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { params.delete('presentacion'); if (!meIsLinked() && !getMe()) setMe(b.dataset.id); open(b.dataset.id, params.get('ano')); scrollTo(0, 0); } };
  demo();
  // Quien ya ha entrado no necesita la invitación.
  const a = await fetch('/api/auth/me').then((r) => (r.ok ? r.json() : null)).catch(() => null); if (a?.account?.ficha) $('#wl-invite')?.remove();
}
/** El ejemplo, en movimiento. Se para si no se ve o si se prefiere sin animación. */
async function demo() {
  const cv = $('#wl-cv'), x = example(new Date().getMonth() >= 9 ? new Date().getFullYear() : new Date().getFullYear() - 1), flags = Object.fromEntries(await Promise.all(x.places.map(async (p) => [p.name, await loadImage(flagUrl(p.name))])));
  const scenes = ['portada', 'lugares', 'meses', 'persona', 'invita'].map((id) => ({ id, w: x, palette: '', persona: x.personas[0], imgs: [], pos: [], flags })), tmp = Object.assign(document.createElement('canvas'), { width: cv.width, height: cv.height }), len = scenes.length * HOLD;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { draw(cv, scenes[0]); return; }
  let seen = true, last = 0; new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(cv); const t0 = performance.now();
  const loop = (t) => { if (!cv.isConnected) return; if (seen && t - last > 32) { last = t; frame(cv, tmp, scenes, (Math.max(0, t - t0) / 1000) % len); } requestAnimationFrame(loop); }; frame(cv, tmp, scenes, 0); requestAnimationFrame(loop);
}
/** A quien mira el de otra persona se le invita a hacer el suyo. */
const banner = () => (getMe() === me.id ? '' : `<p class="wl-banner"><span>${getMe() ? 'Estás viendo el Wrapped de otra persona.' : '¿Y tu año en el río?'}</span> <a href="${getMe() ? '/wrapped/' : '/wrapped/?presentacion'}">${getMe() ? 'Ver el mío' : 'Haz el tuyo'}</a></p>`);
let dict; let photos; [cal, people, trips, photos, dict] = await Promise.all([get('calendar'), get('companeros'), get('expediciones'), fetch('/api/companions/public-photos').then((r) => (r.ok ? r.json() : {})).catch(() => ({})), lang === 'es' ? null : fetch(`/i18n/${lang}.json`).then((r) => r.json()).catch(() => null), loadFonts()]);
if (dict) { const { makeTranslator } = await import('/js/i18n-core.js?v=1'), t = makeTranslator(dict); tr = (s) => t.text(s); }
people = people?.map((p) => { const f = photos?.[p.id] || {}; return { ...p, avatar: Object.hasOwn(f, 'avatar') ? f.avatar?.url || null : p.avatar, gallery: Array.isArray(f.gallery) ? f.gallery : [] }; });
setLanguage(lang, tr);
if (!cal || !people) box.innerHTML = '<p>No se ha podido cargar tu resumen. Inténtalo más tarde.</p>';
else {
  // Por defecto, el de quien mira. Si ha entrado con su cuenta, su ficha puede llegar un momento después.
  if (params.has('presentacion')) landing(); else open(params.get('quien') || getMe(), params.get('ano'));
  document.addEventListener('rg:me', (e) => { if (e.detail && !params.get('quien') && !params.has('presentacion') && me?.id !== e.detail) open(e.detail, params.get('ano')); });
}
