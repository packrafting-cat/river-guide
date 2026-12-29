// Foto en grande, con anterior y siguiente, para ver bien quién sale antes de elegirla.
import { montarFoton } from '/js/foton.js';

const d = document.createElement('dialog');
d.className = 'vis'; d.setAttribute('aria-label', 'Foto en grande');
d.innerHTML = `<div class="vis-top"><span class="vis-n" role="status"></span><button type="button" data-close>Cerrar</button></div>
  <div class="vis-img"><img alt="" referrerpolicy="no-referrer"><button type="button" class="vis-go" data-step="-1" aria-label="Foto anterior">‹</button><button type="button" class="vis-go" data-step="1" aria-label="Foto siguiente">›</button></div>
  <div class="vis-acts"><button type="button" class="vis-foton" hidden></button><button type="button" data-mark></button><button type="button" class="go" data-use>Usar de avatar</button></div>`;
document.body.append(d);
const $ = (s) => d.querySelector(s), img = $('img');
let o = null, at = 0;
// La lista Top del equipo, la misma que en el visor de la guía.
const foton = montarFoton($('.vis-foton'), () => { const p = o?.list[at]; return p ? { url: o.src(p), ...(p.w && p.h ? { w: p.w, h: p.h, t: p.t } : {}), album: p.album, donde: o.donde?.(p) } : null; });
function paint() {
  const p = o.list[at], big = o.src(p);
  img.src = o.thumb(p); // la pequeña ya está cargada: se ve algo mientras llega la grande
  const full = new Image(); full.referrerPolicy = 'no-referrer'; full.onload = () => { if (o?.list[at] === p) img.src = big; }; full.src = big;
  $('.vis-n').textContent = [`${at + 1} de ${o.list.length}`, o.note?.(p)].filter(Boolean).join(' · ');
  $('[data-use]').textContent = o.useText?.(p) || 'Usar de avatar';
  $('[data-step="-1"]').disabled = at === 0; $('[data-step="1"]').disabled = at === o.list.length - 1;
  star(); foton();
}
function star() { const y = o.marked(o.list[at]); $('[data-mark]').textContent = y ? '★ Candidata' : '☆ Candidata'; $('[data-mark]').setAttribute('aria-pressed', String(y)); }
const step = (n) => { if (o.list[at + n]) { at += n; paint(); } };
d.onclick = (e) => {
  const b = e.target.closest('button'); if (!b) { if (e.target === d) d.close(); return; }
  if (b.dataset.step) step(Number(b.dataset.step));
  if (b.hasAttribute('data-close')) d.close();
  if (b.hasAttribute('data-mark')) { o.mark(o.list[at]); star(); }
  if (b.hasAttribute('data-use')) { const p = o.list[at], { use } = o; d.close(); use(p); }
};
d.onkeydown = (e) => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (n) { e.preventDefault(); step(n); } };
let x0 = null;
$('.vis-img').addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
$('.vis-img').addEventListener('touchend', (e) => { const dx = x0 === null ? 0 : e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); });
d.addEventListener('close', () => { o = null; img.removeAttribute('src'); });
/** list: fotos · at: por cuál empezar · src, thumb(p): direcciones · marked(p), mark(p): candidata · use(p): elegirla · useText(p), note(p): el texto de ese botón y lo que se dice de la foto. */
export function view(opts) { o = opts; at = opts.at; paint(); d.showModal(); }
