// /compartir/: de una salida, algo listo para enviar. Historia, reel, post o WhatsApp, con sus fotos, su texto y su hora.
// Todo se hace en el dispositivo. Las fotos del móvil no se suben a ningún sitio.
import { outings, photosOf } from '/js/el-rio-modelo.js';
import { FORMATS, whatsappText, instagramText, slots, reminder, recent, day, title as nameOf } from '/js/compartir-modelo.js';
import { paint } from '/js/compartir-lienzo.js';
import { bare, isUsable } from '/js/wrapped-modelo.js';
import { loadFonts, loadImage, photoUrl } from '/js/wrapped-lienzo.js';
import { canRecord, makeVideo, seconds } from '/js/wrapped-video.js';
import { MUSIC } from '/js/wrapped-musica.js';
import { getMe } from '/js/me.js?v=2';
import { PREFIX, T, ready } from '/js/idioma.js';
import { isTeam } from '/js/equipo.js?v=1';
import { toNets } from '/js/a-redes.js?v=1';

const box = document.querySelector('#compartir'), $ = (s) => box.querySelector(s), params = new URLSearchParams(location.search), q = encodeURIComponent;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null), thumb = (u, n) => (/^(blob:|\/)/.test(u) ? u : `${bare(u)}=w${n}-h${n}-c`);
let o = null, pool = [], pick = [], format = 'story', note = '', title = '', music = 'ritmo', files = [], turn = 0, timer = 0, making = null, film = null, track = null, faces = [], edited = {};

await Promise.all([loadFonts(), ready]);
const [cal, people0, pub] = await Promise.all([get('/data/calendar.json'), get('/data/companeros.json'), get('/api/companions/public-photos')]);
const people = (people0 || []).map((p) => { const f = pub?.[p.id]; return { ...p, avatar: f && Object.hasOwn(f, 'avatar') ? f.avatar?.url || null : p.avatar }; }), names = new Map(people.map((p) => [p.id, p])), posts = cal ? outings(cal, people) : [];
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
const say = (t) => { const m = $('#cm-msg'); if (m) m.textContent = t; };
const saveFile = (f) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); };
const can = (list) => { try { return !!navigator.canShare?.({ files: list }); } catch { return false; } };
const key = () => `rg-compartir-${o.id}`;
const keep = () => { try { localStorage.setItem(key(), JSON.stringify({ format, note, title, music, pick: pick.filter((u) => !/^blob:/.test(u)) })); } catch { /* sin almacenamiento */ } };

// ------------------------------------------------------------- elegir salida
function choose() {
  history.replaceState(null, '', location.pathname); const me = getMe(), mine = recent(posts, me && names.has(me) ? me : '', today()), last = mine[0], ago = last && Math.round((Date.parse(today()) - Date.parse(last.d)) / 864e5);
  const row = (p) => `<button type="button" class="cm-out" data-id="${esc(p.id)}">${p.photos[0] && !p.albums.length ? `<img src="${esc(thumb(p.photos[0], 160))}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<i aria-hidden="true">🛶</i>'}<span><b>${esc(nameOf(p))}</b><small>${esc([T(p.rg || p.c), day(p.d)].join(' · '))}</small></span></button>`;
  box.innerHTML = `<section class="cm-hi"><h2>${!last ? '¿Has remado últimamente?' : ago === 0 ? '¿Qué tal hoy en el río?' : ago === 1 ? '¿Qué tal ayer en el río?' : '¿Has remado últimamente?'}</h2><p>Elige la salida y te preparamos una historia, un reel, un post o un mensaje de WhatsApp.</p></section>
    <div class="cm-list">${(mine.length ? mine : posts).slice(0, 6).map(row).join('')}</div>
    <details class="cm-new"${mine.length ? '' : ' open'}><summary>Otra salida, con las fotos de mi móvil</summary><form id="cm-form"><label>Río<input name="r" required maxlength="40" autocomplete="off"></label><label>Tramo<input name="s" maxlength="60" autocomplete="off"></label><label>Dónde<input name="rg" maxlength="40" placeholder="Galicia" autocomplete="off"></label><div class="cm-two"><label>Día<input name="d" type="date" required value="${today()}" max="${today()}"></label><label>Km<input name="km" inputmode="decimal" maxlength="6"></label></div><div class="cm-two"><label>Grado<input name="g" maxlength="8" placeholder="II-III"></label><label>Con quién<input name="w" maxlength="120" placeholder="Luis, Raquel"></label></div><button class="btn primary">Seguir</button><p class="muted">Esto solo prepara la publicación. Para que cuente en la guía, <a href="/proponer/?descenso">apunta el descenso</a>.</p></form></details>
    ${mine.length ? `<details class="cm-new"><summary>Una salida de hace más tiempo</summary><input type="search" id="cm-q" placeholder="Río o año…" aria-label="Buscar una salida" autocomplete="off"><div class="cm-list" id="cm-old"></div></details>` : ''}`;
  box.querySelectorAll('.cm-list [data-id]').forEach((b) => { b.onclick = () => open(b.dataset.id); const p = posts.find((x) => x.id === b.dataset.id); if (p.albums.length) photosOf(p, 40).then(({ photos: l }) => { if (l[0]) b.querySelector('i')?.replaceWith(Object.assign(new Image(), { alt: '', referrerPolicy: 'no-referrer', src: thumb(l[0], 160) })); }); });
  const f = $('#cm-q'); if (f) { const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), paintOld = () => { const t = plain(f.value.trim()); $('#cm-old').innerHTML = posts.filter((p) => plain(`${p.rivers.join(' ')} ${p.d} ${p.rg} ${p.c}`).includes(t)).slice(0, 12).map(row).join('') || 'No hay ninguna.'; $('#cm-old').querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => open(b.dataset.id); }); }; f.oninput = paintOld; paintOld(); }
  $('#cm-form').onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)), km = Number(String(v.km).replace(',', '.')); begin({ id: `nueva-${v.d}`, d: v.d, c: '', rg: v.rg.trim(), rivers: [v.r.trim()], km: km > 0 && km < 1000 ? km : 0, grade: v.g.trim(), who: [], others: 0, crew: v.w.split(/\s*,\s*/).filter(Boolean), photos: [], albums: [], sections: v.s.trim() ? [{ id: '', s: v.s.trim() }] : [] }); };
}
function open(id) { const p = posts.find((x) => x.id === id); if (!p) { choose(); return; } const who = [...p.who].sort((a, b) => !!names.get(b)?.avatar - !!names.get(a)?.avatar); begin({ ...p, who, crew: who.map((w) => names.get(w)?.name).filter(Boolean) }); }
async function begin(x) {
  o = { ...x, sections: x.sections.filter((s) => s.id || x.sections.length === 1) }; pool = o.albums.length ? [] : [...o.photos]; pick = pool.slice(0, 1); note = title = ''; edited = {}; track = null; faces = []; history.replaceState(null, '', x.id.startsWith('nueva-') ? location.pathname : `?${new URLSearchParams({ salida: o.id })}`);
  try { const s = JSON.parse(localStorage.getItem(key())); if (s) { if (FORMATS[s.format]) format = s.format; note = String(s.note || '').slice(0, 280); title = String(s.title || '').slice(0, 40); if (MUSIC[s.music]) music = s.music; if (Array.isArray(s.pick)) pick = s.pick.filter(isUsable); } } catch { /* nada guardado */ }
  if (FORMATS[params.get('formato')]) format = params.get('formato');
  screen(); const mine = o, saved = pick.length > 1;
  const [t, own] = await Promise.all([o.sections[0]?.id ? get(`/data/tracks/${q(o.sections[0].id)}.json`) : null, o.albums.length ? photosOf(o, 40) : { photos: o.photos }]); if (o !== mine) return;
  track = t?.coords || null; faces = await Promise.all(o.who.slice(0, 5).map((w) => { const a = names.get(w)?.avatar; return a && isUsable(a) ? loadImage(photoUrl(/^\//.test(a) ? a : bare(a))) : null; }));
  pool = [...new Set([...pool, ...own.photos])]; if (!saved) pick = pickEven(pool, FORMATS[format].photos); photos(); redo();
}
const pickEven = (l, n) => { const step = Math.max(1, l.length / n); return [...new Set(Array.from({ length: Math.min(n, l.length) }, (_, i) => l[Math.floor(i * step)]))]; };

// ------------------------------------------------------------- preparar
const F = () => FORMATS[format];
function scenes() { // portada con la primera foto; las demás, a pantalla completa
  const f = F(), use = pick.slice(0, f.photos), out = []; for (const id of f.slides) { if (id === 'foto') use.slice(1).forEach((u, i) => out.push({ id, u, n: i, span: 0.5 })); else out.push({ id, u: id === 'cierre' ? use.at(-1) : use[0], span: id === 'cierre' ? 0.75 : 1 }); }
  return out;
}
const full = async (s) => ({ ...s, o, H: F().h, title, faces, track, paint, img: s.u ? await loadImage(photoUrl(s.u)) : null, w: { person: { id: o.id }, months: Array.from({ length: 12 }, (_, i) => 1 + ((o.id.charCodeAt(i % o.id.length) * (i + 3)) % 11)) } });
const texts = () => ({ whatsapp: whatsappText(o, note), otros: instagramText(o, note) }), textKey = () => (format === 'whatsapp' ? 'whatsapp' : 'otros'), text = () => edited[textKey()] ?? texts()[textKey()];
function screen() {
  const S = slots();
  box.innerHTML = `<p><button type="button" class="btn" id="cm-back">← Otra salida</button></p><h2 class="cm-t">${esc(nameOf(o))} <small>${esc(day(o.d))}</small></h2>
    <div class="cm-fmt" role="radiogroup" aria-label="Formato">${Object.entries(FORMATS).map(([k, f]) => `<label><input type="radio" name="cm-f" value="${k}"${k === format ? ' checked' : ''}><b>${f.name}</b><small>${f.hint}</small></label>`).join('')}</div>
    <div class="cm-grid"><div class="cm-prev" id="cm-prev"></div><div class="cm-side">
      <section><h3>Fotos <small id="cm-n"></small></h3><p class="muted">Tócalas en el orden en que quieras que salgan.</p><div class="cm-pics" id="cm-pics"></div><label class="btn cm-add">Añadir fotos del móvil<input type="file" accept="image/*" multiple></label></section>
      <section><h3>Texto</h3><label class="cm-l">Una frase tuya (opcional)<input id="cm-note" maxlength="280" value="${esc(note)}" placeholder="Agua fría y sol. Repetimos."></label><label class="cm-l" id="cm-tl">Titular de la portada<input id="cm-title" maxlength="40" value="${esc(title)}" placeholder="${esc(nameOf(o))}"></label><label class="cm-l">Texto que se copia<textarea id="cm-text" rows="9"></textarea></label></section>
      <section class="cm-go"><div id="cm-video"></div><button type="button" class="btn primary" id="cm-send"></button><div class="cm-two"><button type="button" class="btn" id="cm-copy">Copiar el texto</button><button type="button" class="btn" id="cm-down">Descargar</button></div>${isTeam() ? '<button type="button" class="btn" id="cm-nets">Programar en redes</button>' : ''}<p id="cm-msg" role="status"></p></section>
      <section class="cm-when"><h3>${S.late ? 'A estas horas lo verá poca gente' : '¿Mejor otro día?'}</h3><p>Déjalo listo ahora y te avisamos para publicarlo. Tus elecciones se guardan en este móvil.</p><div class="cm-slots">${S.list.map((s, i) => `<button type="button" class="btn" data-slot="${i}">${s.label}</button>`).join('')}</div><div id="cm-rem"></div>
        <details><summary>Programarlo con Metricool</summary><ol><li>Pulsa «Compartir» y elige Metricool, si tienes la app. Si no aparece, usa «Descargar».</li><li>Pega el texto, que ya va copiado.</li><li>Elige día y hora allí.</li></ol><a class="btn" href="https://app.metricool.com/planner" target="_blank" rel="noopener">Abrir Metricool</a></details></section></div></div>`;
  if ($('#cm-nets')) $('#cm-nets').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; say('Preparando el borrador…'); try { await toNets({ kind: format === 'story' ? 'story' : 'post', text: format === 'story' ? '' : text(), link: o.sections[0]?.id ? `/t/${o.sections[0].id}/` : '', files }); } catch (x) { say(x.message); b.disabled = false; } }; // el equipo: a /admin/redes/
  $('#cm-back').onclick = () => { stop(); choose(); };
  box.querySelectorAll('[name=cm-f]').forEach((r) => { r.onchange = () => { const all = pick.length >= Math.min(pool.length, F().photos); format = r.value; if (all) pick = pickEven(pool, F().photos); photos(); redo(); }; });
  $('#cm-note').oninput = (e) => { note = e.target.value.trim(); edited = {}; redo(); }; $('#cm-title').oninput = (e) => { title = e.target.value.trim(); redo(); }; $('#cm-text').oninput = (e) => { edited[textKey()] = e.target.value; };
  $('.cm-add input').onchange = async (e) => { const add = []; for (const f of e.target.files) { const u = URL.createObjectURL(f); if (await loadImage(u)) add.push(u); } if (!add.length) say('No se ha podido abrir ninguna foto. Prueba con JPG.'); pool = [...add, ...pool]; pick = [...add, ...pick].slice(0, F().photos); e.target.value = ''; photos(); redo(); };
  $('#cm-copy').onclick = async () => say(await copy() ? 'Texto copiado.' : 'No se ha podido copiar.'); $('#cm-send').onclick = send; $('#cm-down').onclick = () => { (film ? [film] : files).forEach((f, i) => setTimeout(() => saveFile(f), i * 350)); copy(); say('Descargando. El texto ya va copiado.'); };
  box.querySelectorAll('[data-slot]').forEach((b) => { b.onclick = () => { const s = S.list[b.dataset.slot], back = `${location.origin}${PREFIX}/compartir/?${new URLSearchParams({ ...(o.id.startsWith('nueva-') ? {} : { salida: o.id }), formato: format })}`, r = reminder(o, s.at, back), url = URL.createObjectURL(new Blob([r.ics], { type: 'text/calendar' })); keep(); $('#cm-rem').innerHTML = `<p><b>${s.label}.</b> Añade el aviso a tu calendario:</p><div class="cm-two"><a class="btn primary" href="${esc(r.google)}" target="_blank" rel="noopener">Google Calendar</a><a class="btn" href="${url}" download="publicar.ics">Otro calendario</a></div>`; }; });
  photos(); redo();
}
const copy = () => navigator.clipboard?.writeText(text()).then(() => true, () => false) ?? false;
function photos() {
  const el = $('#cm-pics'); if (!el) return; const max = F().photos; el.innerHTML = pool.map((u) => { const n = pick.slice(0, max).indexOf(u); return `<button type="button" data-u="${esc(u)}" aria-pressed="${n >= 0}" aria-label="${n >= 0 ? T('Foto, la {n}', { n: n + 1 }) : 'Foto'}"><img src="${esc(thumb(u, 200))}" alt="" loading="lazy" referrerpolicy="no-referrer">${n >= 0 ? `<b>${n + 1}</b>` : ''}</button>`; }).join('') || (o.albums.length ? 'Buscando las fotos de la salida…' : 'Añade las de tu móvil.');
  $('#cm-n').textContent = pool.length ? T('{n} de {m} como mucho', { n: Math.min(pick.length, max), m: max }) : '';
  el.querySelectorAll('[data-u]').forEach((b) => { b.onclick = () => { const u = b.dataset.u; pick = pick.slice(0, max); if (pick.includes(u)) pick = pick.filter((x) => x !== u); else if (pick.length < max) pick.push(u); else { say(T('En este formato caben {n} fotos. Quita una antes.', { n: max })); return; } photos(); redo(); }; });
}
function stop() { making?.abort(); making = null; film = null; clearTimeout(timer); turn++; }
/** Rehace las imágenes tras cada cambio. Se preparan antes de tocar «Compartir», que solo funciona justo después del toque. */
function redo() {
  stop(); files = []; keep(); const f = F(), t = $('#cm-text'); if (!t) return; if (edited[textKey()] === undefined) t.value = text(); $('#cm-tl').hidden = format === 'whatsapp'; button(); videoBox(); say('');
  const mine = turn; timer = setTimeout(async () => {
    const prev = $('#cm-prev');
    if (format === 'whatsapp') { prev.innerHTML = `<div class="cm-wa"><div class="cm-wag n${Math.min(4, pick.length)}">${pick.slice(0, 4).map((u, i) => `<span>${i === 3 && pick.length > 4 ? `<em>+${pick.length - 4}</em>` : ''}<img src="${esc(thumb(u, 400))}" alt="" referrerpolicy="no-referrer"></span>`).join('')}</div><p>${esc(text()).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/(^|\n)_([^_\n]+)_/g, '$1<i>$2</i>').replace(/\n/g, '<br>')}</p></div>`;
      const out = []; for (const [i, u] of pick.slice(0, f.photos).entries()) { const img = await loadImage(photoUrl(u)); if (mine !== turn) return; if (img) { const z = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * z), height: Math.round(img.naturalHeight * z) }); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); out.push(await file(c, i)); } } if (mine === turn) { files = out; button(); } return; }
    const all = scenes(), out = [], seen = document.createDocumentFragment();
    for (const [i, s] of all.entries()) { const c = Object.assign(document.createElement('canvas'), { width: f.w, height: f.h }), x = await full(s); if (mine !== turn) return; paint(c, { ...x, t: null }); c.setAttribute('role', 'img'); c.setAttribute('aria-label', T('Lámina {n} de {m}', { n: i + 1, m: all.length })); const small = Object.assign(document.createElement('canvas'), { width: 432, height: Math.round(432 * f.h / f.w) }); small.getContext('2d').drawImage(c, 0, 0, small.width, small.height); seen.append(small); if (!f.video) out.push(await file(c, i)); c.width = 0; }
    if (mine !== turn) return; prev.innerHTML = `<div class="cm-strip" tabindex="0" role="group" aria-label="Vista previa"></div><p class="muted">${T(f.video ? '{n} escenas. Desliza para verlas.' : '{n} láminas. Desliza para verlas.', { n: all.length })}</p>`; prev.firstChild.append(seen); files = out; button();
  }, 350);
}
const file = (c, i) => new Promise((ok) => { c.toBlob((b) => ok(new File([b], `${o.d}-${o.rivers[0].toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${format}-${i + 1}.jpg`, { type: 'image/jpeg' })), 'image/jpeg', 0.92); });
function button() {
  const b = $('#cm-send'), f = F(), n = files.length, list = film ? [film] : files, native = can(list.length ? list.slice(0, 10) : [new File(['x'], 'a.jpg', { type: 'image/jpeg' })]); b.hidden = !!f.video && !film; const nets = $('#cm-nets'); if (nets) { nets.hidden = !['story', 'post'].includes(format); nets.disabled = !n; } $('#cm-down').disabled = !list.length; b.disabled = !list.length;
  b.textContent = f.video ? (native ? 'Compartir el vídeo' : 'Descargar el vídeo') : !n ? (pick.length ? 'Preparando…' : 'Elige alguna foto') : T(`${native ? 'Compartir' : 'Descargar'} ${n === 1 ? 'la imagen' : `las {n} ${format === 'whatsapp' ? 'fotos' : 'láminas'}`}${native && format === 'whatsapp' ? ' con el texto' : ''}`, { n });
}
async function send() {
  const list = (film ? [film] : files).slice(0, 10), t = text(); if (!list.length) return; copy(); // muchas apps se quedan solo con las fotos: el texto va siempre copiado
  if (!can(list)) { list.forEach((f, i) => setTimeout(() => saveFile(f), i * 350)); say('Descargando. El texto ya va copiado: pégalo al publicar.'); return; }
  try { await navigator.share({ files: list, ...(format === 'whatsapp' ? { text: t } : {}) }); say(format === 'whatsapp' ? 'Si el texto no ha salido con las fotos, pégalo: ya va copiado.' : 'El texto va copiado: pégalo al publicar.'); } catch (e) { if (e.name !== 'AbortError') { list.forEach((f, i) => setTimeout(() => saveFile(f), i * 350)); say('No se ha podido abrir el menú de compartir, así que se ha descargado.'); } }
}
function videoBox() {
  const v = $('#cm-video'); v.innerHTML = ''; if (!F().video) return; if (!canRecord()) { v.innerHTML = '<p>Este navegador no puede crear vídeos. Prueba con Chrome o Safari, o usa «Historia».</p>'; return; }
  v.innerHTML = `<fieldset class="cm-mus"><legend>Música, compuesta aquí y sin derechos de nadie</legend>${Object.entries(MUSIC).map(([k, n]) => `<label><input type="radio" name="cm-m" value="${k}"${k === music ? ' checked' : ''}>${n}</label>`).join('')}</fieldset><button type="button" class="btn primary" id="cm-make"${pick.length ? '' : ' disabled'}>${T('Crear el reel ({n} s)', { n: seconds(scenes()) })}</button>`;
  v.querySelectorAll('[name=cm-m]').forEach((r) => { r.onchange = () => { music = r.value; keep(); }; }); $('#cm-make').onclick = record;
}
async function record() {
  const v = $('#cm-video'), ctl = making = new AbortController(), ctx = music !== 'no' && 'AudioContext' in window ? new AudioContext() : null; clearTimeout(timer);
  v.innerHTML = '<p>Creando el reel… <b>0 %</b></p><progress max="1" value="0" aria-label="Creando el reel"></progress><p class="muted">No cambies de pantalla.</p><button type="button" class="btn-link">Cancelar</button>'; v.querySelector('button').onclick = () => { stop(); redo(); };
  try {
    const { blob } = await makeVideo(await Promise.all(scenes().map(full)), { signal: ctl.signal, music, ctx, progress: ({ p, step }) => { if (making !== ctl || step === 'musica') return; v.querySelector('b').textContent = `${Math.round(p * 100)} %`; v.querySelector('progress').value = p; } }); if (making !== ctl) return; making = null;
    film = new File([blob], `${o.d}-reel.${/mp4/.test(blob.type) ? 'mp4' : 'webm'}`, { type: blob.type }); v.innerHTML = `<video src="${URL.createObjectURL(blob)}" controls playsinline loop></video>`; button();
  } catch (e) { if (making === ctl) { making = null; videoBox(); say('No se ha podido crear el vídeo. Prueba con menos fotos o usa «Historia».'); } } finally { ctx?.close().catch(() => {}); }
}
if (!cal) box.innerHTML = '<p>No se han podido cargar las salidas. Inténtalo más tarde.</p>'; else if (params.get('salida')) open(params.get('salida')); else choose();
