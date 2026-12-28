// Tarjeta del Remanso en /guia/: la última salida, con su foto. Los datos se piden al acercarse a ella; si algo falla, se queda el texto que ya trae el HTML.
import { listOf, outings, photosOf, shortDay } from './el-rio-modelo.js';
import { ready } from './idioma.js';
import { bare } from './wrapped-modelo.js';

const card = document.getElementById('remanso-cta');
const get = (f) => fetch(`/data/${f}.json`).then((r) => (r.ok ? r.json() : null));

async function fill() {
  const [cal, people] = await Promise.all([...['calendar', 'companeros'].map(get), ready]), last = cal && people && outings(cal, people)[0];
  if (!last) return;
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
  const line = card.querySelector('[data-last]'), river = document.createElement('span'), when = document.createElement('span');
  river.translate = false; river.textContent = listOf(last.rivers); when.textContent = shortDay(last.d, today);
  line.replaceChildren(river, ' · ', when);
  card.href = `/remanso/?salida=${encodeURIComponent(last.id)}`;
  const [photo] = (await photosOf(last, 1)).photos;
  if (!photo) return;
  const img = new Image(); img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
  img.onload = () => card.querySelector('.rm-cta-img').replaceChildren(img);
  img.src = /^\//.test(photo) ? photo : `${bare(photo)}=w800`;
}
if (card) new IntersectionObserver((l, o) => { if (l.some((x) => x.isIntersecting)) { o.disconnect(); fill().catch(() => {}); } }, { rootMargin: '400px' }).observe(card);
