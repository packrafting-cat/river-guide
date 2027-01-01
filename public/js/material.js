// /material/: filtros de packrafts; categorías y orden del equipo. Las listas vienen ya escritas en la página (scripts/index-pages.mjs).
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

// Equipo: categorías y orden (dentro de cada una).
const cats = $('[data-gear-filter]');
const secs = $$('.mat-sec');
function show(v) {
  $$('button', cats).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === v)));
  secs.forEach((s) => { s.hidden = !!v && s.dataset.cat !== v; });
}
cats?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.v); });
$('[data-gear-sort]')?.addEventListener('change', (e) => {
  const k = e.target.value;
  const by = k === 'order' ? (r) => Number(r.dataset.order) : (r) => -Number(r.dataset[k] || 0);
  secs.forEach((s) => $('ul', s).append(...$$('.mat-row', s).sort((a, b) => by(a) - by(b))));
});
