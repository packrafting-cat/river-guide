// Buscadores de las listas: países y regiones (/guia/, /paises/), cuencas (/cuencas/) y los ríos de una cuenca, un país o una región.
// En las primeras, si coincide el grupo (el país), sale entero; si no, solo lo que coincide. En /cuencas/ también vale el nombre de un río (data-q).
const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const box = document.querySelector('[data-lugares]'), input = document.getElementById('lugar-q'), none = document.getElementById('lugar-no');
const NAMES = '.country-head, h2', ITEMS = 'li';
/** Lo que se ve (en el idioma de la página) y su dirección, que lleva el nombre en castellano. */
const wordsOf = (a) => norm(`${(a.querySelector('h3, b') || a).textContent} ${decodeURIComponent((a.getAttribute('href') || a.querySelector('a')?.getAttribute('href') || '')).replace(/[+/=&?-]/g, ' ')}`);
const has = (text, q) => q.split(/\s+/).every((w) => ` ${text}`.includes(` ${w}`)); // por el principio de cada palabra
/** Las direcciones de las regiones llevan también el país: «italia» no debe contar como nombre de cada una. */
const nameOnly = (li) => { const a = li.querySelector('a'); return norm(`${(a.querySelector('b') || a.firstChild).textContent} ${decodeURIComponent(a.getAttribute('href')).split(/region=|\//).filter(Boolean).at(-1).replace(/[+-]/g, ' ')}`); };
function filter() {
  const q = norm(input.value); let shown = 0;
  for (const c of box.children) {
    const items = [...c.querySelectorAll(ITEMS)], whole = !q || has(wordsOf(c.querySelector(NAMES)), q); let some = 0;
    for (const li of items) { const on = whole ? !('mas' in li.dataset) : has(`${nameOnly(li)} ${norm(li.dataset.q)}`, q); li.hidden = !on; some += on; }
    c.hidden = !whole && !some; shown += !c.hidden;
  }
  none.hidden = shown > 0;
  const more = none.querySelector('a'); if (more) more.search = new URLSearchParams({ q: input.value.trim() });
}
if (box && input) {
  input.addEventListener('input', filter);
  input.value = new URLSearchParams(location.search).get('q') || input.value;
  if (input.value) filter();
}

// Ríos de una página: a la vez en el índice de nombres y en sus tramos.
const rq = document.getElementById('rio-q'), rn = document.getElementById('rio-no');
rq?.addEventListener('input', () => {
  const q = norm(rq.value); let shown = 0;
  document.querySelectorAll('.basin-rivers li').forEach((li) => {
    const a = li.querySelector('a'), on = !q || has(norm(a.textContent), q), sec = document.getElementById(a.hash.slice(1));
    li.hidden = !on; if (sec) sec.hidden = !on; shown += on;
  });
  rn.hidden = shown > 0;
});
