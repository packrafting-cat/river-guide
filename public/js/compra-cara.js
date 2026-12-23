// Foto o iniciales de una persona en las compras conjuntas. x: { who, avatar?, club? }
import { HIDDEN } from '/js/compra-textos.js?v=5';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COLORS = ['#0d6f6a', '#7a4a00', '#5b3f8c', '#8a2f4b', '#2c5f2d', '#0d4f6c'];
/** Foto si la persona tiene ficha pública con foto; si no, sus iniciales. */
export function face(x) {
  if (x.club) return '<img class="bc-face bc-club" src="/img/favicon.svg" alt="" width="40" height="40">';
  if (/^(https:|\/api\/)/.test(x.avatar)) return `<img class="bc-face" src="${esc(/googleusercontent\.com/.test(x.avatar) ? `${x.avatar.replace(/=[^/=]*$/, '')}=w80-h80-p` : x.avatar)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">`;
  const anon = x.who === HIDDEN, letters = anon ? '?' : x.who.split(' ').filter((w) => /^\p{Lu}/u.test(w)).slice(0, 2).map((w) => w[0]).join('') || x.who[0].toUpperCase();
  return `<span class="bc-face" aria-hidden="true" style="background:${anon ? '#5b6b76' : COLORS[[...x.who].reduce((n, c) => n + c.codePointAt(0), 0) % COLORS.length]}">${esc(letters)}</span>`;
}
