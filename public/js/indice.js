// Filtro en vivo de los índices de ríos y tramos (páginas estáticas /rios/ y /tramos/).
const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const input = document.getElementById('idx-q');
const out = document.getElementById('idx-n');
const items = [...document.querySelectorAll('[data-q]')];
const groups = [...document.querySelectorAll('[data-group]')];
const empty = document.querySelector('.idx-empty');
const isRivers = !!document.querySelector('details.river');
const total = out ? out.textContent : '';

function apply() {
  const words = norm(input.value).split(/\s+/).filter(Boolean);
  let n = 0;
  for (const el of items) {
    const ok = words.every((w) => el.dataset.q.includes(w));
    el.hidden = !ok;
    if (ok) n++;
    if (isRivers) el.open = words.length > 0 && ok && n <= 12;
  }
  for (const g of groups) g.hidden = !g.querySelector('[data-q]:not([hidden])');
  if (empty) empty.hidden = n > 0;
  if (out) out.textContent = words.length ? `${n} de ${total}` : total;
  const url = new URL(location.href);
  if (words.length) url.searchParams.set('q', input.value); else url.searchParams.delete('q');
  history.replaceState(null, '', url);
}

if (input) {
  const q = new URLSearchParams(location.search).get('q');
  if (q) { input.value = q; apply(); }
  input.addEventListener('input', apply);
}
