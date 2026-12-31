// Página de una expedición: el álbum de cada día como galería y, para el equipo, escoger las fotos de la ficha.
import { openGallery } from './gallery.js?v=2';
import { dayLevel, nowLevel, sample, size, swing, viewerPhotos } from './expedicion-modelo.js?v=3';
import { gauge } from './el-rio-caudal.js';
import { LOCALE } from './idioma.js';
import { isTeam } from './equipo.js?v=1';
import { bindCommunity, communityBar, communityBlock, communityStats, supportBlock } from './comunidad.js?v=7';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SHOW = 6, MAX = 12;
const card = document.querySelector('.exp-page .exp-card');
let chosen = JSON.parse(card?.dataset.photos || '[]');
const read = new Map();
const album = (u) => { if (!read.has(u)) read.set(u, fetch(`/api/album?v=3&u=${encodeURIComponent(u)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)); return read.get(u); };
const boxes = [...document.querySelectorAll('.exp-gal[data-albums]')].map((el) => ({ el, albums: JSON.parse(el.dataset.albums), alt: el.dataset.alt || '', list: null }));
const load = async (b) => (b.list ||= viewerPhotos(await Promise.all(b.albums.map(album)), b.alt));

async function paint(b) {
  const list = await load(b);
  if (!list.length || picking) return; // sin fotos queda el enlace al álbum
  const at = sample(list, SHOW, chosen), rest = list.length - at.length;
  b.el.innerHTML = at.map((i, k) => `<button type="button" data-i="${i}" aria-label="Foto ${i + 1}"><img src="${esc(list[i].mosaic)}" alt="" loading="lazy" referrerpolicy="no-referrer">${rest > 0 && k === at.length - 1 ? `<span class="exp-more">+${rest}</span>` : ''}</button>`).join('');
}
for (const b of boxes) b.el.addEventListener('click', (e) => {
  const x = e.target.closest('button[data-i]');
  if (!x || !b.list) return;
  if (picking) { toggle(b.list[x.dataset.i].key); return; }
  openGallery(b.list, Number(x.dataset.i), { albums: b.albums, mosaic: !!x.querySelector('.exp-more') });
});
let picking = null;
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); paint(boxes.find((b) => b.el.parentElement === e.target)); } }), { rootMargin: '400px' });
  boxes.forEach((b) => io.observe(b.el.parentElement)); // la caja, vacía, no se ve
} else boxes.forEach(paint);

// Fotos escogidas: abren el visor.
const strip = document.querySelector('.exp-picked');
strip?.addEventListener('click', (e) => {
  const x = e.target.closest('button[data-i]');
  if (x) openGallery(viewerPhotos([{ photos: chosen.map((u) => ({ u })) }], card.dataset.name), Number(x.dataset.i));
});

// ---------------------------------------------------------------- escoger (solo el equipo; lo comprueba el servidor)
function toggle(u) {
  const i = picking.indexOf(u);
  if (i >= 0) picking.splice(i, 1); else if (picking.length < MAX) picking.push(u);
  mark();
}
function mark() {
  for (const b of boxes) for (const x of b.el.querySelectorAll('button[data-i]')) {
    const n = picking.indexOf(b.list[x.dataset.i].key);
    x.setAttribute('aria-pressed', n >= 0);
    x.querySelector('.exp-n').textContent = n < 0 ? '' : n === 0 ? '★' : n + 1;
  }
  bar.querySelector('b').textContent = `${picking.length} de ${MAX}`;
  bar.querySelector('[data-save]').disabled = !picking.length;
}
let bar;
async function start(btn) {
  btn.disabled = true;
  picking = [...chosen];
  bar = document.createElement('div');
  bar.className = 'exp-bar';
  bar.innerHTML = '<p><b></b> · <span>Toca las fotos. La primera (★) es la portada.</span></p><button type="button" class="btn primary" data-save>Guardar</button><button type="button" class="btn" data-no>Cancelar</button>';
  document.body.append(bar);
  bar.querySelector('[data-no]').onclick = () => stop(btn);
  bar.querySelector('[data-save]').onclick = () => save(btn);
  for (const b of boxes) {
    const list = await load(b);
    if (!picking) return;
    if (list.length) b.el.innerHTML = list.map((p, i) => `<button type="button" data-i="${i}" aria-label="Foto ${i + 1}"><img src="${esc(p.mosaic)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="exp-n"></span></button>`).join('');
  }
  mark();
}
function stop(btn) { picking = null; bar.remove(); btn.disabled = false; boxes.forEach(paint); }
async function save(btn) {
  const p = bar.querySelector('p');
  p.textContent = 'Guardando…';
  const r = await fetch(`/api/picks/exp-${encodeURIComponent(card.id)}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ feature: picking[0], gallery: picking }) }).catch(() => null);
  if (!r?.ok) { p.textContent = (await r?.json().catch(() => null))?.error || 'No se ha podido guardar.'; return; }
  chosen = [...picking];
  const cover = card.querySelector('.exp-img');
  if (cover) cover.src = size(chosen[0], 'w800-h450-c');
  stop(btn);
  btn.textContent = '✓ Guardado. Saldrá para todos en la próxima actualización.';
}
if (isTeam() && boxes.length) fetch('/api/picks/auth', { cache: 'no-store' }).then((r) => {
  if (!r.ok) return;
  const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: '★ Escoger fotos de la ficha' });
  btn.onclick = () => start(btn);
  document.querySelector('.exp-days').before(btn);
}).catch(() => {});

// ---------------------------------------------------------------- valorar y mejorar cada tramo, y apoyar la guía
const forms = [...document.querySelectorAll('.exp-cm[data-sid]')];
for (const el of forms) el.addEventListener('toggle', async () => {
  const box = el.querySelector('.exp-cm-box');
  if (!el.open || box.childElementCount) return;
  // Un tramo remado dos días sale dos veces: su formulario, abierto en un solo sitio (los controles van por id de tramo).
  for (const o of forms) if (o !== el && o.dataset.sid === el.dataset.sid) { o.open = false; o.querySelector('.exp-cm-box').replaceChildren(); }
  box.innerHTML = '<p class="muted">Cargando…</p>';
  const s = await fetch(`/data/sections/${encodeURIComponent(el.dataset.sid)}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!s) { box.innerHTML = '<p class="muted">No se ha podido cargar. Vuelve a intentarlo.</p>'; el.addEventListener('toggle', () => { if (!el.open) box.replaceChildren(); }, { once: true }); return; }
  const d = { ...s, title: `${s.river} · ${s.section}`, url: s.page };
  box.innerHTML = communityBlock(d).replace(' id="comunidad"', '') + communityBar(d, { compact: true });
  bindCommunity(box, d);
});
if (forms.length) communityStats().then(({ r = {} }) => {
  for (const el of forms) { const x = r[el.dataset.sid]; if (x?.[0]) el.querySelector('.exp-avg').textContent = `${String(Math.round(x[1] * 10) / 10).replace('.', ',')} (${x[0]})`; }
});
const support = document.getElementById('exp-support');
if (support) support.outerHTML = supportBlock();

// ---------------------------------------------------------------- caudal de aquel día y de ahora, en el mismo medidor
const json = new Map();
const get = (u) => { if (!json.has(u)) json.set(u, fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null)); return json.get(u); };
async function water(el) {
  const { sid, d } = el.dataset;
  const [r, s] = await Promise.all([get(`/api/flow/day?t=${encodeURIComponent(sid)}&d=${d}`), get(`/data/sections/${encodeURIComponent(sid)}.json`)]);
  const day = dayLevel(r?.readings, s?.flow);
  if (!day) return; // sin lecturas de ese día no se enseña nada
  const n = (v) => v.toLocaleString(LOCALE, { maximumFractionDigits: v < 10 ? 2 : 0 }), sw = swing(day), at = day.key.indexOf(':');
  const draw = (now) => {
    el.innerHTML = `<p class="exp-fl">${gauge(day.x, 'Aquel día')}${now ? gauge(now, 'Ahora') : ''}</p><p class="exp-fl-src">${sw ? `<span>Ese día varió entre</span> ${n(sw[0])} – ${n(sw[1])} ${day.x.on === 'q' ? 'm³/s' : 'm'} · ` : ''}<span>Medidor</span>: ${esc(day.name)}${day.credit ? ` · ${esc(day.credit)}` : ''}${day.note ? `<br>${esc(day.note)}` : ''} <a href="${esc(s.page)}#caudal">Ver el caudal</a></p>`;
    el.hidden = false;
  };
  draw(null);
  const f = await get(`/api/flow/${encodeURIComponent(day.key.slice(0, at))}/${encodeURIComponent(day.key.slice(at + 1))}?days=1`);
  const now = nowLevel(f?.last, day, s?.flow);
  if (now) draw(now);
}
const flows = [...document.querySelectorAll('.exp-flow[data-sid]')];
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); water(e.target.querySelector('.exp-flow')); } }), { rootMargin: '400px' });
  flows.forEach((el) => io.observe(el.parentElement));
} else flows.forEach(water);

// ---------------------------------------------------------------- «Yo estuve»: todo el viaje o un día
const log = [...document.querySelectorAll('.exp-day[data-d]')].map((el) => ({ d: el.dataset.d, id: el.dataset.id }));
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-was]');
  if (!b) return;
  const li = b.closest('.exp-day[data-d]'), one = li ? { d: li.dataset.d, id: li.dataset.id } : null;
  b.disabled = true;
  try {
    const m = await import('./expedicion-estuve.js?v=1');
    const ok = await m.start({ log, name: card.dataset.name, one, onJoin: () => { b.querySelector('span').textContent = '✓ Enviado'; } });
    // Un día sin fotos no está en el Remanso: se aporta con el formulario de siempre.
    if (!ok) location.href = `/proponer/?descenso=${encodeURIComponent((one || log[0]).id)}&dia=${(one || log[0]).d}`;
  } catch { alert('No se ha podido abrir. Prueba otra vez.'); }
  b.disabled = false;
});

// ---------------------------------------------------------------- compartir la expedición
const shareBtn = document.querySelector('[data-share]');
if (shareBtn) shareBtn.onclick = async () => {
  const url = `${location.origin}${location.pathname}`, title = card.dataset.name;
  const text = [`🛶 ${title}`, card.querySelector('.exp-text')?.textContent.trim()].filter(Boolean).join('\n');
  // En el móvil, el menú del teléfono; en el ordenador, que lo tiene escondido o no lo tiene, una ventana con lo de siempre.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const q = encodeURIComponent, d = document.createElement('dialog');
  d.className = 'exp-share-d';
  d.setAttribute('aria-label', 'Compartir');
  const nets = [['WhatsApp', `https://wa.me/?text=${q(`${text}\n${url}`)}`, 'wa'], ['Telegram', `https://t.me/share/url?url=${q(url)}&text=${q(text)}`, 'tg'], ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${q(url)}`, 'fb'], ['X', `https://x.com/intent/post?url=${q(url)}&text=${q(`🛶 ${title}`)}`, 'x']];
  d.innerHTML = `<header><h2>Compartir</h2><form method="dialog"><button aria-label="Cerrar">×</button></form></header><div class="share-row">${nets.map(([n, h, c]) => `<a class="sh sh-${c}" href="${esc(h)}" target="_blank" rel="noopener">${n}</a>`).join('')}<button type="button" class="sh" data-link>Copiar enlace</button></div>`;
  d.querySelector('[data-link]').onclick = async (e) => { const b = e.target; b.textContent = await navigator.clipboard.writeText(url).then(() => '¡Copiado!', () => url); };
  d.onclick = (e) => { if (e.target === d) d.close(); };
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
};
