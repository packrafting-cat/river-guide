/**
 * Visor de fotos a pantalla completa (lightbox), preparado para galerías.
 *
 *   openGallery([{ src, thumb, alt, caption, credit }], index)
 *
 * Hoy se usa con una sola foto (la imagen destacada del tramo); cuando haya galería por tramo
 * basta con pasar más elementos: aparecen flechas, contador, teclado (← → Esc) y deslizar.
 */
let root, img, cap, count, prev, next, items = [], at = 0, lastFocus = null, touchX = null;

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
    <span class="lb-count"></span>`;
  document.body.appendChild(root);
  img = root.querySelector('.lb-img');
  cap = root.querySelector('.lb-cap');
  count = root.querySelector('.lb-count');
  prev = root.querySelector('.lb-prev');
  next = root.querySelector('.lb-next');
  root.querySelector('.lb-close').addEventListener('click', closeGallery);
  prev.addEventListener('click', (e) => { e.stopPropagation(); show(at - 1); });
  next.addEventListener('click', (e) => { e.stopPropagation(); show(at + 1); });
  root.addEventListener('click', (e) => { if (e.target === root || e.target.classList.contains('lb-fig')) closeGallery(); });
  root.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (touchX == null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) show(at + (dx < 0 ? 1 : -1));
  });
  document.addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (e.key === 'Escape') closeGallery();
    else if (e.key === 'ArrowLeft') show(at - 1);
    else if (e.key === 'ArrowRight') show(at + 1);
  });
}

function show(i) {
  if (!items.length) return;
  at = (i + items.length) % items.length;
  const it = items[at];
  // Muestra al instante la versión pequeña (ya en caché) y cambia a la grande cuando llega.
  img.src = it.thumb || it.src;
  if (it.thumb && it.thumb !== it.src) {
    const big = new Image();
    big.referrerPolicy = 'no-referrer';
    big.onload = () => { if (items[at] === it) img.src = it.src; };
    big.src = it.src;
  }
  img.alt = it.alt || '';
  cap.innerHTML = [it.caption && esc(it.caption), it.credit && `<small>${esc(it.credit)}</small>`].filter(Boolean).join(' ');
  cap.hidden = !it.caption && !it.credit;
  const many = items.length > 1;
  prev.hidden = next.hidden = count.hidden = !many;
  count.textContent = many ? `${at + 1} / ${items.length}` : '';
  if (many) { // precarga la siguiente
    const n = items[(at + 1) % items.length];
    if (n) new Image().src = n.src;
  }
}

export function openGallery(list, index = 0) {
  if (!root) build();
  items = (list || []).filter((x) => x && x.src);
  if (!items.length) return;
  lastFocus = document.activeElement;
  root.hidden = false;
  document.documentElement.classList.add('lb-open');
  show(index);
  root.querySelector('.lb-close').focus();
}

export function closeGallery() {
  if (!root || root.hidden) return;
  root.hidden = true;
  img.removeAttribute('src');
  document.documentElement.classList.remove('lb-open');
  lastFocus?.focus?.();
}
