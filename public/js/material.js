// /material/: filtros de packrafts y de equipo, orden, agrupación y totales (peso y precio) de lo que se ve.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// Packrafts: botones de tipo / «los nuestros».
const bar = $('[data-boat-filter]');
bar?.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  $$('button', bar).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  const v = b.dataset.v;
  $$('#packrafts .mat-card').forEach((c) => { c.hidden = !!v && (v === 'ours' ? c.dataset.ours !== '1' : c.dataset.type !== v); });
});

// Equipo.
const form = $('[data-gear-form]');
const box = $('[data-gear-list]');
const total = $('[data-gear-total]');
const cards = $$('[data-gear-list] .mat-card');
const n = (v) => (v === '' || v == null ? null : Number(v));
const kg = (g) => (g >= 1000 ? `${String(Math.round(g / 100) / 10).replace('.', ',')} kg` : `${Math.round(g)} g`);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function render() {
  if (!form) return;
  const f = Object.fromEntries(new FormData(form));
  const vis = cards.filter((c) => (!f.cat || c.dataset.cat === f.cat) && (!f.use || c.dataset.use === f.use)
    && (!f.list || c.dataset.list.split(/\s*,\s*/).includes(f.list)) && (!f.used || c.dataset.used === '1'));
  const key = {
    order: (c) => n(c.dataset.order) ?? 999,
    price: (c) => n(c.dataset.price) ?? Infinity,
    weight: (c) => n(c.dataset.weight) ?? Infinity,
    rating: (c) => -(n(c.dataset.rating) ?? -1),
    ratio: (c) => (n(c.dataset.price) ?? Infinity) * (n(c.dataset.weight) ?? Infinity),
  }[f.sort || 'order'];
  vis.sort((a, b) => key(a) - key(b));
  const groups = new Map();
  for (const c of vis) {
    const g = f.group === 'brand' ? c.dataset.brand || 'Sin marca' : f.group === 'cat' ? c.dataset.cat : '';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(c);
  }
  box.replaceChildren(...[...groups].map(([g, list]) => {
    const sec = document.createElement('div');
    sec.innerHTML = g ? `<h3 class="mat-group">${esc(g)} <small>${list.length}</small></h3>` : '';
    const grid = document.createElement('div');
    grid.className = 'src-grid';
    grid.append(...list);
    sec.append(grid);
    return sec;
  }));
  if (!vis.length) box.innerHTML = '<p class="muted">Nada con estos filtros.</p>';
  // Totales: útiles con «Lista de viaje» (cantidad × peso y × precio).
  const qty = (c) => n(c.dataset.qty) || 1;
  const w = vis.reduce((t, c) => t + (n(c.dataset.weight) || 0) * qty(c), 0);
  const p = vis.reduce((t, c) => t + (n(c.dataset.price) || 0) * qty(c), 0);
  total.textContent = `${vis.length} ${vis.length === 1 ? 'pieza' : 'piezas'}${w ? ` · peso total ${kg(w)}` : ''}${p ? ` · coste ≈ ${Math.round(p).toLocaleString('es-ES')} €` : ''}`;
}
form?.addEventListener('input', render);
render();
