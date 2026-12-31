import { realImage } from './config.js?v=2';
import { abreCapa, cierraCapa } from './atras.js';
import { isTeam } from './equipo.js?v=1';
/**
 * Visor de fotos a pantalla completa (lightbox), preparado para galerías.
 *
 *   openGallery([{ src, thumb, alt, caption, credit }], index)
 *
 * Hoy se usa con una sola foto (la imagen destacada del tramo); cuando haya galería por tramo
 * basta con pasar más elementos: aparecen flechas, contador, teclado (← → Esc) y deslizar.
 */
let root, img, cap, count, prev, next, items = [], at = 0, lastFocus = null, touchX = null, albumes = [], foton = () => {};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function build() {
  root = document.createElement('div');
  root.className = 'lightbox';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Fotos');
  root.innerHTML = `
    <button type="button" class="lb-close" aria-label="Cerrar">×</button>
    <button type="button" class="lb-nav lb-prev" aria-label="Foto anterior">‹</button>
    <figure class="lb-fig">
      <img class="lb-img" alt="" referrerpolicy="no-referrer">
      <figcaption class="lb-cap"></figcaption>
    </figure>
    <button type="button" class="lb-nav lb-next" aria-label="Foto siguiente">›</button>
    <span class="lb-count"></span>
    <span class="lb-albums"></span>
    <button type="button" class="lb-grid-btn" aria-label="Ver en mosaico" title="Mosaico">▦ Mosaico</button>
    <div class="lb-mosaic" hidden></div>`;
  document.body.appendChild(root);
  img = root.querySelector('.lb-img');
  cap = root.querySelector('.lb-cap');
  count = root.querySelector('.lb-count');
  prev = root.querySelector('.lb-prev');
  next = root.querySelector('.lb-next');
  root.querySelector('.lb-close').addEventListener('click', () => (mosaicOpen() && items.length > 1 && !root.dataset.startMosaic ? toggleMosaic(false) : closeGallery()));
  root.querySelector('.lb-grid-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleMosaic(); });
  root.querySelector('.lb-mosaic').addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-i]');
    if (b) { toggleMosaic(false); show(Number(b.dataset.i)); }
  });
  // Solo en los dispositivos del equipo: guardar la foto en la lista Top.
  if (isTeam()) import('./foton.js').then(({ montarFoton }) => {
    const b = document.createElement('button'); b.className = 'lb-foton'; root.append(b);
    foton = montarFoton(b, () => { const it = items[at]; return !root.hidden && it && !it.url ? { url: it.src, donde: it.caption || it.alt } : null; }, () => albumes); foton();
  }).catch(() => {});
  prev.addEventListener('click', (e) => { e.stopPropagation(); show(at - 1); });
  next.addEventListener('click', (e) => { e.stopPropagation(); show(at + 1); });
  root.addEventListener('click', (e) => { if (!mosaicOpen() && (e.target === root || e.target.classList.contains('lb-fig'))) closeGallery(); });
  root.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (touchX == null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) show(at + (dx < 0 ? 1 : -1));
  });
  document.addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (e.key === 'Escape') { if (mosaicOpen() && !root.dataset.startMosaic) toggleMosaic(false); else closeGallery(); return; }
    if (mosaicOpen()) return;
    else if (e.key === 'ArrowLeft') show(at - 1);
    else if (e.key === 'ArrowRight') show(at + 1);
  });
}

const mosaicOpen = () => root && !root.querySelector('.lb-mosaic').hidden;
/** Mosaico con todas las fotos; clic en una la abre en grande. */
function toggleMosaic(force) {
  const m = root.querySelector('.lb-mosaic');
  const open = force ?? m.hidden;
  if (open && !m.childElementCount) {
    m.innerHTML = items.map((it, i) => `<button type="button" data-i="${i}" aria-label="Foto ${i + 1}"><img loading="lazy" src="${esc(it.mosaic || it.thumb || it.src)}" alt="${esc(it.alt || '')}" referrerpolicy="no-referrer"${it.url ? ` onerror="this.parentElement.textContent='Ver foto en Wikiloc'"` : ''}></button>`).join('');
  }
  m.hidden = !open;
  root.classList.toggle('mosaic', open);
  if (open) m.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: 'center' });
}

function show(i) {
  if (!items.length) return;
  at = (i + items.length) % items.length;
  const it = items[at];
  // Muestra al instante la versión pequeña (ya en caché) y cambia a la grande cuando llega.
  img.style.display = '';
  img.onerror = () => { if (items[at] === it && it.url) img.style.display = 'none'; };
  img.src = it.thumb || it.src;
  if (it.thumb && it.thumb !== it.src) {
    const big = new Image();
    big.referrerPolicy = 'no-referrer';
    big.onload = () => { if (items[at] === it) img.src = it.src; };
    big.src = it.src;
  }
  img.alt = it.alt || '';
  cap.innerHTML = [it.caption && esc(it.caption), it.credit && `<small>${esc(it.credit)}</small>`, it.url && /^https:\/\/www\.wikiloc\.com\//.test(it.url) && `<a href="${esc(it.url)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline">Ver original en Wikiloc</a>`].filter(Boolean).join(' ');
  cap.hidden = !it.caption && !it.credit && !it.url;
  const many = items.length > 1;
  prev.hidden = next.hidden = count.hidden = !many;
  root.querySelector('.lb-grid-btn').hidden = !many;
  count.textContent = many ? `${at + 1} / ${items.length}` : '';
  foton();
  if (many) { // precarga la siguiente
    const n = items[(at + 1) % items.length];
    if (n) new Image().src = n.src;
  }
}

// Lo que el equipo ha escondido de la app (/admin/favoritas/) sale del visor aunque el navegador tenga guardada la galería. Se pregunta una vez por página, al abrirlo.
let ocultas = null, preguntado = null;
const seVe = (x) => !ocultas?.size || !ocultas.has(String(x.src).replace(/=[^/=]*$/, '').slice(-14));
function quitarOcultas() {
  preguntado ||= fetch('/api/fotos/ocultas').then((r) => r.json()).then((j) => { ocultas = new Set(j.k); }).catch(() => {});
  preguntado.then(() => {
    if (root.hidden || items.every(seVe)) return;
    const ahora = items[at], mosaico = mosaicOpen(); items = items.filter(seVe); if (!items.length) { closeGallery(); return; }
    root.querySelector('.lb-mosaic').innerHTML = ''; show(Math.max(0, items.indexOf(ahora))); toggleMosaic(mosaico);
  });
}

export function openGallery(list, index = 0, { mosaic = false, albums = [] } = {}) {
  if (!root) build();
  root.querySelector('.lb-albums').innerHTML = (albums || []).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">Álbum completo${albums.length > 1 ? ` ${i + 1}` : ''} en Google Fotos ↗</a>`).join('');
  const elegida = (list || [])[index]; items = (list || []).filter((x) => x && x.src && seVe(x));
  if (!items.length) return;
  index = Math.max(0, items.indexOf(elegida));
  albumes = albums || [];
  lastFocus = document.activeElement;
  root.hidden = false;
  abreCapa('fotos', hideGallery);
  document.documentElement.classList.add('lb-open');
  root.querySelector('.lb-mosaic').innerHTML = '';
  toggleMosaic(false);
  show(index);
  if (mosaic && items.length > 1) { root.dataset.startMosaic = ''; toggleMosaic(true); } else delete root.dataset.startMosaic;
  root.querySelector('.lb-close').focus();
  if (!ocultas) quitarOcultas();
}

export function closeGallery() {
  if (!root || root.hidden) return;
  hideGallery(); cierraCapa('fotos');
}
function hideGallery() {
  root.hidden = true;
  img.removeAttribute('src');
  document.documentElement.classList.remove('lb-open');
  lastFocus?.focus?.();
}

/**
 * Fotos de un tramo para el visor: la destacada y la galería elegida en el asistente
 * (d.gallery = URLs directas de Google Fotos sin sufijo de tamaño).
 */
export function tramoPhotos(d) {
  const alt = d.imageAlt || `${d.river} – ${d.section}`;
  const base = (u) => String(u || '').replace(/=[^/=]*$/, '');
  const list = [];
  const google = (u) => /^https:\/\/lh3\.googleusercontent\.com\//.test(u || '');
  if (realImage(d.image)) list.push({ src: d.imageFull || d.image, thumb: d.image, mosaic: google(d.image) ? `${base(d.image)}=w400-h300-c` : d.image, alt, caption: d.imageCaption || alt, key: base(d.image) });
  for (const u of d.gallery || []) {
    if (u && typeof u === 'object' && /^https:\/\//.test(u.src || '') && !list.some(x => x.key === u.src)) {
      list.push({ src: u.src, thumb: u.thumb || u.src, mosaic: u.thumb || u.src, alt: u.caption || alt, caption: u.caption, credit: u.credit, url: u.url, key: u.src });
      continue;
    }
    if (typeof u !== 'string' || list.some((x) => x.key === u)) continue;
    list.push(google(u) ? { src: `${u}=w2048-h2048-no-gm`, thumb: `${u}=w800-h800-no-gm`, mosaic: `${u}=w400-h300-c`, alt, key: u } : { src: u, thumb: u, mosaic: u, alt, key: u });
  }
  return list;
}
