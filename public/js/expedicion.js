// Página de una expedición: el álbum de cada día como galería y, para el equipo, escoger las fotos de la ficha.
import { openGallery } from './gallery.js?v=2';
import { sample, size, viewerPhotos } from './expedicion-modelo.js?v=1';
import { isTeam } from './equipo.js?v=1';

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
