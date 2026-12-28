/**
 * Galería de la ficha: fotos de los descensos que tienen un álbum distinto del de la ficha (lo escribe scripts/section-pages.mjs).
 * Las miniaturas se leen del álbum al acercarse a la galería; si no se puede, queda la fecha con su enlace.
 */
import { openGallery } from './gallery.js?v=2';

const NEW_DAYS = 45;
/** ¿El descenso es de las últimas semanas? */
export const isNew = (d, now = Date.now()) => { const t = now - Date.parse(`${d}T12:00:00Z`); return t > -864e5 && t < NEW_DAYS * 864e5; };

export function mountTramoDays({ title }) {
  const box = document.querySelector('.tr-dias');
  if (!box) return;
  const days = [...box.querySelectorAll('.tr-dia')];
  for (const el of days) el.querySelector('.tr-nuevo').hidden = !isNew(el.dataset.d);
  const fill = () => days.forEach((el) => paint(el, title).catch(() => {}));
  if (!window.IntersectionObserver) { fill(); return; }
  const io = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { io.disconnect(); fill(); } }, { rootMargin: '600px' });
  io.observe(box);
}
async function paint(el, title) {
  const albums = JSON.parse(el.dataset.albums || '[]');
  if (!albums.length) return;
  const { photosOf } = await import('./el-rio-modelo.js');
  const { photos } = await photosOf({ id: `tramo-${el.dataset.d}`, d: el.dataset.d, albums, photos: [], only: el.dataset.only === '1' }, 30);
  if (!photos.length) return;
  const list = photos.map((u) => ({ src: `${u}=w2048-h2048-no-gm`, thumb: `${u}=w800-h800-no-gm`, alt: title, mosaic: `${u}=w400-h300-c` }));
  const gal = el.querySelector('.tr-gal-dia');
  gal.replaceChildren(...list.slice(0, 6).map((p, i) => {
    const b = document.createElement('button'), img = document.createElement('img');
    b.type = 'button'; b.setAttribute('aria-label', `Foto ${i + 1}`);
    img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.alt = title; img.src = p.mosaic;
    b.append(img); b.onclick = () => openGallery(list, i, { albums });
    return b;
  }));
  gal.hidden = false;
}
